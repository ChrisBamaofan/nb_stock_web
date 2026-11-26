<script setup lang="ts">
import { ref, onMounted, computed, watch, markRaw, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Star, StarFilled } from '@element-plus/icons-vue'
import {
  getStockDetail, getKline, getStockList, getForecastPool,
  getRecommend, getRecommendList, saveRecommend, cancelRecommend, getStockConcepts,
  type StockBasicInfo, type KlineRow, type ForecastPoolRow, type StockRecommend,
} from '../../api/stock'
import { getReportList } from '../../api/finance'
import * as echarts from 'echarts/core'
import { BarChart, LineChart, CandlestickChart } from 'echarts/charts'
import {
  TitleComponent, TooltipComponent, LegendComponent,
  GridComponent, DataZoomComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'

echarts.use([
  BarChart, LineChart, CandlestickChart,
  TitleComponent, TooltipComponent, LegendComponent, GridComponent, DataZoomComponent,
  CanvasRenderer,
])

const route = useRoute()
const router = useRouter()
const stockId = computed(() => route.params.stockId as string)
const fromSource = computed(() => (route.query.from as string) || 'list')
/** 时光隧道截止日：有值时行情/财报不可晚于该日 */
const tunnelAsOf = computed(() => {
  const v = String(route.query.asOf || '').trim()
  return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.substring(0, 10) : ''
})
function parseKlineScope(v: unknown, fallback: string) {
  const s = String(v || '')
  return ['day', 'week', 'month', 'quarter', 'year'].includes(s) ? s : fallback
}
const activeTab = ref(
  ['basic', 'kline', 'finance'].includes(String(route.query.tab || ''))
    ? String(route.query.tab)
    : 'basic',
)
const loading = ref(false)
const stockInfo = ref<StockBasicInfo | null>(null)

// ---- sidebar ----
interface SidebarItem { stockId: string; stockName: string; industry?: string }
const sidebarItemsRaw = ref<SidebarItem[]>([])
const sidebarLoading = ref(false)
const sidebarListRef = ref<HTMLElement | null>(null)
const poolFavoritesOnly = ref(false)
const favoriteIdSet = ref<Set<string>>(new Set())
const sidebarKeyword = ref((route.query.keyword as string) || '')
let sidebarSearchTimer: ReturnType<typeof setTimeout> | undefined

async function loadFavoriteIdSet() {
  try {
    const { data: res } = await getRecommendList()
    const next = new Set<string>()
    if (res.code === 200 && Array.isArray(res.data)) {
      for (const r of res.data) {
        if (r?.stockId && r.status === 1) next.add(r.stockId)
      }
    }
    favoriteIdSet.value = next
  } catch {
    favoriteIdSet.value = new Set()
  }
}

const sidebarDisplayItems = computed(() => {
  let raw = sidebarItemsRaw.value
  if (fromSource.value === 'pool' && poolFavoritesOnly.value) {
    raw = raw.filter((i) => favoriteIdSet.value.has(i.stockId))
  }
  const kw = sidebarKeyword.value.trim().toLowerCase()
  if (!kw) return raw
  return raw.filter(
    (i) =>
      String(i.stockId).toLowerCase().includes(kw) ||
      String(i.stockName || '').toLowerCase().includes(kw),
  )
})

/** 列表来源：远程按关键字搜；精选池：仅本地过滤当前周 */
async function searchSidebarRemote() {
  if (fromSource.value === 'pool') return
  sidebarLoading.value = true
  try {
    const kw = sidebarKeyword.value.trim() || undefined
    const { data: res } = await getStockList(kw, 1, 50)
    if (res.code === 200 && res.data) {
      sidebarItemsRaw.value = (res.data.rows || []).map((s: StockBasicInfo) => ({
        stockId: s.stockId, stockName: s.stockName, industry: s.industry,
      }))
    }
  } catch (e: any) {
    console.warn('侧边栏搜索失败', e)
  } finally {
    sidebarLoading.value = false
  }
}

function onSidebarSearchInput() {
  if (fromSource.value === 'pool') return
  clearTimeout(sidebarSearchTimer)
  sidebarSearchTimer = setTimeout(() => { void searchSidebarRemote() }, 350)
}

function onSidebarSearchEnter() {
  clearTimeout(sidebarSearchTimer)
  void searchSidebarRemote()
}

function onSidebarSearchClear() {
  sidebarKeyword.value = ''
  clearTimeout(sidebarSearchTimer)
  void searchSidebarRemote()
}

async function togglePoolFavoritesOnly() {
  poolFavoritesOnly.value = !poolFavoritesOnly.value
  if (poolFavoritesOnly.value) await loadFavoriteIdSet()
}

async function loadSidebar() {
  sidebarLoading.value = true
  try {
    if (fromSource.value === 'pool' || fromSource.value === 'desk') {
      const week = (route.query.week as string) || ''
      if (!week) return
      // 交易台侧栏与池一致：默认 S1
      const { data: res } = await getForecastPool(week, fromSource.value === 'desk' ? 'S1' : undefined)
      if (res.code === 200 && res.data) {
        sidebarItemsRaw.value = (res.data.rows || []).map((r: ForecastPoolRow) => ({
          stockId: r.stockId, stockName: r.stockName || r.stockId, industry: r.industry,
        }))
      }
    } else {
      const kw = (route.query.keyword as string) || undefined
      const page = parseInt((route.query.page as string) || '1') || 1
      const { data: res } = await getStockList(kw, page, 50)
      if (res.code === 200 && res.data) {
        sidebarItemsRaw.value = (res.data.rows || []).map((s: StockBasicInfo) => ({
          stockId: s.stockId, stockName: s.stockName, industry: s.industry,
        }))
      }
    }
  } catch (e: any) { console.warn('加载侧边栏失败', e) }
  finally { sidebarLoading.value = false }
}

async function switchStock(item: SidebarItem) {
  if (item.stockId === stockId.value) return
  await router.replace({ path: '/stock/detail/' + item.stockId, query: { ...route.query } })
}

async function focusActiveSidebarItem() {
  await nextTick()
  const root = sidebarListRef.value
  if (!root) return
  const el = root.querySelector('.sidebar-item.active') as HTMLElement | null
  el?.focus({ preventScroll: true })
}

async function onSidebarItemClick(item: SidebarItem) {
  await switchStock(item)
  await focusActiveSidebarItem()
}

async function onSidebarItemKeydown(e: KeyboardEvent, idx: number) {
  const list = sidebarDisplayItems.value
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (idx >= list.length - 1) return
    await switchStock(list[idx + 1])
    await focusActiveSidebarItem()
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (idx <= 0) return
    await switchStock(list[idx - 1])
    await focusActiveSidebarItem()
  }
}

// ---- concepts ----
const conceptPlates = ref<string[]>([])

async function loadConcepts() {
  try {
    const { data: res } = await getStockConcepts(stockId.value)
    conceptPlates.value = (res.code === 200 && res.data) ? res.data : []
  } catch { conceptPlates.value = [] }
}

// ---- recommend / favorite ----
const recommendInfo = ref<StockRecommend | null>(null)
const isFavorited = computed(() => !!recommendInfo.value && recommendInfo.value.status === 1)
const showRecommendDialog = ref(false)
const recommendForm = ref({ recommendReason: '', recommendStar: 3, riskLevel: 3 })

