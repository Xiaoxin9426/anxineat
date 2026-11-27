package com.anxineat.module.store.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 门店阶梯满减（每档一行）。订单级自动生效，无需领券。
 * 多档命中取最高档，不累加；基数 = 商品+小料小计（不含配送费）。
 */
@Data
@TableName("store_tier_promotion")
public class StoreTierPromotion {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long storeId;
    /** 门槛（分） */
    private Long threshold;
    /** 立减（分），须小于 threshold */
    private Long discount;
    /** PICKUP / DELIVERY / ALL */
    private String channel;
    private Integer enabled;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
