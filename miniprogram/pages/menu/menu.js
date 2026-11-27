const api = require('../../utils/api')
const storeUtil = require('../../utils/store')
const ph = require('../../utils/placeholder')
const { priceText } = require('../../utils/format')
const { storageKeys } = require('../../config/index')

Page({
  data: {
    store: null,
    categories: [],
    grouped: {},
    products: [],
    currentCat: 0,
    intoView: '',
    cart: null,
    cartEmpty: true,
    // 点单页优惠试算：自动匹配最优券 + 优惠后价格
    preview: null,
    coupons: [],
    couponId: 0,          // 0=自动最优；-1=不使用；>0=指定券
    autoCouponName: '',
    showCouponSheet: false,
    loading: true,
    // 锁定联动：点击分类时短暂忽略 scroll 事件
    lockScroll: false,
    // 标记图片加载失败
    imgErr: {}
  },

  onLoad(query) {
    this.storeId = query.storeId ? Number(query.storeId) : null
    this._previewSeq = 0
    // 继承在点单/确认页选择过的券，避免页面重建后丢失
    try {
      const saved = wx.getStorageSync(storageKeys.pickCoupon)
      if (saved !== undefined && saved !== '') this.setData({ couponId: Number(saved) })
    } catch (e) { /* 忽略 */ }
  },

  onShow() {
    const cur = storeUtil.getCurrent()
    if (!cur) {
      // 缺门店：跳到门店页
      wx.showModal({
        title: '请先选择门店',
        content: '先去选一家心仪的门店吧',
        showCancel: false,
        success: () => wx.navigateTo({ url: '/pages/store/store' })
      })
      return
    }
    this.storeId = cur.id
    this.setData({ store: cur })
    // 同步确认页可能修改过的券选择（保证两页一致）
    try {
      const saved = wx.getStorageSync(storageKeys.pickCoupon)
      if (saved !== undefined && saved !== '' && Number(saved) !== this.data.couponId) {
        this.setData({ couponId: Number(saved) })
      }
    } catch (e) { /* 忽略 */ }
    wx.setNavigationBarTitle({ title: cur.name })
    this.load()
  },

  async load() {
    this.setData({ loading: true })
    try {
      const [menu, cart] = await Promise.all([
        api.storeMenu(this.storeId),
        api.cart(this.storeId).catch(() => ({ totalQuantity: 0, totalAmount: 0, items: [] }))
      ])
      const cats = (menu.categories || []).slice().sort((a, b) => a.sort - b.sort)
      const products = (menu.products || []).slice().sort((a, b) => a.sort - b.sort)
      const combos = (menu.combos || []).slice().sort((a, b) => a.sort - b.sort)
      // 分组（普通商品与套餐按 categoryId 合并，_key 前缀避免 id 冲突）
      const grouped = {}
      cats.forEach(c => { grouped[c.id] = [] })
      products.forEach(p => {
        const arr = grouped[p.categoryId] || (grouped[p.categoryId] = [])
        const cat = cats.find(c => c.id === p.categoryId)
        arr.push({ ...p, _key: 'p' + p.id, _ph: ph.product(p, cat && cat.name) })
      })
      combos.forEach(c => {
        const arr = grouped[c.categoryId] || (grouped[c.categoryId] = [])
        const cat = cats.find(x => x.id === c.categoryId)
        arr.push({
          ...c,
          _combo: true,
          _key: 'c' + c.id,
          _itemText: (c.itemNames || []).join(' + '),
          _ph: ph.product(c, cat && cat.name)
        })
      })
      this.setData({
        categories: cats,
        grouped,
        products,
        cart,
        cartEmpty: !(cart && cart.totalQuantity > 0),
        currentCat: 0,
        intoView: cats.length ? 'cat-' + cats[0].id : '',
        loading: false
      })
      // 有商品时预先试算优惠（自动匹配最优券），让点单页直接看到优惠后价格
      if (cart && cart.totalQuantity > 0) {
        this.refreshPreview()
      } else {
        this.setData({ preview: null, coupons: [] })
      }
      // 缓存分类锚点位置，用于 scroll 联动
      setTimeout(() => this.measureTops(), 50)
    } catch (e) {
      this.setData({ loading: false })
    }
  },

  /** 购物车变化/换券后刷新优惠试算：自动选最优券，返回优惠后应付 */
  async refreshPreview(couponId) {
    if (!this.storeId) return
    // 用 (|| 0) 兜底：若计数器未被初始化，++undefined 会得到 NaN，
    // 后续 seq !== this._previewSeq（NaN !== NaN）恒为 true，导致所有试算结果都被丢弃。
    this._previewSeq = (this._previewSeq || 0) + 1
    const seq = this._previewSeq
    const cid = (couponId === undefined) ? this.data.couponId : couponId
    console.log('[coupon] 试算请求 userCouponId =', cid === 0 ? 'auto' : cid)
    try {
      const p = await api.preview({
        storeId: this.storeId,
        orderType: 'PICKUP',
        fromCart: true,
        userCouponId: cid !== 0 ? cid : undefined,
        usePoint: false
      })
      console.log('[coupon] 试算返回 券名=', p && p.couponName,
        '抵扣=', p && p.couponAmount, '应付=', p && p.payAmount, 'best=', p && p.bestCouponId)
      if (seq !== this._previewSeq) return // 丢弃过期响应（防竞态覆盖）
      this.setData({
        preview: p,
        coupons: p.availableCoupons || [],
        autoCouponName: p.couponName || '' // 后端直接返回实际使用的券名
      })
    } catch (e) {
      // 预览失败不阻断点单，购物车栏回退展示原价
    }
  },

  openCouponSheet() { this.setData({ showCouponSheet: true }) },
  closeCouponSheet() { this.setData({ showCouponSheet: false }) },
  pickCoupon(e) {
    const raw = e.currentTarget.dataset.id
    const id = (raw === undefined || raw === null || raw === '') ? 0 : Number(raw)
    console.log('[coupon] 点击券 id =', id, 'raw =', raw)
    if (id > 0) {
      const c = (this.data.coupons || []).find(x => Number(x.userCouponId) === id)
      if (c && c.usable === false) {
        return wx.showToast({ title: c.unusableReason || '该优惠券当前不可用', icon: 'none' })
      }
    }
    this.setData({ couponId: id, showCouponSheet: false })
    // 与确认页共享选择
    try { wx.setStorageSync(storageKeys.pickCoupon, String(id)) } catch (err) { /* 忽略 */ }
    // 显式传入本次选择的 id，避免依赖 setData 时序
    this.refreshPreview(id)
  },

  measureTops() {
    const q = wx.createSelectorQuery().in(this)
    q.selectAll('.sec').boundingClientRect()
    q.select('.list-scroll').boundingClientRect()
    q.select('.list-scroll').scrollOffset()
    q.exec(res => {
      const list = res[0] || []
      const container = res[1] || { top: 0 }
      const offset = (res[2] || {}).scrollTop || 0
      this.tops = list.map(r => r.top - container.top + offset)
    })
  },

  onCatTap(e) {
    const idx = e.currentTarget.dataset.index
    const cat = this.data.categories[idx]
    if (!cat) return
    this.setData({ currentCat: idx, intoView: 'cat-' + cat.id, lockScroll: true })
    setTimeout(() => { this.lockScroll = false }, 400)
  },

  onListScroll(e) {
    if (this.lockScroll) return
    if (!this.tops || !this.tops.length) return
    const top = e.detail.scrollTop
    let idx = 0
    for (let i = 0; i < this.tops.length; i++) {
      if (top + 10 >= this.tops[i]) idx = i
      else break
    }
    if (idx !== this.data.currentCat) this.setData({ currentCat: idx })
  },

  goStore() { wx.navigateTo({ url: '/pages/store/store' }) },

  goProduct(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: '/pages/product/product?id=' + id + '&storeId=' + this.storeId })
  },

  goCart() { wx.navigateTo({ url: '/pages/cart/cart?storeId=' + this.storeId }) },

  /** 套餐一键加购（不进商品详情） */
  async addCombo(e) {
    const comboId = e.currentTarget.dataset.id
    try {
      const cart = await api.cartAdd({ storeId: this.storeId, comboId, quantity: 1 })
      this.setData({ cart, cartEmpty: !(cart && cart.totalQuantity > 0) })
      this.refreshPreview()
      wx.showToast({ title: '已加入购物车', icon: 'success' })
    } catch (err) {
      // request 封装已统一 toast 业务错误
    }
  },

  onImgErr(e) {
    const key = e.currentTarget.dataset.key || e.currentTarget.dataset.id
    this.setData({ ['imgErr.' + key]: true })
  }
})
