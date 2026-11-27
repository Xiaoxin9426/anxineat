package com.anxineat.module.store.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.LocalDateTime;

/**
 * 门店时段占用计数（自取/外卖渠道隔离）。下单 CAS 占用，取消/超时/退款回补。
 */
@Data
@TableName("store_slot_load")
public class StoreSlotLoad {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long storeId;
    private LocalDate loadDate;
    /** 时段起点，如 14:30:00 */
    private LocalTime slotStart;
    /** PICKUP / DELIVERY */
    private String orderType;
    /** 已占用杯数（含待支付锁定） */
    private Integer lockedLoad;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
