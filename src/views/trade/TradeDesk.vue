<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, markRaw } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  getForecastWeeks, getForecastPool, getRecommendList,
  type ForecastPoolRow, type StockRecommend,
} from '../../api/stock'
import {
  getDeskOverview, resetDesk, getDeskIntents, createDeskIntents, allocateDesk,
  sellDesk, getDeskMonitor, getDeskEquityCurve, markDeskEquity, getDeskFills,
  getDeskTunnel, enterDeskTunnel, jumpDeskTunnelNextFriday, exitDeskTunnel,
} from '../../api/desk'
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import KlineHoverPreview from '../../components/KlineHoverPreview.vue'

echarts.use([LineChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer])

const router = useRouter()
const weeks = ref<string[]>([])
const selectedWeek = ref('')
/** 本周股票池全量；收藏置顶，再按趋势指数降序 */
interface DeskPoolRow extends ForecastPoolRow {
  favorited: boolean
  recommendStar: number
  riskLevel?: number
}
const poolRows = ref<DeskPoolRow[]>([])
const poolLoading = ref(false)
const HIDDEN_POOL_KEY = 'nb_desk_hidden_pool'
const hiddenByWeek = ref<Record<string, string[]>>(readHiddenPool())
const showHidden = ref(false)

function readHiddenPool(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(HIDDEN_POOL_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function hiddenIdsOf(week: string) {
  return hiddenByWeek.value[week] || []
}

function saveHiddenPool() {
  localStorage.setItem(HIDDEN_POOL_KEY, JSON.stringify(hiddenByWeek.value))
}

const hiddenCount = computed(() => hiddenIdsOf(selectedWeek.value).length)

const displayedPoolRows = computed(() => {
  if (showHidden.value) return poolRows.value
  const hidden = new Set(hiddenIdsOf(selectedWeek.value))
  return poolRows.value.filter((r) => !hidden.has(r.stockId))
})

function sortByStockName(a: DeskPoolRow, b: DeskPoolRow) {
  return String(a.stockName || a.stockId || '').localeCompare(String(b.stockName || b.stockId || ''), 'zh-CN')
}

function sortByIndustry(a: DeskPoolRow, b: DeskPoolRow) {
  return String(a.industry || '').localeCompare(String(b.industry || ''), 'zh-CN')
}

function togglePoolHide(row: DeskPoolRow) {
  const week = selectedWeek.value
  if (!week || !row.stockId) return
  const cur = hiddenIdsOf(week)
  const hiding = !cur.includes(row.stockId)
  const next = hiding ? [...cur, row.stockId] : cur.filter((id) => id !== row.stockId)
  hiddenByWeek.value = { ...hiddenByWeek.value, [week]: next }
  saveHiddenPool()
  if (hiding) {
    selectedIds.value = selectedIds.value.filter((id) => id !== row.stockId)
    poolTableRef.value?.toggleRowSelection(row, false)
  }
}
const selectedIds = ref<string[]>([])
const poolTableRef = ref<{ toggleRowSelection: (row: DeskPoolRow, selected?: boolean) => void } | null>(null)
const favoriteMap = ref<Map<string, StockRecommend>>(new Map())

const overview = ref<any>(null)
const intents = ref<any[]>([])
const monitorRows = ref<any[]>([])
const riskMessages = ref<string[]>([])
const equityPoints = ref<any[]>([])
const fills = ref<any[]>([])
const busy = ref(false)

const tunnel = ref<{ active: boolean; startDate?: string; asOfDate?: string }>({ active: false })
const tunnelStartInput = ref('')
const tunnelActive = computed(() => !!tunnel.value?.active)
const asOfLabel = computed(() => tunnel.value?.asOfDate || overview.value?.asOfDate || '-')

const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function parseYmd(s?: string | null): Date | null {
  if (!s || s === '-') return null
  const m = String(s).substring(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

/** 模拟当前日是周几 */
const asOfWeekday = computed(() => {
  const d = parseYmd(asOfLabel.value)
  return d ? WEEKDAY_CN[d.getDay()] : ''
})

/**
 * 自隧道开启日到模拟当前日已过完整周数（按自然日 / 7 向下取整）。
 * 开启当天为「已过 0 周」。
 */
const tunnelWeeksElapsed = computed(() => {
  const start = parseYmd(tunnel.value?.startDate || tunnelStartInput.value)
  const asOf = parseYmd(asOfLabel.value)
  if (!start || !asOf) return null
  const ms = asOf.getTime() - start.getTime()
  if (ms < 0) return 0
  return Math.floor(ms / (7 * 24 * 60 * 60 * 1000))
})

const asOfMetricSub = computed(() => {
  if (!tunnelActive.value || tunnelWeeksElapsed.value == null) return ''
  const start = (tunnel.value?.startDate || tunnelStartInput.value || '').substring(0, 10)
  return start
    ? `自 ${start} 起已过 ${tunnelWeeksElapsed.value} 周`
    : `已过 ${tunnelWeeksElapsed.value} 周`
})

/** 模拟日星期：0日…5五…6六；非隧道为 -1 */
const asOfDow = computed(() => {
  if (!tunnelActive.value) return -1
  const d = parseYmd(asOfLabel.value)
  return d ? d.getDay() : -1
})
const isSimFriday = computed(() => asOfDow.value === 5)

/** 隧道模式下只展示 ≤ 模拟当前日 的股票池周 */
const visibleWeeks = computed(() => {
  if (!tunnelActive.value || !tunnel.value?.asOfDate) return weeks.value
  const asOf = tunnel.value.asOfDate.substring(0, 10)
  return weeks.value.filter((w) => String(w).substring(0, 10) <= asOf)
})

/** 取 ≤ asOf 的最近一个股票池周（通常为该周周五） */
function weekForAsOf(asOf?: string | null): string | null {
  if (!asOf || !weeks.value.length) return null
  const d = asOf.substring(0, 10)
  const matched = weeks.value
    .filter((w) => String(w).substring(0, 10) <= d)
    .sort((a, b) => String(b).substring(0, 10).localeCompare(String(a).substring(0, 10)))
  return matched[0] || null
}

/** 隧道日期变化时，先按 asOf 拉周列表，再切到对应股票池周 */
async function syncPoolWeekToAsOf(asOf?: string | null, { reloadPool = true } = {}) {
  if (asOf) {
    await loadWeeks(asOf)
  }
  const target = weekForAsOf(asOf)
  if (!target) {
    selectedWeek.value = ''
    poolRows.value = []
    intents.value = []
    return false
  }
  if (selectedWeek.value !== target) {
    selectedWeek.value = target
    // selectedWeek 的 watch 会 loadPool；此处若相等则主动刷
  } else if (reloadPool) {
    await loadPool()
  }
  return true
}

const selectedPoolRows = computed(() =>
  poolRows.value.filter((r) => selectedIds.value.includes(r.stockId)))

async function loadFavorites() {
  try {
    const { data: res } = await getRecommendList()
    const map = new Map<string, StockRecommend>()
    if (res.code === 200 && Array.isArray(res.data)) {
      for (const r of res.data) {
        if (r?.stockId && r.status === 1) map.set(r.stockId, r)
      }
    }
    favoriteMap.value = map
  } catch {
    favoriteMap.value = new Map()
  }
}

/** 隧道模式按模拟日拉历史周（后端默认最多 520 周≈10 年），日常只拉最近 52 周 */
async function loadWeeks(before?: string | null) {
  const asOf = before || (tunnelActive.value ? tunnel.value?.asOfDate : undefined)
  const { data: res } = await getForecastWeeks(asOf || undefined)
  if (res.code === 200 && res.data?.length) {
    weeks.value = res.data
    if (!selectedWeek.value) selectedWeek.value = res.data[0]
  } else if (res.code === 200) {
    weeks.value = []
  }
}

async function loadPool() {
  if (!selectedWeek.value) return
  poolLoading.value = true
  try {
    await loadFavorites()
    // 交易台默认只展示 S1 策略股票池
    const { data: res } = await getForecastPool(selectedWeek.value, 'S1')
    if (res.code === 200) {
      const rows = (res.data?.rows || []) as ForecastPoolRow[]
      const fav = favoriteMap.value
      const mapped: DeskPoolRow[] = rows.map((r) => {
        const rec = fav.get(r.stockId)
        return {
          ...r,
          favorited: !!rec,
          recommendStar: rec ? Number(rec.recommendStar) || 0 : 0,
          riskLevel: rec?.riskLevel,
        }
      })
      mapped.sort((a, b) => {
        if (a.favorited !== b.favorited) return a.favorited ? -1 : 1
        if (b.recommendStar !== a.recommendStar) return b.recommendStar - a.recommendStar
        return String(a.stockId).localeCompare(String(b.stockId))
      })
      poolRows.value = mapped
      selectedIds.value = []
    }
  } catch (e: any) {
    ElMessage.error('加载股票池失败: ' + (e.message || e))
  } finally {
    poolLoading.value = false
  }
}

let refreshSeq = 0
async function refreshDesk() {
  const seq = ++refreshSeq
  try {
    const [ov, mon, eq, fl, it, tn] = await Promise.all([
      getDeskOverview(),
      getDeskMonitor(),
      getDeskEquityCurve(),
      getDeskFills(),
      getDeskIntents(selectedWeek.value || undefined),
      getDeskTunnel(),
    ])
    // 丢弃过期刷新结果，避免并发叠写；也不再在刷新里改 selectedWeek（会再次触发 watch）
    if (seq !== refreshSeq) return
    if (ov.data.code === 200) overview.value = ov.data.data
    if (mon.data.code === 200) {
      monitorRows.value = mon.data.data?.positions || []
      riskMessages.value = mon.data.data?.risk?.messages || []
    }
    if (eq.data.code === 200) equityPoints.value = eq.data.data || []
    if (fl.data.code === 200) fills.value = withBuyCost(fl.data.data || [])
    if (it.data.code === 200) {
      intents.value = it.data.data || []
    }
    if (tn.data.code === 200 && tn.data.data) {
      tunnel.value = tn.data.data
      if (tn.data.data.active && tn.data.data.startDate && !tunnelStartInput.value) {
        tunnelStartInput.value = tn.data.data.startDate
      }
      // 隧道开启时：股票池周必须 ≤ 模拟日，否则强制切到对应周
      if (tn.data.data.active && tn.data.data.asOfDate) {
        const asOf = tn.data.data.asOfDate
        const cur = selectedWeek.value ? String(selectedWeek.value).substring(0, 10) : ''
        if (!cur || cur > asOf.substring(0, 10)) {
          await syncPoolWeekToAsOf(asOf, { reloadPool: true })
        }
      }
    }
  } catch (e: any) {
    if (seq !== refreshSeq) return
    ElMessage.error('刷新交易台失败: ' + (e.message || e))
  }
}

async function handleEnterTunnel() {
  if (!tunnelStartInput.value) {
    ElMessage.warning('请选择时光隧道开始日')
    return
  }
  try {
    await ElMessageBox.confirm(
      `进入时光隧道将重置当前模拟盘，并从 ${tunnelStartInput.value} 开始练习。确认？`,
      '进入时光隧道',
      { type: 'warning' },
    )
  } catch {
    return
  }
  busy.value = true
  try {
    const { data: res } = await enterDeskTunnel(tunnelStartInput.value)
    if (res.code === 200) {
      const asOf = res.data?.tunnel?.asOfDate || tunnelStartInput.value
      if (res.data?.tunnel) tunnel.value = res.data.tunnel
      const ok = await syncPoolWeekToAsOf(asOf, { reloadPool: true })
      ElMessage.success(
        ok
          ? `已进入时光隧道，模拟日 ${asOf}，股票池已切到 ${selectedWeek.value}`
          : `已进入时光隧道，模拟日 ${asOf}，但该日之前暂无股票池数据`,
      )
      await refreshDesk()
    } else ElMessage.error(res.message || '进入失败')
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e.message || String(e))
  } finally {
    busy.value = false
  }
}

/** 跳到下周五：有 ALLOCATED 意向则先开盘买入，再推进模拟日并刷新股票池 */
async function handleJumpNextFriday() {
  if (!tunnelActive.value) return ElMessage.warning('请先进入时光隧道')
  busy.value = true
  try {
    const { data: res } = await jumpDeskTunnelNextFriday(selectedWeek.value || undefined)
    if (res.code !== 200) {
      ElMessage.error(res.message || '跳转失败')
      return
    }
    if (res.data?.tunnel) tunnel.value = res.data.tunnel
    const asOf = res.data?.tunnel?.asOfDate || ''
    const suggested = res.data?.suggestedWeek as string | undefined
    const synced = await syncPoolWeekToAsOf(suggested || asOf, { reloadPool: true })
    if (!synced && asOf) await syncPoolWeekToAsOf(asOf, { reloadPool: true })
    const bought = !!res.data?.bought
    const fillN = Array.isArray(res.data?.fills) ? res.data.fills.length : 0
    const td = res.data?.tradeDate || ''
    ElMessage.success(
      bought
        ? `已按开盘买入 ${fillN} 笔（成交日 ${td}），并跳到下周五 ${asOf}，股票池 ${selectedWeek.value || '-'}`
        : `已跳到下周五 ${asOf}，股票池 ${selectedWeek.value || '-'}（本周无已分配意向，未买入）`,
    )
    await refreshDesk()
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e.message || String(e))
  } finally {
    busy.value = false
  }
}

async function handleExitTunnel() {
  try {
    await ElMessageBox.confirm(
      '退出时光隧道将删除隧道会话并切回实况日期（持仓与成交保留；若要清空请用「重置模拟盘」）。确认？',
      '退出时光隧道',
      { type: 'warning' },
    )
  } catch {
    return
  }
  busy.value = true
  try {
    const { data: res } = await exitDeskTunnel()
    if (res.code === 200) {
      ElMessage.success('已退出时光隧道（持仓已保留）')
      tunnel.value = { active: false }
      await loadWeeks()
      await refreshDesk()
    } else ElMessage.error(res.message || '退出失败')
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e.message || String(e))
  } finally {
    busy.value = false
  }
}

function autoWeightHint(n: number) {
  if (n <= 0) return ''
  if (n < 3) return `已选 ${n} 只：每只按 30% 资金分配（不打满仓）`
  return `已选 ${n} 只：等权均分 100% 资金`
}

/** 勾选股票后生成意向并立刻按规则分配仓位（原先「重算仓位」已并入） */
async function handleCreateIntents() {
  if (!selectedWeek.value) return ElMessage.warning('请选择周')
  const openIntents = intents.value.filter((i) => i.status === 'DRAFT' || i.status === 'ALLOCATED')
  if (!selectedIds.value.length && !openIntents.length) {
    return ElMessage.warning('请先勾选股票')
  }
  busy.value = true
  try {
    if (selectedIds.value.length) {
      const items = selectedPoolRows.value.map((r) => ({
        stockId: r.stockId,
        stockName: r.stockName || r.stockId,
      }))
      const { data: res } = await createDeskIntents(selectedWeek.value, items)
      if (res.code !== 200) {
        ElMessage.error(res.message || '生成意向失败')
        return
      }
    }
    const { data: alloc } = await allocateDesk(selectedWeek.value, {})
    if (alloc.code === 200) {
      const n = (alloc.data || []).filter((i: any) => i.status === 'ALLOCATED' || i.status === 'DRAFT').length
        || selectedIds.value.length
      ElMessage.success(`意向已生成并分配仓位。${autoWeightHint(n)}`)
      intents.value = alloc.data || []
      await refreshDesk()
    } else {
      ElMessage.error(alloc.message || '分配仓位失败')
    }
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e.message || String(e))
  } finally {
    busy.value = false
  }
}

