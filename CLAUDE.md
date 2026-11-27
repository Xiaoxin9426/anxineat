# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目简介

「安心饮 / Anxineat」点餐小程序：原生微信小程序 + Spring Boot 3 后端 + 单文件静态商家后台，覆盖到店自取/外卖、规格小料、会员积分、优惠券、模拟支付与微信 JSAPI 适配层。接口契约的唯一权威是 `docs/API接口契约.md`；设计决策与修正记录见 `docs/需求规格与技术实现方案.md`（附录 C）。

## 常用命令

后端（JDK 17+，MySQL 8 需已运行，库 `anxineat`，账号 root/123456 为演示值）：

```bash
# 初始化数据库（schema/seed 在根目录 db/；db/ 内还有 marketing_activity.sql 增量脚本）
mysql -uroot -p123456 anxineat < db/schema.sql
mysql -uroot -p123456 anxineat < db/seed.sql

# 启动后端（端口 8080；成功标志 GET /api/health 返回 ok）
cd backend && ./mvn.sh          # 等价于 SERVER_PORT=8080 mvn.cmd spring-boot:run
```

`mvn.sh` 是必须的：本机 `MAVEN_HOME` 是 Windows 反斜杠路径，Git Bash 直接跑 `mvn` 会报「找不到主类 classworlds.Launcher」。脚本内部硬编码调用 `/d/develop/Maven/.../mvn.cmd`，换机器需改这一行。

商家后台无需构建，随后端启动：`http://localhost:8080/admin/index.html`（源码是 `backend/src/main/resources/static/admin/index.html`，约 81KB 单文件，改动后重新打包/重启才生效）。

端到端验证（Python 3，无第三方依赖，需后端在 8080 运行）：

```bash
python smoke_test.py             # 核心闭环：登录→加购→预览→下单→模拟支付(含幂等)→后台接单→核销
python smoke_business_full.py    # 全模块回归（脱敏版，覆盖所有业务域）
python verify_admin_orders.py    # 后台订单视图校验
```

无 JUnit 单元测试体系；改动后用 smoke 脚本回归。小程序用微信开发者工具导入 `miniprogram/`，勾选「不校验合法域名」；后端基地址在 `miniprogram/config/index.js`，开发者工具模拟器走 localhost，真机走 `LAN_HOST`（硬编码的局域网 IP，电脑 IP 变了要同步改）。

### 联调账号

- 后台：`admin/admin123`；店员 `clerk1`、`clerk2`（分别绑 store 1/2）。
- 小程序：微信静默登录用 `code=mock:openid-demo-0001`；手机号 `13800000001`，dev 模式验证码固定 `1234`。
- 测试商品：product 1 = 冰鲜柠檬水（400 分），sku 中杯；规格 CUP中杯=1、SUGAR五分糖=25、TEMP正常冰=62。

## 代码结构

```
backend/src/main/java/com/anxineat/
├─ controller/          全部 REST 入口（C 端 /api/*，后台 /api/admin/*）
├─ module/<domain>/     按域分包：entity / mapper / service（order 域另含 enums/ 状态机）
│  域：order, payment, cart, product, store, user, coupon, marketing,
│      point, content, system, admin
├─ security/            两套拦截器 + JWT 工具（见下）
├─ common/              R 统一响应、BizException、GlobalExceptionHandler、ResultCode
├─ config/              MyBatis-Plus 配置、Web 拦截器注册
└─ （无独立 job 包）@Scheduled 定时任务写在 `module/order/service/OrderService` 中（扫描超时订单，替代延迟队列）
```

鉴权：JWT（jjwt），`Authorization: Bearer <token>`。`UserAuthInterceptor` 与 `AdminAuthInterceptor` 按 token 中 `type` 区分 USER/ADMIN 两种主体；后台接口必须用 `type=ADMIN` 的 token。

无 Redis：并发安全靠数据库 CAS（`version` 乐观锁）+ 唯一索引幂等（如 `orders.idempotent_key`）；`user_coupon` 有 `LOCKED` 态防并发锁券。

