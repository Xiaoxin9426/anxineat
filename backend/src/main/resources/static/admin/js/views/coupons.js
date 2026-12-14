import {
  request, state, $view, skeletonCards, errorBlock, emptyBlock, openModal, closeModal,
  esc, escAttr, fmtMoney, fmtTime, yuanInputValue, yuanToFen,
  serverToLocal, localToServer, couponTypeLabel, toast,
  COUPON_TYPE, SCOPE_TYPE, CHANNELS
} from '../core.js';

/* ========================= 6.5 优惠券管理 ========================= */

async function loadCoupons() {
  $view().innerHTML = skeletonCards();
  let list;
  try {
    list = await request('GET', '/api/admin/coupons', null, { silent: true }) || [];
  } catch (e) {
    $view().innerHTML = errorBlock('优惠券列表加载失败', e && e.message);
    return;
  }
  state.coupons = Array.isArray(list) ? list : [];
  if (state.view !== 'coupons') return;
  renderCoupons();
}

function renderCoupons() {
  const list = state.coupons;

  const rows = list.map(c => {
    // 面额 / 折扣展示
    let valueText;
    if (c.type === 'DISCOUNT') {
      valueText = `<strong>${(Number(c.discount || 0) / 1000).toFixed(1)} 折</strong>` +
        (Number(c.maxDiscount) > 0 ? `<span class="muted" style="font-size:12px"> 上限 ${fmtMoney(c.maxDiscount)}</span>` : '');
    } else {
      valueText = `<strong>${fmtMoney(c.amount)}</strong>`;
    }
    const scope = SCOPE_TYPE[c.scopeType] || c.scopeType || '-';
    const chs = String(c.channels || '').split(',').filter(Boolean)
      .map(x => `<span class="type-tag type-${esc(x.trim())}">${esc(CHANNELS[x.trim()] || x.trim())}</span>`).join(' ');
    const valid = c.validType === 'RANGE'
      ? `${fmtTime(c.startTime)} ~ ${fmtTime(c.endTime)}`
      : `领取后 ${c.validDays ?? '-'} 天有效`;

    return `<tr>
      <td><div class="strong">${esc(c.name)}</div>
          <div class="muted" style="font-size:12px">ID ${c.id} · 已发 ${c.issued ?? 0}${Number(c.total) > 0 ? '/' + c.total : ''}</div></td>
      <td class="t-nowrap">${esc(couponTypeLabel(c.type))}</td>
      <td class="t-nowrap">${valueText}</td>
      <td class="t-right num">${Number(c.minAmount) > 0 ? fmtMoney(c.minAmount) : '<span class="muted">无门槛</span>'}</td>
      <td class="t-nowrap">${esc(scope)}</td>
      <td class="t-nowrap">${chs || '<span class="muted">-</span>'}</td>
      <td class="t-nowrap" style="font-size:12px">${esc(valid)}</td>
      <td class="t-center num">${c.limitPerUser ?? '-'}</td>
      <td class="t-center num">${Number(c.pointCost) > 0 ? c.pointCost : '<span class="muted">不可兑换</span>'}</td>
      <td class="t-center">
        <span class="tag ${Number(c.status) === 1 ? 't-COMPLETED' : 't-CANCELLED'}">
          <i class="tag-dot"></i>${Number(c.status) === 1 ? '启用' : '停用'}
        </span>
      </td>
      <td class="t-right t-nowrap">
        <button class="btn btn-sm" data-act="coupon-edit" data-id="${c.id}">编辑</button>
        <button class="btn btn-sm ${Number(c.status) === 1 ? 'btn-danger' : 'btn-primary'}" data-act="coupon-toggle" data-id="${c.id}" data-val="${Number(c.status) === 1 ? 0 : 1}">
          ${Number(c.status) === 1 ? '停用' : '启用'}
        </button>
      </td>
    </tr>`;
  }).join('');

  $view().innerHTML = `
    <div class="card">
      <div class="card-head">
        <h2>优惠券模板<span class="sub">共 ${list.length} 张</span></h2>
        <div class="spacer"></div>
        <button class="btn btn-primary" data-act="coupon-new">+ 新建券模板</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th style="min-width:190px">券名称</th>
            <th style="min-width:90px">类型</th>
            <th style="min-width:120px">面额 / 折扣</th>
            <th class="t-right" style="min-width:96px">使用门槛</th>
            <th style="min-width:96px">适用范围</th>
            <th style="min-width:120px">适用渠道</th>
            <th style="min-width:150px">有效期</th>
            <th class="t-center" style="min-width:86px">每人限领</th>
            <th class="t-center" style="min-width:96px">积分兑换</th>
            <th class="t-center" style="min-width:76px">状态</th>
            <th class="t-right" style="min-width:140px">操作</th>
          </tr></thead>
          <tbody>
            ${list.length ? rows : `<tr><td colspan="11">${emptyBlock('还没有券模板', '点击右上角新建一张')}</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

/**
 * 券模板表单（新建 / 编辑共用）。
 * 折扣用「折」输入：9 折 → 万分比 9000；金额用「元」输入，提交前转分。
 */
async function openCouponModal(coupon) {
  const isEdit = !!coupon;
  const c = coupon || {
    name: '', type: 'NO_THRESHOLD', amount: 0, minAmount: 0, discount: 10000, maxDiscount: 0,
    scopeType: 'ALL', channels: 'PICKUP,DELIVERY', validType: 'DAYS', validDays: 7,
    startTime: '', endTime: '', total: -1, limitPerUser: 1, pointCost: 0, stackable: 0, status: 1
  };

  // 适用范围多选所需数据（分类 / 商品）；加载失败时列表为空，不阻塞其他字段编辑
  let cats = [], prods = [];
  try {
    cats = await request('GET', '/api/admin/categories', null, { silent: true }) || [];
    prods = await request('GET', '/api/admin/products', null, { silent: true }) || [];
  } catch (e) { /* 忽略 */ }
  const selectedIds = new Set(String(c.scopeIds || '').split(',').map(s => s.trim()).filter(Boolean));
  const catOptions = (Array.isArray(cats) ? cats : []).map(cat =>
    `<label class="scope-opt"><input type="checkbox" value="${cat.id}"${selectedIds.has(String(cat.id)) ? ' checked' : ''}>${esc(cat.name)}</label>`
  ).join('');
  const prodOptions = (Array.isArray(prods) ? prods : []).map(p =>
    `<label class="scope-opt" data-name="${esc((p.name || '').toLowerCase())}"><input type="checkbox" value="${p.id}"${selectedIds.has(String(p.id)) ? ' checked' : ''}>${esc(p.name)}</label>`
  ).join('');

  const chs = String(c.channels || '').split(',').map(x => x.trim());

  const body = `
    <div class="form-grid">
      <div class="form-item full">
        <label>券名称</label>
        <input class="input" id="cp_name" value="${esc(c.name)}" placeholder="如：满 15 减 3">
      </div>

      <div class="form-item">
        <label>券类型</label>
        <select class="select" id="cp_type" data-change="coupon-type">
          ${Object.keys(COUPON_TYPE).map(k => `<option value="${k}"${c.type === k ? ' selected' : ''}>${COUPON_TYPE[k]}</option>`).join('')}
        </select>
      </div>

      <div class="form-item">
        <label>状态</label>
        <select class="select" id="cp_status">
          <option value="1"${Number(c.status) === 1 ? ' selected' : ''}>启用</option>
          <option value="0"${Number(c.status) === 0 ? ' selected' : ''}>停用</option>
        </select>
      </div>

      <div class="form-item" id="cp_amount_wrap">
        <label>优惠金额（元）</label>
        <input class="input input-money" type="number" step="0.01" min="0" id="cp_amount" value="${yuanInputValue(c.amount)}">
        <span class="hint">无门槛券 / 满减券的立减金额</span>
      </div>

      <div class="form-item" id="cp_min_wrap">
        <label>使用门槛（元）</label>
        <input class="input input-money" type="number" step="0.01" min="0" id="cp_minAmount" value="${yuanInputValue(c.minAmount)}">
        <span class="hint">0 表示无门槛</span>
      </div>

      <div class="form-item" id="cp_discount_wrap">
        <label>折扣（折）</label>
        <input class="input input-money" type="number" step="0.1" min="0.1" max="9.9" id="cp_discount" value="${(Number(c.discount || 10000) / 1000).toFixed(1)}">
        <span class="hint">9 折填 9，8.5 折填 8.5（存为万分比）</span>
      </div>

      <div class="form-item" id="cp_max_wrap">
        <label>最高抵扣（元）</label>
        <input class="input input-money" type="number" step="0.01" min="0" id="cp_maxDiscount" value="${yuanInputValue(c.maxDiscount)}">
        <span class="hint">0 表示不限</span>
      </div>

      <div class="form-item">
        <label>适用范围</label>
        <select class="select" id="cp_scopeType" data-change="coupon-scope">
          ${Object.keys(SCOPE_TYPE).map(k => `<option value="${k}"${c.scopeType === k ? ' selected' : ''}>${SCOPE_TYPE[k]}</option>`).join('')}
        </select>
      </div>

      <div class="form-item full" id="cp_scope_cat" style="display:none">
        <label>选择分类（可多选）</label>
        <div class="scope-list" id="cp_scope_cat_list">${catOptions || '<span class="muted">暂无可选分类</span>'}</div>
      </div>

      <div class="form-item full" id="cp_scope_prod" style="display:none">
        <label>选择商品（可多选）</label>
        <input class="input" id="cp_scope_prod_search" placeholder="输入商品名筛选" style="margin-bottom:8px">
        <div class="scope-list" id="cp_scope_prod_list">${prodOptions || '<span class="muted">暂无可选商品</span>'}</div>
      </div>

      <div class="form-item full">
        <label>适用渠道</label>
        <div class="check-row">
          <label><input type="checkbox" id="cp_ch_pickup" ${chs.includes('PICKUP') ? 'checked' : ''}> 自取</label>
          <label><input type="checkbox" id="cp_ch_delivery" ${chs.includes('DELIVERY') ? 'checked' : ''}> 外卖</label>
        </div>
      </div>

      <div class="form-item">
        <label>有效期方式</label>
        <select class="select" id="cp_validType" data-change="coupon-valid">
          <option value="DAYS"${c.validType === 'DAYS' ? ' selected' : ''}>领取后 N 天有效</option>
          <option value="RANGE"${c.validType === 'RANGE' ? ' selected' : ''}>固定起止时间</option>
        </select>
      </div>

      <div class="form-item" id="cp_days_wrap">
        <label>有效天数</label>
        <input class="input input-money" type="number" step="1" min="1" id="cp_validDays" value="${c.validDays ?? 7}">
      </div>

      <div class="form-item" id="cp_start_wrap">
        <label>开始时间</label>
        <input class="input" type="datetime-local" id="cp_startTime" value="${serverToLocal(c.startTime)}">
      </div>

      <div class="form-item" id="cp_end_wrap">
        <label>结束时间</label>
        <input class="input" type="datetime-local" id="cp_endTime" value="${serverToLocal(c.endTime)}">
      </div>

      <div class="form-item">
        <label>发放总量</label>
        <input class="input input-money" type="number" step="1" id="cp_total" value="${c.total ?? -1}">
        <span class="hint">-1 表示不限量</span>
      </div>

      <div class="form-item">
        <label>每人限领</label>
        <input class="input input-money" type="number" step="1" min="1" id="cp_limitPerUser" value="${c.limitPerUser ?? 1}">
      </div>

      <div class="form-item">
        <label>积分兑换价</label>
        <input class="input input-money" type="number" step="1" min="0" id="cp_pointCost" value="${c.pointCost ?? 0}">
        <span class="hint">0 表示不可用积分兑换</span>
      </div>

      <div class="form-item">
        <label>叠加规则</label>
        <div class="check-row" style="padding-top:6px">
          <label><input type="checkbox" id="cp_stackable" ${Number(c.stackable) === 1 ? 'checked' : ''}> 可与会员等级折扣叠加</label>
        </div>
      </div>
    </div>`;

  const foot = `
    <button class="btn" data-act="close-modal">取消</button>
    <button class="btn btn-primary" data-act="coupon-save" data-id="${isEdit ? c.id : ''}">保存</button>`;

  openModal(isEdit ? '编辑券模板' : '新建券模板', body, foot);
  syncCouponForm();
  syncCouponScope();
  // 商品多选支持按名称即时筛选
  const searchEl = document.getElementById('cp_scope_prod_search');
  if (searchEl) {
    searchEl.addEventListener('input', () => {
      const kw = searchEl.value.trim().toLowerCase();
      document.querySelectorAll('#cp_scope_prod_list .scope-opt').forEach(el => {
        el.style.display = (!kw || (el.dataset.name || '').indexOf(kw) >= 0) ? '' : 'none';
      });
    });
  }
}

/** 依据「适用范围」切换分类 / 商品多选列表 */
function syncCouponScope() {
  const sel = document.getElementById('cp_scopeType');
  if (!sel) return;
  const t = sel.value;
  const cat = document.getElementById('cp_scope_cat');
  const prod = document.getElementById('cp_scope_prod');
  if (cat) cat.style.display = t === 'CATEGORY' ? '' : 'none';
  if (prod) prod.style.display = t === 'PRODUCT' ? '' : 'none';
}

/** 收集当前适用范围选中的 id（逗号分隔） */
function collectScopeIds(scopeType) {
  if (scopeType !== 'CATEGORY' && scopeType !== 'PRODUCT') return '';
  const box = scopeType === 'CATEGORY' ? '#cp_scope_cat_list' : '#cp_scope_prod_list';
  return Array.from(document.querySelectorAll(box + ' input[type=checkbox]:checked'))
    .map(el => el.value)
    .join(',');
}

/** 依据券类型 / 有效期方式切换表单可见项 */
function syncCouponForm() {
  const type = document.getElementById('cp_type').value;
  const validType = document.getElementById('cp_validType').value;
  const isDiscount = type === 'DISCOUNT';
  document.getElementById('cp_amount_wrap').classList.toggle('hidden', isDiscount);
  document.getElementById('cp_discount_wrap').classList.toggle('hidden', !isDiscount);
  document.getElementById('cp_max_wrap').classList.toggle('hidden', !isDiscount);
  document.getElementById('cp_days_wrap').classList.toggle('hidden', validType !== 'DAYS');
  document.getElementById('cp_start_wrap').classList.toggle('hidden', validType !== 'RANGE');
  document.getElementById('cp_end_wrap').classList.toggle('hidden', validType !== 'RANGE');
}

/** 提交券模板 */
async function saveCoupon(id) {
  const val = k => document.getElementById(k).value;
  const chk = k => document.getElementById(k).checked;

  const name = val('cp_name').trim();
  if (!name) { toast('请填写券名称', 'error'); return; }

  const channels = [];
  if (chk('cp_ch_pickup')) channels.push('PICKUP');
  if (chk('cp_ch_delivery')) channels.push('DELIVERY');
  if (!channels.length) { toast('至少选择一个适用渠道', 'error'); return; }

  const type = val('cp_type');
  const scopeType = val('cp_scopeType');
  const scopeIds = collectScopeIds(scopeType);
  if (scopeType !== 'ALL' && !scopeIds) {
    toast('请至少选择一个' + (scopeType === 'CATEGORY' ? '分类' : '商品'), 'error');
    return;
  }
  const body = {
    name,
    type,
    amount: type === 'DISCOUNT' ? 0 : yuanToFen(val('cp_amount')),
    minAmount: yuanToFen(val('cp_minAmount')),
    discount: Math.round(Number(val('cp_discount')) * 1000),   // 折 → 万分比
    maxDiscount: yuanToFen(val('cp_maxDiscount')),
    scopeType,
    scopeIds,
    channels: channels.join(','),
    validType: val('cp_validType'),
    validDays: parseInt(val('cp_validDays'), 10) || 0,
    startTime: localToServer(val('cp_startTime')),
    endTime: localToServer(val('cp_endTime')),
    total: parseInt(val('cp_total'), 10),
    limitPerUser: parseInt(val('cp_limitPerUser'), 10) || 1,
    pointCost: parseInt(val('cp_pointCost'), 10) || 0,
    stackable: chk('cp_stackable') ? 1 : 0,
    status: Number(val('cp_status'))
  };
  if (id) body.id = Number(id);

  if (type !== 'DISCOUNT' && body.amount <= 0) { toast('优惠金额必须大于 0', 'error'); return; }
  if (type === 'DISCOUNT' && (body.discount <= 0 || body.discount > 9900)) { toast('折扣需在 0.1 ~ 9.9 折之间', 'error'); return; }

  await request('POST', '/api/admin/coupon', body, { loadingText: '保存中…' });
  toast(id ? '券模板已更新' : '券模板已创建', 'success');
  closeModal();
  await loadCoupons();
}

/** 停用 / 启用券模板 */
async function toggleCoupon(id, status) {
  await request('POST', `/api/admin/coupon/${id}/status`, { status: Number(status) }, { loadingText: '提交中…' });
  toast(Number(status) === 1 ? '券模板已启用' : '券模板已停用', 'success');
  await loadCoupons();
}

export const title = '优惠券管理';
export { loadCoupons as load };

export const actions = {
  'coupon-new': async () => openCouponModal(null),
  'coupon-edit': async (el, id) => {
    const c = state.coupons.find(x => String(x.id) === String(id));
    if (c) await openCouponModal(c);
  },
  'coupon-save': async (el) => saveCoupon(el.dataset.id || ''),
  'coupon-toggle': async (el, id) => toggleCoupon(Number(id), el.dataset.val)
};

export const changes = {
  'coupon-type': async () => syncCouponForm(),
  'coupon-valid': async () => syncCouponForm(),
  'coupon-scope': async () => syncCouponScope()
};