async function handleSell(row: any) {
  try {
    await ElMessageBox.confirm(
      `确认卖出 ${row.stockId} 全部 ${row.shares} 股？将按${tunnelActive.value ? '模拟当前日' : '最新'}收盘价成交（模拟）。`,
      '录入卖出',
      { type: 'warning' },
    )
  } catch {
    return
  }
  busy.value = true
  try {
    const { data: res } = await sellDesk(row.stockId)
    if (res.code === 200) {
      ElMessage.success('卖出完成')
      await refreshDesk()
    } else ElMessage.error(res.message || '失败')
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e.message || String(e))
  } finally {
    busy.value = false
  }
}

async function handleMark() {
  busy.value = true
  try {
    const { data: res } = await markDeskEquity()
    if (res.code === 200) {
      ElMessage.success('权益曲线已按最新日线重建')
      await refreshDesk()
    } else ElMessage.error(res.message || '失败')
  } catch (e: any) {
    ElMessage.error(e.message || String(e))
  } finally {
    busy.value = false
  }
}

async function handleReset() {
  try {
    await ElMessageBox.confirm(
      '将清空意向/持仓/成交/权益曲线与隧道会话，并重置为 10 万现金。确认？',
      '重置模拟盘',
      { type: 'warning' },
    )
  } catch {
    return
  }
  busy.value = true
  try {
    const { data: res } = await resetDesk()
    if (res.code === 200) {
      ElMessage.success('已重置为 10 万模拟资金')
      selectedIds.value = []
      intents.value = []
      monitorRows.value = []
      fills.value = []
      equityPoints.value = []
      tunnel.value = { active: false }
      await refreshDesk()
    } else ElMessage.error(res.message || '失败')
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e.message || String(e))
  } finally {
    busy.value = false
  }
}

