import {
  request, state, $view, skeletonCards, errorBlock, emptyBlock, openModal, closeModal,
  esc, escAttr, toast
} from '../core.js';

/* ========================= 6.3 分类管理 ========================= */

async function loadCategories() {
  $view().innerHTML = skeletonCards();
  let list;
  try {
    list = await request('GET', '/api/admin/categories', null, { silent: true }) || [];
  } catch (e) {
    $view().innerHTML = errorBlock('分类列表加载失败', e && e.message);
    return;
  }
  if (state.view !== 'categories') return;
  renderCategories(Array.isArray(list) ? list : []);
}

function renderCategories(list) {
  state.categories = list;
  const rows = list.map(c => `
    <tr>
      <td><div class="strong">${esc(c.name)}</div></td>
      <td class="t-nowrap">${esc(c.icon || '-')}</td>
      <td class="t-right num">${Number(c.sort || 0)}</td>
      <td class="t-center">
        <span class="tag ${Number(c.status) === 1 ? 't-COMPLETED' : 't-CANCELLED'}">
          <i class="tag-dot"></i>${Number(c.status) === 1 ? '启用' : '停用'}
        </span>
      </td>
      <td class="t-right t-nowrap">
        <button class="btn btn-sm" data-act="category-edit" data-id="${c.id}">编辑</button>
        <button class="btn btn-sm ${Number(c.status) === 1 ? 'btn-danger' : 'btn-primary'}" data-act="category-toggle" data-id="${c.id}" data-val="${Number(c.status) === 1 ? 0 : 1}">
          ${Number(c.status) === 1 ? '停用' : '启用'}
        </button>
        <button class="btn btn-sm btn-ghost" data-act="category-delete" data-id="${c.id}">删除</button>
      </td>
    </tr>`).join('');

  $view().innerHTML = `
    <div class="card">
      <div class="card-head">
        <h2>商品分类<span class="sub">共 ${list.length} 个</span></h2>
        <div class="spacer"></div>
        <button class="btn btn-primary" data-act="category-new">+ 新建分类</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th style="min-width:200px">分类名称</th>
            <th style="min-width:90px">图标</th>
            <th class="t-right" style="min-width:70px">排序</th>
            <th class="t-center" style="min-width:80px">状态</th>
            <th class="t-right" style="min-width:200px">操作</th>
          </tr></thead>
          <tbody>
            ${list.length ? rows : `<tr><td colspan="5">${emptyBlock('还没有分类', '点击右上角新建一个分类')}</td></tr>`}
          </tbody>
        </table>
      </div>
      <div class="card-body muted" style="font-size:12px;padding-top:12px">
        提示：分类为全局配置，影响小程序端菜单的分组展示；停用后该分类不会出现在用户端菜单。删除分类前需先将该分类下的商品改到其他分类。
      </div>
    </div>`;
}

/** 新建 / 编辑分类弹窗 */
function openCategoryModal(cat) {
  const isEdit = !!cat;
  const c = cat || { name: '', icon: '', sort: 0, status: 1 };
  const body = `
    <div class="form-grid">
      <div class="form-item full">
        <label>分类名称</label>
        <input class="input" id="cat_name" value="${esc(c.name)}" placeholder="如：招牌推荐">
      </div>
      <div class="form-item">
        <label>图标</label>
        <input class="input" id="cat_icon" value="${esc(c.icon || '')}" placeholder="如：star / fruit">
        <span class="hint">可选，菜单/后台展示用的图标标识</span>
      </div>
      <div class="form-item">
        <label>排序</label>
        <input class="input input-money" type="number" step="1" min="0" id="cat_sort" value="${Number(c.sort || 0)}">
        <span class="hint">数字越小越靠前</span>
      </div>
      <div class="form-item">
        <label>状态</label>
        <select class="select" id="cat_status">
          <option value="1"${Number(c.status) === 1 ? ' selected' : ''}>启用</option>
          <option value="0"${Number(c.status) === 0 ? ' selected' : ''}>停用</option>
        </select>
      </div>
    </div>`;
  const foot = `
    <button class="btn" data-act="close-modal">取消</button>
    <button class="btn btn-primary" data-act="category-save" data-id="${isEdit ? c.id : ''}">保存</button>`;
  openModal(isEdit ? '编辑分类' : '新建分类', body, foot);
}

/** 保存分类 */
async function saveCategory(id) {
  const name = (document.getElementById('cat_name').value || '').trim();
  if (!name) { toast('请填写分类名称', 'error'); return; }
  const body = {
    name,
    icon: (document.getElementById('cat_icon').value || '').trim(),
    sort: parseInt(document.getElementById('cat_sort').value, 10) || 0,
    status: Number(document.getElementById('cat_status').value)
  };
  if (id) body.id = Number(id);
  await request('POST', '/api/admin/category', body, { loadingText: '保存中…' });
  toast(id ? '分类已更新' : '分类已创建', 'success');
  closeModal();
  await loadCategories();
}

/** 启停分类 */
async function toggleCategory(id, val) {
  await request('POST', `/api/admin/category/${id}/status`, { status: Number(val) }, { loadingText: '提交中…' });
  toast(Number(val) === 1 ? '已启用' : '已停用', 'success');
  await loadCategories();
}

/** 删除分类 */
async function deleteCategory(id) {
  if (!confirm('确定删除该分类吗？该操作不可恢复。')) return;
  try {
    await request('DELETE', `/api/admin/category/${id}`, null, { loadingText: '删除中…' });
    toast('分类已删除', 'success');
  } catch (e) {
    toast(e && e.message ? e.message : '删除失败', 'error');
  }
  await loadCategories();
}

export const title = '分类管理';
export { loadCategories as load };

export const actions = {
  'category-new': async () => openCategoryModal(null),
  'category-edit': async (el, id) => {
    const cat = state.categories.find(x => String(x.id) === String(id));
    if (cat) openCategoryModal(cat);
  },
  'category-save': async (el) => saveCategory(el.dataset.id || ''),
  'category-toggle': async (el, id) => toggleCategory(Number(id), el.dataset.val),
  'category-delete': async (el, id) => deleteCategory(Number(id))
};
