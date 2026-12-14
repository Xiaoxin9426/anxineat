import {
  request, state, $view, skeletonCards, errorBlock, emptyBlock,
  esc, escAttr, fmtMoney, fmtTime, statusTag, toast,
  ORDER_STATUS, ORDER_STATUS_KEYS
} from '../core.js';
import { load as loadOverview } from './overview.js';

/* ========================= 6.2 订单管理 ========================= */

async function loadOrders(opts) {
  opts = opts || {};
  const silent = !!opts.silent;
  const o = state.orders;
  if (!silent) $view().innerHTML = skeletonCards();

  let data;
  try {
    data = await request('GET', '/api/admin/orders', {
      storeId: state.storeId || '',
      status: o.status,
      keyword: o.keyword,
      page: o.page,
      size: o.size
    }, { silent: true });
  } catch (e) {
    if (!silent) $view().innerHTML = errorBlock('订单列表加载失败', e && e.message);
    return;
  }

  data = data || {};
  const list = data.records || [];

  // 新订单高亮：记录已见订单号，仅静默刷新时对比
  let newIds = [];
  if (silent && o.seenIds) {
    newIds = list.map(x => x.orderNo || x.id).filter(id => !o.seenIds.has(id));
  }
  if (!o.seenIds) o.seenIds = new Set();
  list.forEach(x => o.seenIds.add(x.orderNo || x.id));

  o.list = list;
  o.total = Number(data.total || 0);
  o.pages = Number(data.pages || 1);
  o.page = Number(data.current || o.page || 1);
  o.loaded = true;

  if (state.view !== 'orders') return;
  renderOrders(newIds);
  // 有静默刷新产生的新单时，用一条 toast 提示
  if (silent && newIds.length) toast('有 ' + newIds.length + ' 笔新订单', 'warn');
}

function renderOrders(newIds) {
  const o = state.orders;
  const set = new Set(newIds || []);
  const rows = o.list.map(x => {
    const isNew = set.has(x.orderNo || x.id);
    return `<tr class="${isNew ? 'row-new' : ''}">
      <td class="t-nowrap"><strong>${esc(x.orderNo || ('#' + x.id))}</strong></td>
      <td class="t-nowrap">${esc(x.storeName || ('门店 ' + (x.storeId || '-')))}</td>
      <td class="t-center"><span class="type-tag type-${esc(x.orderType)}">${x.orderType === 'DELIVERY' ? '外卖' : '自取'}</span></td>
      <td>${statusTag(x.status)}</td>
      <td class="t-right num strong">${fmtMoney(x.payAmount !== undefined && x.payAmount !== null ? x.payAmount : x.totalAmount)}</td>
      <td class="t-center">${x.pickupCode ? `<span class="code-chip">${esc(x.pickupCode)}</span>` : '<span class="muted">-</span>'}</td>
      <td class="t-nowrap muted">${fmtTime(x.createdAt)}</td>
      <td class="t-right t-nowrap">${orderActions(x)}</td>
    </tr>`;
  }).join('');

  const from = o.total === 0 ? 0 : (o.page - 1) * o.size + 1;
  const to = Math.min(o.page * o.size, o.total);

  $view().innerHTML = `
    <div class="redeem-bar">
      <span class="lead">取餐码核销</span>
      <input id="redeemInput" class="redeem-input" maxlength="3" placeholder="···" inputmode="numeric" autocomplete="off">
      <button class="btn btn-primary" data-act="redeem">核销</button>
      <span class="muted" style="font-size:12px">输入 3 位取餐码直接核销自取订单</span>
    </div>

    <div class="card">
      <div class="card-head">
        <h2>订单列表<span class="sub">共 ${o.total} 条</span></h2>
        <div class="spacer"></div>
        <div class="toolbar">
          <select class="select" data-change="order-status">
            <option value="">全部状态</option>
            ${ORDER_STATUS_KEYS.map(k => `<option value="${k}"${o.status === k ? ' selected' : ''}>${ORDER_STATUS[k].label}</option>`).join('')}
          </select>
          <input class="input" style="width:190px" placeholder="订单号 / 取餐码" value="${esc(o.keyword)}" id="orderKeyword">
          <button class="btn" data-act="order-search">搜索</button>
          <button class="btn btn-ghost" data-act="order-reset">重置</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr>
            <th style="min-width:170px">订单号</th>
            <th style="min-width:150px">门店</th>
            <th class="t-center">类型</th>
            <th style="min-width:90px">状态</th>
            <th class="t-right" style="min-width:96px">实付金额</th>
            <th class="t-center" style="min-width:92px">取餐码</th>
            <th style="min-width:110px">下单时间</th>
            <th class="t-right" style="min-width:180px">操作</th>
          </tr></thead>
          <tbody>
            ${o.list.length ? rows : `<tr><td colspan="8">${emptyBlock('暂无订单', o.keyword || o.status ? '试试调整筛选条件' : '新订单会出现在这里')}</td></tr>`}
          </tbody>
        </table>
      </div>

      ${o.list.length ? `
      <div class="pager">
        <span class="info">第 ${from}-${to} 条 / 共 ${o.total} 条</span>
        <div class="spacer"></div>
        <button class="btn btn-sm" data-act="page" data-page="${o.page - 1}" ${o.page <= 1 ? 'disabled' : ''}>上一页</button>
        <span class="info">${o.page} / ${o.pages}</span>
        <button class="btn btn-sm" data-act="page" data-page="${o.page + 1}" ${o.page >= o.pages ? 'disabled' : ''}>下一页</button>
      </div>` : ''}
    </div>`;
}

