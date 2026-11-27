package com.anxineat.module.product.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 套餐子项：product + 锁定杯型 SKU + 数量。
 */
@Data
@TableName("combo_item")
public class ComboItem {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long comboId;
    private Long productId;
    /** 锁定子项杯型 SKU；非 CUP 规格组下单时正常选择 */
    private Long skuId;
    private Integer quantity;
    private LocalDateTime createdAt;
}
