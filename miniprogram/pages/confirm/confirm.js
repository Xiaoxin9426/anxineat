const api = require('../../utils/api')
const storeUtil = require('../../utils/store')
const { priceText, formatServerTime, formatShort, uuid, pad2 } = require('../../utils/format')
const { storageKeys } = require('../../config/index')

Page({
  data: {
    storeId: 0,
    store: null,
    orderType: 'PICKUP',     // PICKUP | DELIVERY
    fetchMode: 'NOW',        // NOW | BOOK
    fetchTime: '',
    address: null,
    addressList: [],
    addresses: [],
    remark: '',
    couponId: 0,
    coupons: [],
    usePoint: false,
    pointUsable: 0,
    pointDeductAmount: 0,
    pointBalance: 0,
    preview: null,           // 最新试算结果
    loading: true,
    submitting: false,
    showCouponSheet: false,
    autoCouponId: 0,         // 系统自动匹配到的最优券
    autoCouponName: '',      // 最优券名称（用于展示）
    seq: 0,                  // preview 请求序号
    now: '',                 // picker 起始时间
    // 预约时段
    slotDates: [],
    slotDate: '',
    slots: [],
    slotStart: '',
    selectedWait: 0
  },

  onLoad(q) {
    this.setData({ storeId: Number(q.storeId) || (storeUtil.getCurrent() || {}).id || 0 })
    // picker 不允许选历史时间，给当前时间作为最小值
    const n = new Date()
    this.setData({ now: n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate()) + ' ' + pad2(n.getHours()) + ':' + pad2(n.getMinutes()) })
  },

  async onShow() {
    if (!this.data.storeId) return
    const store = storeUtil.getCurrent()
    // 渠道受 store 支持限制
    let orderType = this.data.orderType
    if (store && !store.supportPickup) orderType = 'DELIVERY'
    if (store && !store.supportDelivery) orderType = 'PICKUP'
    this.setData({ store, orderType })
    // 取用户选过的地址
    const pick = wx.getStorageSync(storageKeys.pickAddress) || null
    if (pick) {
      wx.removeStorageSync(storageKeys.pickAddress)
      this.setData({ address: pick })
    }
    const pickCoupon = wx.getStorageSync(storageKeys.pickCoupon)
    if (pickCoupon !== undefined && pickCoupon !== '') {
      // 与点单页共享选择（不删除，返回点单页后仍保持一致）
      this.setData({ couponId: Number(pickCoupon) })
    }
    // 加载地址列表（即便暂不显示，以便切回外卖时能立即渲染）
    try {
      const list = await api.addressList()
      const def = (list || []).find(a => a.isDefault) || (list || [])[0] || null
      this.setData({ addressList: list || [], addresses: list || [] })
      if (!this.data.address && def && this.data.orderType === 'DELIVERY') this.setData({ address: def })
    } catch (e) {}
    await this.recalc()
  },

  /** 任何参数变化都要重新试算 */
  async recalc() {
    if (!this.data.storeId) return
    const seq = ++this.data.seq
    const data = {
      storeId: this.data.storeId,
      orderType: this.data.orderType,
      fromCart: true,
      // 0 = 让后端自动选最优券；-1 = 不使用；>0 = 指定券
      userCouponId: this.data.couponId !== 0 ? this.data.couponId : undefined,
      usePoint: this.data.usePoint || false,
      addressId: this.data.address ? this.data.address.id : undefined
    }
    this.setData({ loading: true })
    try {
      const p = await api.preview(data)
      if (seq !== this.data.seq) return // 已被新请求覆盖
      const coupons = p.availableCoupons || []
      this.setData({
        preview: p,
        coupons,
        autoCouponId: p.bestCouponId || 0,
        autoCouponName: p.couponName || '',
        pointUsable: p.pointUsable || 0,
        pointDeductAmount: p.pointDeductAmount || 0,
        pointBalance: p.pointAvailable || 0,
        loading: false
      })
    } catch (e) {
      if (seq !== this.data.seq) return
      this.setData({ loading: false, preview: null })
    }
  },

  onSwitchType(e) {
    const t = e.currentTarget.dataset.type
    if (t === this.data.orderType) return
    if (t === 'PICKUP' && !this.data.store.supportPickup) return
    if (t === 'DELIVERY' && !this.data.store.supportDelivery) return
    this.setData({ orderType: t })
    if (t === 'DELIVERY' && !this.data.address && this.data.addressList.length) {
      const def = this.data.addressList.find(a => a.isDefault) || this.data.addressList[0]
      this.setData({ address: def })
    }
    this.recalc()
  },

  onSwitchFetch(e) {
    const m = e.currentTarget.dataset.mode
    if (m === this.data.fetchMode) return
    this.setData({ fetchMode: m, slotStart: '', selectedWait: 0 })
    if (m === 'BOOK') this.initSlots()
  },

  /** 初始化今天/明天两个日期并加载首个日期时段 */
  async initSlots() {
    const fmt = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
    const today = new Date()
    const tomorrow = new Date(today.getTime() + 86400000)
    const dates = [
      { date: fmt(today), label: '今天' },
      { date: fmt(tomorrow), label: '明天' }
    ]
    const date = this.data.slotDate || dates[0].date
    this.setData({ slotDates: dates, slotDate: date })
    await this.loadSlots(date)
  },

  /** 加载指定日可用时段（只展示未约满的） */
  async loadSlots(date) {
    try {
      const list = await api.storeSlots(this.data.storeId, { date, orderType: this.data.orderType })
      const avail = (list || []).filter(s => !s.full)
      const still = avail.some(s => s.slotStart === this.data.slotStart)
      this.setData({
        slots: avail,
        slotStart: still ? this.data.slotStart : '',
        selectedWait: still ? this.data.selectedWait : 0
      })
    } catch (e) {
      this.setData({ slots: [] })
    }
  },

  onPickSlotDate(e) {
    const date = e.currentTarget.dataset.date
    if (date === this.data.slotDate) return
    this.setData({ slotDate: date, slotStart: '', selectedWait: 0 })
    this.loadSlots(date)
  },

  onPickSlot(e) {
    const start = e.currentTarget.dataset.start
    const s = this.data.slots.find(x => x.slotStart === start)
    this.setData({ slotStart: start, selectedWait: s ? (s.estimatedWaitMinutes || 0) : 0 })
  },

  onRemark(e) { this.setData({ remark: e.detail.value }) },

  onTogglePoint(e) {
    this.setData({ usePoint: e.detail.value })
    this.recalc()
  },

  pickAddress() {
    wx.navigateTo({ url: '/pages/address/address?from=confirm&selectedId=' + (this.data.address ? this.data.address.id : '') })
  },

  addAddress() {
    wx.navigateTo({ url: '/pages/addressEdit/addressEdit' })
  },

  openCouponSheet() { this.setData({ showCouponSheet: true }) },
  closeCouponSheet() { this.setData({ showCouponSheet: false }) },
  pickCoupon(e) {
    const raw = e.currentTarget.dataset.id
    // 0 = 自动最优；-1 = 不使用；>0 = 指定券
    const id = (raw === undefined || raw === null || raw === '') ? 0 : Number(raw)
    if (id > 0) {
      const c = (this.data.coupons || []).find(x => Number(x.userCouponId) === id)
      if (c && c.usable === false) {
        return wx.showToast({ title: c.unusableReason || '该优惠券当前不可用', icon: 'none' })
      }
    }
    this.setData({ couponId: id, showCouponSheet: false })
    // 回写共享选择，返回点单页时保持一致
    try { wx.setStorageSync(storageKeys.pickCoupon, String(id)) } catch (err) { /* 忽略 */ }
    this.recalc()
  },

  async submit() {
    if (this.data.submitting) return
    const p = this.data.preview
    if (!p) return
    // 校验
    if (this.data.orderType === 'DELIVERY' && !this.data.address) {
      return wx.showToast({ title: '请选择收货地址', icon: 'none' })
    }
    if (this.data.fetchMode === 'BOOK' && !this.data.slotStart) {
      return wx.showToast({ title: '请选择取餐时段', icon: 'none' })
    }
    if (p.payAmount == null) return
    this.setData({ submitting: true })
    try {
      const data = {
        storeId: this.data.storeId,
        orderType: this.data.orderType,
        fromCart: true,
        // 自动模式下显式带上预览选中的券，保证预览与下单使用的是同一张
        userCouponId: this.data.couponId !== 0
          ? this.data.couponId
          : (this.data.autoCouponId || undefined),
        usePoint: !!this.data.usePoint,
        addressId: this.data.address ? this.data.address.id : undefined,
        remark: this.data.remark || '',
        expectTime: this.data.fetchMode === 'BOOK' && this.data.slotStart
          ? this.data.slotDate + ' ' + this.data.slotStart + ':00' : undefined,
        idempotentKey: 'ax-' + uuid()
      }
      const r = await api.createOrder(data)
      wx.redirectTo({
        url: '/pages/payment/payment?orderId=' + r.orderId
      })
    } catch (e) {
      // 业务码已自动 toast
    } finally {
      this.setData({ submitting: false })
    }
  }
})
