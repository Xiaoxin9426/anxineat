package com.anxineat.module.product.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 套餐（组合商品）：厨房按子项出杯，财务按套餐价结算。
 *
 * <p>设计约束（见 docs/奶茶店场景补充设计.md §1）：
 * <ul>
 *   <li>combo_price + 门店加价 必须低于子项单点合计，后台创建/编辑时强校验；</li>
 *   <li>子项锁定杯型 SKU（sku_id），非 CUP 规格组下单时正常选择；</li>
 *   <li>子项任一售罄/下架 → 整个套餐置灰（菜单与下单双侧判定）。</li>
 * </ul>
 */
@Data
@TableName("combo")
public class Combo {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long categoryId;
    private String name;
    private String description;
    private String image;
    /** 套餐价（分），须低于子项单点合计 */
    private Long comboPrice;
    /** 子项单点合计（分），创建/编辑子项时快照供校验 */
    private Long minComboPrice;
    private Integer sort;
    private Integer status;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    // ---------- 非数据库字段 ----------

    @TableField(exist = false)
    private List<ComboItem> items;

    @TableField(exist = false)
    private Long storePrice;

    @TableField(exist = false)
    private String soldOutReason;
}
