const api = require('../../utils/api')
const storeUtil = require('../../utils/store')
const { getApiBase, getEnvName } = require('../../config/index')
const { distanceText, priceText } = require('../../utils/format')

// 定位缓存：5 分钟内复用，避免重复定位与逆地理（省电、省腾讯配额）
const LOC_KEY = 'anxineat_location_v1'
const LOC_TTL_MS = 5 * 60 * 1000
const DEFAULT_CITY = '郑州市'

function readLocationCache() {
  try {
    const c = wx.getStorageSync(LOC_KEY)
    if (c && c.lat && c.lng && c.ts && Date.now() - c.ts < LOC_TTL_MS) return c
  } catch (e) { /* 存储异常忽略 */ }
  return null
}

function saveLocationCache(lat, lng, city) {
  try {
    wx.setStorageSync(LOC_KEY, { lat, lng, city, ts: Date.now() })
  } catch (e) { /* 存储异常忽略 */ }
}

/** 门店排序：上次到店置顶 > 营业中 > 距离近 */
function sortStores(list, currentStoreId) {
  const arr = (list || []).slice()
  arr.sort((a, b) => {
    const aLast = String(a.id) === String(currentStoreId) ? 0 : 1
    const bLast = String(b.id) === String(currentStoreId) ? 0 : 1
    if (aLast !== bLast) return aLast - bLast
    const aOpen = a.openNow ? 0 : 1
    const bOpen = b.openNow ? 0 : 1
    if (aOpen !== bOpen) return aOpen - bOpen
    const ad = a.distanceKm == null ? Number.MAX_SAFE_INTEGER : a.distanceKm
    const bd = b.distanceKm == null ? Number.MAX_SAFE_INTEGER : b.distanceKm
    return ad - bd
  })
  return arr
}

