-- =============================================================================
-- 安心饮 · 真实奶茶店场景补充 DDL（增量脚本 v1，2026-11-26）
-- 设计依据：docs/奶茶店场景补充设计.md（套餐 / 订单级自动满减 / 预约时段容量 / 商品标签）
--
-- 使用方式：
--   · 新环境：mysql < db/schema.sql && mysql --default-character-set=utf8mb4 < db/enhancement.sql
--   · 存量库：mysql --default-character-set=utf8mb4 anxineat < db/enhancement.sql
--     （必须带 --default-character-set=utf8mb4，否则中文注释/标签名会因客户端默认字符集报 1406）
-- 约定：金额=分（BIGINT）、折扣=万分比（INT）；并发用 version 乐观锁；无 Redis。
-- =============================================================================
USE anxineat;

-- -----------------------------------------------------------------------------
-- 1. 套餐（Combo）：组合商品，厨房按子项出杯，财务按套餐价结算
-- 设计点：套餐建模为「组合商品」而非新订单类型；子项锁定杯型 SKU；
--        套餐价必须低于子项单点合计（服务端创建/编辑时校验）。
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS `store_combo`;
DROP TABLE IF EXISTS `combo_item`;
DROP TABLE IF EXISTS `combo`;

CREATE TABLE `combo` (
  `id`            BIGINT       NOT NULL AUTO_INCREMENT,
  `category_id`   BIGINT       NOT NULL COMMENT '挂在某分类下（如「套餐」分类）',
  `name`          VARCHAR(128) NOT NULL,
  `description`   VARCHAR(512) DEFAULT NULL,
  `image`         VARCHAR(512) DEFAULT NULL,
  `combo_price`   BIGINT       NOT NULL COMMENT '套餐价（分），须低于子项单点合计',
  `min_combo_price` BIGINT     NOT NULL COMMENT '子项单点合计（分），创建时快照供校验',
  `sort`          INT          NOT NULL DEFAULT 0,
  `status`        TINYINT     NOT NULL DEFAULT 1 COMMENT '1上架 0下架',
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_category` (`category_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='套餐（组合商品）';

CREATE TABLE `combo_item` (
  `id`         BIGINT   NOT NULL AUTO_INCREMENT,
  `combo_id`   BIGINT   NOT NULL,
  `product_id` BIGINT   NOT NULL,
  `sku_id`     BIGINT   NOT NULL COMMENT '锁定子项杯型 SKU；非 CUP 规格组下单时正常选择',
  `quantity`   INT      NOT NULL DEFAULT 1 COMMENT '子项数量（双杯套餐=2）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_combo` (`combo_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='套餐子项';

CREATE TABLE `store_combo` (
  `id`         BIGINT  NOT NULL AUTO_INCREMENT,
  `store_id`   BIGINT  NOT NULL,
  `combo_id`   BIGINT  NOT NULL,
  `price_diff` BIGINT  NOT NULL DEFAULT 0 COMMENT '门店套餐加价（分），可为负',
  `sold_out`   TINYINT NOT NULL DEFAULT 0 COMMENT '该门店单独售罄',
  `status`     TINYINT NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_store_combo` (`store_id`, `combo_id`),
  KEY `idx_combo` (`combo_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='门店套餐上架';

-- -----------------------------------------------------------------------------
-- 2. 订单级自动满减：门店经营动作，用户无需领券，服务端自动取最高命中档
-- 设计点：基数=商品+小料小计（不含配送费、先扣套餐直降）；多档取最高不累加；
--        与券/积分/等级折扣按固定链路并存（见补充设计 §2.3）。
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS `store_tier_promotion`;

CREATE TABLE `store_tier_promotion` (
  `id`         BIGINT   NOT NULL AUTO_INCREMENT,
  `store_id`   BIGINT   NOT NULL,
  `threshold`  BIGINT   NOT NULL COMMENT '门槛（分），如 3000=满30',
  `discount`   BIGINT   NOT NULL COMMENT '立减（分），如 500=减5；须小于 threshold',
  `channel`    VARCHAR(16) NOT NULL DEFAULT 'ALL' COMMENT 'PICKUP/DELIVERY/ALL 适用渠道',
  `enabled`    TINYINT  NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_store` (`store_id`, `enabled`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='门店阶梯满减（每档一行）';

-- cart_item 增列：套餐条目标识（套餐完整进购物车）
ALTER TABLE `cart_item`
  ADD COLUMN `combo_id` BIGINT DEFAULT NULL COMMENT '套餐id，套餐条目才有值；普通条目为NULL' AFTER `sku_id`;

-- order_item 增列：套餐子项快照（取消/退款回补子项库存用）
ALTER TABLE `order_item`
  ADD COLUMN `combo_items` JSON DEFAULT NULL COMMENT '套餐子项快照[{skuId,quantity}]' AFTER `topping_text`;

-- orders 增列：自动满减与套餐直降分项（退款按比例口径与既有分项对齐）
ALTER TABLE `orders`
  ADD COLUMN `promo_amount`  BIGINT NOT NULL DEFAULT 0 COMMENT '自动满减抵扣（分）' AFTER `level_discount_amount`,
  ADD COLUMN `combo_amount`  BIGINT NOT NULL DEFAULT 0 COMMENT '套餐直降（分）'   AFTER `promo_amount`,
  ADD COLUMN `slot_start`    TIME    NULL DEFAULT NULL COMMENT '预约时段起点(HH:mm)' AFTER `expect_time`;

-- -----------------------------------------------------------------------------
-- 3. 预约时段容量：时段 + 每档杯数上限（自取/外卖渠道隔离计数）
-- 设计点：下单即占用 locked_load（CAS：locked_load+qty <= slot_limit），
--        取消/超时/退款回补（与券退回同事务，幂等）；即时单不占容量。
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS `store_slot_load`;
DROP TABLE IF EXISTS `store_slot_capacity`;

CREATE TABLE `store_slot_capacity` (
  `id`           BIGINT   NOT NULL AUTO_INCREMENT,
  `store_id`     BIGINT   NOT NULL,
  `slot_minutes` INT      NOT NULL DEFAULT 30 COMMENT '时段粒度（分钟）',
  `slot_limit`   INT      NOT NULL DEFAULT 40 COMMENT '每时段每渠道杯数上限，-1=不限量',
  `enabled`      TINYINT  NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_store` (`store_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='门店预约时段容量配置';

CREATE TABLE `store_slot_load` (
  `id`          BIGINT   NOT NULL AUTO_INCREMENT,
  `store_id`    BIGINT   NOT NULL,
  `load_date`   DATE     NOT NULL,
  `slot_start`  TIME     NOT NULL COMMENT '时段起点，如 14:30:00',
  `order_type`  VARCHAR(16) NOT NULL COMMENT 'PICKUP/DELIVERY',
  `locked_load` INT      NOT NULL DEFAULT 0 COMMENT '已占用杯数（含待支付锁定）',
  `version`     INT      NOT NULL DEFAULT 0 COMMENT '乐观锁',
  `created_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_slot` (`store_id`, `load_date`, `slot_start`, `order_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='门店时段占用计数';

-- -----------------------------------------------------------------------------
-- 4. 商品标签：纯读侧增强（新品/推荐/低糖/0卡/含咖啡因），不进 order_item 快照
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS `product_tag_rel`;
DROP TABLE IF EXISTS `product_tag`;

CREATE TABLE `product_tag` (
  `id`     BIGINT      NOT NULL AUTO_INCREMENT,
  `name`   VARCHAR(32) NOT NULL,
  `color`  VARCHAR(16) NOT NULL DEFAULT '#FF6B35' COMMENT '展示色值',
  `sort`   INT         NOT NULL DEFAULT 0,
  `status` TINYINT     NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商品标签';

CREATE TABLE `product_tag_rel` (
  `product_id` BIGINT NOT NULL,
  `tag_id`     BIGINT NOT NULL,
  `sort`       INT    NOT NULL DEFAULT 0,
  PRIMARY KEY (`product_id`, `tag_id`),
  KEY `idx_tag` (`tag_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商品-标签关联';

-- seed：标签预置 + 演示满减/容量/套餐数据（与 db/seed.sql 风格一致）
INSERT INTO `product_tag` (`id`, `name`, `color`, `sort`) VALUES
  (1, '新品',     '#FF4D4F', 1),
  (2, '推荐',     '#FF6B35', 2),
  (3, '低糖',     '#52C41A', 3),
  (4, '0 卡',     '#13C2C2', 4),
  (5, '含咖啡因', '#722ED1', 5)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

INSERT INTO `product_tag_rel` VALUES
  (1, 3, 1), (1, 4, 2), (1, 2, 3), (2, 1, 1), (2, 2, 2)
ON DUPLICATE KEY UPDATE `sort` = VALUES(`sort`);

INSERT INTO `store_tier_promotion` (`store_id`, `threshold`, `discount`, `channel`) VALUES
  (1, 3000, 500,  'ALL'),
  (1, 6000, 1200, 'ALL')
ON DUPLICATE KEY UPDATE `threshold` = VALUES(`threshold`);

INSERT INTO `store_slot_capacity` (`store_id`, `slot_minutes`, `slot_limit`, `enabled`) VALUES
  (1, 30, 40, 1)
ON DUPLICATE KEY UPDATE `slot_limit` = VALUES(`slot_limit`);

-- 套餐演示数据：「套餐」分类 + 柠檬水双杯套餐（两杯中杯单点 800，套餐 700，直降 100）
INSERT INTO `category` (`id`, `name`, `icon`, `sort`, `status`) VALUES
  (6, '套餐', NULL, 0, 1)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

INSERT INTO `combo` (`id`, `category_id`, `name`, `description`, `image`, `combo_price`, `min_combo_price`, `sort`, `status`) VALUES
  (1, 6, '冰鲜柠檬水双杯套餐', '两杯中杯冰鲜柠檬水，组合更划算', NULL, 700, 800, 0, 1)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

INSERT INTO `combo_item` (`id`, `combo_id`, `product_id`, `sku_id`, `quantity`) VALUES
  (1, 1, 1, 1, 2)
ON DUPLICATE KEY UPDATE `quantity` = VALUES(`quantity`);

INSERT INTO `store_combo` (`id`, `store_id`, `combo_id`, `price_diff`, `sold_out`, `status`) VALUES
  (1, 1, 1, 0, 0, 1)
ON DUPLICATE KEY UPDATE `status` = VALUES(`status`);
