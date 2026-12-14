import {
  request, state, $view, skeletonCards, errorBlock, emptyBlock, openModal, closeModal,
  renderShell, esc, escAttr, yuanInputValue, yuanToFen, toast
} from '../core.js';

/* ========================= 6.4 门店配置 ========================= */

async function loadStores() {
  $view().innerHTML = skeletonCards();
  let list;
  try {
    list = await request('GET', '/api/admin/stores', null, { silent: true }) || [];
  } catch (e) {
    $view().innerHTML = errorBlock('门店列表加载失败', e && e.message);
    return;
  }
  if (state.view !== 'stores') return;
  renderStores(Array.isArray(list) ? list : []);
}

/**
 * 门店配置行。金额字段单位均为「分」，
 * 界面按「元」输入，提交前统一用 yuanToFen() 转换。
 */
function renderStores(list) {
  const rows = list.map(s => `
    <tr>
      <td>
        <div class="strong">${esc(s.name)}</div>
        <div class="muted" style="font-size:12px;margin-top:2px">${esc(s.address || '')}${s.phone ? ' · ' + esc(s.phone) : ''}</div>
      </td>
      <td class="t-center">
        <select class="select input-sm" data-store="${s.id}" data-field="businessStatus">
          <option value="1"${Number(s.businessStatus) === 1 ? ' selected' : ''}>营业中</option>
          <option value="0"${Number(s.businessStatus) === 0 ? ' selected' : ''}>休息中</option>
        </select>
      </td>
      <td class="t-center">
        <label class="switch"><input type="checkbox" data-store="${s.id}" data-field="supportPickup" ${Number(s.supportPickup) === 1 ? 'checked' : ''}><span></span></label>
      </td>
      <td class="t-center">
        <label class="switch"><input type="checkbox" data-store="${s.id}" data-field="supportDelivery" ${Number(s.supportDelivery) === 1 ? 'checked' : ''}><span></span></label>
      </td>
      <td><input class="input input-sm input-money" type="number" step="0.01" min="0" style="width:88px"
                 value="${yuanInputValue(s.deliveryFee)}" data-store="${s.id}" data-field="deliveryFee"></td>
      <td><input class="input input-sm input-money" type="number" step="0.01" min="0" style="width:88px"
                 value="${yuanInputValue(s.minDeliveryAmount)}" data-store="${s.id}" data-field="minDeliveryAmount"></td>
      <td><input class="input input-sm input-money" type="number" step="0.01" min="0" style="width:88px"
                 value="${yuanInputValue(s.freeDeliveryThreshold)}" data-store="${s.id}" data-field="freeDeliveryThreshold"></td>
      <td class="t-right t-nowrap">
        <button class="btn btn-sm btn-primary" data-act="store-save" data-id="${s.id}">保存</button>
        <button class="btn btn-sm btn-ghost" data-act="store-tiers" data-id="${s.id}">满减</button>
        <button class="btn btn-sm btn-ghost" data-act="store-slots" data-id="${s.id}">时段</button>
      </td>
    </tr>`).join('');

  $view().innerHTML = `
    <div class="card">
      <div class="card-head">
        <h2>门店配置<span class="sub">共 ${list.length} 家门店</span></h2>
        <div class="spacer"></div>
        <span class="muted" style="font-size:12px">金额单位：元（提交时自动 ×100 转为分）</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th style="min-width:210px">门店</th>
            <th class="t-center" style="min-width:100px">营业状态</th>
            <th class="t-center" style="min-width:76px">自取</th>
            <th class="t-center" style="min-width:76px">外卖</th>
            <th style="min-width:110px">配送费(元)</th>
            <th style="min-width:110px">起送价(元)</th>
            <th style="min-width:132px">满额免配送费(元)</th>
            <th class="t-right" style="min-width:230px">操作</th>
          </tr></thead>
          <tbody>
            ${list.length ? rows : `<tr><td colspan="8">${emptyBlock('暂无门店', '请检查账号权限')}</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

/** 收集一行门店表单并提交 */
async function saveStore(id) {
  const get = field => document.querySelector(`[data-store="${id}"][data-field="${field}"]`);
  const body = {
    businessStatus: Number(get('businessStatus').value),
    supportPickup: get('supportPickup').checked ? 1 : 0,
    supportDelivery: get('supportDelivery').checked ? 1 : 0,
    deliveryFee: yuanToFen(get('deliveryFee').value),
    minDeliveryAmount: yuanToFen(get('minDeliveryAmount').value),
    freeDeliveryThreshold: yuanToFen(get('freeDeliveryThreshold').value)
  };
  await request('PUT', `/api/admin/store/${id}`, body, { loadingText: '保存中…' });
  toast('门店配置已保存', 'success');
  // 刷新顶栏门店信息与缓存
  const list = await request('GET', '/api/admin/stores', null, { silent: true });
  if (Array.isArray(list)) state.stores = list;
  renderShell();
  await loadStores();
}

/** 门店阶梯满减弹窗 */
async function openStoreTiersModal(storeId) {
  let tiers = [];
  try {
    tiers = await request('GET', `/api/admin/store/${storeId}/tiers`, null, { silent: true }) || [];
  } catch (e) {
    toast('加载满减档失败', 'error');
    return;
  }
  const rows = (Array.isArray(tiers) ? tiers : []).map(t => tierRowHtml(t)).join('');
  openModal('门店阶梯满减', `
    <div class="muted" style="font-size:12px;margin-bottom:10px">
      订单满额自动减免，无需领券；多档命中取最高档，不累加。基数 = 商品 + 小料小计（不含配送费）。
    </div>
    <div id="tier_rows">${rows || tierRowHtml({})}</div>
    <button class="btn btn-sm" data-act="tier-add" style="margin-top:10px">+ 添加档位</button>
  `, `
    <button class="btn" data-act="close-modal">取消</button>
    <button class="btn btn-primary" data-act="tier-save" data-id="${storeId}">保存</button>`);
}

function tierRowHtml(t) {
  t = t || {};
  return `
    <div class="pd-row tier-row" ${t.id ? `data-tier-id="${t.id}"` : ''}>
      <span class="muted" style="font-size:12px;width:34px">满</span>
      <input class="input input-sm input-money" data-f="threshold" type="number" step="0.01" min="0" value="${yuanInputValue(t.threshold)}" style="width:96px">
      <span class="muted" style="font-size:12px">减</span>
      <input class="input input-sm input-money" data-f="discount" type="number" step="0.01" min="0" value="${yuanInputValue(t.discount)}" style="width:96px">
      <select class="select input-sm" data-f="channel" style="width:96px">
        <option value="ALL"${t.channel !== 'PICKUP' && t.channel !== 'DELIVERY' ? ' selected' : ''}>全部</option>
        <option value="PICKUP"${t.channel === 'PICKUP' ? ' selected' : ''}>自取</option>
        <option value="DELIVERY"${t.channel === 'DELIVERY' ? ' selected' : ''}>外卖</option>
      </select>
      <label class="switch"><input type="checkbox" data-f="enabled" ${Number(t.enabled) !== 0 ? 'checked' : ''}><span></span></label>
      <button class="btn btn-sm btn-danger" data-act="tier-del">×</button>
    </div>`;
}

async function saveStoreTiers(storeId) {
  const rows = Array.from(document.querySelectorAll('#tier_rows .tier-row'));
  const tiers = rows.map(r => ({
    id: r.dataset.tierId ? Number(r.dataset.tierId) : undefined,
    threshold: yuanToFen(r.querySelector('[data-f="threshold"]').value),
    discount: yuanToFen(r.querySelector('[data-f="discount"]').value),
    channel: r.querySelector('[data-f="channel"]').value,
    enabled: r.querySelector('[data-f="enabled"]').checked ? 1 : 0
  })).filter(t => t.threshold > 0 && t.discount > 0);
  for (const t of tiers) {
    if (t.discount >= t.threshold) return toast('立减金额必须小于门槛金额', 'error');
  }
  await request('POST', `/api/admin/store/${storeId}/tiers`, tiers, { loadingText: '保存中…' });
  closeModal();
  toast('满减档已保存', 'success');
}

/** 门店预约时段容量 + 占用看板 */
async function openStoreSlotsModal(storeId) {
  const today = new Date();
  const fmt = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const date = fmt(today);
  let cap = null;
  try {
    cap = await request('GET', `/api/admin/store/${storeId}/slotCapacity`, null, { silent: true });
  } catch (e) {}
  const c = cap || { slotMinutes: 30, slotLimit: 40, enabled: 1 };

  openModal('预约时段容量', `
    <h4 class="pd-sec">容量配置</h4>
    <div class="form-grid">
      <div class="form-item">
        <label>时段粒度</label>
        <select class="select" id="slot_minutes">
          <option value="15"${Number(c.slotMinutes) === 15 ? ' selected' : ''}>15 分钟</option>
          <option value="30"${Number(c.slotMinutes) === 30 ? ' selected' : ''}>30 分钟</option>
          <option value="60"${Number(c.slotMinutes) === 60 ? ' selected' : ''}>60 分钟</option>
        </select>
      </div>
      <div class="form-item">
        <label>每时段杯数上限（-1 不限）</label>
        <input class="input" id="slot_limit" type="number" value="${c.slotLimit == null ? 40 : c.slotLimit}">
      </div>
      <div class="form-item">
        <label>启用容量控制</label>
        <select class="select" id="slot_enabled">
          <option value="1"${Number(c.enabled) !== 0 ? ' selected' : ''}>开启</option>
          <option value="0"${Number(c.enabled) === 0 ? ' selected' : ''}>关闭</option>
        </select>
      </div>
    </div>
    <h4 class="pd-sec">占用看板</h4>
    <div class="form-item" style="max-width:220px;margin-bottom:10px">
      <input class="input" type="date" id="slot_board_date" value="${date}" data-change="slot-board" data-id="${storeId}">
    </div>
    <div id="slot_board"><div class="muted" style="font-size:12px">加载中…</div></div>
  `, `
    <button class="btn" data-act="close-modal">取消</button>
    <button class="btn btn-primary" data-act="slot-save" data-id="${storeId}">保存配置</button>`);

  await loadSlotBoard(storeId, date);
}

async function loadSlotBoard(storeId, date) {
  const box = document.getElementById('slot_board');
  if (!box) return;
  let data;
  try {
    data = await request('GET', `/api/admin/store/${storeId}/slotLoad?date=${date}`, null, { silent: true });
  } catch (e) {
    box.innerHTML = errorBlock('看板加载失败', e && e.message);
    return;
  }
  const render = (label, rows) => {
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) return `<div class="muted" style="font-size:12px">${label}：暂无时段</div>`;
    const chips = list.map(r => {
      const lim = r.limit;
      const pct = lim > 0 ? Math.min(100, Math.round((r.occupied / lim) * 100)) : 0;
      const full = r.full;
      return `<div class="muted" style="font-size:12px;margin:4px 0">
        <span style="display:inline-block;width:56px">${esc(r.slotStart)}</span>
        <span style="display:inline-block;width:190px;height:8px;background:#EEE;border-radius:4px;vertical-align:middle;margin:0 8px">
          <span style="display:block;width:${pct}%;height:8px;border-radius:4px;background:${full ? '#E4002B' : '#52C41A'}"></span>
        </span>
        ${r.occupied}/${lim == null ? '∞' : lim}${full ? ' <b style="color:#E4002B">已满</b>' : ''}
      </div>`;
    }).join('');
    return `<div style="margin-bottom:10px"><div class="strong" style="font-size:13px;margin-bottom:4px">${label}</div>${chips}</div>`;
  };
  box.innerHTML = render('自取', data && data.PICKUP) + render('外卖', data && data.DELIVERY);
}

