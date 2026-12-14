/**
 * 后台共享层
 * ---------------------------------------------------------------------------
 * 常量、运行时状态、通用工具（金额 / 转义 / 时间 / Toast / Loading / Modal）、
 * 登录会话、顶栏与侧边栏渲染、自动刷新定时器。
 * 视图模块（views/*）与入口（app.js）都从这里取公共能力。
 */
import { request as rawRequest, uploadFile, setAuthToken } from './api.js';

/* ========================= 1. 常量与状态 ========================= */

export const TOKEN_KEY = 'anxineat_admin_token';
export const ADMIN_KEY = 'anxineat_admin_info';
export const REFRESH_INTERVAL_MS = 10000;   // 订单列表自动刷新间隔

// 订单状态元数据（依据契约第六节）
export const ORDER_STATUS = {
  PENDING_PAYMENT: { label: '待支付', color: '#F59E0B' },
  PAID:            { label: '已支付', color: '#2563EB' },
  MAKING:          { label: '制作中', color: '#7C3AED' },
  READY:           { label: '待取餐', color: '#E4002B' },
  DELIVERING:      { label: '配送中', color: '#06B6D4' },
  COMPLETED:       { label: '已完成', color: '#16A34A' },
  CANCELLED:       { label: '已取消', color: '#9CA3AF' },
  REFUNDED:        { label: '已退款', color: '#6B7280' }
};
export const ORDER_STATUS_KEYS = Object.keys(ORDER_STATUS);

// 券类型
export const COUPON_TYPE = {
  NO_THRESHOLD:   '无门槛券',
  FULL_REDUCTION: '满减券',
  DISCOUNT:       '折扣券'
};
// 适用范围
export const SCOPE_TYPE = { ALL: '全场通用', CATEGORY: '指定分类', PRODUCT: '指定商品' };
// 渠道
export const CHANNELS = { PICKUP: '自取', DELIVERY: '外卖' };

// 关键系统配置的中文说明（后端 description 为空时的兜底）
export const CONFIG_DESC = {
  'point.consume.per_yuan':       '每实付 1 元获得积分数量',
  'point.signin.amount':          '每日签到赠送积分',
  'point.deduct.cents_per_point': '积分抵现比例：1 积分可抵扣多少分钱（1 = 1 积分抵 0.01 元）',
  'point.deduct.min_point':       '积分抵现起用门槛（积分）',
  'point.deduct.max_percent':     '积分最多可抵扣订单商品金额的百分比',
  'point.expire.enabled':         '积分年度滚动过期开关（1 开 / 0 关）',
  'point.expire.months':          '积分有效期（月）',
  'order.pay.expire_minutes':     '待支付订单超时自动取消时长（分钟）',
  'order.auto_accept':            '支付后是否自动接单（演示用）',
  'coupon.expire_check_enabled':  '是否启用过期券自动置为失效'
};

// 侧边栏菜单。superOnly 的项仅超管可见（服务端仍需自行校验权限）
export const MENU = [
  { key: 'overview',   name: '今日概览', icon: '◈' },
  { key: 'orders',     name: '订单管理', icon: '☰' },
  { key: 'products',   name: '商品管理', icon: '☕', superOnly: true },
  { key: 'categories', name: '分类管理', icon: '🏷', superOnly: true },
  { key: 'tags',       name: '标签管理', icon: '🔖', superOnly: true },
  { key: 'combos',     name: '套餐管理', icon: '🍱', superOnly: true },
  { key: 'stores',     name: '门店配置', icon: '🏪', superOnly: true },
  { key: 'coupons',    name: '优惠券',   icon: '🎟', superOnly: true },
  { key: 'configs',    name: '系统配置', icon: '⚙', superOnly: true }
];

// 全局运行时状态
export const state = {
  token: '',
  admin: null,        // { id, username, realName, role, storeId }
  stores: [],         // 可访问门店列表
  storeId: null,      // 当前操作门店（超管可切，店员锁定）
  view: 'overview',
  autoRefresh: true,
  loadingCount: 0,
  timer: null,
  orders: { list: [], page: 1, size: 10, status: '', keyword: '', total: 0, pages: 1, seenIds: null, loaded: false },
  products: { keyword: '', categoryId: '' },
  categories: [],
  coupons: []
};

/* ========================= 2. 通用工具 ========================= */

/** 分 → 元（金额换算统一入口一：仅在这里做除法） */
export function fenToYuan(fen) {
  if (fen === null || fen === undefined || fen === '') return 0;
  const n = Number(fen);
  return Number.isFinite(n) ? n / 100 : 0;
}