Page({
  data: {
    stores: [],
    keyword: '',
    city: DEFAULT_CITY,
    cities: [],
    cityIndex: 0,
    locating: false,
    loading: true,
    currentStoreId: 0,
    // 地图
    mapMarkers: [],
    mapLat: 0,
    mapLng: 0,
    // 加载失败原因（非空时页面显示错误态 + 重试按钮，杜绝静默空列表）
    error: ''
  },

  onLoad() {
    this.loadCities()
    this.bootstrap()
  },

  onShow() {
    const cur = (storeUtil.getCurrent() || {}).id || 0
    if (cur !== this.data.currentStoreId && this.data.stores.length) {
      // 在其他入口切换过门店：回来时重排（上次到店置顶）
      this.setData({ currentStoreId: cur, stores: sortStores(this.data.stores, cur) })
    } else {
      this.setData({ currentStoreId: cur })
    }
  },

  /** 首屏：优先用 5 分钟内缓存定位，否则自动定位一次（失败静默降级，不打扰） */
  async bootstrap() {
    const cached = readLocationCache()
    if (cached) {
      if (cached.city) this.syncCity(cached.city)
      await this.load(cached.lat, cached.lng, cached.city)
      return
    }
    this.locate(true)
  },

  /** 城市列表（来自已上线门店），并保证当前城市在列表中 */
  async loadCities() {
    try {
      const list = await api.storeCities()
      const cities = Array.isArray(list) ? list.slice() : []
      this.setData({ cities })
      this.syncCity(this.data.city)
    } catch (e) {
      this.setData({ cities: [this.data.city] })
    }
  },

  /** 同步当前城市与 picker 索引（城市不在列表时插到首位） */
  syncCity(city) {
    if (!city) return
    const cities = this.data.cities.slice()
    let idx = cities.indexOf(city)
    if (idx < 0) {
      cities.unshift(city)
      idx = 0
    }
    this.setData({ city, cities, cityIndex: idx })
  },

  /** 手动切换城市：清空定位上下文（原坐标属于原城市），按城市重新查询 */
  onPickCity(e) {
    const idx = Number(e.detail.value)
    const city = this.data.cities[idx]
    if (!city || city === this.data.city) return
    this.lastLoc = null
    this._suggestedCity = ''
    this.syncCity(city)
    this.load(null, null, city)
  },

  /**
   * 定位 → 逆地理编码（拿真实城市）→ 按城市+经纬度匹配附近门店。
   * @param {boolean} silent 自动定位为 true（失败静默降级）；用户点击为 false（失败给引导）
   */
  locate(silent) {
    this.setData({ locating: true })
    wx.getLocation({
      type: 'gcj02',
      success: async (res) => {
        const lat = res.latitude
        const lng = res.longitude
        let city = this.data.city
        try {
          const geo = await api.reverseGeo(lat, lng)
          if (geo && geo.city) {
            city = geo.city
            this.syncCity(city)
          }
        } catch (e) {
          // 逆地理失败不阻断，沿用当前城市
        }
        getApp().globalData.location = { lat, lng, ts: Date.now() }
        saveLocationCache(lat, lng, city)
        await this.load(lat, lng, city)
      },
      fail: (err) => {
        if (silent) {
          this.load()
        } else {
          this.handleLocateFail(err)
        }
      },
      complete: () => this.setData({ locating: false })
    })
  },

  /** 用户主动定位失败：区分「曾拒绝授权」与其它，给出可操作引导 */
  handleLocateFail(err) {
    const goSearch = () => this.load()
    wx.getSetting({
      success: (res) => {
        const status = res.authSetting && res.authSetting['scope.userLocation']
        if (status === false) {
          wx.showModal({
            title: '定位权限未开启',
            content: '开启定位后可为你推荐最近的门店',
            confirmText: '去开启',
            cancelText: '稍后',
            success: (r) => {
              if (r.confirm) {
                wx.openSetting({ complete: () => goSearch() })
              } else {
                goSearch()
              }
            }
          })
        } else {
          const msg = (err && err.errMsg) || ''
          wx.showToast({
            title: /system|auth deny|deny/i.test(msg) ? '系统定位未开启，按城市搜索' : '定位失败，按城市搜索',
            icon: 'none'
          })
          goSearch()
        }
      },
      fail: () => {
        wx.showToast({ title: '定位失败，按城市搜索', icon: 'none' })
        goSearch()
      }
    })
  },

  /** 用户点击「附近门店」：强制重新定位（跳过缓存） */
  onLocate() { this.locate(false) },

  async load(lat, lng, city) {
    // 未显式传坐标时（搜索/重试），沿用最近一次定位，保持距离上下文
    if (lat == null && this.lastLoc) {
      lat = this.lastLoc.lat
      lng = this.lastLoc.lng
      city = city || this.lastLoc.city
    } else if (lat != null && lng != null) {
      this.lastLoc = { lat, lng, city: city || this.data.city }
    }
    const usedCity = city || this.data.city
    this.setData({ loading: true, error: '' })
    try {
      const params = { city: usedCity }
      if (lat && lng) { params.lat = lat; params.lng = lng }
      if (this.data.keyword) params.keyword = this.data.keyword
      const list = await api.nearbyStore(params)
      const curId = (storeUtil.getCurrent() || {}).id || this.data.currentStoreId
      const stores = sortStores(list, curId)
      this.setData(Object.assign({ stores, loading: false }, this.buildMap(stores)))
      // 非默认城市无门店：引导切回有门店的城市（同一城市只提示一次）
      if (!stores.length && !this.data.keyword && usedCity !== DEFAULT_CITY && this._suggestedCity !== usedCity) {
        this._suggestedCity = usedCity
        this.suggestDefaultCity(usedCity)
      }
    } catch (e) {
      // 真机连不上后端（localhost 指向手机自身 / 换了 WiFi 后 IP 变动）时给出可行动的提示
      this.setData({
        stores: [],
        mapMarkers: [],
        loading: false,
        error: '无法连接后端服务 ' + getApiBase() + '（' + getEnvName() + '）。请确认：① 手机与电脑连同一 WiFi；② config/index.js 的 LAN_HOST 为电脑当前局域网 IP，或用 setApiBase() 覆盖；③ 开发者工具已勾选「不校验合法域名」。'
      })
    }
  },

  /** 根据门店坐标生成地图标记，中心优先取用户定位 */
  buildMap(stores) {
    const withCoord = (stores || []).filter(s => s.lat != null && s.lng != null)
    if (!withCoord.length) {
      return { mapMarkers: [], mapLat: 0, mapLng: 0 }
    }
    const markers = withCoord.map(s => ({
      id: Number(s.id),
      latitude: Number(s.lat),
      longitude: Number(s.lng),
      width: 26,
      height: 26,
      callout: {
        content: s.name,
        color: '#333333',
        fontSize: 11,
        borderRadius: 4,
        padding: 4,
        display: 'ALWAYS'
      }
    }))
    const loc = getApp().globalData.location || this.lastLoc
    const center = (loc && loc.lat) ? loc : withCoord[0]
    return { mapMarkers: markers, mapLat: Number(center.lat), mapLng: Number(center.lng) }
  },

  /** 当前城市无门店时的引导 */
  suggestDefaultCity(city) {
    wx.showModal({
      title: '当前城市暂无门店',
      content: '「' + city + '」暂时没有门店，切换到' + DEFAULT_CITY + '看看？',
      confirmText: '切换',
      cancelText: '留在此处',
      success: (r) => {
        if (r.confirm) {
          this.lastLoc = null
          this.syncCity(DEFAULT_CITY)
          this.load(null, null, DEFAULT_CITY)
        }
      }
    })
  },

  onRetry() {
    const cached = readLocationCache()
    if (cached) this.load(cached.lat, cached.lng, cached.city)
    else this.load(null, null, this.data.city)
  },

  onSearch(e) {
    this.setData({ keyword: e.detail.value })
    this.load()
  },

  onClearSearch() {
    this.setData({ keyword: '' })
    this.load()
  },

  /** 卡片点击 / 地图标记点击共用 */
  async selectStore(id) {
    // 字符串化比较，规避 dataset 在部分基础库下退化为 string 的类型陷阱
    const target = (this.data.stores || []).find(s => String(s.id) === String(id))
    if (!target) return
    if (target.businessStatus === 0 || !target.openNow) {
      return wx.showToast({ title: target.closedReason || '门店暂未营业', icon: 'none' })
    }
    try {
      const ok = await storeUtil.switchTo(target, this)
      if (!ok) return
      wx.showToast({ title: '已切换门店', icon: 'success' })
      setTimeout(() => {
        wx.switchTab({ url: '/pages/menu/menu' })
      }, 600)
    } catch (err) {
      // 任何异常都必须有反馈，绝不静默失败
      wx.showToast({ title: (err && err.message) || '切换失败，请重试', icon: 'none' })
    }
  },

  onPick(e) { return this.selectStore(e.currentTarget.dataset.id) },

  onMarkerTap(e) { return this.selectStore(e.detail.markerId) },

  /** 导航到门店（打开微信内置地图） */
  onNavigate(e) {
    const id = e.currentTarget.dataset.id
    const s = (this.data.stores || []).find(x => String(x.id) === String(id))
    if (!s || s.lat == null || s.lng == null) {
      return wx.showToast({ title: '该门店暂无坐标', icon: 'none' })
    }
    wx.openLocation({
      latitude: Number(s.lat),
      longitude: Number(s.lng),
      name: s.name,
      address: s.address || '',
      scale: 16
    })
  }
})
