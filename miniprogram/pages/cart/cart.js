const api = require('../../utils/api')
const storeUtil = require('../../utils/store')
const ph = require('../../utils/placeholder')
const { priceText, safeJson } = require('../../utils/format')
const { storageKeys } = require('../../config/index')

/** 购物车条目加工：解析规格/小料快照为可读文本 */
function decorate(cart) {
  const items = (cart.items || []).map(it => {
    const spec = safeJson(it.specSnapshot, [])
    const top = safeJson(it.toppingSnapshot, [])
    return Object.assign({}, it, {
      specText: spec.map(s => s.label).join(' / '),
      topText: top.map(t => t.name + ' x' + t.count).join(' / ')
    })
  })
  return { cart: Object.assign({}, cart, { items }), items }
}

Page({
  data: {
    storeId: 0,
    store: null,
    cart: null,
    loading: true,
    unavail: [],
    // 优惠试算：自动匹配最优券 + 优惠后价格
    preview: null,
    coupons: [],
    couponId: 0,          // 0=自动最优；-1=不使用；>0=指定券
    autoCouponName: '',
    showCouponSheet: false
  },

  onLoad(q) {
    this.setData({ storeId: Number(q.storeId) || (storeUtil.getCurrent() || {}).id || 0 })
    this._previewSeq = 0
    this.syncCouponFromStorage()
  },
  onShow() {
    this.syncCouponFromStorage()
    this.load()
  },

  /** 与点单页/确认页共享券选择 */
  syncCouponFromStorage() {
    try {
      const saved = wx.getStorageSync(storageKeys.pickCoupon)
      if (saved !== undefined && saved !== '' && Number(saved) !== this.data.couponId) {
        this.setData({ couponId: Number(saved) })
      }
    } catch (e) { /* 忽略 */ }
  },

  async load() {
    if (!this.data.storeId) { this.setData({ loading: false }); return }
    this.setData({ loading: true })
    try {
      const raw = await api.cart(this.data.storeId)
      const { cart, items } = decorate(raw)
      this.setData({
        cart,
        unavail: items.filter(it => !it.available),
        store: storeUtil.getCurrent(),
        loading: false
      })
      if (cart && cart.totalQuantity > 0) this.refreshPreview()
      else this.setData({ preview: null, coupons: [] })
    } catch (e) {
      this.setData({ loading: false })
    }
  },

  /** 购物车变化/换券后刷新试算（自动选最优券） */
  async refreshPreview(couponId) {
    if (!this.data.storeId) return
    // (|| 0) 兜底，避免未初始化时 ++undefined 得到 NaN 导致结果被永久丢弃
    this._previewSeq = (this._previewSeq || 0) + 1
    const seq = this._previewSeq
    const cid = (couponId === undefined) ? this.data.couponId : couponId
    console.log('[cart] 试算请求 storeId=', this.data.storeId, 'userCouponId=', cid === 0 ? 'auto' : cid)
    try {
      const p = await api.preview({
        storeId: this.data.storeId,
        orderType: 'PICKUP',
        fromCart: true,
        userCouponId: cid !== 0 ? cid : undefined,
        usePoint: false
      })
      console.log('[cart] 试算返回 券名=', p && p.couponName,
        '抵扣=', p && p.couponAmount, '应付=', p && p.payAmount)
      if (seq !== this._previewSeq) return // 丢弃过期响应
      this.setData({
        preview: p,
        coupons: p.availableCoupons || [],
        autoCouponName: p.couponName || ''
      })
    } catch (e) {
      // 预览失败不阻断结算，回退展示原价
    }
  },

  openCouponSheet() { this.setData({ showCouponSheet: true }) },
  closeCouponSheet() { this.setData({ showCouponSheet: false }) },
  pickCoupon(e) {
    const raw = e.currentTarget.dataset.id
    const id = (raw === undefined || raw === null || raw === '') ? 0 : Number(raw)
    if (id > 0) {
      const c = (this.data.coupons || []).find(x => Number(x.userCouponId) === id)
      if (c && c.usable === false) {
        return wx.showToast({ title: c.unusableReason || '该优惠券当前不可用', icon: 'none' })
      }
    }
    this.setData({ couponId: id, showCouponSheet: false })
    try { wx.setStorageSync(storageKeys.pickCoupon, String(id)) } catch (err) { /* 忽略 */ }
    this.refreshPreview(id)
  },

  async onQty(e) {
    const { id, op } = e.currentTarget.dataset
    const it = (this.data.cart.items || []).find(x => String(x.id) === String(id))
    if (!it) return
    const next = it.quantity + (op === 'inc' ? 1 : -1)
    if (next < 0) return
    if (next > (it.maxQuantity || 99)) return wx.showToast({ title: '已达最大购买量', icon: 'none' })
    try {
      const raw = await api.cartUpdate(it.id, { quantity: next })
      const { cart, items } = decorate(raw)
      this.setData({ cart, unavail: items.filter(x => !x.available) })
      this.refreshPreview()
    } catch (err) {}
  },

  async onDelete(e) {
    const id = e.currentTarget.dataset.id
    try {
      const raw = await api.cartDelete(id)
      const { cart, items } = decorate(raw)
      this.setData({ cart, unavail: items.filter(x => !x.available) })
      this.refreshPreview()
    } catch (err) {}
  },

  onClear() {
    wx.showModal({
      title: '清空购物车',
      content: '将清空当前门店所有商品，确定吗？',
      success: async (r) => {
        if (!r.confirm) return
        try {
          await api.cartClear(this.data.storeId)
          this.load()
        } catch (e) {}
      }
    })
  },

  goConfirm() {
    if (this.data.unavail.length) {
      return wx.showToast({ title: '请移除不可用商品', icon: 'none' })
    }
    if (!this.data.cart || this.data.cart.totalQuantity <= 0) {
      return wx.showToast({ title: '购物车为空', icon: 'none' })
    }
    wx.navigateTo({ url: '/pages/confirm/confirm?storeId=' + this.data.storeId })
  }
})
