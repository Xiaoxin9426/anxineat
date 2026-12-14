/**
 * 商家后台入口
 * ---------------------------------------------------------------------------
 * 负责：登录、会话恢复、视图切换、全局事件委托（click / change / keydown）、自动刷新。
 * 各业务视图在 views/*.js，公共能力在 core.js，请求层在 api.js。
 */
import {
  state, renderShell, showLogin, saveSession, clearSession, getToken,
  startAutoRefresh, closeModal, toast, uploadImage, showLoading, hideLoading,
  request, ADMIN_KEY
} from './core.js';
import { setAuthToken, setUnauthorizedHandler } from './api.js';
import { VIEWS } from './views/index.js';

/* ========================= 登录与会话 ========================= */

// 任何请求返回 1002（登录失效）时统一清会话并回登录页
setUnauthorizedHandler((msg) => {
  clearSession();
  showLogin(msg || '登录已失效，请重新登录');
});

async function doLogin(username, password) {
  if (!username || !password) {
    document.getElementById('loginErr').textContent = '请输入账号和密码';
    return;
  }
  const errBox = document.getElementById('loginErr');
  errBox.textContent = '';
  showLoading('登录中…');
  try {
    const data = await request('POST', '/api/admin/login', { username, password }, { silent: true });
    if (!data || !data.token) throw new Error('登录响应缺少 token');
    saveSession(data.token, data.admin || {});
    await enterApp();
  } catch (e) {
    errBox.textContent = (e && e.message) || '登录失败，请检查账号密码';
  } finally {
    hideLoading();
  }
}

/** 登录成功后的初始化：拉取门店 → 确定当前门店 → 渲染界面 */
async function enterApp() {
  const admin = state.admin || {};
  let stores = [];
  try {
    stores = await request('GET', '/api/admin/stores', null, { silent: true }) || [];
  } catch (e) {
    // 门店列表获取失败不阻断进入，但后续功能会受限
    stores = [];
  }
  state.stores = Array.isArray(stores) ? stores : [];

  if (admin.role === 'CLERK') {
    // 店员锁定绑定门店，不提供切换器（后端亦会强制覆盖 storeId）
    state.storeId = admin.storeId || (state.stores[0] && state.stores[0].id) || null;
  } else {
    state.storeId = (state.stores[0] && state.stores[0].id) || null;
  }

  document.getElementById('login').classList.add('hidden');
  renderShell();
  // 首屏数据就绪后再显示主界面，避免用户在概览未加载完时切页造成渲染先后错乱
  await switchView('overview');
  // 首屏请求若返回 1002，这里已被 handleUnauthorized 清会话并切回登录页，不再显示主界面
  if (!state.token) return;
  document.getElementById('app').classList.remove('hidden');
  startAutoRefresh(async () => {
    if (state.view === 'orders') await VIEWS.orders.load({ silent: true });
    else if (state.view === 'overview') await VIEWS.overview.load({ silent: true });
  });
}

/* ========================= 视图切换 ========================= */

async function switchView(key) {
  const view = VIEWS[key];
  if (!view) return;
  state.view = key;
  // 切走订单页时清掉高亮记录，避免下次进入误判为新订单
  if (key !== 'orders') state.orders.seenIds = null;
  document.getElementById('pageTitle').textContent = view.title;
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.view === key);
  });
  await view.load();
}

/* ========================= 事件委托 ========================= */

const ACTION_HANDLERS = Object.assign(
  {
    'nav': async (el) => switchView(el.dataset.view),
    'refresh': async () => switchView(state.view),
    'logout': async () => {
      if (confirm('确定要退出登录吗？')) { clearSession(); showLogin(''); }
    },
    'close-modal': async () => closeModal(),
    'upload-image': async (el) => uploadImage(el.dataset.target, el.dataset.dir)
  },
  ...Object.values(VIEWS).map(v => v.actions || {})
);

const CHANGE_HANDLERS = Object.assign(
  {
    'store': async (el) => {
      state.storeId = el.value || null;
      renderShell();
      await switchView(state.view);
    },
    'auto': async (el) => {
      state.autoRefresh = el.checked;
      document.getElementById('autoDot').className = 'dot' + (state.autoRefresh ? ' on' : '');
      toast(state.autoRefresh ? '已开启自动刷新（每 10 秒）' : '已关闭自动刷新', 'success');
    }
  },
  ...Object.values(VIEWS).map(v => v.changes || {})
);

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const handler = ACTION_HANDLERS[el.dataset.act];
  if (!handler) return;
  try {
    await handler(el, el.dataset.id);
  } catch (err) {
    // request() 已负责业务错误提示，这里只兜住未处理的异常，避免控制台出现未捕获拒绝
    console.warn('[admin] 操作未完成:', (err && err.message) || err);
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const handler = CHANGE_HANDLERS[el.dataset.change];
  if (!handler) return;
  try {
    await handler(el, el.dataset.id);
  } catch (err) {
    console.warn('[admin] 处理失败:', (err && err.message) || err);
  }
});

/* ---------- 键盘 ---------- */

/** 触发页面上已有的按钮动作，复用视图里的处理逻辑 */
function clickAct(name) {
  const btn = document.querySelector(`[data-act="${name}"]`);
  if (btn) btn.click();
}

document.addEventListener('keydown', (e) => {
  // 核销框回车即核销
  if (e.key === 'Enter' && e.target.id === 'redeemInput') { e.preventDefault(); clickAct('redeem'); return; }
  // 搜索框回车触发搜索
  if (e.key === 'Enter' && e.target.id === 'orderKeyword') { e.preventDefault(); clickAct('order-search'); return; }
  if (e.key === 'Enter' && e.target.id === 'productKeyword') { e.preventDefault(); clickAct('product-search'); return; }
  // ESC 关闭弹窗
  if (e.key === 'Escape') closeModal();
});

/* ---------- 登录表单 ---------- */
document.getElementById('loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  doLogin(document.getElementById('loginUser').value.trim(), document.getElementById('loginPass').value);
});

/* ---------- 启动 ---------- */
(function bootstrap() {
  const token = getToken();
  if (!token) { showLogin(''); return; }
  try {
    state.token = token;
    state.admin = JSON.parse(localStorage.getItem(ADMIN_KEY) || 'null');
    if (!state.admin) { showLogin(''); return; }
    setAuthToken(token);
  } catch (e) {
    showLogin('本地登录信息已损坏，请重新登录');
    return;
  }
  // 先渲染主界面，再由 enterApp 校验 token；失效时 request 会统一回到登录页
  enterApp().catch(() => showLogin('登录已失效，请重新登录'));
})();
