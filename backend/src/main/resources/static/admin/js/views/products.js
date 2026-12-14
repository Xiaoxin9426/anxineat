import {
  request, state, $view, skeletonCards, errorBlock, emptyBlock, openModal, closeModal,
  esc, escAttr, safeColor, fmtMoney, yuanInputValue, yuanToFen, toast
} from '../core.js';

/* ========================= 6.3 商品管理 ========================= */

async function loadProducts() {
  $view().innerHTML = skeletonCards();
  let list;
  try {
    list = await request('GET', '/api/admin/products', {
      storeId: state.storeId || '',
      keyword: state.products.keyword,
      categoryId: state.products.categoryId
    }, { silent: true }) || [];
  } catch (e) {
    $view().innerHTML = errorBlock('商品列表加载失败', e && e.message);
    return;
  }
  if (state.view !== 'products') return;
  renderProducts(Array.isArray(list) ? list : []);
}

function renderProducts(list) {
  // 分类下拉：从返回数据的分类字段归并
  const cats = [];
  list.forEach(p => {
    const id = p.categoryId;
    const name = p.categoryName || ('分类 ' + id);
    if (id !== undefined && id !== null && !cats.some(c => String(c.id) === String(id))) cats.push({ id, name });
  });

  const rows = list.map(p => {
    const onSale = p.onSale === undefined || p.onSale === null ? true : !!p.onSale;
    const soldOut = !!(p.storeSoldOut !== undefined ? p.storeSoldOut : p.soldOut);
    const skus = Array.isArray(p.skus) ? p.skus : [];

    const skuHtml = skus.length ? skus.map(s => `
      <div class="sku-row">
        <span class="sku-name" title="${esc(s.cupSize || s.name || '规格')}">${esc(s.cupSize || s.name || '规格')}</span>
        <input class="input input-sm sku-stock" type="number" step="1"
               value="${Number(s.stock) === -1 ? '' : Number(s.stock || 0)}"
               placeholder="不限量" data-sku="${s.id}">
        <button class="btn btn-sm" data-act="sku-stock" data-id="${s.id}">保存</button>
      </div>`).join('') : '<span class="muted">无规格</span>';

    return `<tr>
      <td>
        <div class="strong">${esc(p.name)}</div>
        ${p.description ? `<div class="muted" style="font-size:12px;margin-top:2px;max-width:300px">${esc(p.description)}</div>` : ''}
      </td>
      <td class="t-nowrap">${esc(p.categoryName || (p.categoryId != null ? '分类 ' + p.categoryId : '-'))}</td>
      <td class="t-right num">${fmtMoney(p.storePrice !== undefined && p.storePrice !== null ? p.storePrice : p.basePrice)}</td>
      <td class="t-center">
        <button class="btn btn-sm ${onSale ? '' : 'btn-primary'}" data-act="on-sale" data-id="${p.id}" data-val="${onSale ? 0 : 1}">
          ${onSale ? '已上架' : '已下架'}
        </button>
      </td>
      <td class="t-center">
        <label class="switch" title="商品级售罄（全局生效，优先于门店售罄）">
          <input type="checkbox" data-change="manual-sold-out" data-id="${p.id}" ${Number(p.manualSoldOut) === 1 || p.manualSoldOut === true ? 'checked' : ''}>
          <span></span>
        </label>
        <div class="muted" style="font-size:11px;margin-top:2px">${Number(p.manualSoldOut) === 1 || p.manualSoldOut === true ? '全局售罄' : '正常'}</div>
      </td>
      <td class="t-center">
        <label class="switch" title="售罄开关">
          <input type="checkbox" data-change="sold-out" data-id="${p.id}" ${soldOut ? 'checked' : ''}>
          <span></span>
        </label>
        <div class="muted" style="font-size:11px;margin-top:2px">${soldOut ? '售罄' : '在售'}</div>
      </td>
      <td style="min-width:210px">${skuHtml}</td>
      <td class="t-right t-nowrap">
        <button class="btn btn-sm btn-primary" data-act="product-detail" data-id="${p.id}">编辑详情</button>
      </td>
    </tr>`;
  }).join('');

  $view().innerHTML = `
    <div class="card">
      <div class="card-head">
        <h2>商品与库存<span class="sub">共 ${list.length} 个商品</span></h2>
        <div class="spacer"></div>
        <div class="toolbar">
          <select class="select" data-change="product-category">
            <option value="">全部分类</option>
            ${cats.map(c => `<option value="${c.id}"${String(state.products.categoryId) === String(c.id) ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <input class="input" style="width:180px" placeholder="搜索商品名" value="${esc(state.products.keyword)}" id="productKeyword">
          <button class="btn" data-act="product-search">搜索</button>
          <button class="btn btn-ghost" data-act="product-reset">重置</button>
          <button class="btn btn-primary" data-act="product-new">+ 新建商品</button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th style="min-width:200px">商品</th>
            <th style="min-width:90px">分类</th>
            <th class="t-right" style="min-width:90px">本店售价</th>
            <th class="t-center" style="min-width:100px">本店上架</th>
            <th class="t-center" style="min-width:90px">全局售罄</th>
            <th class="t-center" style="min-width:90px">门店售罄</th>
            <th style="min-width:210px">SKU 库存（留空 = 不限量）</th>
            <th class="t-right" style="min-width:96px">操作</th>
          </tr></thead>
          <tbody>
            ${list.length ? rows : `<tr><td colspan="8">${emptyBlock('没有商品', '调整筛选条件试试')}</td></tr>`}
          </tbody>
        </table>
      </div>
      <div class="card-body muted" style="font-size:12px;padding-top:12px">
        提示：上下架、售罄与库存修改提交后即时生效，用户端菜单会同步变化；库存填 <code>-1</code> 或留空表示不限量。
      </div>
    </div>`;
}

/** 上架 / 下架 */
async function toggleOnSale(id, val) {
  await request('POST', `/api/admin/product/${id}/on-sale`, { storeId: state.storeId, onSale: Number(val) }, { loadingText: '提交中…' });
  toast(Number(val) === 1 ? '已上架，用户端即时可见' : '已下架，用户端即时不可见', 'success');
  await loadProducts();
}

/** 售罄开关 */
async function toggleSoldOut(id, checked) {
  await request('POST', `/api/admin/product/${id}/sold-out`, { storeId: state.storeId, soldOut: checked ? 1 : 0 }, { loadingText: '提交中…' });
  toast(checked ? '已标记为售罄' : '已恢复在售', 'success');
  await loadProducts();
}

/** 商品级售罄开关（全局生效） */
async function toggleManualSoldOut(id, checked) {
  await request('POST', `/api/admin/product/${id}/manual-sold-out`, { status: checked ? 1 : 0 }, { loadingText: '提交中…' });
  toast(checked ? '已标记为全局售罄（所有门店不可售）' : '已取消全局售罄', 'success');
  await loadProducts();
}

/** 修改 SKU 库存 */
async function saveSkuStock(skuId) {
  const input = document.querySelector(`input[data-sku="${skuId}"]`);
  if (!input) return;
  const raw = String(input.value).trim();
  const stock = raw === '' ? -1 : parseInt(raw, 10);
  if (!Number.isFinite(stock) || stock < -1) { toast('库存须为 ≥ 0 的整数，或 -1 表示不限量', 'error'); return; }
  await request('POST', `/api/admin/sku/${skuId}/stock`, { stock }, { loadingText: '保存中…' });
  toast(stock === -1 ? '已设为不限量' : ('库存已更新为 ' + stock), 'success');
  await loadProducts();
}

/* ========================= 6.2.1 商品详情编辑 ========================= */

/** 打开商品详情编辑弹窗（基础信息 / 杯型SKU / 甜度冰度规格 / 小料）。productId 为空 = 新建商品 */
async function openProductDetailModal(productId) {
  let detail, cats, tags;
  try {
    cats = await request('GET', '/api/admin/categories', null, { silent: true }) || [];
    tags = await request('GET', '/api/admin/tags', null, { silent: true }) || [];
    if (productId) {
      detail = await request('GET', `/api/admin/product/${productId}/detail`, null, { silent: true });
    } else {
      detail = { name: '', categoryId: (cats[0] && cats[0].id) || null, description: '', image: '',
                 calories: 0, sort: 99, status: 1, skus: [{}], specGroups: [], toppings: [] };
    }
  } catch (e) {
    toast(e && e.message ? e.message : '加载商品详情失败', 'error');
    return;
  }
  if (!detail) return;
  const d = detail;
  const catOpts = (Array.isArray(cats) ? cats : []).map(c =>
    `<option value="${c.id}"${String(d.categoryId) === String(c.id) ? ' selected' : ''}>${esc(c.name)}</option>`).join('');

  const skuRows = (d.skus || []).map(s => skuRowHtml(s)).join('');
  const specBlocks = (d.specGroups || []).filter(g => g.code !== 'CUP').map(g => specGroupHtml(g)).join('');
  const topRows = (d.toppings || []).map(t => toppingRowHtml(t)).join('');

  const body = `
    <div class="form-scroll">
      <h4 class="pd-sec">基础信息</h4>
      <div class="form-grid">
        <div class="form-item full">
          <label>商品名称</label>
          <input class="input" id="pd_name" value="${esc(d.name || '')}">
        </div>
        <div class="form-item">
          <label>分类</label>
          <select class="select" id="pd_category">${catOpts}</select>
        </div>
        <div class="form-item">
          <label>状态</label>
          <select class="select" id="pd_status">
            <option value="1"${Number(d.status) === 1 ? ' selected' : ''}>上架</option>
            <option value="0"${Number(d.status) === 0 ? ' selected' : ''}>下架</option>
          </select>
        </div>
        <div class="form-item full">
          <label>商品图片</label>
          <div style="display:flex;gap:10px;align-items:center">
            <input class="input" id="pd_image" value="${esc(d.image || '')}" placeholder="点击「上传」或手填 URL" style="flex:1">
            <button class="btn btn-sm" type="button" data-act="upload-image" data-target="pd_image" data-dir="product">上传图片</button>
            <img id="pd_image_preview" src="${d.image ? esc(d.image) : ''}" alt=""
                 style="width:44px;height:44px;object-fit:cover;border-radius:6px;border:1px solid #eee;${d.image ? '' : 'display:none'}">
          </div>
        </div>
        <div class="form-item">
          <label>卡路里(kcal)</label>
          <input class="input input-sm" type="number" min="0" id="pd_calories" value="${Number(d.calories || 0)}">
        </div>
        <div class="form-item">
          <label>排序</label>
          <input class="input input-sm" type="number" min="0" id="pd_sort" value="${Number(d.sort || 0)}">
        </div>
        <div class="form-item full">
          <label>描述</label>
          <textarea class="input" id="pd_desc" rows="2">${esc(d.description || '')}</textarea>
        </div>
      </div>

      <h4 class="pd-sec">杯型 / SKU（库存维度）<span class="hint">「杯型」规格项会自动与本表同步</span></h4>
      <div id="pd_skus">${skuRows}</div>
      <button class="btn btn-sm btn-ghost" id="pd_add_sku" type="button">+ 添加杯型</button>

      <h4 class="pd-sec">规格（甜度 / 冰度等）</h4>
      <div id="pd_specs">${specBlocks}</div>
      <button class="btn btn-sm btn-ghost" id="pd_add_spec" type="button">+ 添加规格组</button>

      <h4 class="pd-sec">小料</h4>
      <div id="pd_toppings">${topRows}</div>
      <button class="btn btn-sm btn-ghost" id="pd_add_top" type="button">+ 添加小料</button>

      <h4 class="pd-sec">商品标签<span class="hint">菜单卡片角标，前端最多展示 2 个</span></h4>
      ${productId ? `<div id="pd_tags" style="display:flex;flex-wrap:wrap;gap:14px">
        ${(Array.isArray(tags) ? tags : []).map(t => `<label style="display:flex;align-items:center;gap:4px;font-size:13px">
          <input type="checkbox" value="${t.id}"${(d.tagIds || []).includes(t.id) ? ' checked' : ''}>
          <span class="tag" style="background:${safeColor(t.color)}1A;color:${safeColor(t.color)}">${esc(t.name)}</span>
        </label>`).join('') || '<span class="muted" style="font-size:12px">暂无标签，请先到「标签管理」创建</span>'}
      </div>` : '<div class="muted" style="font-size:12px">请先保存商品，再编辑以设置标签</div>'}
    </div>`;
  const foot = `
    <button class="btn" data-act="close-modal">取消</button>
    <button class="btn btn-primary" data-act="product-detail-save" data-id="${d.id || ''}">保存</button>`;
  openModal(d.id ? ('编辑商品详情 · ' + (d.name || '')) : '新建商品', body, foot);

  document.getElementById('pd_add_sku').addEventListener('click', () => addRow('#pd_skus', skuRowHtml({})));
  document.getElementById('pd_add_top').addEventListener('click', () => addRow('#pd_toppings', toppingRowHtml({})));
  document.getElementById('pd_add_spec').addEventListener('click', () => addRow('#pd_specs', specGroupHtml({})));
  const mb = document.getElementById('modalBody');
  mb.removeEventListener('click', onPdBodyClick);
  mb.addEventListener('click', onPdBodyClick);
}

function skuRowHtml(s) {
  s = s || {};
  const stockVal = (s.stock === undefined || s.stock === null) ? '' : (Number(s.stock) === -1 ? '' : Number(s.stock));
  return `<div class="pd-row pd-sku-row">
    <input class="input input-sm" placeholder="杯型，如 中杯" value="${esc(s.cupSize || '')}" data-f="cupSize">
    <input class="input input-sm input-money" type="number" step="0.01" min="0" placeholder="售价(元)" value="${yuanInputValue(s.price)}" data-f="price">
    <input class="input input-sm" type="number" step="1" min="-1" placeholder="库存(-1不限)" value="${stockVal}" data-f="stock">
    <select class="select input-sm" data-f="status">
      <option value="1"${Number(s.status) === 1 ? ' selected' : ''}>启用</option>
      <option value="0"${Number(s.status) === 0 ? ' selected' : ''}>停用</option>
    </select>
    <button class="btn btn-sm btn-ghost pd-rm" type="button" title="移除">×</button>
    ${s.id ? `<input type="hidden" data-f="id" value="${s.id}">` : ''}
  </div>`;
}

function specGroupHtml(g) {
  g = g || {};
  const optRows = (g.options || []).map(o => specOptRowHtml(o)).join('');
  const codeHtml = g.id
    ? `<span class="hint">${esc(g.code || '')}</span>`
    : `<input class="input input-sm" style="width:110px" placeholder="编码如 SUGAR/TEMP" value="${esc(g.code || '')}" data-gf="code">`;
  return `<div class="pd-group" ${g.id ? `data-id="${g.id}" data-code="${esc(g.code || '')}"` : 'data-code=""'}>
    <div class="pd-group-head">
      <input class="input input-sm" placeholder="规格名，如 糖度" value="${esc(g.name || '')}" data-gf="name">
      ${codeHtml}
      <button class="btn btn-sm btn-ghost pd-add-opt" type="button">+ 选项</button>
      <button class="btn btn-sm btn-ghost pd-rm" type="button" title="移除整组">×</button>
    </div>
    <div class="pd-opts">${optRows}</div>
  </div>`;
}

function specOptRowHtml(o) {
  o = o || {};
  return `<div class="pd-row pd-opt-row">
    <input class="input input-sm" placeholder="选项，如 少糖" value="${esc(o.label || '')}" data-of="label">
    <input class="input input-sm input-money" type="number" step="0.01" min="0" placeholder="加价(元)" value="${yuanInputValue(o.extraPrice)}" data-of="extraPrice">
    <label class="mini"><input type="checkbox" data-of="isDefault" ${Number(o.isDefault) === 1 ? 'checked' : ''}>默认</label>
    <select class="select input-sm" data-of="status">
      <option value="1"${Number(o.status) === 1 ? ' selected' : ''}>启用</option>
      <option value="0"${Number(o.status) === 0 ? ' selected' : ''}>停用</option>
    </select>
    <button class="btn btn-sm btn-ghost pd-rm" type="button" title="移除">×</button>
    ${o.id ? `<input type="hidden" data-of="id" value="${o.id}">` : ''}
  </div>`;
}

function toppingRowHtml(t) {
  t = t || {};
  const stockVal = (t.stock === undefined || t.stock === null) ? '' : (Number(t.stock) === -1 ? '' : Number(t.stock));
  return `<div class="pd-row pd-top-row">
    <input class="input input-sm" placeholder="小料名，如 珍珠" value="${esc(t.name || '')}" data-tf="name">
    <input class="input input-sm input-money" type="number" step="0.01" min="0" placeholder="单价(元)" value="${yuanInputValue(t.price)}" data-tf="price">
    <input class="input input-sm" type="number" min="0" placeholder="最多份" value="${Number(t.maxCount == null ? 1 : t.maxCount)}" data-tf="maxCount">
    <input class="input input-sm" type="number" min="-1" placeholder="库存(-1不限)" value="${stockVal}" data-tf="stock">
    <select class="select input-sm" data-tf="status">
      <option value="1"${Number(t.status) === 1 ? ' selected' : ''}>启用</option>
      <option value="0"${Number(t.status) === 0 ? ' selected' : ''}>停用</option>
    </select>
    <button class="btn btn-sm btn-ghost pd-rm" type="button" title="移除">×</button>
    ${t.id ? `<input type="hidden" data-tf="id" value="${t.id}">` : ''}
  </div>`;
}

function addRow(containerSel, html) {
  const c = document.querySelector(containerSel);
  if (c) c.insertAdjacentHTML('beforeend', html);
}

function onPdBodyClick(e) {
  const t = e.target;
  if (t.classList.contains('pd-rm')) {
    const row = t.closest('.pd-row');
    if (row) { row.remove(); return; }
    const grp = t.closest('.pd-group');
    if (grp) grp.remove();
    return;
  }
  if (t.classList.contains('pd-add-opt')) {
    const opts = t.closest('.pd-group').querySelector('.pd-opts');
    if (opts) opts.insertAdjacentHTML('beforeend', specOptRowHtml({}));
    return;
  }
}

/** 收集并保存商品详情 */
async function saveProductDetail(productId) {
  const skus = Array.from(document.querySelectorAll('#pd_skus .pd-sku-row')).map(row => {
    const o = {};
    row.querySelectorAll('[data-f]').forEach(el => {
      const f = el.dataset.f;
      if (f === 'id') o.id = Number(el.value);
      else if (f === 'price') o.price = yuanToFen(el.value);
      else if (f === 'stock') { const v = (el.value || '').trim(); o.stock = v === '' ? -1 : parseInt(v, 10); }
      else if (f === 'status') o.status = Number(el.value);
      else o[f] = (el.value || '').trim();
    });
    return o;
  }).filter(s => (s.cupSize || '').trim() !== '');

  const specGroups = Array.from(document.querySelectorAll('#pd_specs .pd-group')).map(g => {
    const codeInput = g.querySelector('[data-gf="code"]');
    const grp = { code: ((codeInput ? codeInput.value : g.dataset.code) || '').trim().toUpperCase(),
                  name: (g.querySelector('[data-gf="name"]').value || '').trim() };
    if (g.dataset.id) grp.id = Number(g.dataset.id);
    grp.options = Array.from(g.querySelectorAll('.pd-opt-row')).map(r => {
      const o = {};
      r.querySelectorAll('[data-of]').forEach(el => {
        const f = el.dataset.of;
        if (f === 'id') o.id = Number(el.value);
        else if (f === 'extraPrice') o.extraPrice = yuanToFen(el.value);
        else if (f === 'isDefault') o.isDefault = el.checked ? 1 : 0;
        else if (f === 'status') o.status = Number(el.value);
        else o[f] = (el.value || '').trim();
      });
      return o;
    }).filter(x => (x.label || '').trim() !== '');
    return grp;
  });

  const toppings = Array.from(document.querySelectorAll('#pd_toppings .pd-top-row')).map(row => {
    const o = {};
    row.querySelectorAll('[data-tf]').forEach(el => {
      const f = el.dataset.tf;
      if (f === 'id') o.id = Number(el.value);
      else if (f === 'price') o.price = yuanToFen(el.value);
      else if (f === 'maxCount') o.maxCount = parseInt(el.value || '1', 10) || 1;
      else if (f === 'stock') { const v = (el.value || '').trim(); o.stock = v === '' ? -1 : parseInt(v, 10); }
      else if (f === 'status') o.status = Number(el.value);
      else o[f] = (el.value || '').trim();
    });
    return o;
  }).filter(t => (t.name || '').trim() !== '');

  const body = {
    name: (document.getElementById('pd_name').value || '').trim(),
    categoryId: Number(document.getElementById('pd_category').value) || null,
    description: (document.getElementById('pd_desc').value || '').trim(),
    image: (document.getElementById('pd_image').value || '').trim(),
    calories: parseInt(document.getElementById('pd_calories').value || '0', 10) || 0,
    sort: parseInt(document.getElementById('pd_sort').value || '0', 10) || 0,
    status: Number(document.getElementById('pd_status').value),
    skus, specGroups, toppings
  };
  if (!body.name) { toast('请填写商品名称', 'error'); return; }
  if (productId) body.id = Number(productId);
  await request('POST', '/api/admin/product/detail', body, { loadingText: '保存中…' });
  // 标签关联（仅编辑已有商品时可打标）
  const tagBox = document.getElementById('pd_tags');
  if (productId && tagBox) {
    const tagIds = Array.from(tagBox.querySelectorAll('input:checked')).map(el => Number(el.value));
    await request('POST', `/api/admin/product/${productId}/tags`, { tagIds }, { silent: true });
  }
  toast(productId ? '商品详情已保存' : '商品已创建，已自动上架到所有启用门店', 'success');
  closeModal();
  await loadProducts();
}

export const title = '商品管理';
export { loadProducts as load };

export const actions = {
  'product-search': async () => {
    state.products.keyword = (document.getElementById('productKeyword').value || '').trim();
    await loadProducts();
  },
  'product-reset': async () => {
    state.products.keyword = '';
    state.products.categoryId = '';
    await loadProducts();
  },
  'on-sale': async (el, id) => toggleOnSale(Number(id), el.dataset.val),
  'sku-stock': async (el, id) => saveSkuStock(Number(id)),
  'product-detail': async (el, id) => openProductDetailModal(Number(id)),
  'product-detail-save': async (el) => saveProductDetail(el.dataset.id),
  'product-new': async () => openProductDetailModal(null)
};

export const changes = {
  'product-category': async (el) => {
    state.products.categoryId = el.value;
    await loadProducts();
  },
  'sold-out': async (el) => {
    if (el.dataset.id) await toggleSoldOut(Number(el.dataset.id), el.checked);
  },
  'manual-sold-out': async (el) => {
    if (el.dataset.id) await toggleManualSoldOut(Number(el.dataset.id), el.checked);
  }
};
