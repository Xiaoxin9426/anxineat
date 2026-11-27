# 安心饮点餐小程序（Anxineat）

一个可运行、可继续迭代的**奶茶店点餐系统**：原生微信小程序 + Spring Boot 3 后端 + 单文件商家后台，覆盖「选店 → 点单 → 定制 → 下单 → 支付 → 取餐/配送 → 核销」完整闭环，并内置会员积分、优惠券、套餐、满减、预约时段等真实门店运营能力。

> 品牌说明：本项目为独立品牌「安心饮 / Anxineat」，不复用任何第三方商标、IP 或素材，仅做风格近似（详见 `docs/需求规格与技术实现方案.md` 附录 B）。

---

## 功能特性

| 模块 | 能力 |
|---|---|
| **门店** | 定位选店、附近门店按距离排序、营业状态/自取外卖双渠道、城市切换、门店地图与导航 |
| **点单** | 分类菜单、商品标签角标（新品/推荐/低糖…）、规格（杯型/甜度/冰度）与小料定制、售罄控制 |
| **套餐** | 组合商品完整进购物车，按套餐价结算、按子项出杯，子项库存独立预占 |
| **购物车** | 落库隔离、同规格合并、实时跟随后台改价、价格变化提示 |
| **下单支付** | 到店自取 / 外卖、预约时段容量控制、模拟支付 + 真实微信 JSAPI 适配层、超时自动取消 |
| **优惠券** | 无门槛/满减/折扣三类、领券中心、自动匹配最优券、按适用范围精确打折 |
| **会员积分** | 消费/签到得积分、积分兑换券、等级折扣、积分余额对账口径 |
| **营销** | 订单级自动满减（多档取最高）、商品标签、数据看板 |
| **商家后台** | 概览折线图、订单管理、商品/分类/标签/套餐管理、门店配置（满减、时段容量）、优惠券、系统配置 |

---

## 技术栈

| 层 | 方案 |
|---|---|
| 小程序 | 原生微信小程序（WXML / WXSS / JS） |
| 商家后台 | 单文件静态页 `backend/.../static/admin/index.html`（免构建，零外部依赖） |
| 后端 | Spring Boot 3.2.x + MyBatis-Plus 3.5.7（JDK 21） |
| 数据库 | MySQL 8.0（库 `anxineat`） |
| 鉴权 | JWT（jjwt），`Authorization: Bearer <token>`，USER/ADMIN 双主体 |
| 并发安全 | 数据库 CAS（`version` 乐观锁）+ 唯一索引幂等，**无 Redis 依赖** |
| 支付 | 模拟支付 `MOCK` + 微信 JSAPI 适配层 |
| 对象存储 | 阿里云 OSS（公共读，商品/套餐/Banner 图片） |
| 定位 | 腾讯位置服务逆地理编码（经纬度 → 城市） |
| 异步 | `@Scheduled` 定时任务（超时订单取消、过期券收敛） |

---

## 工程结构

```text
Anxineat/
├─ backend/                 后端（Spring Boot 3 + MyBatis-Plus + MySQL 8）
│  ├─ pom.xml
│  ├─ mvn.sh                启动包装脚本（绕开 MAVEN_HOME 反斜杠路径问题）
│  ├─ run.sh                启动 jar 并自动加载 .env.local（OSS/地图密钥）
│  └─ src/main/
│     ├─ java/com/anxineat/ controller / dto / module/* / common / config / security / util
│     └─ resources/
│        ├─ static/admin/index.html   商家后台单文件 Web 控制台
│        └─ application.yml
├─ miniprogram/             原生微信小程序前端（pages/* components/* utils/*）
├─ db/                      schema.sql / seed.sql / enhancement.sql（增量）/ marketing_activity.sql
├─ docs/                    API接口契约.md / 需求规格与技术实现方案.md / 奶茶店场景补充设计.md 等
└─ smoke_test.py            端到端联调脚本（Python 3，无第三方依赖）
```

---

## 快速开始

### 1. 环境要求

- JDK 21、Maven 3.8+、MySQL 8.0
- 微信开发者工具（导入 `miniprogram/` 目录）

### 2. 建库与初始化

```bash
mysql -uroot -p123456 -e "CREATE DATABASE IF NOT EXISTS anxineat DEFAULT CHARSET utf8mb4;"
mysql -uroot -p123456 --default-character-set=utf8mb4 anxineat < db/schema.sql
mysql -uroot -p123456 --default-character-set=utf8mb4 anxineat < db/seed.sql
mysql -uroot -p123456 --default-character-set=utf8mb4 anxineat < db/enhancement.sql
```

> 数据源配置见 `backend/src/main/resources/application.yml`（默认 `root/123456`，演示值，生产须改）。

### 3. 启动后端

```bash
cd backend
./mvn.sh -DskipTests package    # 打包
./run.sh                        # 启动（自动加载 .env.local）
```

启动后访问：
- 健康检查 `http://localhost:8080/api/health` → `ok`
- 商家后台 `http://localhost:8080/admin/index.html`

> `run.sh` 会加载 `backend/.env.local`（OSS/地图等密钥）。若尚未配置，复制 `backend/.env.local.example` 为 `.env.local` 填写即可；未配置时 OSS 上传返回 `1007`、定位降级为手动城市，均不影响主流程。

### 4. 微信小程序

