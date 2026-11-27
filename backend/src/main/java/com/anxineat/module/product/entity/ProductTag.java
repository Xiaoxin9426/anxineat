package com.anxineat.module.product.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

/**
 * 商品标签（新品/推荐/低糖/0卡/含咖啡因）。纯展示侧数据，不进订单快照。
 */
@Data
@TableName("product_tag")
public class ProductTag {

    @TableId(type = IdType.AUTO)
    private Long id;
    private String name;
    /** 展示色值 */
    private String color;
    private Integer sort;
    private Integer status;
}