/** 元 → 分（金额换算统一入口二：仅在这里做乘法与取整） */
export function yuanToFen(yuan) {
  if (yuan === null || yuan === undefined || yuan === '') return 0;
  const n = Number(String(yuan).trim());
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** 金额展示：1600 → ¥16.00 */
export function fmtMoney(fen) {
  const v = fenToYuan(fen);
  return '¥' + v.toFixed(2);
}

/** 用于 <input value> 的元字符串：1600 → "16.00" */
export function yuanInputValue(fen) {
  return fenToYuan(fen).toFixed(2);
}

/** HTML 文本转义，防止后端数据中的特殊字符破坏结构（XSS） */
export function esc(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** 属性值转义：在 esc 基础上额外处理反引号 */
export function escAttr(v) {
  return esc(v).replace(/`/g, '&#96;');
}

const COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** 颜色值白名单：只接受 3/6 位十六进制，避免把任意字符串塞进 style 属性 */
export function safeColor(v, fallback) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  return COLOR_RE.test(s) ? s : (fallback || '#FF6B35');
}

/** 去掉秒的展示：2026-09-02 22:33:00 → 09-02 22:33 */
export function fmtTime(t) {
  if (!t) return '-';
  const s = String(t).replace('T', ' ');
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})\s(\d{2}):(\d{2})/);
  if (!m) return esc(s);
  const nowYear = String(new Date().getFullYear());
  return m[1] === nowYear ? `${m[2]}-${m[3]} ${m[4]}:${m[5]}` : `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
}

/** datetime-local 值 → yyyy-MM-dd HH:mm:ss */
export function localToServer(v) {
  if (!v) return null;
  return String(v).replace('T', ' ') + ':00';
}

/** yyyy-MM-dd HH:mm:ss → datetime-local 值 */
export function serverToLocal(v) {
  if (!v) return '';
  return String(v).replace(' ', 'T').slice(0, 16);
}

/** 订单状态中文 */
export function statusLabel(s) {
  return (ORDER_STATUS[s] && ORDER_STATUS[s].label) || s || '-';
}

/** 状态标签 HTML */
export function statusTag(s) {
  const meta = ORDER_STATUS[s] || { label: s || '-', color: '#9CA3AF' };
  return `<span class="tag t-${escAttr(s)}"><i class="tag-dot"></i>${esc(meta.label)}</span>`;
}

/** 券类型中文 */
export function couponTypeLabel(t) { return COUPON_TYPE[t] || t || '-'; }

/* ---------- Toast ---------- */
export function toast(msg, type) {
  type = type || 'info';
  const icons = { success: '✓', error: '✕', warn: '!', info: 'i' };
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = `<span class="ic">${icons[type] || 'i'}</span><span>${esc(msg)}</span>`;
  document.getElementById('toast').appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 240);
  }, type === 'error' ? 3200 : 2200);
}

/* ---------- 加载遮罩（计数以支持并发） ---------- */
export function showLoading(text) {
  state.loadingCount++;
  const box = document.getElementById('loading');
  document.getElementById('loadingText').textContent = text || '加载中…';
  box.classList.remove('hidden');
}
export function hideLoading() {
  state.loadingCount = Math.max(0, state.loadingCount - 1);
  if (state.loadingCount === 0) document.getElementById('loading').classList.add('hidden');
}

/* ---------- 模态框 ---------- */
export function openModal(title, bodyHtml, footHtml) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = bodyHtml;
  document.getElementById('modalFoot').innerHTML = footHtml;
  document.getElementById('modal').classList.remove('hidden');
}
export function closeModal() {
  document.getElementById('modal').classList.add('hidden');
  document.getElementById('modalBody').innerHTML = '';
  document.getElementById('modalFoot').innerHTML = '';
}

/* ---------- 请求包装（UI 层：加载态 / 错误提示） ---------- */

/**
 * 视图与入口统一使用这个 request；底层发请求由 api.js 完成。
 * @param {string} method
 * @param {string} path
 * @param {object} [body]
 * @param {object} [opts] { silent, loadingText }
 */
export async function request(method, path, body, opts) {
  opts = opts || {};
  if (!opts.silent) showLoading(opts.loadingText);
  try {
    return await rawRequest(method, path, body, opts);
  } catch (e) {
    if (e && e.name === 'TypeError') {
      toast('无法连接后端服务，请确认后端已启动（默认 8080 端口）', 'error');
      throw e;
    }
    if (e && e.message === 'BAD_RESPONSE') {
      if (!opts.silent) toast('服务返回异常（HTTP ' + (e.httpStatus || '?') + '）', 'error');
      throw e;
    }
    if (e && e.code === 4010) {
      toast('无权操作其他门店数据：店员账号仅能操作自己绑定的门店', 'error');
      throw e;
    }
    if (e && e.code && e.code !== 1002 && !opts.silent) {
      toast(e.message || ('操作失败（' + e.code + '）'), 'error');
    }
    throw e;
  } finally {
    if (!opts.silent) hideLoading();
  }
}

/**
 * 图片上传到阿里云 OSS：选文件 → POST /api/admin/upload（multipart）→ 回填 URL 与预览。
 */