async function loadRecommend() {
  try {
    const { data: res } = await getRecommend(stockId.value)
    if (res.code === 200) recommendInfo.value = res.data || null
    else recommendInfo.value = null
  } catch { recommendInfo.value = null }
}

function openRecommendDialog() {
  if (isFavorited.value && recommendInfo.value) {
    recommendForm.value = {
      recommendReason: recommendInfo.value.recommendReason || '',
      recommendStar: recommendInfo.value.recommendStar || 3,
      riskLevel: recommendInfo.value.riskLevel || 3,
    }
  } else {
    recommendForm.value = { recommendReason: '', recommendStar: 3, riskLevel: 3 }
  }
  showRecommendDialog.value = true
}

async function submitRecommend() {
  try {
    await saveRecommend({
      stockId: stockId.value,
      ...recommendForm.value,
    })
    ElMessage.success('收藏成功')
    showRecommendDialog.value = false
    await loadRecommend()
    await loadFavoriteIdSet()
  } catch (e: any) {
    ElMessage.error('收藏失败: ' + (e.message || e))
  }
}

async function handleCancelRecommend() {
  try {
    await cancelRecommend(stockId.value)
    ElMessage.success('已取消收藏')
    recommendInfo.value = null
    await loadFavoriteIdSet()
  } catch (e: any) {
    ElMessage.error('取消失败: ' + (e.message || e))
  }
}

// ---- kline ----
const KLINE_INIT = 250
const KLINE_PAGE = 50
const klineScope = ref(parseKlineScope(route.query.scope, 'day'))
const klineLoading = ref(false)
const klineLoadingMore = ref(false)
const klineHasMore = ref(true)
const klineData = ref<KlineRow[]>([])
const savedZoom = ref<{ start: number; end: number } | null>(null)

const scopeOptions = [
  { value: 'day', label: '日K' },
  { value: 'week', label: '周K' },
  { value: 'month', label: '月K' },
  { value: 'quarter', label: '季K' },
  { value: 'year', label: '年K' },
]

// ---- dual kline ----
const dualMode = ref(route.query.dual === '1' || route.query.dual === 'true')
const klineScope2 = ref(parseKlineScope(route.query.scope2, 'week'))
const klineLoading2 = ref(false)
const klineLoadingMore2 = ref(false)
const klineHasMore2 = ref(true)
const klineData2 = ref<KlineRow[]>([])
const savedZoom2 = ref<{ start: number; end: number } | null>(null)

function rowDate(r: KlineRow) {
  return (r.date || '').substring(0, 10)
}

async function fetchKline(preserveZoom = false) {
  if (!preserveZoom) savedZoom.value = null
  klineHasMore.value = true
  klineLoading.value = true
  try {
    const { data: res } = await getKline(
      stockId.value, klineScope.value, KLINE_INIT, undefined, tunnelAsOf.value || undefined,
    )
    const rows = (res.code === 200 && res.data) ? res.data.rows || [] : []
    klineData.value = rows
    klineHasMore.value = rows.length >= KLINE_INIT
  } catch (e: any) {
    ElMessage.error('加载K线失败: ' + (e.message || e))
    klineData.value = []
    klineHasMore.value = false
  } finally { klineLoading.value = false }
}

async function fetchKline2(preserveZoom = false) {
  if (!preserveZoom) savedZoom2.value = null
  klineHasMore2.value = true
  klineLoading2.value = true
  try {
    const { data: res } = await getKline(
      stockId.value, klineScope2.value, KLINE_INIT, undefined, tunnelAsOf.value || undefined,
    )
    const rows = (res.code === 200 && res.data) ? res.data.rows || [] : []
    klineData2.value = rows
    klineHasMore2.value = rows.length >= KLINE_INIT
  } catch { klineData2.value = []; klineHasMore2.value = false }
  finally { klineLoading2.value = false }
}

async function loadOlderKline() {
  if (klineLoadingMore.value || !klineHasMore.value || !klineData.value.length) return
  const oldest = rowDate(klineData.value[0])
  if (!oldest) return
  klineLoadingMore.value = true
  const oldLen = klineData.value.length
  try {
    const { data: res } = await getKline(
      stockId.value, klineScope.value, KLINE_PAGE, oldest, tunnelAsOf.value || undefined,
    )
    const more = (res.code === 200 && res.data) ? res.data.rows || [] : []
    if (!more.length) {
      klineHasMore.value = false
      return
    }
    const exist = new Set(klineData.value.map(rowDate))
    const prepend = more.filter((r) => !exist.has(rowDate(r)))
    if (!prepend.length) {
      klineHasMore.value = false
      return
    }
    klineData.value = [...prepend, ...klineData.value]
    const newLen = klineData.value.length
    const added = newLen - oldLen
    if (savedZoom.value && newLen > 0) {
      const z = savedZoom.value
      const startIdx = (oldLen * z.start) / 100 + added
      const endIdx = (oldLen * z.end) / 100 + added
      savedZoom.value = {
        start: Math.max(0, (startIdx / newLen) * 100),
        end: Math.min(100, (endIdx / newLen) * 100),
      }
    }
    klineHasMore.value = more.length >= KLINE_PAGE
  } catch (e: any) {
    ElMessage.warning('加载更早K线失败: ' + (e.message || e))
  } finally {
    klineLoadingMore.value = false
  }
}

async function loadOlderKline2() {
  if (klineLoadingMore2.value || !klineHasMore2.value || !klineData2.value.length) return
  const oldest = rowDate(klineData2.value[0])
  if (!oldest) return
  klineLoadingMore2.value = true
  const oldLen = klineData2.value.length
  try {
    const { data: res } = await getKline(
      stockId.value, klineScope2.value, KLINE_PAGE, oldest, tunnelAsOf.value || undefined,
    )
    const more = (res.code === 200 && res.data) ? res.data.rows || [] : []
    if (!more.length) { klineHasMore2.value = false; return }
    const exist = new Set(klineData2.value.map(rowDate))
    const prepend = more.filter((r) => !exist.has(rowDate(r)))
    if (!prepend.length) { klineHasMore2.value = false; return }
    klineData2.value = [...prepend, ...klineData2.value]
    const newLen = klineData2.value.length
    const added = newLen - oldLen
    if (savedZoom2.value && newLen > 0) {
      const z = savedZoom2.value
      savedZoom2.value = {
        start: Math.max(0, (((oldLen * z.start) / 100 + added) / newLen) * 100),
        end: Math.min(100, (((oldLen * z.end) / 100 + added) / newLen) * 100),
      }
    }
    klineHasMore2.value = more.length >= KLINE_PAGE
  } catch { /* ignore */ }
  finally { klineLoadingMore2.value = false }
}

function toggleDualMode() {
  dualMode.value = !dualMode.value
  if (dualMode.value && klineData2.value.length === 0) fetchKline2()
}

function onDataZoom(evt: any) {
  let start: number | undefined
  let end: number | undefined
  if (evt && evt.start != null) { start = evt.start; end = evt.end }
  else if (evt && evt.batch && evt.batch.length > 0) { start = evt.batch[0].start; end = evt.batch[0].end }
  if (start != null && end != null) savedZoom.value = { start, end }
  // 拖到左侧边缘时补更早 50 根
  if (start != null && start <= 8) loadOlderKline()
}

function onDataZoom2(evt: any) {
  let start: number | undefined
  let end: number | undefined
  if (evt && evt.start != null) { start = evt.start; end = evt.end }
  else if (evt && evt.batch && evt.batch.length > 0) { start = evt.batch[0].start; end = evt.batch[0].end }
  if (start != null && end != null) savedZoom2.value = { start, end }
  if (start != null && start <= 8) loadOlderKline2()
}

