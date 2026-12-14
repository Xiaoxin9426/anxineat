import {
  request, state, $view, skeletonCards, errorBlock, emptyBlock, openModal, closeModal,
  esc, escAttr, fmtMoney, yuanInputValue, yuanToFen, toast
} from '../core.js';

/* ========================= 6.3.2 套餐管理 ========================= */

let comboList = [];

async function loadCombos() {
  $view().innerHTML = skeletonCards();
  let list;
  try {
    list = await request('GET', '/api/admin/combos', null, { silent: true }) || [];
  } catch (e) {
    $view().innerHTML = errorBlock('套餐加载失败', e && e.message);
    return;
  }
  comboList = Array.isArray(list) ? list : [];
  if (state.view !== 'combos') return;
  renderCombos(comboList);
}

function renderCombos(list) {
  const rows = list.map(c => {
    const items = (c.items || []).map(it => `商品#${it.productId} ×${it.quantity}`).join('，') || '未配置子项';
    return `
    <tr>
      <td>
        <div class="strong">${esc(c.name)}</div>
        <div class="muted" style="font-size:12px;margin-top:2px">${esc(c.description || '')}</div>
        <div class="muted" style="font-size:12px">子项：${esc(items)}</div>
      </td>
      <td class="t-right">${fmtMoney(c.comboPrice)}</td>
      <td class="t-right muted">${fmtMoney(c.minComboPrice)}</td>
      <td class="t-center">${Number(c.status) === 1
        ? '<span class="tag tag-success">上架</span>'
        : '<span class="tag tag-gray">下架</span>'}</td>
      <td class="t-right t-nowrap">
        <button class="btn btn-sm" data-act="combo-edit" data-id="${c.id}">编辑</button>
        <button class="btn btn-sm btn-danger" data-act="combo-delete" data-id="${c.id}">删除</button>
      </td>
    </tr>`;
  }).join('');

  $view().innerHTML = `
    <div class="card">
      <div class="card-head">
        <h2>套餐管理<span class="sub">共 ${list.length} 个</span></h2>
        <div class="spacer"></div>
        <button class="btn btn-primary" data-act="combo-new">+ 新建套餐</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th style="min-width:260px">套餐</th>
            <th class="t-right" style="width:110px">套餐价</th>
            <th class="t-right" style="width:120px">单点合计</th>
            <th class="t-center" style="width:90px">状态</th>
            <th class="t-right" style="width:170px">操作</th>
          </tr></thead>
          <tbody>${list.length ? rows : `<tr><td colspan="5">${emptyBlock('暂无套餐', '点击右上角新建')}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="card-body muted" style="font-size:12px">
        说明：套餐价必须低于子项单点合计；子项锁定杯型，下单时按子项出杯、按套餐价结算。
      </div>
    </div>`;
}

async function openComboModal(combo) {
  let cats = [], products = [];
  const q = state.storeId ? `?storeId=${state.storeId}` : '';
  try {
    cats = await request('GET', '/api/admin/categories', null, { silent: true }) || [];
    products = await request('GET', `/api/admin/products${q}`, null, { silent: true }) || [];
  } catch (e) {
    toast('加载商品/分类失败', 'error');
    return;
  }
  const c = combo || { id: null, name: '', description: '', categoryId: (cats[0] && cats[0].id) || null, comboPrice: 0, sort: 0, status: 1, items: [{}] };
  state._comboForm = { products: Array.isArray(products) ? products : [], cats: Array.isArray(cats) ? cats : [] };

  const catOpts = state._comboForm.cats.map(x =>
    `<option value="${x.id}"${String(c.categoryId) === String(x.id) ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
  const itemRows = (c.items || [{}]).map(it => comboItemRowHtml(it)).join('');

  openModal(c.id ? '编辑套餐' : '新建套餐', `
    <div class="form-scroll">
      <div class="form-grid">
        <div class="form-item full">
          <label>套餐名称</label>
          <input class="input" id="cb_name" value="${esc(c.name || '')}" placeholder="如 柠檬水双杯套餐">
        </div>
        <div class="form-item full">
          <label>套餐描述</label>
          <input class="input" id="cb_desc" value="${esc(c.description || '')}" placeholder="选填">
        </div>
        <div class="form-item full">
          <label>套餐图片</label>
          <div style="display:flex;gap:10px;align-items:center">
            <input class="input" id="cb_image" value="${esc(c.image || '')}" placeholder="点击「上传」或手填 URL" style="flex:1">
            <button class="btn btn-sm" type="button" data-act="upload-image" data-target="cb_image" data-dir="combo">上传图片</button>
            <img id="cb_image_preview" src="${c.image ? esc(c.image) : ''}" alt=""
                 style="width:44px;height:44px;object-fit:cover;border-radius:6px;border:1px solid #eee;${c.image ? '' : 'display:none'}">
          </div>
        </div>
        <div class="form-item">
          <label>所属分类</label>
          <select class="select" id="cb_cat">${catOpts || '<option value="">无分类</option>'}</select>
        </div>
        <div class="form-item">
          <label>套餐价（元）</label>
          <input class="input input-money" id="cb_price" type="number" step="0.01" min="0" value="${yuanInputValue(c.comboPrice)}">
        </div>
        <div class="form-item">
          <label>排序</label>
          <input class="input" id="cb_sort" type="number" value="${c.sort == null ? 0 : c.sort}">
        </div>
        <div class="form-item">
          <label>上架状态</label>
          <select class="select" id="cb_status">
            <option value="1"${Number(c.status) !== 0 ? ' selected' : ''}>上架</option>
            <option value="0"${Number(c.status) === 0 ? ' selected' : ''}>下架</option>
          </select>
        </div>
      </div>
      <h4 class="pd-sec">套餐子项 <button class="btn btn-sm" data-act="combo-item-add">+ 添加子项</button></h4>
      <div id="cb_items">${itemRows}</div>
    </div>`, `
    <button class="btn" data-act="close-modal">取消</button>
    <button class="btn btn-primary" data-act="combo-save" data-id="${c.id || ''}">保存</button>`);
}

/** 单个套餐子项行：商品下拉 + SKU 下拉 + 数量 */
function comboItemRowHtml(it) {
  const prods = (state._comboForm && state._comboForm.products) || [];
  const prodOpts = prods.map(p => `<option value="${p.id}"${String(it.productId) === String(p.id) ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  const p = prods.find(x => String(x.id) === String(it.productId));
  const skus = (p && p.skus) || [];
  const skuOpts = skus.map(s => `<option value="${s.id}"${String(it.skuId) === String(s.id) ? ' selected' : ''}>${esc(s.cupSize)} ${fmtMoney(s.price)}</option>`).join('');
  return `
    <div class="pd-row cb-item-row">
      <select class="select input-sm cb-p" data-f="productId" data-change="combo-product" style="flex:1">${prodOpts || '<option value="">无商品</option>'}</select>
      <select class="select input-sm cb-s" data-f="skuId" style="width:150px">${skuOpts || '<option value="">先选商品</option>'}</select>
      <input class="input input-sm" data-f="quantity" type="number" min="1" value="${it.quantity || 1}" style="width:72px">
      <button class="btn btn-sm btn-danger" data-act="combo-item-del">×</button>
    </div>`;
}

/** 切换子项商品时刷新其 SKU 下拉 */
function refreshComboSkuSelect(row) {
  const prods = (state._comboForm && state._comboForm.products) || [];
  const pid = row.querySelector('[data-f="productId"]').value;
  const p = prods.find(x => String(x.id) === String(pid));
  const skuSel = row.querySelector('[data-f="skuId"]');
  const skus = (p && p.skus) || [];
  skuSel.innerHTML = skus.length
    ? skus.map(s => `<option value="${s.id}">${esc(s.cupSize)} ${fmtMoney(s.price)}</option>`).join('')
    : '<option value="">先选商品</option>';
}

async function saveCombo(id) {
  const rows = Array.from(document.querySelectorAll('#cb_items .cb-item-row'));
  const items = rows.map(r => ({
    productId: Number(r.querySelector('[data-f="productId"]').value) || null,
    skuId: Number(r.querySelector('[data-f="skuId"]').value) || null,
    quantity: Number(r.querySelector('[data-f="quantity"]').value) || 1
  })).filter(x => x.productId && x.skuId);

  const body = {
    id: id ? Number(id) : undefined,
    name: (document.getElementById('cb_name').value || '').trim(),
    description: (document.getElementById('cb_desc').value || '').trim(),
    image: (document.getElementById('cb_image').value || '').trim(),
    categoryId: Number(document.getElementById('cb_cat').value) || null,
    comboPrice: yuanToFen(document.getElementById('cb_price').value),
    sort: Number(document.getElementById('cb_sort').value) || 0,
    status: Number(document.getElementById('cb_status').value),
    items
  };
  if (!body.name) return toast('请填写套餐名称', 'error');
  if (!body.categoryId) return toast('请选择所属分类', 'error');
  if (!items.length) return toast('请至少添加一个子项（含杯型）', 'error');
  try {
    const saved = await request('POST', '/api/admin/combo', body, { loadingText: '保存中…' });
    // 新建套餐后自动在当前门店上架
    if (!body.id && saved && saved.id && state.storeId) {
      await request('POST', `/api/admin/store/${state.storeId}/combo/${saved.id}/flag`, { onSale: 1, soldOut: 0 }, { silent: true }).catch(() => {});
    }
    closeModal();
    toast('套餐已保存', 'success');
    await loadCombos();
  } catch (e) {
    // request 已 toast 业务错误（如套餐价不低于单点合计）
  }
}

async function deleteCombo(id) {
  if (!confirm('确定删除该套餐吗？该操作不可恢复。')) return;
  await request('DELETE', `/api/admin/combo/${id}`, null, { loadingText: '删除中…' });
  toast('套餐已删除', 'success');
  await loadCombos();
}

export const title = '套餐管理';
export { loadCombos as load };

export const actions = {
  'combo-new': async () => openComboModal(null),
  'combo-edit': async (el, id) => {
    const c = comboList.find(x => String(x.id) === String(id));
    if (c) await openComboModal(c);
  },
  'combo-save': async (el) => saveCombo(el.dataset.id || ''),
  'combo-delete': async (el, id) => deleteCombo(Number(id)),
  'combo-item-add': async () => {
    const box = document.getElementById('cb_items');
    if (box) box.insertAdjacentHTML('beforeend', comboItemRowHtml({}));
  },
  'combo-item-del': async (el) => {
    const row = el.closest('.cb-item-row');
    if (row) row.remove();
  }
};

export const changes = {
  'combo-product': async (el) => {
    const row = el.closest('.cb-item-row');
    if (row) refreshComboSkuSelect(row);
  }
};
