package com.anxineat.module.store.service;

import com.anxineat.common.BizException;
import com.anxineat.common.ResultCode;
import com.anxineat.module.store.entity.StoreBusinessHours;
import com.anxineat.module.store.entity.StoreSlotCapacity;
import com.anxineat.module.store.entity.StoreSlotLoad;
import com.anxineat.module.store.mapper.StoreBusinessHoursMapper;
import com.anxineat.module.store.mapper.StoreSlotCapacityMapper;
import com.anxineat.module.store.mapper.StoreSlotLoadMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 预约时段容量服务：时段 + 每档杯数上限（自取/外卖渠道隔离计数）。
 *
 * <p>下单即占用（{@link #reserve}，CAS 防超占），取消/超时/退款回补（{@link #release}），
 * 与订单生命周期同事务。杯数口径：订单条目行数合计（套餐主行计 1，子项在主行内）。
 *
 * <p>即时下单（expectTime = null）不占容量；容量未启用（无 enabled 配置行）时预约也不占，
 * 走现有 pickup_lead_minutes 等待估算。
 */
@Service
@RequiredArgsConstructor
public class SlotService {

    private final StoreSlotCapacityMapper capacityMapper;
    private final StoreSlotLoadMapper loadMapper;
    private final StoreBusinessHoursMapper hoursMapper;

    /** 期望时间归入所属时段起点（slot_minutes 粒度）。null / 容量未启用 → null */
    public LocalTime slotOf(Long storeId, LocalDateTime expectTime) {
        if (expectTime == null) {
            return null;
        }
        StoreSlotCapacity cap = capacityMapper.selectEnabled(storeId);
        if (cap == null) {
            return null;
        }
        int minutes = slotMinutes(cap);
        int m = expectTime.getMinute() / minutes * minutes;
        return LocalTime.of(expectTime.getHour(), m);
    }

    /** 占用时段额度。容量未启用直接放行；已满抛 SLOT_FULL */
    public void reserve(Long storeId, LocalDate loadDate, LocalTime slotStart, String orderType, int qty) {
        if (slotStart == null || qty <= 0) {
            return;
        }
        StoreSlotCapacity cap = capacityMapper.selectEnabled(storeId);
        if (cap == null) {
            return;
        }
        // 营业时间校验：时段必须落在当日营业窗口内
        assertInBusinessHours(storeId, loadDate, slotStart);
        int limit = cap.getSlotLimit() == null ? 40 : cap.getSlotLimit();
        loadMapper.ensureRow(storeId, loadDate, slotStart, orderType);
        int rows = loadMapper.reserve(storeId, loadDate, slotStart, orderType, qty, limit);
        if (rows != 1) {
            throw new BizException(ResultCode.SLOT_FULL, "该时段已约满，请选择其他时段");
        }
    }

    /** 回补额度（取消/超时/退款时调用，GREATEST 下限保护，重复调用不扣成负数） */
    public void release(Long storeId, LocalDate loadDate, LocalTime slotStart, String orderType, int qty) {
        if (slotStart == null || qty <= 0) {
            return;
        }
        loadMapper.release(storeId, loadDate, slotStart, orderType, qty);
    }

    /** 指定日各时段容量列表（前端确认页时段选择器 / 后台看板共用） */
    public List<SlotRow> slots(Long storeId, LocalDate date, String orderType, int leadMinutes) {
        StoreSlotCapacity cap = capacityMapper.selectEnabled(storeId);
        if (cap == null) {
            return List.of();
        }
        int minutes = slotMinutes(cap);
        int limit = cap.getSlotLimit() == null ? 40 : cap.getSlotLimit();

        List<StoreSlotLoad> loads = loadMapper.selectByStoreDate(storeId, date, orderType);
        Map<LocalTime, Integer> loadMap = new LinkedHashMap<>();
        for (StoreSlotLoad l : loads) {
            loadMap.put(l.getSlotStart(), l.getLockedLoad() == null ? 0 : l.getLockedLoad());
        }

        int day = toDayOfWeekValue(date.getDayOfWeek());
        List<StoreBusinessHours> windows = hoursMapper.selectByStore(storeId).stream()
                .filter(h -> Objects.equals(h.getDayOfWeek(), day))
                .toList();

        List<SlotRow> result = new ArrayList<>();
        for (StoreBusinessHours w : windows) {
            LocalTime start = w.getOpenTime();
            LocalTime end = w.getCloseTime();
            if (start == null || end == null) {
                continue;
            }
            // 用「当日分钟数」推进：LocalTime.plusMinutes 在 23:59 后会回绕到 00:00，
            // 若用 LocalTime 作循环变量会死循环（曾导致 OOM）。
            int startMin = start.getHour() * 60 + start.getMinute();
            int endMin = end.getHour() * 60 + end.getMinute();
            if (endMin <= startMin) {
                endMin = 24 * 60; // 跨零点/全天营业：营业至当日结束
            }
            int dayLimit = limit;
            for (int m = startMin; m < endMin; m += minutes) {
                LocalTime t = LocalTime.of(m / 60, m % 60);
                int occupied = loadMap.getOrDefault(t, 0);
                int remaining = dayLimit == -1 ? -1 : Math.max(0, dayLimit - occupied);
                SlotRow row = new SlotRow();
                row.setSlotStart(String.format("%02d:%02d", t.getHour(), t.getMinute()));
                row.setLimit(dayLimit);
                row.setOccupied(occupied);
                row.setRemaining(remaining);
                row.setFull(remaining <= 0);
                row.setEstimatedWaitMinutes(estimateWait(leadMinutes, dayLimit, occupied, dayLimit != -1));
                result.add(row);
            }
        }
        return result;
    }

    /** 预计等待 = 自取基准等待 × 负载比例，取整到 5 分钟；无限额时固定基准值 */
    private int estimateWait(int leadMinutes, int limit, int occupied, boolean bounded) {
        if (leadMinutes <= 0) {
            return 0;
        }
        if (!bounded || limit <= 0) {
            return leadMinutes;
        }
        int ratio = occupied / limit; // 0..N
        int wait = (int) Math.ceil(leadMinutes * (0.5 + ratio) / 5.0) * 5;
        return Math.max(leadMinutes, Math.min(wait, 120));
    }

    /** 时段须落在当日营业窗口（含跨零点段）内 */
    private void assertInBusinessHours(Long storeId, LocalDate date, LocalTime slotStart) {
        int day = toDayOfWeekValue(date.getDayOfWeek());
        int yesterday = (day + 6) % 7;
        boolean ok = hoursMapper.selectByStore(storeId).stream()
                .filter(h -> h.getOpenTime() != null && h.getCloseTime() != null)
                .anyMatch(h -> {
                    boolean cross = Integer.valueOf(1).equals(h.getCrossDay());
                    if (Objects.equals(h.getDayOfWeek(), day)) {
                        if (cross) {
                            return !slotStart.isBefore(h.getOpenTime());
                        }
                        return !slotStart.isBefore(h.getOpenTime()) && slotStart.isBefore(h.getCloseTime());
                    }
                    if (Objects.equals(h.getDayOfWeek(), yesterday) && cross) {
                        return slotStart.isBefore(h.getCloseTime()); // 昨日跨零点段延伸到今日凌晨
                    }
                    return false;
                });
        if (!ok) {
            throw new BizException(ResultCode.SLOT_OUT_OF_BUSINESS, "所选时间不在营业时间");
        }
    }

    private int slotMinutes(StoreSlotCapacity cap) {
        return cap.getSlotMinutes() == null || cap.getSlotMinutes() <= 0 ? 30 : cap.getSlotMinutes();
    }

    private static int toDayOfWeekValue(DayOfWeek dow) {
        return dow == DayOfWeek.SUNDAY ? 0 : dow.getValue();
    }

    /** 时段容量行（前端/后台共用视图） */
    @lombok.Data
    public static class SlotRow {
        /** 时段起点 "HH:mm" */
        private String slotStart;
        private Integer limit;
        private Integer occupied;
        /** -1 表示不限量 */
        private Integer remaining;
        private Boolean full;
        private Integer estimatedWaitMinutes;
    }
}
