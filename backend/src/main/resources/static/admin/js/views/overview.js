import {
  request, state, $view, skeletonCards, errorBlock, fenToYuan, esc,
  ORDER_STATUS, ORDER_STATUS_KEYS
} from '../core.js';

async function loadOverview(opts) {
  opts = opts || {};
  const v = $view();
  if (!opts.silent) v.innerHTML = skeletonCards();
  let data;
  try {
    data = await request('GET', '/api/admin/overview', { storeId: state.storeId || '' }, { silent: true });
  } catch (e) {
    if (!opts.silent) v.innerHTML = errorBlock('概览数据加载失败', e && e.message);
    return;
  }
  if (state.view !== 'overview') return;
  renderOverview(data || {});
}

function renderOverview(data) {
  const today = data.today || {};
  const counts = data.statusCounts || {};
  const max = Math.max(1, ...ORDER_STATUS_KEYS.map(k => Number(counts[k] || 0)));
  const totalOrders = ORDER_STATUS_KEYS.reduce((s, k) => s + Number(counts[k] || 0), 0);

  const bars = ORDER_STATUS_KEYS.map(k => {
    const n = Number(counts[k] || 0);
    const meta = ORDER_STATUS[k];
    return `<div class="bar-row">
      <span class="bar-label">${esc(meta.label)}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${(n / max * 100).toFixed(1)}%;background:${meta.color}"></div></div>
      <span class="bar-val">${n}</span>
    </div>`;
  }).join('');

  $view().innerHTML = `
    <div class="stat-grid">
      <div class="stat">
        <div class="stat-label">今日订单数</div>
        <div class="stat-value">${Number(today.orderCount || 0)}</div>
        <div class="stat-foot">含全部状态</div>
      </div>
      <div class="stat">
        <div class="stat-label">今日销售额</div>
        <div class="stat-value"><span class="unit">¥</span>${fenToYuan(today.salesAmount).toFixed(2)}</div>
        <div class="stat-foot">已支付口径实收</div>
      </div>
      <div class="stat">
        <div class="stat-label">已完成金额</div>
        <div class="stat-value"><span class="unit">¥</span>${fenToYuan(today.completedAmount).toFixed(2)}</div>
        <div class="stat-foot">状态为已完成的订单</div>
      </div>
      <div class="stat">
        <div class="stat-label">客单价</div>
        <div class="stat-value"><span class="unit">¥</span>${fenToYuan(today.avgAmount).toFixed(2)}</div>
        <div class="stat-foot">销售额 / 订单数</div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h2>订单状态分布<span class="sub">共 ${totalOrders} 单</span></h2>
        <div class="spacer"></div>
        <span class="muted" style="font-size:12px">每 10 秒自动刷新</span>
      </div>
      <div class="card-body">${bars}</div>
    </div>

    <div class="card">
      <div class="card-head">
        <h2>近 7 日销售趋势<span class="sub">销售额（悬停查看当日订单数）</span></h2>
      </div>
      <div class="card-body">
        <div class="trend-wrap">${renderTrend(data.trend7d)}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h2>热销商品 TOP ${((data.topProducts) || []).length || 5}</h2></div>
      <div class="card-body">
        ${renderTopProducts(data.topProducts)}
      </div>
    </div>`;
}

/** 取一个「好看」的刻度步长（1/2/5 × 10^n） */
function niceStep(raw) {
  const base = Math.max(raw, 1);
  const pow = Math.pow(10, Math.floor(Math.log10(base)));
  const n = base / pow;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return nice * pow;
}

/** Y 轴金额标签：分 → 元；过万显示「x万」 */
function moneyAxis(fen) {
  const yuan = fenToYuan(fen);
  if (yuan >= 10000) return (yuan / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return yuan.toFixed(0);
}

/**
 * 近 7 日销售趋势：SVG 折线图（零外部依赖）。
 * 单序列（销售额）→ 只用一条 Y 轴；订单数放入悬停提示，避免双轴误读。
 */
function renderTrend(trend) {
  const list = trend || [];
  if (!list.length) return '<div class="trend-empty">暂无数据</div>';

  const W = 760, H = 260;
  const padL = 58, padR = 18, padT = 22, padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = list.length;

  const vals = list.map(t => Number(t.salesAmount || 0));
  const maxV = Math.max(1, ...vals);
  const step = niceStep(maxV / 4);
  const yMax = Math.max(step, Math.ceil(maxV / step) * step);

  const xAt = i => padL + (n === 1 ? plotW / 2 : (plotW * i) / (n - 1));
  const yAt = v => padT + plotH - (v / yMax) * plotH;

  const pts = vals.map((v, i) => [xAt(i), yAt(v)]);
  const linePath = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  const baseline = (padT + plotH).toFixed(1);
  const areaPath = `${linePath} L ${pts[n - 1][0].toFixed(1)},${baseline} L ${pts[0][0].toFixed(1)},${baseline} Z`;

  // 水平网格 + Y 轴刻度
  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const v = (yMax / 4) * i;
    const yy = yAt(v).toFixed(1);
    grid += `<line class="grid-line" x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}"/>`;
    grid += `<text class="axis-y" x="${padL - 10}" y="${yy}" dy="4">${moneyAxis(v)}</text>`;
  }

  // X 轴日期
  const xLabels = list.map((t, i) =>
    `<text class="axis-x" x="${xAt(i).toFixed(1)}" y="${H - 12}" text-anchor="middle">${esc(t.date)}</text>`
  ).join('');

  // 数据点（悬停原生提示：日期 / 金额 / 订单数）
  const dots = list.map((t, i) => {
    const isLast = i === n - 1;
    const tip = `${esc(t.date)}：¥${fenToYuan(Number(t.salesAmount || 0)).toFixed(2)} / ${Number(t.orderCount || 0)} 单`;
    return `<circle class="trend-dot${isLast ? ' trend-dot-last' : ''}" cx="${pts[i][0].toFixed(1)}" cy="${pts[i][1].toFixed(1)}" r="${isLast ? 5 : 4.5}">
      <title>${tip}</title>
    </circle>`;
  }).join('');

  // 只直接标注最后一天，避免每个点都写数字
  const lastAmt = Number(list[n - 1].salesAmount || 0);
  const lastLabel = `<text class="trend-label-last" x="${pts[n - 1][0].toFixed(1)}" y="${(pts[n - 1][1] - 11).toFixed(1)}" text-anchor="middle">¥${fenToYuan(lastAmt).toFixed(0)}</text>`;

  return `<svg class="trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="近 7 日销售趋势折线图">
    <defs>
      <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#E4002B" stop-opacity="0.20"/>
        <stop offset="100%" stop-color="#E4002B" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${grid}
    <path class="trend-area" d="${areaPath}"/>
    <path class="trend-line" d="${linePath}"/>
    ${dots}
    ${lastLabel}
    ${xLabels}
  </svg>`;
}

function renderTopProducts(tops) {
  const list = tops || [];
  if (!list.length) return '<div class="muted">暂无已完成订单数据</div>';
  return list.map((p, i) => `
    <div class="top-row">
      <span class="top-rank">${i + 1}</span>
      <span class="top-name">${esc(p.productName || '-')}</span>
      <span class="top-qty">${Number(p.qty || 0)} 杯</span>
      <span class="top-amt">¥${fenToYuan(p.amount).toFixed(2)}</span>
    </div>`).join('');
}

export const title = '今日概览';
export { loadOverview as load };