const latestQuote = computed(() => {
  const rows = klineData.value
  if (!rows.length) return null
  const latest = rows[rows.length - 1]
  const prev = rows.length > 1 ? rows[rows.length - 2] : null
  return { ...latest, prevClose: prev ? prev.close : latest.open }
})

const maConfigs = [
  { key: 'ma5', name: 'MA5', color: '#f5a623' },
  { key: 'ma10', name: 'MA10', color: '#4a90d9' },
  { key: 'ma20', name: 'MA20', color: '#d0021b' },
  { key: 'ma30', name: 'MA30', color: '#7ed321' },
  { key: 'ma60', name: 'MA60', color: '#9013fe' },
]

function buildKlineOption(rows: KlineRow[], scope: string, zoom?: { start: number; end: number } | null) {
  if (!rows.length) return {}
  const dates = rows.map((r) => r.date)
  const ohlc = rows.map((r) => [r.open, r.close, r.low, r.high])
  const volumes = rows.map((r) => r.volume)
  const defaultVisible = scope === 'day' ? 120 : scope === 'week' ? 104 : 60
  const autoStart = rows.length > defaultVisible ? Math.max(0, (1 - defaultVisible / rows.length) * 100) : 0
  const zoomStart = zoom ? zoom.start : autoStart
  const zoomEnd = zoom ? zoom.end : 100
  const maSeries = maConfigs.map((ma) => ({
    name: ma.name, type: 'line' as const,
    data: rows.map((r: any) => r[ma.key] ?? null),
    xAxisIndex: 0, yAxisIndex: 0, smooth: true, showSymbol: false,
    lineStyle: { width: 1.2, color: ma.color }, itemStyle: { color: ma.color }, connectNulls: true,
  }))
  return markRaw({
    animation: true,
    animationDuration: 300,
    animationDurationUpdate: 0,
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'cross' },
      formatter: (params: any) => {
        if (!Array.isArray(params) || !params.length) return ''
        const r = rows[params[0].dataIndex]; if (!r) return ''
        const cc = r.changePercent >= 0 ? '#e53935' : '#43a047'
        let h = `<b>${r.date}</b><br/>开: ${r.open.toFixed(2)}  高: ${r.high.toFixed(2)}<br/>`
          + `低: ${r.low.toFixed(2)}  收: ${r.close.toFixed(2)}<br/>`
          + `<span style="color:${cc}">涨跌: ${r.changePercent >= 0 ? '+' : ''}${r.changePercent.toFixed(2)}%</span><br/>`
          + `成交量: ${(r.volume / 10000).toFixed(2)}万手`
        for (const ma of maConfigs) { const v = (r as any)[ma.key]; if (v != null) h += `<br/><span style="color:${ma.color}">${ma.name}: ${v.toFixed(2)}</span>` }
        return h
      },
    },
    legend: { data: maConfigs.map((m) => m.name), top: 0, left: 'center', textStyle: { fontSize: 11 }, itemWidth: 16, itemHeight: 2 },
    grid: [{ left: 60, right: 20, top: 30, height: '58%' }, { left: 60, right: 20, top: '76%', height: '16%' }],
    xAxis: [
      { type: 'category', data: dates, gridIndex: 0, axisLine: { lineStyle: { color: '#ccc' } }, axisLabel: { show: false } },
      { type: 'category', data: dates, gridIndex: 1, axisLine: { lineStyle: { color: '#ccc' } } },
    ],
    yAxis: [
      { scale: true, gridIndex: 0, splitLine: { lineStyle: { color: '#eee' } } },
      { scale: true, gridIndex: 1, splitLine: { show: false }, axisLabel: { show: false } },
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1], start: zoomStart, end: zoomEnd },
      { type: 'slider', xAxisIndex: [0, 1], start: zoomStart, end: zoomEnd, height: 20, bottom: 5 },
    ],
    series: [
      { name: 'K线', type: 'candlestick', data: ohlc, xAxisIndex: 0, yAxisIndex: 0,
        itemStyle: { color: '#e53935', color0: '#43a047', borderColor: '#e53935', borderColor0: '#43a047' } },
      ...maSeries,
      { name: '成交量', type: 'bar', xAxisIndex: 1, yAxisIndex: 1,
        data: volumes.map((v, i) => ({ value: v, itemStyle: { color: rows[i].close >= rows[i].open ? 'rgba(229,57,53,0.4)' : 'rgba(67,160,71,0.4)' } })) },
    ],
  })
}

const klineChartOption = computed(() => buildKlineOption(klineData.value, klineScope.value, savedZoom.value))
const klineChartOption2 = computed(() => buildKlineOption(klineData2.value, klineScope2.value, savedZoom2.value))

// ---- finance ----
type ReportType = 'is' | 'cfs' | 'bs'
interface MetricOpt { value: string; label: string; unit?: 'yi' | 'yuan' }
interface ReportRow { end_date: string; report_type: string; [key: string]: any }

const chartLoading = ref(false)
const showQuarter = ref(false)
/** 当前图表取自哪张报表 */
const activeReportType = ref<ReportType>('is')
const isMetric = ref('net_after_nr_lp_correct')
const cfsMetric = ref('')
const bsMetric = ref('')

/** 利润表指标 */
const isMetricOptions: MetricOpt[] = [
  { value: 'net_after_nr_lp_correct', label: '扣非净利润' },
  { value: 'n_income', label: '净利润' },
  { value: 'n_income_attr_p', label: '归母净利润' },
  { value: 'total_revenue', label: '营业总收入' },
  { value: 'revenue', label: '营业收入' },
  { value: 'oper_cost', label: '营业成本' },
  { value: 'sell_exp', label: '销售费用' },
  { value: 'admin_exp', label: '管理费用' },
  { value: 'rd_exp', label: '研发费用' },
  { value: 'fin_exp', label: '财务费用' },
  { value: 'oper_profit', label: '营业利润' },
  { value: 'total_profit', label: '利润总额' },
  { value: 'ebit', label: 'EBIT' },
  { value: 'ebitda', label: 'EBITDA' },
  { value: 'basic_eps', label: '基本每股收益', unit: 'yuan' },
  { value: 'diluted_eps', label: '稀释每股收益', unit: 'yuan' },
]
/** 现金流量表指标 */
const cfsMetricOptions: MetricOpt[] = [
  { value: 'n_cashflow_act', label: '经营活动现金流净额' },
  { value: 'n_cashflow_inv_act', label: '投资活动现金流净额' },
  { value: 'n_cash_flows_fnc_act', label: '筹资活动现金流净额' },
  { value: 'free_cashflow', label: '自由现金流' },
  { value: 'c_fr_sale_sg', label: '销售商品收现' },
  { value: 'c_paid_goods_s', label: '购商品付现' },
  { value: 'c_paid_for_taxes', label: '支付税费' },
  { value: 'n_incr_cash_cash_equ', label: '现金净增加额' },
  { value: 'c_cash_equ_end_period', label: '期末现金' },
]
/** 资产负债表指标 */
const bsMetricOptions: MetricOpt[] = [
  { value: 'total_assets', label: '总资产' },
  { value: 'total_cur_assets', label: '流动资产' },
  { value: 'total_liab', label: '总负债' },
  { value: 'total_cur_liab', label: '流动负债' },
  { value: 'total_hldr_eqy_exc_min_int', label: '归母股东权益' },
  { value: 'money_cap', label: '货币资金' },
  { value: 'accounts_receiv', label: '应收账款' },
  { value: 'inventories', label: '存货' },
  { value: 'fix_assets', label: '固定资产' },
  { value: 'goodwill', label: '商誉' },
  { value: 'st_borr', label: '短期借款' },
  { value: 'lt_borr', label: '长期借款' },
  { value: 'acct_payable', label: '应付账款' },
  { value: 'undistr_porfit', label: '未分配利润' },
]