/**
 * 按订单当前状态渲染可执行操作（严格遵循契约第六节状态机）。
 * PAID → 接单；MAKING → 出餐；READY → 自取核销 / 外卖开始配送；DELIVERING → 确认送达
 * PAID / MAKING / READY / DELIVERING → 退款
 */
function orderActions(o) {
  const id = o.id;
  const isDelivery = o.orderType === 'DELIVERY';
  const btns = [];
  const push = (act, text, cls) => btns.push(`<button class="btn btn-sm ${cls || ''}" data-act="${act}" data-id="${id}">${text}</button>`);

  switch (o.status) {
    case 'PAID':
      push('order-accept', '接单', 'btn-primary');
      push('order-refund', '退款', 'btn-danger');
      break;
    case 'MAKING':
      push('order-ready', '出餐', 'btn-primary');
      push('order-refund', '退款', 'btn-danger');
      break;
    case 'READY':
      // 自取：核销取餐码；外卖：开始配送
      if (isDelivery) push('order-delivering', '开始配送', 'btn-primary');
      else push('order-complete', '核销', 'btn-primary');
      push('order-refund', '退款', 'btn-danger');
      break;
    case 'DELIVERING':
      push('order-complete', '确认送达', 'btn-primary');
      push('order-refund', '退款', 'btn-danger');
      break;
    default:
      return '<span class="muted">—</span>';
  }
  return `<span style="display:inline-flex;gap:6px;justify-content:flex-end">${btns.join('')}</span>`;
}

/** 订单状态流转的统一执行器 */
async function doOrderAction(id, act) {
  const map = {
    'order-accept':     { path: `/api/admin/order/${id}/accept`,     ok: '已接单，进入制作中' },
    'order-ready':      { path: `/api/admin/order/${id}/ready`,      ok: '已出餐，等待取餐/配送' },
    'order-delivering': { path: `/api/admin/order/${id}/delivering`, ok: '已开始配送' },
    'order-complete':   { path: `/api/admin/order/${id}/complete`,   ok: '订单已完成' }
  };
  const conf = map[act];
  if (!conf) return;
  await request('POST', conf.path, {}, { loadingText: '处理中…' });
  toast(conf.ok, 'success');
  await loadOrders();
  if (state.view === 'overview') await loadOverview();
}

/** 退款：需要填写原因 */
async function doRefund(id) {
  const reason = prompt('请输入退款原因（提交后不可撤销）：');
  if (reason === null) return;
  const r = String(reason).trim();
  if (!r) { toast('退款原因不能为空', 'error'); return; }
  await request('POST', `/api/admin/order/${id}/refund`, { reason: r }, { loadingText: '退款中…' });
  toast('退款成功，库存与优惠券已回补', 'success');
  await loadOrders();
}

/** 取餐码核销 */
async function doRedeem() {
  const input = document.getElementById('redeemInput');
  const code = (input.value || '').trim();
  if (!code) { toast('请输入 3 位取餐码', 'error'); input.focus(); return; }
  if (!/^\d{3}$/.test(code)) { toast('取餐码应为 3 位数字', 'error'); input.select(); return; }
  try {
    const data = await request('POST', '/api/admin/order/redeem', { pickupCode: code }, { loadingText: '核销中…' });
    const no = (data && (data.orderNo || data.order_no)) || '';
    toast('核销成功' + (no ? '，订单号 ' + no : ''), 'success');
    input.value = '';
    await loadOrders();
  } finally {
    input.focus();
  }
}

export const title = '订单管理';
export { loadOrders as load };

export const actions = {
  'order-search': async () => {
    state.orders.keyword = (document.getElementById('orderKeyword').value || '').trim();
    state.orders.page = 1;
    state.orders.seenIds = null;
    await loadOrders();
  },
  'order-reset': async () => {
    state.orders.keyword = '';
    state.orders.status = '';
    state.orders.page = 1;
    state.orders.seenIds = null;
    await loadOrders();
  },
  'page': async (el) => {
    state.orders.page = Number(el.dataset.page);
    await loadOrders();
  },
  'order-accept': async (el, id) => doOrderAction(Number(id), 'order-accept'),
  'order-ready': async (el, id) => doOrderAction(Number(id), 'order-ready'),
  'order-delivering': async (el, id) => doOrderAction(Number(id), 'order-delivering'),
  'order-complete': async (el, id) => doOrderAction(Number(id), 'order-complete'),
  'order-refund': async (el, id) => doRefund(Number(id)),
  'redeem': async () => doRedeem()
};

export const changes = {
  'order-status': async (el) => {
    state.orders.status = el.value;
    state.orders.page = 1;
    state.orders.seenIds = null;
    await loadOrders();
  }
};