## 关键约定（违反会出隐蔽 bug）

- 金额一律**分（BIGINT/整数）**，折扣一律**万分比（INT）**，禁止浮点。
- 响应统一 `{ code, message, data, timestamp }`，`code===0` 为成功；异常走 `BizException` → `GlobalExceptionHandler`。
- 积分余额 = 累计获得 − 累计使用 − 累计过期（三张流水表口径）。
- 无限库存哨兵 `stock = -1`：扣减必须 `IF(stock = -1, -1, stock - qty)`，`restoreStock` 跳过 `-1`（此前已修过扣成负数的 bug，别再改回普通减法）。
- 商品多对多挂门店走 `store_product` 关联表，`product` 表本身无 `store_id`。
- 营业判定 = `business_status`（手动总开关）∧ `store_business_hours`（按星期多时段）。
- 订单状态机：`PENDING_PAYMENT → PAID → MAKING → READY → COMPLETED`（另有取消/超时路径），枚举在 `module/order/enums`。
- 支付默认 `PAY_CHANNEL=MOCK` 模拟；真实微信 JSAPI 需配商户参数后启用，回调不存原始报文。
- 品牌名一律「安心饮 / Anxineat」，不要写回原品牌（商标合规，见方案附录 B）。

## 真实场景增强模块（v1）

- **套餐**：`combo`/`combo_item`/`store_combo`，`ComboService`；完整进购物车（`cart_item.combo_id`，套餐条目 `product_id=0`、`item_key='COMBO:{id}'`）；下单按套餐价结算、按子项 CAS 扣库存，`order_item.combo_items` 存子项快照供取消/退款回补。
- **自动满减**：`store_tier_promotion` + `TierPromotionService.match()`；多档取最高不累加；`orders.promo_amount` 存储；计算顺序 套餐直降 → 满减 → 会员折扣 → 券 → 积分。
- **预约时段容量**：`store_slot_capacity`/`store_slot_load` + `SlotService`；下单按 `expectTime` 归入时段并 CAS 占用，取消/超时/退款回补。注意 `LocalTime.plusMinutes` 会回绕，时段遍历必须用「当日分钟数」而非 LocalTime 递增。
- **商品标签**：`product_tag`/`product_tag_rel`，纯展示侧，不进订单快照。
- DDL 增量权威：`db/enhancement.sql`（新库先 schema 再 enhancement；执行需 `--default-character-set=utf8mb4`）。

## 对象存储（阿里云 OSS）

- 商品图 / 套餐图 / Banner 等非结构化资源统一走阿里云 OSS，Bucket 公共读。`OssService` 负责上传（`anxineat/{dir}/{yyyy/MM/dd}/{uuid}.{ext}`，仅 jpg/png/webp/gif、≤5MB），`POST /api/admin/upload` 对外提供（管理员鉴权）。
- 配置在 `application.yml` 的 `anxineat.oss.*`，值**只从环境变量**读取（`OSS_ENDPOINT/BUCKET/ACCESS_KEY_ID/ACCESS_KEY_SECRET/PUBLIC_HOST`）。本地密钥放 `backend/.env.local`（已 gitignore），用 `backend/run.sh` 启动才会加载。
- 未配置 OSS 时上传返回 `1007`，不做本地兜底。

## 定位与附近门店

- 小程序 `pages/store/store.js` 用 `wx.getLocation({type:'gcj02'})` 取坐标，再调 `GET /api/geo/reverse` 拿城市，最后用「城市+经纬度」请求 `GET /api/store/nearby`（后端 `Geo.distanceKm` 做 Haversine 排序）。
- `GeoService` 调腾讯位置服务逆地理编码，Key 从环境变量 `TENCENT_MAP_KEY` 读，同点位结果缓存 10 分钟；未配置时返回 `null`，前端降级为手动/当前城市，不阻断。
- 真机必须在小程序后台申请「地理位置」接口权限，否则 `wx.getLocation` 失败。