async function saveSlotCapacity(storeId) {
  const body = {
    slotMinutes: Number(document.getElementById('slot_minutes').value),
    slotLimit: Number(document.getElementById('slot_limit').value),
    enabled: Number(document.getElementById('slot_enabled').value)
  };
  await request('PUT', `/api/admin/store/${storeId}/slotCapacity`, body, { loadingText: '保存中…' });
  toast('时段容量已保存', 'success');
  closeModal();
}

export const title = '门店配置';
export { loadStores as load };

export const actions = {
  'store-save': async (el, id) => saveStore(Number(id)),
  'store-tiers': async (el, id) => openStoreTiersModal(Number(id)),
  'store-slots': async (el, id) => openStoreSlotsModal(Number(id)),
  'tier-add': async () => {
    const box = document.getElementById('tier_rows');
    if (box) box.insertAdjacentHTML('beforeend', tierRowHtml({}));
  },
  'tier-del': async (el) => {
    const row = el.closest('.tier-row');
    if (row) row.remove();
  },
  'tier-save': async (el) => saveStoreTiers(Number(el.dataset.id)),
  'slot-save': async (el) => saveSlotCapacity(Number(el.dataset.id))
};

export const changes = {
  'slot-board': async (el) => loadSlotBoard(Number(el.dataset.id), el.value)
};
