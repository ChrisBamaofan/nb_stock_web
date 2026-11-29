<script setup lang="ts">
import { ref, markRaw } from 'vue'
import { getKline, type KlineRow } from '../api/stock'
import * as echarts from 'echarts/core'
import { CandlestickChart, BarChart, LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent, DataZoomComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'

echarts.use([
  CandlestickChart, BarChart, LineChart,
  GridComponent, TooltipComponent, LegendComponent, DataZoomComponent,
  CanvasRenderer,
])

const props = defineProps<{
  stockId: string
  stockName?: string
  asOf?: string
}>()

const emit = defineEmits<{ (e: 'open'): void }>()

const loading = ref(false)
const error = ref('')
const weekOpt = ref<any>({})
const quarterOpt = ref<any>({})

const cache = new Map<string, { week: KlineRow[]; quarter: KlineRow[] }>()

const ma = [
  { key: 'ma5', name: 'MA5', color: '#f5a623' },
  { key: 'ma10', name: 'MA10', color: '#4a90d9' },
  { key: 'ma20', name: 'MA20', color: '#d0021b' },
  { key: 'ma30', name: 'MA30', color: '#7ed321' },
  { key: 'ma60', name: 'MA60', color: '#9013fe' },
]

function optionOf(rows: KlineRow[], scope: string) {
  if (!rows.length) return {}
  const dates = rows.map((r) => r.date)
  const ohlc = rows.map((r) => [r.open, r.close, r.low, r.high])
  const volumes = rows.map((r) => r.volume)
  const visible = scope === 'week' ? 80 : 40
  const start = rows.length > visible ? Math.max(0, (1 - visible / rows.length) * 100) : 0
  return markRaw({
    animation: false,
    legend: { data: ma.map((m) => m.name), top: 0, textStyle: { fontSize: 10 }, itemWidth: 12, itemHeight: 2 },
    grid: [
      { left: 46, right: 10, top: 22, height: '58%' },
      { left: 46, right: 10, top: '78%', height: '14%' },
    ],
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    xAxis: [
      { type: 'category', data: dates, gridIndex: 0, axisLabel: { show: false } },
      { type: 'category', data: dates, gridIndex: 1, axisLabel: { fontSize: 10 } },
    ],
    yAxis: [
      { scale: true, gridIndex: 0, axisLabel: { fontSize: 10 } },
      { scale: true, gridIndex: 1, axisLabel: { show: false }, splitLine: { show: false } },
    ],
    dataZoom: [{ type: 'inside', xAxisIndex: [0, 1], start, end: 100 }],
    series: [
      {
        type: 'candlestick', data: ohlc, xAxisIndex: 0, yAxisIndex: 0,
        itemStyle: { color: '#e53935', color0: '#43a047', borderColor: '#e53935', borderColor0: '#43a047' },
      },
      ...ma.map((m) => ({
        name: m.name, type: 'line', xAxisIndex: 0, yAxisIndex: 0,
        data: rows.map((r) => (r as any)[m.key] ?? null),
        showSymbol: false, connectNulls: true,
        lineStyle: { width: 1, color: m.color },
      })),
      {
        type: 'bar', xAxisIndex: 1, yAxisIndex: 1,
        data: volumes.map((v, i) => ({
          value: v,
          itemStyle: { color: rows[i].close >= rows[i].open ? 'rgba(229,57,53,0.45)' : 'rgba(67,160,71,0.45)' },
        })),
      },
    ],
  })
}

async function load() {
  const id = props.stockId
  if (!id) return
  const asOf = (props.asOf || '').substring(0, 10)
  const key = `${id}|${asOf}`
  const hit = cache.get(key)
  if (hit) {
    weekOpt.value = optionOf(hit.week, 'week')
    quarterOpt.value = optionOf(hit.quarter, 'quarter')
    return
  }
  loading.value = true
  error.value = ''
  try {
    const [w, q] = await Promise.all([
      getKline(id, 'week', 160, undefined, asOf || undefined),
      getKline(id, 'quarter', 80, undefined, asOf || undefined),
    ])
    const week = w.data?.code === 200 ? (w.data.data?.rows || []) : []
    const quarter = q.data?.code === 200 ? (q.data.data?.rows || []) : []
    cache.set(key, { week, quarter })
    weekOpt.value = optionOf(week, 'week')
    quarterOpt.value = optionOf(quarter, 'quarter')
    if (!week.length && !quarter.length) error.value = '暂无行情'
  } catch (e: any) {
    error.value = e?.message || '加载失败'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <el-popover
    trigger="hover"
    placement="right-start"
    :width="720"
    :show-after="280"
    :hide-after="80"
    popper-class="kline-hover-pop"
    @show="load"
  >
    <template #reference>
      <button type="button" class="text-action pool-detail-link" @click.stop="emit('open')">详情</button>
    </template>
    <div class="kline-hover" v-loading="loading">
      <div class="kline-hover-title">{{ stockName || stockId }} {{ stockId }}</div>
      <div v-if="error" class="kline-hover-err">{{ error }}</div>
      <div v-else class="kline-hover-grid">
        <div>
          <div class="kline-hover-cap">周K</div>
          <v-chart v-if="weekOpt.series" class="kline-hover-chart" :option="weekOpt" autoresize />
        </div>
        <div>
          <div class="kline-hover-cap">季K</div>
          <v-chart v-if="quarterOpt.series" class="kline-hover-chart" :option="quarterOpt" autoresize />
        </div>
      </div>
    </div>
  </el-popover>
</template>

<style scoped>
.kline-hover-title {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 6px;
}
.kline-hover-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.kline-hover-cap {
  font-size: 12px;
  color: #666;
  margin-bottom: 2px;
}
.kline-hover-chart {
  height: 240px;
  width: 100%;
}
.kline-hover-err {
  color: #c43c3c;
  font-size: 12px;
  padding: 12px 0;
}
</style>
