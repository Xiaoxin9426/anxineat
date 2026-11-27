package com.anxineat.dto;

import lombok.Data;

import java.util.List;

/**
 * 门店与商品目录相关的响应对象。
 *
 * <p>字段与 {@code docs/API接口契约.md} 严格对应。所有金额单位为【分】。
 */
public final class CatalogDTO {

    private CatalogDTO() {
    }

    /** 门店（含实时计算的营业状态） */
    @Data
    public static class StoreVO {
        private Long id;
        private String name;
        private String address;
        private java.math.BigDecimal lng;
        private java.math.BigDecimal lat;
        private String city;
        private String phone;
        private Integer businessStatus;
        private Integer supportPickup;
        private Integer supportDelivery;
        private Long deliveryFee;
        private Long minDeliveryAmount;
        private Long freeDeliveryThreshold;
        private Integer pickupLeadMinutes;
        private Double distanceKm;
        /** 结合手动开关与营业时段实时计算 */
        private Boolean openNow;
        private String todayHours;
        /** openNow = false 时的原因 */
        private String closedReason;
        /** 门店阶梯满减（启用档，自动生效） */
        private List<TierPromotionVO> tierPromotions;
        /** 预约时段容量：粒度（分钟），null 表示未启用 */
        private Integer slotMinutes;
        /** 每时段杯数上限，-1 = 不限量；null 表示未启用 */
        private Integer slotLimit;
        private List<BusinessHoursVO> businessHours;
    }

    @Data
    public static class BusinessHoursVO {
        private Integer dayOfWeek;
        private String openTime;
        private String closeTime;
        private Integer crossDay;
    }

    /** 门店菜单 */
    @Data
    public static class MenuVO {
        private Long storeId;
        private List<CategoryVO> categories;
        private List<ProductVO> products;
        /** 该门店上架的套餐（组合商品） */
        private List<ComboVO> combos;
    }

    /** 套餐（菜单「套餐」分组） */
    @Data
    public static class ComboVO {
        private Long id;
        private Long categoryId;
        private String name;
        private String description;
        private String image;
        /** 门店最终套餐价（含加价），分 */
        private Long storePrice;
        /** 子项单点合计（分），与 storePrice 的差额即套餐直降 */
        private Long singleTotal;
        private Boolean available;
        private String soldOutReason;
        /** 子项名称列表，如「冰鲜柠檬水×2」 */
        private List<String> itemNames;
    }

    /** 门店阶梯满减档（每档一行，自动生效） */
    @Data
    public static class TierPromotionVO {
        private Long id;
        /** 门槛（分） */
        private Long threshold;
        /** 立减（分） */
        private Long discount;
        private String channel;
        private Integer enabled;
    }

    @Data
    public static class CategoryVO {
        private Long id;
        private String name;
        private String icon;
        private Integer sort;
    }

    /** 商品（菜单列表项） */
    @Data
    public static class ProductVO {
        private Long id;
        private Long categoryId;
        private String name;
        private String description;
        private String image;
        private Long basePrice;
        /** 当前门店的最终起售价 */
        private Long storePrice;
        private Integer calories;
        private Integer sales;
        /** 是否售罄（综合判定结果） */
        private Boolean soldOut;
        private Boolean available;
        private String soldOutReason;
        private Integer sort;
        /** 商品标签（新品/推荐/低糖...，仅启用中） */
        private List<TagVO> tags;
        private List<SkuVO> skus;
    }

    /** 商品标签 */
    @Data
    public static class TagVO {
        private Long id;
        private String name;
        private String color;
    }

    @Data
    public static class SkuVO {
        private Long id;
        private String cupSize;
        /** 已叠加门店加价的最终售价 */
        private Long price;
        /** -1 表示不限量 */
        private Integer stock;
        private Boolean inStock;
    }

    /** 商品详情（在 ProductVO 基础上补充规格与小料） */
    @Data
    public static class ProductDetailVO {
        private Long id;
        private Long categoryId;
        private String name;
        private String description;
        private String image;
        private Long storePrice;
        private Integer calories;
        private Integer sales;
        private Boolean available;
        private String soldOutReason;
        private List<SpecGroupVO> specGroups;
        private List<ToppingVO> toppings;
        private List<TagVO> tags;
        private List<SkuVO> skus;
    }

    @Data
    public static class SpecGroupVO {
        private Long id;
        /** SUGAR / TEMP / ICE / CUP。CUP 为库存维度组 */
        private String code;
        private String name;
        private Integer isRequired;
        private Integer sort;
        private List<SpecOptionVO> options;
    }

    @Data
    public static class SpecOptionVO {
        private Long id;
        private String label;
        private Long extraPrice;
        private Integer isDefault;
        private Integer sort;
    }

    @Data
    public static class ToppingVO {
        private Long id;
        private String name;
        private Long price;
        private Integer maxCount;
        private Integer stock;
    }
}
