/**
 * 视图注册表
 * ---------------------------------------------------------------------------
 * 每个视图模块导出 { title, load, actions, changes }：
 *   title    顶栏标题
 *   load     拉数据并渲染
 *   actions  该视图的 data-act 处理器
 *   changes  该视图的 data-change 处理器
 */
import * as overview from './overview.js';
import * as orders from './orders.js';
import * as products from './products.js';
import * as categories from './categories.js';
import * as tags from './tags.js';
import * as combos from './combos.js';
import * as stores from './stores.js';
import * as coupons from './coupons.js';
import * as configs from './configs.js';

export const VIEWS = {
  overview,
  orders,
  products,
  categories,
  tags,
  combos,
  stores,
  coupons,
  configs
};
