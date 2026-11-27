package com.anxineat.module.product.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/**
 * 门店套餐上架关系（同 store_product 模型：门店加价 + 门店独立售罄）。
 */
@Data
@TableName("store_combo")
public class StoreCombo {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long storeId;
    private Long comboId;
    /** 门店套餐加价（分），可为负 */
    private Long priceDiff;
    private Integer soldOut;
    private Integer status;
}