const equityOption = computed(() => {
  const pts = equityPoints.value || []
  if (!pts.length) return {}
  const dates = pts.map((p) => String(p.asOfDate).substring(0, 10))
  const totals = pts.map((p) => Number(p.totalAsset))
  return markRaw({
    tooltip: { trigger: 'axis' },
    grid: { top: 30, left: 50, right: 20, bottom: 30 },
    xAxis: { type: 'category', data: dates },
    yAxis: { type: 'value', name: '总资产', scale: true },
    series: [{
      name: '总资产',
      type: 'line',
      data: totals,
      smooth: true,
      showSymbol: totals.length < 40,
      lineStyle: { color: '#8b6914', width: 2 },
      areaStyle: { color: 'rgba(139,105,20,0.12)' },
    }],
  })
})

function onPoolSelect(rows: ForecastPoolRow[]) {
  // 同一股票可能因池子重复行被勾两次，生成意向时会撞库唯一键
  selectedIds.value = [...new Set(rows.map((r) => r.stockId).filter(Boolean))]
}

/** 点击整行切换勾选，避免只点小复选框 */
function onPoolRowClick(row: DeskPoolRow, _column: unknown, event: Event) {
  const t = event?.target as HTMLElement | null
  if (t?.closest?.('.el-checkbox, .el-checkbox__input, input[type="checkbox"], .pool-detail-link, .pool-hide-btn')) return
  poolTableRef.value?.toggleRowSelection(row)
}

