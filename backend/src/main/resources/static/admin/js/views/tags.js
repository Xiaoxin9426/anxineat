import {
  request, state, $view, skeletonCards, errorBlock, emptyBlock, openModal, closeModal,
  esc, escAttr, safeColor, toast
} from '../core.js';

/* ========================= 6.3.1 标签管理 ========================= */

let tagList = [];

async function loadTags() {
  $view().innerHTML = skeletonCards();
  let list;
  try {
    list = await request('GET', '/api/admin/tags', null, { silent: true }) || [];
  } catch (e) {
    $view().innerHTML = errorBlock('标签加载失败', e && e.message);
    return;
  }
  tagList = Array.isArray(list) ? list : [];
  if (state.view !== 'tags') return;
  renderTags(tagList);
}

function renderTags(list) {
  const rows = list.map(t => `
    <tr>
      <td><span class="tag" style="background:${safeColor(t.color)}1A;color:${safeColor(t.color)}">${esc(t.name)}</span></td>
      <td class="muted">${esc(t.color)}</td>
      <td>${t.sort == null ? 0 : t.sort}</td>
      <td class="t-center">${Number(t.status) === 1
        ? '<span class="tag tag-success">启用</span>'
        : '<span class="tag tag-gray">停用</span>'}</td>
      <td class="t-right t-nowrap">
        <button class="btn btn-sm" data-act="tag-edit" data-id="${t.id}">编辑</button>
        <button class="btn btn-sm ${Number(t.status) === 1 ? 'btn-danger' : ''}"
                data-act="tag-toggle" data-id="${t.id}" data-val="${Number(t.status) === 1 ? 0 : 1}">
          ${Number(t.status) === 1 ? '停用' : '启用'}</button>
      </td>
    </tr>`).join('');

  $view().innerHTML = `
    <div class="card">
      <div class="card-head">
        <h2>商品标签<span class="sub">共 ${list.length} 个</span></h2>
        <div class="spacer"></div>
        <button class="btn btn-primary" data-act="tag-new">+ 新建标签</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th style="min-width:140px">标签</th>
            <th style="width:110px">颜色</th>
            <th style="width:80px">排序</th>
            <th class="t-center" style="width:90px">状态</th>
            <th class="t-right" style="width:180px">操作</th>
          </tr></thead>
          <tbody>${list.length ? rows : `<tr><td colspan="5">${emptyBlock('暂无标签', '点击右上角新建')}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="card-body muted" style="font-size:12px">
        提示：标签用于菜单卡片角标（新品/推荐/低糖等），在「商品管理 → 编辑详情」中给商品勾选标签。
      </div>
    </div>`;
}

function openTagModal(tag) {
  const t = tag || { id: null, name: '', color: '#FF6B35', sort: 0, status: 1 };
  openModal(t.id ? '编辑标签' : '新建标签', `
    <div class="form-grid">
      <div class="form-item">
        <label>标签名称</label>
        <input class="input" id="tagName" value="${esc(t.name || '')}" maxlength="8" placeholder="如 新品">
      </div>
      <div class="form-item">
        <label>展示颜色</label>
        <input class="input" id="tagColor" type="color" value="${esc(t.color || '#FF6B35')}" style="height:34px;padding:2px">
      </div>
      <div class="form-item">
        <label>排序（越小越靠前）</label>
        <input class="input" id="tagSort" type="number" value="${t.sort == null ? 0 : t.sort}">
      </div>
    </div>`, `
    <button class="btn" data-act="close-modal">取消</button>
    <button class="btn btn-primary" data-act="tag-save" data-id="${t.id || ''}">保存</button>`);
}

async function saveTag(id) {
  const body = {
    id: id ? Number(id) : undefined,
    name: (document.getElementById('tagName').value || '').trim(),
    color: document.getElementById('tagColor').value || '#FF6B35',
    sort: Number(document.getElementById('tagSort').value) || 0,
    status: 1
  };
  if (!body.name) return toast('请填写标签名称', 'error');
  await request('POST', '/api/admin/tag', body, { loadingText: '保存中…' });
  closeModal();
  toast('标签已保存', 'success');
  await loadTags();
}

async function toggleTag(id, status) {
  const t = tagList.find(x => String(x.id) === String(id));
  if (!t) return;
  await request('POST', '/api/admin/tag', {
    id: t.id, name: t.name, color: t.color, sort: t.sort, status: Number(status)
  }, { loadingText: '处理中…' });
  toast(Number(status) === 1 ? '已启用' : '已停用', 'success');
  await loadTags();
}

export const title = '标签管理';
export { loadTags as load };

export const actions = {
  'tag-new': async () => openTagModal(null),
  'tag-edit': async (el, id) => {
    const t = tagList.find(x => String(x.id) === String(id));
    if (t) openTagModal(t);
  },
  'tag-save': async (el) => saveTag(el.dataset.id || ''),
  'tag-toggle': async (el, id) => toggleTag(Number(id), el.dataset.val)
};