const reportCache = ref<Record<ReportType, ReportRow[]>>({ is: [], cfs: [], bs: [] })
const reportRows = computed(() => reportCache.value[activeReportType.value] ?? [])
const selectedMetric = computed(() => {
  if (activeReportType.value === 'is') return isMetric.value
  if (activeReportType.value === 'cfs') return cfsMetric.value
  return bsMetric.value
})
const allMetricOptions = computed(() => [...isMetricOptions, ...cfsMetricOptions, ...bsMetricOptions])
const currentMetricMeta = computed(() =>
  allMetricOptions.value.find((m) => m.value === selectedMetric.value))

async function fetchStockInfo() {
  loading.value = true
  try {
    const { data: res } = await getStockDetail(stockId.value)
    if (res.code === 200) stockInfo.value = res.data
    else ElMessage.error(res.message)
  } catch (e: any) { ElMessage.error('加载失败: ' + (e.message || e)) }
  finally { loading.value = false }
}

/** YYYYMMDD / 时间戳 / Date → YYYY-MM-DD；无法识别则返回空串 */
function toDateKey(raw: unknown): string {
  if (raw == null || raw === '') return ''
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // TDengine/前端偶发毫秒时间戳
    const d = new Date(raw > 1e12 ? raw : raw * 1000)
    if (!isNaN(d.getTime())) {
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${y}-${m}-${day}`
    }
  }
  const s = String(raw).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10)
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  return ''
}

/**
 * 接口可能返回 { columns, rows: any[][] }（TDengine/REST），
 * 也可能已是对象数组。统一成键值行，并把日期字段规范成 YYYY-MM-DD。
 */
function materializeReportRows(data: { columns?: string[]; rows?: any[] } | null | undefined): ReportRow[] {
  const columns = data?.columns || []
  const rawRows = data?.rows || []
  const dateKeys = new Set(['ann_date', 'f_ann_date', 'end_date', 'report_date'])
  return rawRows.map((row) => {
    let obj: Record<string, any>
    if (Array.isArray(row)) {
      obj = {}
      columns.forEach((col, i) => {
        obj[col] = row[i]
      })
    } else if (row && typeof row === 'object') {
      obj = { ...row }
    } else {
      obj = {}
    }
    for (const k of dateKeys) {
      if (obj[k] != null && obj[k] !== '') {
        const nk = toDateKey(obj[k])
        if (nk) obj[k] = nk
      }
    }
    // 图表/过滤统一用 end_date；个别源只有 report_date
    if (!obj.end_date && obj.report_date) obj.end_date = obj.report_date
    return obj as ReportRow
  })
}

function normalizeReportRows(rows: ReportRow[]): ReportRow[] {
  const type1 = rows.filter((r) => String(r.report_type) === '1')
  return type1.length > 0 ? type1 : rows
}

/** 隧道截止：公告日优先，否则报告期 end_date，均须 ≤ asOf */
function reportVisibleAsOf(row: ReportRow, asOf: string): boolean {
  const asOfKey = toDateKey(asOf) || String(asOf).substring(0, 10)
  const ann = toDateKey((row as any).ann_date || (row as any).f_ann_date)
  const end = toDateKey((row as any).end_date)
  if (ann) return ann <= asOfKey
  if (end) return end <= asOfKey
  return false
}

async function fetchFinanceData(type: ReportType = activeReportType.value, force = false) {
  if (!force && reportCache.value[type]?.length) return
  chartLoading.value = true
  try {
    const { data: res } = await getReportList(stockId.value, type)
    if (res.code === 200) {
      let rows = normalizeReportRows(materializeReportRows(res.data))
      if (tunnelAsOf.value) {
        rows = rows.filter((r) => reportVisibleAsOf(r, tunnelAsOf.value))
      }
      reportCache.value = { ...reportCache.value, [type]: rows }
    }
  } catch (e: any) { ElMessage.error('加载财报失败: ' + (e.message || e)) }
  finally { chartLoading.value = false }
}

function onIsMetricChange(v: string | null) {
  if (!v) return
  cfsMetric.value = ''
  bsMetric.value = ''
  activeReportType.value = 'is'
  fetchFinanceData('is')
}
function onCfsMetricChange(v: string | null) {
  if (!v) return
  isMetric.value = ''
  bsMetric.value = ''
  activeReportType.value = 'cfs'
  fetchFinanceData('cfs')
}
function onBsMetricChange(v: string | null) {
  if (!v) return
  isMetric.value = ''
  cfsMetric.value = ''
  activeReportType.value = 'bs'
  fetchFinanceData('bs')
}

function resetFinanceState() {
  reportCache.value = { is: [], cfs: [], bs: [] }
  activeReportType.value = 'is'
  isMetric.value = 'net_after_nr_lp_correct'
  cfsMetric.value = ''
  bsMetric.value = ''
}

/** end_date 统一按 YYYY-MM-DD；MMDD 用于季报/年报判断（兼容旧 YYYYMMDD） */
function endDateMmdd(ed: string): string {
  const k = toDateKey(ed) || String(ed || '')
  if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return k.slice(5, 7) + k.slice(8, 10)
  if (/^\d{8}$/.test(k)) return k.slice(4, 8)
  return ''
}
function isAnnualEndDate(ed: string): boolean {
  return endDateMmdd(ed) === '1231'
}
function yearOfEndDate(ed: string): string {
  const k = toDateKey(ed) || String(ed || '')
  return k.substring(0, 4)
}
function makeEndDate(year: string | number, mmdd: string): string {
  return `${year}-${mmdd.slice(0, 2)}-${mmdd.slice(2, 4)}`
}
function quarterLabel(ed: string) {
  const mmdd = endDateMmdd(ed)
  return ({ '0331': 'Q1', '0630': 'Q2', '0930': 'Q3', '1231': 'Q4' } as any)[mmdd] || mmdd
}
function buildCumIndex(rows: ReportRow[]) {
  const m = new Map<string, ReportRow>()
  for (const r of rows) {
    const k = toDateKey(r.end_date) || r.end_date
    if (k) m.set(k, r)
  }
  return m
}
const prevQSuffix: Record<string, string> = { '0630': '0331', '0930': '0630', '1231': '0930' }
function getSingleQuarterRaw(endDate: string, metric: string, cumIdx: Map<string, ReportRow>, isCum: boolean): number | null {
  const key = toDateKey(endDate) || endDate
  const row = cumIdx.get(key)
  if (!row) return null
  const val = Number(row[metric])
  if (isNaN(val)) return null
  if (!isCum) return val
  const suffix = endDateMmdd(key)
  if (suffix === '0331') return val
  const ps = prevQSuffix[suffix]
  if (!ps) return val
  const prevRow = cumIdx.get(makeEndDate(yearOfEndDate(key), ps))
  if (!prevRow) return val
  const pv = Number(prevRow[metric])
  return isNaN(pv) ? val : val - pv
}
function calcYoy(c: number | null, p: number | null) { if (c == null || p == null || p === 0) return '-'; const pct = ((c - p) / Math.abs(p)) * 100; return (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%' }
function prevYearEndDate(ed: string) {
  const key = toDateKey(ed) || ed
  const y = parseInt(yearOfEndDate(key), 10) - 1
  const mmdd = endDateMmdd(key)
  return makeEndDate(y, mmdd || '1231')
}
function toYi(val: any): number | null {
  if (val == null || val === '') return null
  const n = Number(val)
  return isNaN(n) ? null : parseFloat((n / 1e8).toFixed(4))
}
function scaleMetric(metric: string, raw: number | null): number | null {
  if (raw == null) return null
  const unit = allMetricOptions.value.find((m) => m.value === metric)?.unit
  if (unit === 'yuan') return parseFloat(raw.toFixed(4))
  return toYi(raw)
}
function metricUnitName(metric: string) {
  return allMetricOptions.value.find((m) => m.value === metric)?.unit === 'yuan' ? '元' : '亿元'
}
function metricValueSuffix(metric: string) {
  return allMetricOptions.value.find((m) => m.value === metric)?.unit === 'yuan' ? '元' : '亿'
}

const chartOption = computed(() => {
  const rows = reportRows.value
  const metric = selectedMetric.value
  if (!rows.length || !metric) return {}
  const ml = currentMetricMeta.value?.label || metric
  const unitName = metricUnitName(metric)
  const unitSuffix = metricValueSuffix(metric)
  const sorted = [...rows].sort((a, b) => (a.end_date > b.end_date ? 1 : -1))
  const cumIdx = buildCumIndex(sorted)
  // 资产负债表是时点数据，季度不可做累计差分；利润表/现金流合并报表常为累计
  const isCum = activeReportType.value !== 'bs' && sorted.some((r) => String(r.report_type) === '1')
  const yearMap = new Map<string, ReportRow[]>()
  for (const row of sorted) {
    const y = yearOfEndDate(row.end_date)
    if (!y) continue
    if (!yearMap.has(y)) yearMap.set(y, [])
    yearMap.get(y)!.push(row)
  }
  if (showQuarter.value) {
    const cats: string[] = [], q1: (number | null)[] = [], q2: (number | null)[] = [], q3: (number | null)[] = [], q4: (number | null)[] = []
    const qS = ['0331', '0630', '0930', '1231']
    for (const [y] of yearMap) {
      cats.push(y)
      const vs = qS.map((s) => scaleMetric(metric, getSingleQuarterRaw(makeEndDate(y, s), metric, cumIdx, isCum)))
      q1.push(vs[0]); q2.push(vs[1]); q3.push(vs[2]); q4.push(vs[3])
    }
    return markRaw({
      tooltip: {
        trigger: 'axis',
        formatter: (p: any) => {
          if (!Array.isArray(p)) p = [p]
          const year = p[0]?.axisValue ?? ''
          let h = `<b>${year}</b><br/>`
          const qN = ['Q1', 'Q2', 'Q3', 'Q4'], colors = ['#1a237e', '#303f9f', '#5c6bc0', '#9fa8da']
          for (const item of p) {
            const qi = qN.indexOf(item.seriesName)
            if (qi < 0) continue
            const ed = makeEndDate(year, qS[qi])
            const cur = getSingleQuarterRaw(ed, metric, cumIdx, isCum)
            const prev = getSingleQuarterRaw(prevYearEndDate(ed), metric, cumIdx, isCum)
            const yoy = calcYoy(cur, prev)
            const scaled = scaleMetric(metric, cur)
            const vs = scaled != null ? scaled.toFixed(2) + unitSuffix : '-'
            const yc = yoy.startsWith('+') ? '#e53935' : yoy.startsWith('-') ? '#43a047' : '#999'
            h += `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${colors[qi]};margin-right:4px"></span>${item.seriesName}  <b>${vs}</b>  <span style="color:${yc}">同比 ${yoy}</span><br/>`
          }
          return h
        },
      },
      legend: { bottom: 0 },
      grid: { top: 50, bottom: 60, left: 60, right: 20 },
      xAxis: { type: 'category', data: cats },
      yAxis: { type: 'value', name: unitName },
      series: [
        { name: 'Q1', type: 'bar', data: q1, barMaxWidth: 18, barGap: '20%', itemStyle: { color: '#1a237e' } },
        { name: 'Q2', type: 'bar', data: q2, barMaxWidth: 18, itemStyle: { color: '#303f9f' } },
        { name: 'Q3', type: 'bar', data: q3, barMaxWidth: 18, itemStyle: { color: '#5c6bc0' } },
        { name: 'Q4', type: 'bar', data: q4, barMaxWidth: 18, itemStyle: { color: '#9fa8da' } },
      ],
    })
  }
  // 注意：end_date 已规范为 YYYY-MM-DD，不能再用 endsWith('1231')
  const annualRows = sorted.filter((r) => isAnnualEndDate(r.end_date))
  const lnr = sorted.filter((r) => !isAnnualEndDate(r.end_date))
  const lq = lnr.length > 0 ? lnr[lnr.length - 1] : null
  const dRows = [...annualRows]
  if (lq) dRows.push(lq)
  const cats = dRows.map((r) => {
    const y = yearOfEndDate(r.end_date)
    return isAnnualEndDate(r.end_date) ? y + '\n年报' : y + '\n' + quarterLabel(r.end_date) + '报'
  })
  const vals = dRows.map((r) => {
    const raw = Number(r[metric])
    return scaleMetric(metric, isNaN(raw) ? null : raw)
  })
  return markRaw({
    tooltip: {
      trigger: 'axis',
      formatter: (p: any) => {
        if (!Array.isArray(p)) p = [p]
        const item = p[0]
        if (!item) return ''
        const row = dRows[item.dataIndex]
        if (!row) return item.axisValue
        const pr = cumIdx.get(prevYearEndDate(row.end_date))
        const cr = Number(row[metric])
        const pv = pr ? Number(pr[metric]) : null
        const yoy = calcYoy(isNaN(cr) ? null : cr, pv != null && !isNaN(pv) ? pv : null)
        const vs = item.value != null ? Number(item.value).toFixed(2) + unitSuffix : '-'
        const yc = yoy.startsWith('+') ? '#e53935' : yoy.startsWith('-') ? '#43a047' : '#999'
        return `<b>${item.axisValue}</b><br/><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#409eff;margin-right:4px"></span>${ml}  <b>${vs}</b>  <span style="color:${yc}">同比 ${yoy}</span>`
      },
    },
    legend: { bottom: 0 },
    grid: { top: 50, bottom: 60, left: 60, right: 20 },
    xAxis: { type: 'category', data: cats },
    yAxis: { type: 'value', name: unitName },
    series: [{
      name: ml,
      type: 'bar',
      data: vals,
      barMaxWidth: 50,
      itemStyle: { color: '#409eff' },
      label: {
        show: true,
        position: 'top',
        formatter: (p: any) => p.value != null ? Number(p.value).toFixed(1) + unitSuffix : '',
      },
    }],
  })
})
function formatMv(v: number) { if (!v) return '-'; if (v >= 1e8) return (v / 1e8).toFixed(2) + ' 亿'; if (v >= 1e4) return (v / 1e4).toFixed(2) + ' 万'; return v.toFixed(2) }
function formatPe(v: number | null | undefined) {
  if (v == null || Number.isNaN(Number(v))) return '-'
  return Number(v).toFixed(2)
}
function formatDv(v: number | null | undefined) {
  if (v == null || Number.isNaN(Number(v))) return '-'
  return Number(v).toFixed(2) + '%'
}
function formatLocation(l: string) { return ({ 'china.shanghai': '上交所', 'china.shenzhen': '深交所', 'china.beijing': '北交所' } as any)[l] || l || '-' }
function formatDate(dt: string) { if (!dt) return '-'; return dt.replace('T', ' ').substring(0, 10) }

