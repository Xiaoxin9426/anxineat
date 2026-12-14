/**
 * 全局配置
 * ---------------------------------------------------------------------------
 * 后端地址不再写死在逻辑里，按以下顺序解析（每次请求时动态取值）：
 *   1. 本地覆盖：wx.setStorageSync('anxineat.apiBase', 'http://192.168.1.20:8080/api')
 *      —— 换 WiFi / 换电脑后不用改代码，开发者工具 Console 执行一次即可；
 *      需要恢复默认时调用 setApiBase('')。
 *   2. 正式版（envVersion=release）→ PROD_HOST（必须是备案域名 + HTTPS）
 *   3. 开发者工具模拟器 → DEV_HOST（localhost）
 *   4. 真机预览 / 体验版 → LAN_HOST（电脑当前局域网 IP）
 *
 * ⚠️ 真机演示三要素：
 *   1. LAN_HOST 必须是开发电脑的局域网 IP（电脑上 ipconfig 查看，IP 变了可改这里或用 setApiBase 覆盖）
 *   2. 手机与电脑连同一个 WiFi
 *   3. 微信开发者工具「详情-本地设置」勾选「不校验合法域名」（project.config.json 已置 urlCheck=false）
 */

// ===== 只需要维护这两行 =====
const LAN_HOST = 'http://192.168.31.134:8080'   // 开发电脑局域网地址（真机联调用）
const PROD_HOST = 'https://your-domain.com'     // 正式域名（公网演示/上线用）
// ===========================

const DEV_HOST = 'http://localhost:8080'
const API_SUFFIX = '/api'
const OVERRIDE_KEY = 'anxineat.apiBase'

/** 平台探测：devtools=开发者工具；ios/android/windows/mac=真机 */
function detectPlatform() {
  try {
    if (typeof wx !== 'undefined' && wx.getDeviceInfo) return wx.getDeviceInfo().platform
    if (typeof wx !== 'undefined' && wx.getSystemInfoSync) return wx.getSystemInfoSync().platform
  } catch (e) { /* 探测失败按开发工具处理 */ }
  return 'devtools'
}

/** 小程序版本：develop=开发版；trial=体验版；release=正式版 */
function detectEnvVersion() {
  try {
    const info = typeof wx !== 'undefined' && wx.getAccountInfoSync && wx.getAccountInfoSync()
    return (info && info.miniProgram && info.miniProgram.envVersion) || ''
  } catch (e) { /* 低版本基础库不支持时按非正式版处理 */ }
  return ''
}

/** 归一化：去掉末尾斜杠，避免拼出 //api */
function normalizeBase(url) {
  return String(url || '').trim().replace(/\/+$/, '')
}

/** 按运行环境推导默认后端地址 */
function defaultApiBase() {
  if (detectEnvVersion() === 'release') return normalizeBase(PROD_HOST) + API_SUFFIX
  if (detectPlatform() === 'devtools') return normalizeBase(DEV_HOST) + API_SUFFIX
  return normalizeBase(LAN_HOST) + API_SUFFIX
}

/** 当前生效的后端地址（含 /api 前缀） */
function getApiBase() {
  try {
    const saved = wx.getStorageSync(OVERRIDE_KEY)
    if (saved && /^https?:\/\//i.test(saved)) return normalizeBase(saved)
  } catch (e) { /* storage 不可用时回落默认值 */ }
  return defaultApiBase()
}

/**
 * 覆盖后端地址（写入本地缓存，重启小程序后仍生效）。
 * @param {string} url 形如 http://192.168.1.20:8080/api；传空串清除覆盖、恢复环境默认
 */
function setApiBase(url) {
  const v = normalizeBase(url)
  try {
    if (v) wx.setStorageSync(OVERRIDE_KEY, v)
    else wx.removeStorageSync(OVERRIDE_KEY)
  } catch (e) { /* 忽略写入失败，下次仍用默认值 */ }
  return getApiBase()
}

/** 当前环境标识：override / prod / dev / lan，用于错误提示与日志 */
function getEnvName() {
  const base = getApiBase()
  if (base.indexOf(normalizeBase(PROD_HOST)) === 0) return 'prod'
  if (base === normalizeBase(DEV_HOST) + API_SUFFIX) return 'dev'
  if (base === normalizeBase(LAN_HOST) + API_SUFFIX) return 'lan'
  return 'override'
}

module.exports = {
  getApiBase,
  setApiBase,
  getEnvName,
  // 后端约定的本地联调免登录 code（mock: 前缀）
  mockLoginCode: 'mock:openid-demo-0001',
  // 本地 storage key 集中管理，便于搜索
  storageKeys: {
    token: 'anxineat_token',
    user: 'anxineat_user',
    currentStore: 'anxineat_store',
    welcomed: 'anxineat_welcomed',
    pickAddress: 'anxineat_pick_address',
    pickCoupon: 'anxineat_pick_coupon',
    lastLogin: 'anxineat_last_login'
  }
}
