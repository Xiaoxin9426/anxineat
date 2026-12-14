import {
  request, state, $view, skeletonCards, errorBlock, emptyBlock,
  esc, escAttr, fmtTime, toast, CONFIG_DESC
} from '../core.js';

/* ========================= 6.6 系统配置 ========================= */

async function loadConfigs() {
  $view().innerHTML = skeletonCards();
  let list;
  try {
    list = await request('GET', '/api/admin/configs', null, { silent: true }) || [];
  } catch (e) {
    $view().innerHTML = errorBlock('系统配置加载失败', e && e.message);
    return;
  }
  if (state.view !== 'configs') return;
  renderConfigs(Array.isArray(list) ? list : []);
}

function renderConfigs(list) {
  const rows = list.map(c => {
    const key = c.configKey || c.key;
    const desc = c.description || CONFIG_DESC[key] || '';
    const isBool = key.endsWith('.enabled') || key === 'order.auto_accept';
    let editor;
    if (isBool) {
      editor = `<select class="select input-sm" data-cfg="${esc(key)}">
        <option value="1"${String(c.configValue) === '1' ? ' selected' : ''}>开启</option>
        <option value="0"${String(c.configValue) !== '1' ? ' selected' : ''}>关闭</option>
      </select>`;
    } else {
      editor = `<input class="input input-sm" style="width:130px" value="${esc(c.configValue)}" data-cfg="${esc(key)}">`;
    }
    return `<tr>
      <td><code style="font-size:12px">${esc(key)}</code></td>
      <td>${desc ? esc(desc) : '<span class="muted">—</span>'}</td>
      <td>${editor}</td>
      <td class="muted" style="font-size:12px">${fmtTime(c.updatedAt)}</td>
      <td class="t-right"><button class="btn btn-sm btn-primary" data-act="config-save" data-key="${esc(key)}">保存</button></td>
    </tr>`;
  }).join('');

  $view().innerHTML = `
    <div class="card">
      <div class="card-head">
        <h2>系统配置<span class="sub">共 ${list.length} 项</span></h2>
        <div class="spacer"></div>
        <span class="muted" style="font-size:12px">修改后立即写入并生效</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th style="min-width:210px">配置键</th>
            <th style="min-width:260px">说明</th>
            <th style="min-width:150px">值</th>
            <th style="min-width:110px">更新时间</th>
            <th class="t-right" style="min-width:80px">操作</th>
          </tr></thead>
          <tbody>
            ${list.length ? rows : `<tr><td colspan="5">${emptyBlock('暂无配置项', '请检查 sys_config 表种子数据')}</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

async function saveConfig(key) {
  // 配置键含点号，不能用属性选择器字符串直接拼，改为遍历匹配
  const el = Array.prototype.find.call(
    document.querySelectorAll('[data-cfg]'),
    node => node.getAttribute('data-cfg') === key
  );
  if (!el) return;
  const value = String(el.value).trim();
  await request('PUT', `/api/admin/config/${encodeURIComponent(key)}`, { value }, { loadingText: '保存中…' });
  toast('配置已更新', 'success');
  await loadConfigs();
}

export const title = '系统配置';
export { loadConfigs as load };

export const actions = {
  'config-save': async (el) => saveConfig(el.dataset.key)
};