function goBack() {
  if (fromSource.value === 'desk') router.push({ path: '/trade/desk' })
  else if (fromSource.value === 'pool') router.push({ path: '/forecast/pool' })
  else router.push({ path: '/stock/list' })
}

function loadCurrentTabData(preserveZoom = false) {
  fetchStockInfo()
  loadRecommend()
  loadConcepts()
  resetFinanceState()
  if (activeTab.value === 'kline') { fetchKline(preserveZoom); if (dualMode.value) fetchKline2(preserveZoom) }
  else if (activeTab.value === 'finance') fetchFinanceData('is', true)
  else { klineData.value = []; klineData2.value = [] }
}

watch(activeTab, (tab) => {
  if (tab === 'finance' && reportRows.value.length === 0) fetchFinanceData(activeReportType.value)
  if (tab === 'kline' && klineData.value.length === 0) { fetchKline(); if (dualMode.value) fetchKline2(true) }
})

watch(stockId, () => {
  loadCurrentTabData(true)
  nextTick(() => {
    const el = document.querySelector('.sidebar-item.active')
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})

onMounted(() => {
  loadSidebar()
  loadCurrentTabData()
  if (fromSource.value === 'pool') loadFavoriteIdSet()
})
</script>

<template>
  <div class="detail-layout">
    <div class="sidebar" v-loading="sidebarLoading">
      <div class="sidebar-header">
        <div class="sidebar-title">{{ fromSource === 'pool' ? '每周精选' : (fromSource === 'desk' ? '本周股票池' : '股票列表') }}</div>
        <el-input
          v-model="sidebarKeyword"
          class="sidebar-search"
          size="small"
          clearable
          placeholder="代码 / 名称"
          @input="onSidebarSearchInput"
          @keyup.enter="onSidebarSearchEnter"
          @clear="onSidebarSearchClear"
        />
        <el-button
          v-if="fromSource === 'pool'"
          class="sidebar-fav-filter"
          size="small"
          :type="poolFavoritesOnly ? 'primary' : 'default'"
          @click="togglePoolFavoritesOnly"
        >
          仅显示标记为收藏的股票
        </el-button>
      </div>
      <div ref="sidebarListRef" class="sidebar-list">
        <div
          v-for="(item, idx) in sidebarDisplayItems"
          :key="item.stockId"
          class="sidebar-item"
          :class="{ active: item.stockId === stockId }"
          :tabindex="item.stockId === stockId ? 0 : -1"
          role="button"
          @click="onSidebarItemClick(item)"
          @keydown="onSidebarItemKeydown($event, idx)"
        >
          <span class="sb-code">{{ item.stockId }}</span>
          <span class="sb-name">{{ item.stockName }}</span>
        </div>
        <div v-if="sidebarDisplayItems.length === 0 && !sidebarLoading" class="sidebar-empty">暂无数据</div>
      </div>
    </div>

    <div class="detail-main" v-loading="loading">
      <el-alert
        v-if="tunnelAsOf"
        type="warning"
        :closable="false"
        show-icon
        style="margin-bottom: 12px"
        :title="`时光隧道视角：行情与财报仅展示至 ${tunnelAsOf}（之后数据已隐藏）`"
      />
      <el-page-header @back="goBack" style="margin-bottom: 16px">
        <template #content>
          <div style="display: flex; align-items: center; gap: 12px">
            <span style="font-size: 18px; font-weight: 600">
              {{ stockInfo?.stockName || stockId }}
              <span style="color: #909399; font-size: 14px; margin-left: 8px">{{ stockId }}</span>
            </span>
            <el-tag v-if="tunnelAsOf" size="small" type="warning" effect="plain">截至 {{ tunnelAsOf }}</el-tag>
            <el-popover
              v-if="isFavorited && recommendInfo"
              trigger="hover"
              :width="320"
              placement="bottom-start"
            >
              <template #reference>
                <el-button
                  :icon="StarFilled"
                  type="warning"
                  circle
                  size="small"
                  @click="handleCancelRecommend()"
                />
              </template>
              <div class="rec-popover">
                <div class="rec-popover-row">
                  <span class="rec-label">趋势指数</span>
                  <el-rate :model-value="recommendInfo.recommendStar || 0" disabled :max="5" />
                </div>
                <div class="rec-popover-row">
                  <span class="rec-label">风险等级</span>
                  <el-rate :model-value="recommendInfo.riskLevel || 0" disabled :max="5" :colors="['#67c23a', '#e6a23c', '#f56c6c']" />
                  <span class="rec-risk-text">{{ ['', '极低', '低', '中等', '高', '极高'][recommendInfo.riskLevel || 0] }}</span>
                </div>
                <div class="rec-popover-row" v-if="recommendInfo.recommendReason">
                  <span class="rec-label">备注</span>
                  <span class="rec-reason">{{ recommendInfo.recommendReason }}</span>
                </div>
                <div style="text-align: right; margin-top: 8px">
                  <el-button size="small" type="primary" link @click="openRecommendDialog()">修改</el-button>
                </div>
              </div>
            </el-popover>
            <el-button
              v-else
              :icon="Star"
              type="default"
              circle
              size="small"
              @click="openRecommendDialog()"
            />
            <el-tag v-if="isFavorited && recommendInfo" type="warning" size="small">
              趋势 {{ recommendInfo.recommendStar }} 星
            </el-tag>
          </div>
        </template>
      </el-page-header>

      <el-tabs v-model="activeTab">
        <el-tab-pane label="基本信息" name="basic">
          <el-card v-if="stockInfo" shadow="never">
            <el-descriptions :column="3" border>
              <el-descriptions-item label="股票代码">{{ stockInfo.stockId }}</el-descriptions-item>
              <el-descriptions-item label="股票名称">{{ stockInfo.stockName }}</el-descriptions-item>
              <el-descriptions-item label="全称">{{ stockInfo.fullname || '-' }}</el-descriptions-item>
              <el-descriptions-item label="拼音缩写">{{ stockInfo.cnspell || '-' }}</el-descriptions-item>
              <el-descriptions-item label="英文名">{{ stockInfo.enname || '-' }}</el-descriptions-item>
              <el-descriptions-item label="行业">{{ stockInfo.industry || '-' }}</el-descriptions-item>
              <el-descriptions-item label="市场">{{ stockInfo.market || '-' }}</el-descriptions-item>
              <el-descriptions-item label="交易所">{{ formatLocation(stockInfo.location) }}</el-descriptions-item>
              <el-descriptions-item label="交易货币">{{ stockInfo.currType || 'CNY' }}</el-descriptions-item>
              <el-descriptions-item label="上市日期">{{ formatDate(stockInfo.launchDate) }}</el-descriptions-item>
              <el-descriptions-item label="沪深港通">
                <el-tag v-if="stockInfo.isHs === 'H'" size="small" type="danger">沪股通</el-tag>
                <el-tag v-else-if="stockInfo.isHs === 'S'" size="small" type="warning">深股通</el-tag>
                <span v-else>N</span>
              </el-descriptions-item>
              <el-descriptions-item label="是否退市">
                <el-tag v-if="stockInfo.isRetired" type="danger" size="small">已退市</el-tag>
                <el-tag v-else type="success" size="small">正常</el-tag>
              </el-descriptions-item>
              <el-descriptions-item label="总市值">{{ formatMv(stockInfo.totalMarketValue) }}</el-descriptions-item>
              <el-descriptions-item label="流通市值">{{ formatMv(stockInfo.circulatingMarketValue) }}</el-descriptions-item>
              <el-descriptions-item label="总股本">{{ formatMv(stockInfo.totalStock) }}</el-descriptions-item>
              <el-descriptions-item label="流通股">{{ formatMv(stockInfo.circulatingStock) }}</el-descriptions-item>
              <el-descriptions-item label="实控人">{{ stockInfo.actName || '-' }}</el-descriptions-item>
              <el-descriptions-item label="实控人性质">{{ stockInfo.actEntType || '-' }}</el-descriptions-item>
            </el-descriptions>
            <div v-if="conceptPlates.length > 0" class="concept-section">
              <div style="font-size: 14px; font-weight: 600; color: #303133; margin-bottom: 10px">所属概念板块</div>
              <div class="concept-tags">
                <el-tag v-for="plate in conceptPlates" :key="plate" size="small" effect="plain" type="info">
                  {{ plate }}
                </el-tag>
              </div>
            </div>
          </el-card>
        </el-tab-pane>

        <el-tab-pane label="行情" name="kline">
          <el-card shadow="never" v-loading="klineLoading">
            <div v-if="latestQuote" class="quote-panel">
              <div class="quote-price" :style="{ color: latestQuote.changePercent >= 0 ? '#e53935' : '#43a047' }">
                <span class="price-main">¥{{ latestQuote.close.toFixed(2) }}</span>
                <span class="price-change">
                  {{ latestQuote.changePercent >= 0 ? '+' : '' }}{{ (latestQuote.close - latestQuote.prevClose).toFixed(2) }}
                  ({{ latestQuote.changePercent >= 0 ? '+' : '' }}{{ latestQuote.changePercent.toFixed(2) }}%)
                </span>
              </div>
              <div class="quote-body">
                <div class="quote-intro">
                  <div class="qi-label">公司简介</div>
                  <div class="qi-text">
                    {{ stockInfo?.introduction || '暂无公司简介' }}
                  </div>
                </div>
                <div class="quote-metrics">
                  <div class="qm-side-label">行情数据</div>
                  <div class="quote-grid">
                    <div class="quote-item"><span class="ql">最高</span><span class="qv qv-red">{{ latestQuote.high.toFixed(2) }}</span></div>
                    <div class="quote-item"><span class="ql">最低</span><span class="qv qv-green">{{ latestQuote.low.toFixed(2) }}</span></div>
                    <div class="quote-item"><span class="ql">今开</span><span class="qv">{{ latestQuote.open.toFixed(2) }}</span></div>
                    <div class="quote-item"><span class="ql">成交量</span><span class="qv">{{ (latestQuote.volume / 10000).toFixed(2) }}万手</span></div>
                    <div class="quote-item"><span class="ql">换手率</span><span class="qv">{{ latestQuote.turnoverRatio.toFixed(2) }}%</span></div>
                    <div class="quote-item"><span class="ql">市盈率</span><span class="qv">{{ formatPe(stockInfo?.peTtm ?? stockInfo?.pe) }}</span></div>
                    <div class="quote-item"><span class="ql">股息率</span><span class="qv">{{ formatDv(stockInfo?.dvTtm ?? stockInfo?.dvRatio) }}</span></div>
                    <div class="quote-item"><span class="ql">总市值</span><span class="qv">{{ stockInfo ? formatMv(stockInfo.totalMarketValue) : '-' }}</span></div>
                    <div class="quote-item"><span class="ql">流通市值</span><span class="qv">{{ stockInfo ? formatMv(stockInfo.circulatingMarketValue) : '-' }}</span></div>
                  </div>
                </div>
              </div>
              <div class="quote-meta-bar">
                <div class="quote-meta-item quote-meta-industry">
                  <span class="qm-label">行业</span>
                  <span class="qm-value">{{ stockInfo?.industry || '-' }}</span>
                </div>
                <div class="quote-meta-item quote-meta-concepts">
                  <span class="qm-label">所属概念板块</span>
                  <div v-if="conceptPlates.length > 0" class="concept-tags-inline">
                    <el-tag v-for="plate in conceptPlates" :key="plate" size="small" effect="plain" type="info">
                      {{ plate }}
                    </el-tag>
                  </div>
                  <span v-else class="qm-empty">暂无</span>
                </div>
              </div>
            </div>
            <div class="ma-header" v-if="latestQuote">
              均线
              <template v-for="ma in maConfigs" :key="ma.key">
                <span :style="{ color: ma.color, marginLeft: '12px' }">
                  {{ ma.name }}:{{ (latestQuote as any)[ma.key] != null ? (latestQuote as any)[ma.key].toFixed(2) : '-' }}
                </span>
              </template>
            </div>
            <div style="display: flex; align-items: center; margin-bottom: 12px; gap: 8px">
              <el-radio-group v-model="klineScope" size="small" @change="fetchKline(false)">
                <el-radio-button v-for="s in scopeOptions" :key="s.value" :label="s.value">{{ s.label }}</el-radio-button>
              </el-radio-group>
              <el-button size="small" :type="dualMode ? 'primary' : 'default'" @click="toggleDualMode">
                {{ dualMode ? '关闭多周期' : '多周期对比' }}
              </el-button>
            </div>

            <!-- 主K线图 / 双K线并排 -->
            <div :class="dualMode ? 'dual-chart-container' : ''">
              <div :class="dualMode ? 'dual-chart-panel' : ''">
                <div v-if="dualMode" class="dual-chart-title">
                  {{ scopeOptions.find(s => s.value === klineScope)?.label }}
                </div>
                <v-chart v-if="klineData.length > 0" :option="klineChartOption" :style="{ height: dualMode ? '440px' : '520px', width: '100%' }" autoresize @datazoom="onDataZoom" />
                <el-empty v-else description="暂无行情数据" />
              </div>
              <div v-if="dualMode" class="dual-chart-panel" v-loading="klineLoading2">
                <div class="dual-chart-title">
                  <el-radio-group v-model="klineScope2" size="small" @change="fetchKline2(false)">
                    <el-radio-button v-for="s in scopeOptions" :key="s.value" :label="s.value">{{ s.label }}</el-radio-button>
                  </el-radio-group>
                </div>
                <v-chart v-if="klineData2.length > 0" :option="klineChartOption2" style="height: 440px; width: 100%" autoresize @datazoom="onDataZoom2" />
                <el-empty v-else description="暂无数据" />
              </div>
            </div>
          </el-card>
        </el-tab-pane>

        <el-tab-pane label="财报" name="finance">
          <el-card shadow="never" v-loading="chartLoading">
            <div style="display: flex; align-items: center; margin-bottom: 16px; gap: 12px; flex-wrap: wrap">
              <el-select
                v-model="isMetric"
                placeholder="利润表指标"
                clearable
                style="width: 180px"
                @change="onIsMetricChange"
              >
                <el-option v-for="opt in isMetricOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
              </el-select>
              <el-select
                v-model="cfsMetric"
                placeholder="现金流量表指标"
                clearable
                style="width: 200px"
                @change="onCfsMetricChange"
              >
                <el-option v-for="opt in cfsMetricOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
              </el-select>
              <el-select
                v-model="bsMetric"
                placeholder="资产负债表指标"
                clearable
                style="width: 180px"
                @change="onBsMetricChange"
              >
                <el-option v-for="opt in bsMetricOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
              </el-select>
              <el-switch v-model="showQuarter" active-text="按季度" inactive-text="按年度" />
            </div>
            <v-chart v-if="reportRows.length > 0 && selectedMetric" :option="chartOption" style="height: 420px; width: 100%" autoresize />
            <el-empty
              v-else
              :description="selectedMetric
                ? `暂无${activeReportType === 'is' ? '利润表' : activeReportType === 'cfs' ? '现金流量表' : '资产负债表'}数据`
                : '请选择一个报表指标'"
            />
          </el-card>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 收藏弹框 -->
    <el-dialog v-model="showRecommendDialog" title="添加收藏" width="480px" destroy-on-close>
      <el-form label-width="90px">
        <el-form-item label="股票">
          <span style="font-weight: 600">{{ stockInfo?.stockName }} ({{ stockId }})</span>
        </el-form-item>
        <el-form-item label="趋势指数">
          <el-rate v-model="recommendForm.recommendStar" :max="5" show-text :texts="['1星', '2星', '3星', '4星', '5星']" />
        </el-form-item>
        <el-form-item label="风险等级">
          <el-rate v-model="recommendForm.riskLevel" :max="5" show-text :texts="['极低', '低', '中等', '高', '极高']" :colors="['#67c23a', '#e6a23c', '#f56c6c']" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="recommendForm.recommendReason" type="textarea" :rows="4" placeholder="可选：记录你的观察备注" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showRecommendDialog = false">取消</el-button>
        <el-button type="primary" @click="submitRecommend">确认收藏</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
/* 固定可视高度，避免整页被左侧长列表撑高；左侧列表单独滚动，右侧主区域独立滚动 */
.detail-layout {
  display: flex;
  gap: 0;
  height: calc(100vh - 100px);
  max-height: calc(100vh - 100px);
  overflow: hidden;
  min-height: 0;
}
.sidebar {
  width: 200px;
  min-width: 200px;
  height: 100%;
  min-height: 0;
  background: #fff;
  border-right: 1px solid #e4e7ed;
  border-radius: 4px 0 0 4px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.sidebar-header {
  flex-shrink: 0;
  padding: 10px 12px 12px;
  border-bottom: 1px solid #ebeef5;
  background: #fafafa;
}
.sidebar-title {
  font-size: 14px;
  font-weight: 600;
  color: #303133;
  margin-bottom: 8px;
}
.sidebar-search {
  width: 100%;
  margin-bottom: 8px;
}
.sidebar-fav-filter {
  width: 100%;
  height: auto;
  white-space: normal;
  line-height: 1.35;
  padding: 6px 8px;
}
.sidebar-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}
.sidebar-item { display: flex; align-items: center; padding: 8px 14px; cursor: pointer; border-bottom: 1px solid #f5f7fa; transition: background 0.15s; }
.sidebar-item:focus { outline: none; }
.sidebar-item:focus-visible { box-shadow: inset 0 0 0 2px #409eff; }
.sidebar-item:hover { background: #ecf5ff; }
.sidebar-item.active { background: #409eff; color: #fff; }
.sidebar-item.active .sb-code, .sidebar-item.active .sb-name { color: #fff; }
.sb-code { font-size: 12px; color: #909399; min-width: 56px; margin-right: 6px; }
.sb-name { font-size: 13px; color: #303133; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sidebar-empty { padding: 24px; text-align: center; color: #c0c4cc; font-size: 13px; }
.detail-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  background: #fff;
  border-radius: 0 4px 4px 0;
  padding: 16px 20px;
}
.quote-panel { margin-bottom: 20px; padding: 16px 20px; background: #fafafa; border-radius: 8px; border: 1px solid #ebeef5; }
.quote-body {
  display: flex;
  gap: 20px;
  align-items: stretch;
}
.quote-intro {
  flex: 1 1 auto;
  min-width: 0;
  padding-right: 4px;
}
.quote-metrics {
  flex: 0 0 260px;
  width: 260px;
  padding-left: 18px;
  border-left: 1px solid #ebeef5;
}
.qm-side-label {
  font-size: 12px;
  color: #909399;
  margin-bottom: 8px;
}
.qi-label {
  font-size: 12px;
  color: #909399;
  margin-bottom: 6px;
}
.qi-text {
  font-size: 13px;
  line-height: 1.7;
  color: #606266;
  word-break: break-word;
  white-space: pre-wrap;
  max-height: 168px;
  overflow-y: auto;
}
.quote-meta-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px 20px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #ebeef5;
}
.quote-meta-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  min-width: 0;
}
.quote-meta-industry {
  flex: 0 0 auto;
}
.quote-meta-concepts {
  flex: 1 1 200px;
  min-width: 0;
}
.qm-label {
  font-size: 13px;
  font-weight: 600;
  color: #303133;
  flex-shrink: 0;
}
.qm-value {
  font-size: 13px;
  color: #606266;
  word-break: break-all;
}
.qm-empty {
  font-size: 13px;
  color: #c0c4cc;
}
.concept-tags-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  flex: 1;
  min-width: 0;
  max-height: 4.5rem;
  overflow-y: auto;
}
.quote-price { margin-bottom: 12px; }
.price-main { font-size: 32px; font-weight: 700; margin-right: 12px; }
.price-change { font-size: 16px; font-weight: 500; }
.quote-metrics .quote-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 12px;
}
.quote-item { display: flex; flex-direction: column; min-width: 0; }
.ql { font-size: 12px; color: #909399; margin-bottom: 2px; }
.qv { font-size: 13px; font-weight: 500; color: #303133; word-break: break-all; }
@media (max-width: 960px) {
  .quote-body { flex-direction: column; }
  .quote-metrics {
    flex: none;
    width: auto;
    padding-left: 0;
    padding-top: 12px;
    border-left: none;
    border-top: 1px solid #ebeef5;
  }
}
.qv-red { color: #e53935; }
.qv-green { color: #43a047; }
.ma-header { font-size: 13px; color: #606266; margin-bottom: 8px; padding: 6px 0; font-weight: 500; }
.dual-chart-container { display: flex; gap: 12px; }
.dual-chart-panel { flex: 1; min-width: 0; border: 1px solid #ebeef5; border-radius: 6px; padding: 8px; }
.dual-chart-title { font-size: 13px; font-weight: 600; color: #303133; margin-bottom: 6px; padding: 4px 8px; background: #f5f7fa; border-radius: 4px; }
.concept-section { margin-top: 16px; }
.concept-tags { display: flex; flex-wrap: wrap; gap: 8px; }
</style>

<style>
.rec-popover .rec-popover-row { display: flex; align-items: center; margin-bottom: 6px; gap: 8px; }
.rec-popover .rec-label { font-size: 13px; color: #606266; min-width: 60px; flex-shrink: 0; }
.rec-popover .rec-reason { font-size: 13px; color: #303133; line-height: 1.5; }
.rec-popover .rec-risk-text { font-size: 12px; color: #909399; }
</style>