export function uploadImage(targetId, dir) {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'image/jpeg,image/png,image/webp,image/gif';
  picker.onchange = async () => {
    const f = picker.files && picker.files[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast('图片不能超过 5MB', 'error'); return; }
    showLoading('上传中…');
    try {
      const data = await uploadFile(f, dir);
      const url = data && data.url;
      const input = document.getElementById(targetId);
      if (input) input.value = url || '';
      const pv = document.getElementById(targetId + '_preview');
      if (pv) { pv.src = url || ''; pv.style.display = url ? 'block' : 'none'; }
      toast('图片已上传', 'success');
    } catch (e) {
      if (e && e.code === 1002) { clearSession(); showLogin(e.message); return; }
      toast((e && e.message) || '上传失败，请确认后端已启动', 'error');
    } finally {
      hideLoading();
    }
  };
  picker.click();
}

/* ========================= 3. 登录与会话 ========================= */

export function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }

export function saveSession(token, admin) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(ADMIN_KEY, JSON.stringify(admin));
  state.token = token;
  state.admin = admin;
  setAuthToken(token);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ADMIN_KEY);
  state.token = '';
  state.admin = null;
  state.stores = [];
  setAuthToken('');
  stopAutoRefresh();
}

export function showLogin(errMsg) {
  stopAutoRefresh();
  document.getElementById('app').classList.add('hidden');
  document.getElementById('login').classList.remove('hidden');
  document.getElementById('loginErr').textContent = errMsg || '';
  if (!errMsg) {
    document.getElementById('loginUser').value = '';
    document.getElementById('loginPass').value = '';
  }
  setTimeout(() => document.getElementById('loginUser').focus(), 50);
}

/* ========================= 4. 顶栏与侧边栏 ========================= */

/** 渲染顶栏用户信息与门店切换器 */
export function renderShell() {
  const admin = state.admin || {};
  const isSuper = admin.role === 'SUPER_ADMIN';

  document.getElementById('userAvatar').textContent = (admin.realName || admin.username || '?').slice(0, 1);
  document.getElementById('userName').textContent = admin.realName || admin.username || '-';
  const roleEl = document.getElementById('userRole');
  roleEl.textContent = isSuper ? '超管' : '店员';
  roleEl.className = 'role-tag ' + (isSuper ? 'role-super' : 'role-clerk');

  const cur = state.stores.find(s => String(s.id) === String(state.storeId));
  document.getElementById('userStore').textContent = cur ? cur.name : (isSuper ? '全部门店' : '未绑定门店');

  // 门店切换器：仅超管可见
  const picker = document.getElementById('storePicker');
  const sel = document.getElementById('storeSelect');
  if (isSuper && state.stores.length) {
    picker.classList.remove('hidden');
    sel.innerHTML = state.stores.map(s =>
      `<option value="${escAttr(s.id)}"${String(s.id) === String(state.storeId) ? ' selected' : ''}>${esc(s.name)}</option>`
    ).join('') + `<option value=""${state.storeId ? '' : ' selected'}>全部门店</option>`;
  } else {
    picker.classList.add('hidden');
  }

  // 侧边栏：店员只保留日常操作菜单
  document.getElementById('nav').innerHTML = MENU
    .filter(m => isSuper || !m.superOnly)
    .map(m =>
      `<button class="nav-item${m.key === state.view ? ' active' : ''}" data-act="nav" data-view="${m.key}">
         <span class="nav-icon">${m.icon}</span><span class="nav-label">${m.name}</span>
       </button>`).join('');

  document.getElementById('autoSwitch').checked = state.autoRefresh;
  document.getElementById('autoDot').className = 'dot' + (state.autoRefresh ? ' on' : '');
}

export const $view = () => document.getElementById('view');

/* ========================= 5. 通用空态 / 骨架屏 ========================= */

export function skeletonCards() {
  return `<div class="stat-grid">
    ${[0, 1, 2, 3].map(() => `<div class="stat"><div class="stat-label">&nbsp;</div>
      <div class="stat-value" style="color:#EDEEF0">—</div><div class="stat-foot">&nbsp;</div></div>`).join('')}
  </div>`;
}

export function errorBlock(title, detail) {
  return `<div class="card"><div class="empty">
    <div class="empty-icon">⚠</div>
    <p>${esc(title)}</p>
    <small>${esc(detail || '请检查后端服务是否正常')}</small>
    <div style="margin-top:14px"><button class="btn btn-primary" data-act="refresh">重试</button></div>
  </div></div>`;
}

export function emptyBlock(title, sub) {
  return `<div class="empty"><div class="empty-icon">🗂</div><p>${esc(title)}</p><small>${esc(sub || '')}</small></div>`;
}

/* ========================= 6. 自动刷新 ========================= */

let autoRefreshFn = null;

/** 由 app.js 注册刷新回调；每个周期检查 state.autoRefresh 开关 */
export function startAutoRefresh(fn) {
  if (typeof fn === 'function') autoRefreshFn = fn;
  stopAutoRefresh();
  state.timer = setInterval(async () => {
    if (!state.autoRefresh || !autoRefreshFn) return;
    try {
      await autoRefreshFn();
    } catch (e) { /* 静默刷新，避免打断当前操作 */ }
  }, REFRESH_INTERVAL_MS);
}

export function stopAutoRefresh() {
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
}