/** 新标签打开详情：默认行情 + 双周期（周/季），隧道下带 asOf 截断 */
function openDeskStockDetail(stockId: string) {
  if (!stockId) return
  const q: Record<string, string> = {
    from: 'desk',
    tab: 'kline',
    dual: '1',
    scope: 'week',
    scope2: 'quarter',
  }
  if (selectedWeek.value) q.week = String(selectedWeek.value).substring(0, 10)
  const asOf = tunnelActive.value
    ? (tunnel.value?.asOfDate || asOfLabel.value)
    : ''
  if (asOf && asOf !== '-') q.asOf = String(asOf).substring(0, 10)
  // 使用 /quote/*，避免与后端 /stock/** 路径冲突（新标签整页请求打到 API 会 401）
  const href = router.resolve({ path: '/quote/' + stockId, query: q }).href
  window.open(href, '_blank')
}

function goPoolDetail(row: DeskPoolRow) {
  openDeskStockDetail(row.stockId)
}

function shortAlert(alert: string) {
  if (alert === 'NEAR_BREAK') return '临近'
  if (alert === 'BROKEN') return '跌破'
  if (alert === 'NO_DATA') return '无数据'
  return '持有'
}

/** 按成交时间回放持仓，给出每一笔成交时的买入成本。买入行是成交价，卖出行是卖出前的持仓均价。 */
function withBuyCost(rows: any[]) {
  const ordered = [...rows].sort((a, b) => {
    const byDate = String(a.tradeDate || '').localeCompare(String(b.tradeDate || ''))
    if (byDate !== 0) return byDate
    return Number(a.id || 0) - Number(b.id || 0)
  })
  const book = new Map<string, { shares: number; costAmt: number }>()
  const costById = new Map<string, number | null>()
  for (const f of ordered) {
    const sid = String(f.stockId)
    const st = book.get(sid) || { shares: 0, costAmt: 0 }
    const sh = Number(f.shares) || 0
    const px = Number(f.price) || 0
    const key = String(f.id ?? `${f.tradeDate}|${f.direction}|${sid}|${sh}|${px}`)
    if (f.direction === 'BUY') {
      costById.set(key, px)
      st.costAmt += px * sh
      st.shares += sh
    } else {
      const avg = st.shares > 0 ? st.costAmt / st.shares : null
      costById.set(key, avg)
      if (avg != null && st.shares > 0) {
        const sell = Math.min(sh, st.shares)
        st.costAmt -= avg * sell
        st.shares -= sell
        if (st.shares <= 0) {
          st.shares = 0
          st.costAmt = 0
        }
      }
    }
    book.set(sid, st)
  }
  return rows.map((r) => {
    const key = String(r.id ?? `${r.tradeDate}|${r.direction}|${r.stockId}|${r.shares}|${r.price}`)
    return { ...r, buyCost: costById.has(key) ? costById.get(key) : null }
  })
}

function fmt(n: any, d = 2) {
  if (n == null || n === '') return '-'
  const x = Number(n)
  return Number.isNaN(x) ? '-' : x.toFixed(d)
}

watch(selectedWeek, async (w, prev) => {
  if (!w || w === prev) return
  showHidden.value = false
  await loadPool()
  await refreshDesk()
})

watch(tunnelActive, (on) => {
  document.body.classList.toggle('nb-time-tunnel', on)
  document.documentElement.classList.toggle('nb-time-tunnel', on)
}, { immediate: true })

onMounted(async () => {
  await loadFavorites()
  await loadWeeks()
  await loadPool()
  await refreshDesk()
})

onUnmounted(() => {
  document.body.classList.remove('nb-time-tunnel')
  document.documentElement.classList.remove('nb-time-tunnel')
})
</script>

