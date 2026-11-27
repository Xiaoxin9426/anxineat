package com.anxineat.module.store.mapper;

import com.anxineat.module.store.entity.StoreSlotLoad;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

@Mapper
public interface StoreSlotLoadMapper extends BaseMapper<StoreSlotLoad> {

    /** 保证时段行存在（初始占用 0），幂等 */
    @Insert("INSERT IGNORE INTO store_slot_load "
            + "(store_id, load_date, slot_start, order_type, locked_load) "
            + "VALUES (#{storeId}, #{loadDate}, #{slotStart}, #{orderType}, 0)")
    int ensureRow(@Param("storeId") Long storeId,
                  @Param("loadDate") LocalDate loadDate,
                  @Param("slotStart") LocalTime slotStart,
                  @Param("orderType") String orderType);

    /**
     * 占用（CAS）：limit = -1 表示不限量直接累加；否则要求 占用后不超过上限。
     *
     * @return 受影响行数，1 = 占用成功，0 = 该时段已满
     */
    @Update("UPDATE store_slot_load "
            + "SET locked_load = locked_load + #{qty}, version = version + 1, updated_at = NOW() "
            + "WHERE store_id = #{storeId} AND load_date = #{loadDate} "
            + "  AND slot_start = #{slotStart} AND order_type = #{orderType} "
            + "  AND (#{limit} = -1 OR locked_load + #{qty} <= #{limit})")
    int reserve(@Param("storeId") Long storeId,
                @Param("loadDate") LocalDate loadDate,
                @Param("slotStart") LocalTime slotStart,
                @Param("orderType") String orderType,
                @Param("qty") int qty,
                @Param("limit") int limit);

    /** 回补（取消/超时/退款），下限保护不扣成负数 */
    @Update("UPDATE store_slot_load "
            + "SET locked_load = GREATEST(locked_load - #{qty}, 0), version = version + 1, updated_at = NOW() "
            + "WHERE store_id = #{storeId} AND load_date = #{loadDate} "
            + "  AND slot_start = #{slotStart} AND order_type = #{orderType}")
    int release(@Param("storeId") Long storeId,
                @Param("loadDate") LocalDate loadDate,
                @Param("slotStart") LocalTime slotStart,
                @Param("orderType") String orderType,
                @Param("qty") int qty);

    /** 某日各时段占用（后台看板/前端时段列表共用） */
    @Select("SELECT * FROM store_slot_load WHERE store_id = #{storeId} AND load_date = #{loadDate} AND order_type = #{orderType} ORDER BY slot_start ASC")
    List<StoreSlotLoad> selectByStoreDate(@Param("storeId") Long storeId,
                                          @Param("loadDate") LocalDate loadDate,
                                          @Param("orderType") String orderType);
}
