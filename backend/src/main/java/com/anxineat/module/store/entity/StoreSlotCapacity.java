package com.anxineat.module.store.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/**
 * 门店预约时段容量配置：时段粒度 + 每档杯数上限（-1 = 不限量）。
 */
@Data
@TableName("store_slot_capacity")
public class StoreSlotCapacity {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long storeId;
    private Integer slotMinutes;
    /** 每时段每渠道杯数上限，-1 = 不限量 */
    private Integer slotLimit;
    private Integer enabled;
}