<template>
  <div v-loading="busy" class="trade-desk" :class="{ 'trade-desk--tunnel': tunnelActive }">
    <div v-if="tunnelActive" class="tunnel-veil" aria-hidden="true" />
    <div class="desk-bar" :class="{ 'desk-bar--tunnel': tunnelActive }">
      <div class="desk-bar-main">
        <template v-if="!tunnelActive">
          <span class="tunnel-label">时光隧道</span>
          <el-date-picker
            v-model="tunnelStartInput"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="历史开始日"
            style="width:148px"
          />
          <el-button class="btn-tone btn-tone--accent" @click="handleEnterTunnel">进入时光隧道</el-button>
        </template>
        <div class="metric-strip">
      <template v-if="tunnelActive">
        <span class="metric-pair">
          <span class="metric-label">模拟日</span>
          <span class="metric-value">
            {{ String(asOfLabel).substring(0, 10) }}
            <span v-if="asOfWeekday" class="metric-weekday">{{ asOfWeekday }}</span>
          </span>
          <span v-if="asOfMetricSub" class="metric-sub">{{ asOfMetricSub }}</span>
        </span>
        <span class="metric-sep" aria-hidden="true" />
      </template>
      <span class="metric-pair">
        <span class="metric-label">现金</span>
        <span class="metric-value">{{ fmt(overview?.cash) }}</span>
      </span>
      <span class="metric-sep" aria-hidden="true" />
      <span class="metric-pair">
        <span class="metric-label">市值</span>
        <span class="metric-value">{{ fmt(overview?.marketValue) }}</span>
      </span>
      <span class="metric-sep" aria-hidden="true" />
      <span class="metric-pair">
        <span class="metric-label">总资产</span>
        <span class="metric-value">{{ fmt(overview?.totalAsset) }}</span>
      </span>
      <span class="metric-sep" aria-hidden="true" />
      <span class="metric-pair">
        <span class="metric-label">累计收益</span>
        <span class="metric-value" :class="Number(overview?.returnPct) >= 0 ? 'num-up' : 'num-down'">
          {{ fmt(overview?.returnPct) }}%
        </span>
      </span>
        </div>
      </div>
      <div class="desk-bar-rare">
        <button type="button" class="btn-rare" @click="handleMark">刷新权益点</button>
        <button type="button" class="btn-rare" @click="handleReset">重置模拟盘</button>
        <button v-if="tunnelActive" type="button" class="btn-rare btn-rare--warn" @click="handleExitTunnel">退出隧道</button>
      </div>
    </div>

    <el-row :gutter="12">
      <el-col :xs="24" :lg="12">
        <el-card
          shadow="never"
          class="desk-panel"
          :class="{ 'desk-panel--guide-pick': isSimFriday }"
          style="margin-bottom:12px"
        >
          <template #header>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap">
              <span>本周股票池</span>
              <el-select v-model="selectedWeek" placeholder="选择周" style="width:160px" filterable>
                <el-option v-for="w in visibleWeeks" :key="w" :label="w" :value="w" />
              </el-select>
              <el-button size="small" @click="loadFavorites().then(loadPool)">刷新列表</el-button>
              <el-button size="small" :type="showHidden ? 'warning' : 'default'" @click="showHidden = !showHidden">
                {{ showHidden ? '收起隐藏' : '显示隐藏' }}{{ !showHidden && hiddenCount ? ` ${hiddenCount}` : '' }}
              </el-button>
            </div>
          </template>

          <el-table
            ref="poolTableRef"
            class="pool-table"
            v-loading="poolLoading"
            :data="displayedPoolRows"
            empty-text="暂无数据"
            height="320"
            size="small"
            highlight-current-row
            @selection-change="onPoolSelect"
            @row-click="onPoolRowClick"
          >
            <el-table-column type="selection" width="48" />
            <el-table-column prop="stockId" label="代码" width="80" />
            <el-table-column prop="stockName" label="名称" min-width="90" sortable :sort-method="sortByStockName">
              <template #default="{ row }">
                <span>{{ row.stockName || row.stockId }}</span>
                <span v-if="row.favorited" class="fav-mark">收藏</span>
              </template>
            </el-table-column>
            <el-table-column prop="industry" label="行业" min-width="88" sortable :sort-method="sortByIndustry" />
            <el-table-column label="详情" width="64" align="center">
              <template #default="{ row }">
                <KlineHoverPreview
                  :stock-id="row.stockId"
                  :stock-name="row.stockName"
                  :as-of="tunnelActive ? asOfLabel : ''"
                  @open="goPoolDetail(row)"
                />
              </template>
            </el-table-column>
            <el-table-column label="趋势指数" width="168">
              <template #default="{ row }">
                <div class="trend-cell">
                  <el-rate v-if="row.favorited" :model-value="row.recommendStar || 0" disabled :max="5" />
                  <span v-else class="num-muted">-</span>
                  <button type="button" class="text-action pool-hide-btn" @click.stop="togglePoolHide(row)">
                    {{ hiddenIdsOf(selectedWeek).includes(row.stockId) ? '取消隐藏' : '隐藏' }}
                  </button>
                </div>
              </template>
            </el-table-column>
          </el-table>

          <div class="pool-actions">
            <el-button
              class="btn-tone"
              :class="{ 'btn-guide btn-guide--intent': isSimFriday }"
              @click="handleCreateIntents"
            >生成意向</el-button>
            <el-button
              v-if="tunnelActive"
              class="btn-tone btn-tone--solid"
              @click="handleJumpNextFriday"
            >跳到下周五</el-button>
          </div>

          <el-divider content-position="left">本周意向明细</el-divider>
          <el-table :data="intents" size="small" max-height="220">
            <el-table-column prop="stock_id" label="代码" width="80" />
            <el-table-column prop="stock_name" label="名称" min-width="90" />
            <el-table-column prop="weight_pct" label="权重%" width="80">
              <template #default="{ row }">{{ row.weight_pct == null ? '-' : fmt(row.weight_pct, 1) }}</template>
            </el-table-column>
            <el-table-column prop="target_shares" label="目标股数" width="90" />
            <el-table-column label="预计金额" min-width="100">
              <template #default="{ row }">
                {{ row.estimate_amount == null ? '-' : fmt(row.estimate_amount) }}
              </template>
            </el-table-column>
            <el-table-column label="预估单价" min-width="90">
              <template #default="{ row }">
                {{ row.estimate_price == null ? '-' : fmt(row.estimate_price, 3) }}
              </template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="100" />
          </el-table>
        </el-card>
      </el-col>

      <el-col :xs="24" :lg="12">
        <el-card
          shadow="never"
          class="desk-panel"
          :class="{ 'desk-panel--guide-sell': isSimFriday }"
          style="margin-bottom:12px"
        >
          <template #header>
            <div class="panel-head-row">
              <span>持仓与风险监控</span>
            </div>
          </template>
          <el-table
            class="monitor-table"
            :data="monitorRows"
            size="small"
            max-height="320"
            style="width: 100%"
          >
            <el-table-column prop="stockId" label="代码" min-width="62" />
            <el-table-column prop="stockName" label="名称" min-width="72" show-overflow-tooltip />
            <el-table-column prop="shares" label="股数" min-width="48" />
            <el-table-column label="成本" min-width="56">
              <template #default="{ row }">{{ fmt(row.costPrice) }}</template>
            </el-table-column>
            <el-table-column label="现价" min-width="56">
              <template #default="{ row }">{{ fmt(row.lastPrice) }}</template>
            </el-table-column>
            <el-table-column label="信号" min-width="56">
              <template #default="{ row }">{{ row.signalPrice == null ? '-' : fmt(row.signalPrice) }}</template>
            </el-table-column>
            <el-table-column label="距MA20" min-width="72">
              <template #default="{ row }">
                {{ row.distToMa20Pct == null ? '-' : fmt(row.distToMa20Pct) + '%' }}
              </template>
            </el-table-column>
            <el-table-column label="盈亏%" min-width="56">
              <template #default="{ row }">
                <span :class="Number(row.pnlPct) >= 0 ? 'num-up' : 'num-down'">
                  {{ row.pnlPct == null ? '-' : fmt(row.pnlPct) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="状态" min-width="52" align="center">
              <template #default="{ row }">
                <span class="status-text" :class="'status-' + (row.alert || 'HOLD')">{{ shortAlert(row.alert) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" min-width="92" align="center">
              <template #default="{ row }">
                <button
                  type="button"
                  class="text-action"
                  :class="{ 'text-action--sell-guide': isSimFriday }"
                  @click="handleSell(row)"
                >卖出</button>
                <button type="button" class="text-action" @click="openDeskStockDetail(row.stockId)">详情</button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-card shadow="never" style="margin-bottom:12px">
          <template #header>
            <span>权益曲线</span>
          </template>
          <v-chart v-if="equityPoints.length" :option="equityOption" style="height:220px; width:100%" autoresize />
          <el-empty v-else description="暂无数据" :image-size="64" />
        </el-card>
      </el-col>
    </el-row>

    <el-card shadow="never">
      <template #header><span>成交记录</span></template>
      <el-table :data="fills" size="small" max-height="240">
        <el-table-column prop="tradeDate" label="日期" width="120" />
        <el-table-column prop="direction" label="方向" width="70" />
        <el-table-column prop="stockId" label="代码" width="80" />
        <el-table-column prop="stockName" label="名称" min-width="90" />
        <el-table-column label="买入成本" width="90">
          <template #default="{ row }">{{ row.buyCost == null ? '-' : fmt(row.buyCost, 3) }}</template>
        </el-table-column>
        <el-table-column prop="price" label="价格" width="90">
          <template #default="{ row }">{{ fmt(row.price, 3) }}</template>
        </el-table-column>
        <el-table-column prop="shares" label="数量" width="80" />
        <el-table-column prop="amount" label="金额" width="120">
          <template #default="{ row }">{{ fmt(row.amount) }}</template>
        </el-table-column>
        <el-table-column prop="note" label="备注" min-width="140" />
        <el-table-column label="卖出后涨跌" width="110" align="right">
          <template #default="{ row }">
            <span
              v-if="row.direction === 'SELL' && row.afterSellReturnPct != null"
              :class="Number(row.afterSellReturnPct) >= 0 ? 'num-up' : 'num-down'"
            >{{ Number(row.afterSellReturnPct) >= 0 ? '+' : '' }}{{ fmt(row.afterSellReturnPct) }}%</span>
            <span v-else class="num-muted">-</span>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<style scoped>
.trade-desk {
  --ink: #3b2a18;
  --ink-soft: #6a563f;
  --ink-mute: #8a7660;
  --line: #d2b48c;
  --panel: #f7efe0;
  --up: #8a4a36;
  --down: #4a6748;
  --accent: #8b6914;
  position: relative;
  transition: color 0.45s ease;
  color: var(--ink);
  font-size: 13px;
  font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  line-height: 1.45;
}
.trade-desk :deep(.el-card) {
  background: var(--panel);
  border: 1px solid var(--line);
  color: var(--ink);
}
.trade-desk :deep(.el-card__header) {
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.04em;
  border-bottom-color: var(--line);
  padding: 12px 16px;
}
.trade-desk :deep(.el-table),
.trade-desk :deep(.el-table th.el-table__cell),
.trade-desk :deep(.el-table td.el-table__cell) {
  color: var(--ink);
  font-size: 13px;
}
.trade-desk :deep(.el-table) {
  --el-table-text-color: var(--ink);
  --el-table-header-text-color: var(--ink-soft);
  --el-table-border-color: var(--line);
  --el-table-header-bg-color: rgba(210, 170, 110, 0.22);
  --el-table-row-hover-bg-color: rgba(180, 120, 60, 0.1);
  --el-table-current-row-bg-color: rgba(180, 120, 60, 0.16);
}
.trade-desk :deep(.el-divider__text) {
  color: var(--ink-soft);
  font-size: 13px;
  background: var(--panel);
}
.trade-desk :deep(.el-empty__description p) {
  color: var(--ink-mute);
}
.metric-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 2px;
  margin-bottom: 0;
  padding: 5px 10px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--panel);
  width: fit-content;
  max-width: 100%;
}
.metric-pair {
  display: inline-flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 6px;
  padding: 1px 8px;
  white-space: nowrap;
}
.metric-sep {
  width: 1px;
  height: 12px;
  background: var(--line);
  flex: 0 0 auto;
}
.metric-label {
  color: var(--ink-soft);
  font-size: 12px;
  line-height: 1.2;
  margin: 0;
}
.metric-value {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}
.metric-weekday {
  margin-left: 2px;
  font-size: 12px;
  font-weight: 600;
  color: var(--accent, #8b6914);
}
.metric-sub {
  font-size: 11px;
  color: var(--ink-soft);
  line-height: 1.2;
}
.num-up { color: var(--up); font-weight: 600; }
.num-down { color: var(--down); font-weight: 600; }
.num-muted { color: var(--ink-mute); }
.fav-mark {
  margin-left: 6px;
  font-size: 11px;
  color: var(--accent);
  border: 1px solid var(--line);
  border-radius: 2px;
  padding: 0 4px;
  vertical-align: middle;
}
.text-action {
  border: none;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
  padding: 0 4px;
  font-size: 12px;
  font-family: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.text-action:hover {
  color: var(--accent);
}
.status-text {
  font-size: 12px;
  color: var(--ink-soft);
}
.status-BROKEN { color: var(--up); font-weight: 600; }
.status-NEAR_BREAK { color: var(--accent); font-weight: 600; }
.status-HOLD { color: var(--ink-soft); }
.status-NO_DATA { color: var(--ink-mute); }
.pool-actions {
  margin-top: 12px;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.btn-tone {
  --el-button-bg-color: #f3e6cf;
  --el-button-border-color: #c4a574;
  --el-button-text-color: var(--ink);
  --el-button-hover-bg-color: #ead7b4;
  --el-button-hover-border-color: #a67c52;
  --el-button-hover-text-color: var(--ink);
  --el-button-active-bg-color: #e0c79a;
  --el-button-active-border-color: #8b6914;
  --el-button-disabled-bg-color: #efe4d0;
  --el-button-disabled-border-color: #d6c3a4;
  --el-button-disabled-text-color: var(--ink-mute);
  font-family: inherit;
}
.btn-tone--accent {
  --el-button-bg-color: #e8cfa8;
  --el-button-border-color: #a67c52;
  --el-button-text-color: #3b2412;
  --el-button-hover-bg-color: #ddbf8f;
  --el-button-hover-border-color: #8b6914;
  --el-button-hover-text-color: #3b2412;
}
.btn-tone--solid {
  --el-button-bg-color: #8b6914;
  --el-button-border-color: #6e5210;
  --el-button-text-color: #fff8e7;
  --el-button-hover-bg-color: #a07a1c;
  --el-button-hover-border-color: #8b6914;
  --el-button-hover-text-color: #fff8e7;
}
.btn-tone--warn {
  --el-button-bg-color: #f0e0c8;
  --el-button-border-color: #a67c52;
  --el-button-text-color: #6b3f1e;
  --el-button-hover-bg-color: #e6d0b0;
  --el-button-hover-border-color: #8b4513;
  --el-button-hover-text-color: #5a3214;
}
.guide-badge {
  font-size: 12px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 3px;
  background: rgba(232, 72, 72, 0.16);
  color: #c43c3c;
  border: 1px solid rgba(232, 72, 72, 0.4);
}
.guide-badge--sell {
  background: rgba(232, 72, 72, 0.22);
}
.panel-head-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.desk-panel--guide-pick {
  border: 2px solid #e84848 !important;
  box-shadow: 0 0 0 3px rgba(232, 72, 72, 0.22);
}
.desk-panel--guide-sell {
  border: 2px solid #e84848 !important;
  box-shadow: 0 0 0 3px rgba(232, 72, 72, 0.2);
}
.btn-guide {
  animation: guide-pulse 1.6s ease-in-out infinite;
  font-weight: 700 !important;
}
.btn-guide--intent {
  --el-button-bg-color: #e84848 !important;
  --el-button-border-color: #c03030 !important;
  --el-button-text-color: #fff !important;
  --el-button-hover-bg-color: #f05858 !important;
  --el-button-hover-border-color: #e84848 !important;
  --el-button-hover-text-color: #fff !important;
}
.btn-guide--friday-jump {
  --el-button-bg-color: #d4a84b !important;
  --el-button-border-color: #b89030 !important;
  --el-button-text-color: #1a1410 !important;
  --el-button-hover-bg-color: #e0b85a !important;
  --el-button-hover-border-color: #d4a84b !important;
  --el-button-hover-text-color: #1a1410 !important;
}
.btn-guide--buy {
  --el-button-bg-color: #3d9a6a !important;
  --el-button-border-color: #2d7a52 !important;
  --el-button-text-color: #fff !important;
  --el-button-hover-bg-color: #48aa78 !important;
  --el-button-hover-border-color: #3d9a6a !important;
  --el-button-hover-text-color: #fff !important;
}
.text-action--sell-guide {
  color: #e84848 !important;
  font-weight: 700;
  text-decoration-thickness: 2px;
}
@keyframes guide-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(232, 72, 72, 0.55); }
  50% { box-shadow: 0 0 0 7px rgba(232, 72, 72, 0); }
}
.trend-cell {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.pool-table :deep(.el-table__body tr) {
  cursor: pointer;
}
.pool-table :deep(.el-checkbox) {
  transform: scale(1.15);
  transform-origin: center;
}
.monitor-table :deep(.el-table__header th),
.monitor-table :deep(.el-table__body td) {
  padding: 4px 2px;
}
.monitor-table :deep(.el-table__header .cell),
.monitor-table :deep(.el-table__body .cell) {
  padding: 0 2px;
  font-size: 12px;
  line-height: 1.3;
  white-space: nowrap;
}
.desk-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.desk-bar-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.desk-bar-rare {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}
.btn-jump {
  min-width: 132px;
  font-weight: 700 !important;
}
.btn-rare {
  border: none;
  background: transparent;
  color: var(--ink-mute);
  cursor: pointer;
  padding: 4px 8px;
  font-size: 12px;
  font-family: inherit;
}
.btn-rare:hover {
  color: var(--ink);
}
.btn-rare--warn:hover {
  color: var(--down, #c43c3c);
}
.tunnel-label {
  font-weight: 600;
  color: var(--ink);
  font-size: 13px;
}
.tunnel-veil {
  pointer-events: none;
  position: absolute;
  /* 勿用负 inset / scale：会周期性撑出文档高度，出现双滚动条并整页微抖 */
  inset: 0;
  z-index: 0;
  border-radius: 12px;
  background:
    radial-gradient(ellipse at 50% 0%, rgba(232, 72, 72, 0.08) 0%, transparent 42%),
    radial-gradient(ellipse at center, transparent 35%, rgba(0, 0, 0, 0.45) 100%);
  animation: tunnel-pulse 4.5s ease-in-out infinite;
}
/* 隧道暗色：衬托周五红色引导 */
.trade-desk--tunnel {
  --ink: #e8e0d4;
  --ink-soft: #b8aea0;
  --ink-mute: #8a8278;
  --line: #3d3630;
  --panel: #241f1c;
  --up: #ff6b5a;
  --down: #5dcea0;
  --accent: #d4a84b;
  --guide: #e84848;
  isolation: isolate;
  overflow: hidden;
  padding: 8px 4px 16px;
  border-radius: 12px;
  color: var(--ink);
  font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
}
.trade-desk--tunnel > *:not(.tunnel-veil) {
  position: relative;
  z-index: 1;
}
.trade-desk--tunnel .tunnel-panel--active {
  background: linear-gradient(145deg, #2c2622 0%, #1e1a17 100%);
  border: 1px solid #4a423a;
  box-shadow: inset 0 0 0 1px rgba(212, 168, 75, 0.12), 0 8px 24px rgba(0, 0, 0, 0.35);
}
.trade-desk--tunnel .tunnel-label {
  color: #d4a84b;
  letter-spacing: 0.08em;
}
.trade-desk--tunnel :deep(.el-card) {
  background: var(--panel);
  border: 1px solid var(--line);
  color: var(--ink);
}
.trade-desk--tunnel :deep(.el-card__header) {
  border-bottom-color: var(--line);
  color: #d4a84b;
}
.trade-desk--tunnel :deep(.el-table) {
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(212, 168, 75, 0.1);
  --el-table-row-hover-bg-color: rgba(232, 72, 72, 0.08);
  --el-table-current-row-bg-color: rgba(212, 168, 75, 0.18);
  --el-table-text-color: var(--ink);
  --el-table-header-text-color: var(--ink-soft);
  --el-table-border-color: var(--line);
}
.trade-desk--tunnel :deep(.el-divider__text) {
  background: var(--panel);
  color: var(--ink-soft);
}
.trade-desk--tunnel :deep(.el-input__wrapper),
.trade-desk--tunnel :deep(.el-select__wrapper) {
  background-color: #1a1614 !important;
  box-shadow: 0 0 0 1px #4a423a inset !important;
}
.trade-desk--tunnel :deep(.el-input__inner),
.trade-desk--tunnel :deep(.el-select__placeholder),
.trade-desk--tunnel :deep(.el-select__selected-item) {
  color: var(--ink) !important;
}
.trade-desk--tunnel .btn-tone {
  --el-button-bg-color: #322c28;
  --el-button-border-color: #5a5048;
  --el-button-text-color: #e8e0d4;
  --el-button-hover-bg-color: #3e3630;
  --el-button-hover-border-color: #d4a84b;
  --el-button-hover-text-color: #fff;
  --el-button-disabled-bg-color: #2a2522;
  --el-button-disabled-border-color: #3d3630;
  --el-button-disabled-text-color: #6a6258;
}
.trade-desk--tunnel .btn-tone--accent {
  --el-button-bg-color: #3a3228;
  --el-button-border-color: #d4a84b;
  --el-button-text-color: #d4a84b;
}
.trade-desk--tunnel .btn-tone--solid {
  --el-button-bg-color: #d4a84b;
  --el-button-border-color: #b89030;
  --el-button-text-color: #1a1410;
  --el-button-hover-bg-color: #e0b85a;
  --el-button-hover-text-color: #1a1410;
}
.trade-desk--tunnel .btn-tone--warn {
  --el-button-bg-color: #3a2824;
  --el-button-border-color: #8a5048;
  --el-button-text-color: #e8a090;
}
.trade-desk--tunnel .guide-badge {
  background: rgba(232, 72, 72, 0.25);
  color: #ff8a7a;
  border-color: #e84848;
}
.trade-desk--tunnel .desk-panel--guide-pick,
.trade-desk--tunnel .desk-panel--guide-sell {
  background: #2a1c1a !important;
  border-color: #e84848 !important;
  box-shadow: 0 0 0 3px rgba(232, 72, 72, 0.28), 0 0 24px rgba(232, 72, 72, 0.18) !important;
}
.trade-desk--tunnel .text-action {
  color: #d4a84b;
}
.trade-desk--tunnel .text-action--sell-guide {
  color: #ff6b5a !important;
}
.trade-desk--tunnel .metric-weekday {
  color: #d4a84b;
}
@keyframes tunnel-pulse {
  0%, 100% { opacity: 0.75; }
  50% { opacity: 1; }
}
</style>

<!-- 整页穿越画风：暗色壳层，衬托红色操作引导 -->
<style>
html.nb-time-tunnel,
body.nb-time-tunnel {
  background:
    radial-gradient(ellipse at 50% -10%, #3a2018 0%, transparent 50%),
    linear-gradient(180deg, #0e0c0b 0%, #1a1614 45%, #241c18 100%) !important;
}
body.nb-time-tunnel .el-main {
  background:
    linear-gradient(180deg, rgba(14, 12, 11, 0.4), rgba(36, 28, 24, 0.5)),
    #1a1614 !important;
  transition: background 0.5s ease;
}
body.nb-time-tunnel .el-header {
  background: linear-gradient(90deg, #0a0908, #1e1814 40%, #0a0908) !important;
  box-shadow: 0 2px 16px rgba(0, 0, 0, 0.55);
  border-bottom: 1px solid #4a3a28;
}
body.nb-time-tunnel .el-header h2 {
  color: #d4a84b !important;
  letter-spacing: 0.18em;
}
body.nb-time-tunnel .el-menu {
  background: transparent !important;
  --el-menu-text-color: #b8aea0;
  --el-menu-hover-text-color: #d4a84b;
  --el-menu-active-color: #ff6b5a;
}
</style>