用微信开发者工具打开 `miniprogram/`，勾选「详情 → 本地设置 → 不校验合法域名」。后端基地址在 `miniprogram/config/index.js`：开发者工具走 `localhost:8080`，真机走 `LAN_HOST`（局域网 IP）。

---

## 可选配置

### 阿里云 OSS（图片存储）

1. 复制 `backend/.env.local.example` 为 `backend/.env.local`，填 `OSS_ENDPOINT / OSS_BUCKET / OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET`（建议用仅授权该 Bucket 的 RAM 子账号）。
2. `./run.sh` 重启，后台「商品/套餐」编辑弹窗即可上传图片。
3. Bucket 需设为**公共读**；真机需在微信公众平台把 OSS 域名加入合法域名。

### 腾讯位置服务（定位）

1. 在 lbs.qq.com 创建应用与 Key（类型选 WebService API），填入 `backend/.env.local` 的 `TENCENT_MAP_KEY`。
2. 微信公众平台申请「地理位置」接口权限，否则真机 `wx.getLocation` 会失败。
3. 未配置时逆地理返回 `null`，前端自动降级为「当前城市 + 经纬度」查询。

> 安全：所有密钥只从环境变量（`.env.local`）读取，该文件已被 `.gitignore` 忽略，切勿提交或写入 `application.yml`。

---

## 默认账号与测试数据

| 类型 | 账号 | 说明 |
|---|---|---|
| 超管后台 | `admin` | 密码 `admin123` |
| 店员 | `clerk1` / `clerk2` | 密码 `clerk123`，分别绑 store 1 / 2 |
| 测试用户 | 微信登录 `code=mock:openid-demo-0001` | 或手机号 `13800000001` / 验证码 `1234`（dev 模式固定） |
| 门店 | store 1 = 安心饮·万达广场店 | seed 关联全部商品与 SKU |
| 商品 | product 1 = 冰鲜柠檬水（400 分） | CUP 中杯=1、SUGAR 五分糖=25、TEMP 正常冰=62 |

> ⚠️ 联调便利项（非生产配置）：seed 将 store 1 营业时间临时放宽，交付前请改回正常时段（如 09:30–22:00）。

---

## 端到端验证

```bash
cd "Anxineat"
python smoke_test.py              # 核心闭环：登录→加购→下单→模拟支付(幂等)→后台接单→核销
python smoke_business_full.py     # 全模块回归（脱敏版）
python verify_admin_orders.py     # 后台订单视图校验
```

最近一次联调：**全绿** —— 订单 `PENDING_PAYMENT → PAID → MAKING → READY → COMPLETED`，重复支付回调幂等拦截、取餐码核销成功。

---

## 接口契约

前后端以 `docs/API接口契约.md` 为唯一权威。约定：

- 金额一律**分（整数）**，折扣一律**万分比（INT）**，禁用浮点
- 响应统一 `{ code, message, data, timestamp }`，`code === 0` 成功
- 核心接口：`/api/store/nearby`、`/api/store/{id}/menu`、`/api/cart`、`/api/order/preview`、`/api/order`、`/api/pay/create`、`/api/coupon/center`、`/api/admin/*` 等

---

## 关键设计决策

完整记录见 `docs/需求规格与技术实现方案.md` 附录 C，要点：

1. **金额/折扣精度**：一律「分」+「万分比」，禁用浮点。
2. **并发安全去 Redis**：购物车/库存/券用数据库 CAS + 唯一索引，无 Redis 依赖。
3. **积分余额口径**：余额 = 累计获得 − 累计使用 − 累计过期。
4. **多门店模型**：`product` 去 `store_id`，经 `store_product` 关联门店（支持门店加价/独立售罄）。
5. **用户券四态**：`UNUSED → LOCKED → USED`，任意非 `USED` 可被 `EXPIRED` 覆盖，防并发锁券。
6. **优惠券按范围精确计算**：折扣/满减只作用于「符合范围（分类/商品）的那部分金额」，而非整单。
7. **营业状态**：`business_status`（手动开关）∧ `store_business_hours`（按星期多时段）联合判定。
8. **品牌合规**：全文「安心饮 / Anxineat」，规避商标与版权。

---

## 部署

见「低成本部署」考量：轻量 Linux 服务器（2 核 2G 即可）同机部署 MySQL + JRE 21 + jar，图片走 OSS、小程序在微信端，服务器压力极小。详见下方「生产化待办」。

---

## 当前进度与后续

- ✅ **已完成**：核心闭环、会员积分、优惠券、套餐、订单级满减、预约时段容量、商品标签、定位、OSS、数据看板、真实微信支付 JSAPI（代码完成，缺商户凭证）、商家后台增强。
- ⏳ **生产化待办**：
  - 真实微信支付联调（需企业商户凭证 `WECHAT_MCH_ID` 等）
  - 短信验证码（当前 dev 模式固定 `1234`）
  - Docker 化部署、日志轮转与监控
  - 外卖接第三方骑手（当前为状态模拟）
  - 营销活动（秒杀/口令/0元兑换，方案已就绪、整体后置）

---

## 已知限制

- 本期支付默认 `MOCK` 模拟，真实微信支付需配置商户号与证书后启用。
- 外卖配送为状态模拟，未接第三方骑手。
- 联调账号与库密码为演示值，生产须替换。
- 无 Redis：单机 CAS 方案满足当前并发，横向扩展前需评估。
