<script setup lang="ts">
import { computed, markRaw, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  getBacktestOverview,
  fmtDate, fmtNum, fmtPct,
  type Overview, type CurvePoint,
} from '../../api/backtest'
import * as echarts from 'echarts/core'
import { LineChart, ScatterChart } from 'echarts/charts'
import {
  TitleComponent, TooltipComponent, LegendComponent,
  GridComponent, DataZoomComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'

echarts.use([
  LineChart, ScatterChart,
  TitleComponent, TooltipComponent, LegendComponent, GridComponent, DataZoomComponent,
  CanvasRenderer,
])

const route = useRoute()
const router = useRouter()
const summaryId = computed(() => Number(route.params.id))
const loading = ref(false)
const data = ref<Overview | null>(null)

async function load() {
  if (!summaryId.value) return
  loading.value = true
  try {
    const { data: res } = await getBacktestOverview(summaryId.value)
    if (res.code === 200) data.value = res.data
    else ElMessage.error(res.message || '加载失败')
  } catch (e: any) {
    ElMessage.error(e?.message || '加载失败')
  } finally {
    loading.value = false
  }
}

const summary = computed(() => data.value?.summary)

const chartOption = computed(() => {
  const curve = data.value?.curve || []
  const dates = curve.map((p) => fmtDate(p.date))
  const assets = curve.map((p) => Number(p.totalAsset))
  const tradePoints = curve
    .filter((p) => (p.buyCount || 0) + (p.sellCount || 0) > 0)
    .map((p) => ({
      value: [fmtDate(p.date), Number(p.totalAsset)],
      week: p,
    }))

  return markRaw({
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const idx = params?.[0]?.dataIndex ?? 0
        const p: CurvePoint = curve[idx]
        if (!p) return ''
        return [
          fmtDate(p.date),
          `总资产: ${fmtNum(p.totalAsset)}`,
          `周盈亏: ${fmtNum(p.profit)}`,
          `买入: ${p.buyCount}  卖出: ${p.sellCount}`,
          '点击进入周详情',
        ].join('<br/>')
      },
    },
    legend: { data: ['总资产', '有成交周'] },
    grid: { left: 60, right: 30, top: 40, bottom: 60 },
    dataZoom: [{ type: 'inside' }, { type: 'slider' }],
    xAxis: { type: 'category', data: dates },
    yAxis: { type: 'value', scale: true, name: '元' },
    series: [
      {
        name: '总资产',
        type: 'line',
        data: assets,
        showSymbol: false,
        lineStyle: { width: 2, color: '#409eff' },
        areaStyle: { color: 'rgba(64,158,255,0.08)' },
      },
      {
        name: '有成交周',
        type: 'scatter',
        data: tradePoints,
        symbolSize: 10,
        itemStyle: { color: '#e6a23c' },
      },
    ],
  })
})

function onChartClick(params: any) {
  const curve = data.value?.curve || []
  if (params?.seriesType === 'scatter' && params?.data?.week) {
    goWeek(fmtDate(params.data.week.date))
    return
  }
  const idx = params?.dataIndex
  const point = curve[idx]
  if (!point) return
  goWeek(fmtDate(point.date))
}

function goWeek(date: string) {
  router.push({
    path: `/backtest/week/${summaryId.value}`,
    query: { date },
  })
}

function goList() {
  router.push('/backtest/list')
}

watch(summaryId, load, { immediate: false })
onMounted(load)
</script>

<template>
  <div class="page" v-loading="loading">
    <div class="header">
      <div>
        <el-button link type="primary" @click="goList">← 返回列表</el-button>
        <h2>回测总览 #{{ summaryId }}</h2>
      </div>
    </div>

    <el-row :gutter="12" class="cards" v-if="summary">
      <el-col :span="4"><el-card shadow="never"><div class="k">策略</div><div class="v">{{ summary.strategyId }}</div></el-card></el-col>
      <el-col :span="5"><el-card shadow="never"><div class="k">区间</div><div class="v">{{ fmtDate(summary.startDate) }} ~ {{ fmtDate(summary.endDate) }}</div></el-card></el-col>
      <el-col :span="3"><el-card shadow="never"><div class="k">年化</div><div class="v">{{ fmtPct(summary.annualizedReturn) }}</div></el-card></el-col>
      <el-col :span="3"><el-card shadow="never"><div class="k">最大回撤</div><div class="v warn">{{ fmtPct(summary.maxDrawdown) }}</div></el-card></el-col>
      <el-col :span="3"><el-card shadow="never"><div class="k">夏普</div><div class="v">{{ fmtNum(summary.sharpeRatio) }}</div></el-card></el-col>
      <el-col :span="3"><el-card shadow="never"><div class="k">胜率</div><div class="v">{{ fmtPct(summary.winRate) }}</div></el-card></el-col>
      <el-col :span="3"><el-card shadow="never"><div class="k">盈亏比 / 笔数</div><div class="v">{{ fmtNum(summary.profitLossRatio) }} / {{ summary.totalTrades }}</div></el-card></el-col>
    </el-row>

    <el-card shadow="never" class="chart-card">
      <template #header>
        <div class="card-title">
          <span>资产曲线（点击数据点进入周详情）</span>
          <span class="sub">橙点 = 当周有买卖</span>
        </div>
      </template>
      <v-chart
        v-if="data?.curve?.length"
        class="chart"
        :option="chartOption"
        autoresize
        @click="onChartClick"
      />
      <el-empty v-else description="暂无 account_snapshot 数据，请先跑回测并确认已落库" />
    </el-card>

    <el-card shadow="never" style="margin-top: 16px">
      <template #header>有成交的周（快捷入口）</template>
      <el-table :data="data?.weeksWithTrades || []" size="small" max-height="320" @row-click="(r: any) => goWeek(fmtDate(r.date))">
        <el-table-column label="周" min-width="120">
          <template #default="{ row }">{{ fmtDate(row.date) }}</template>
        </el-table-column>
        <el-table-column prop="buyCount" label="买入" width="80" />
        <el-table-column prop="sellCount" label="卖出" width="80" />
        <el-table-column label="总资产" min-width="120">
          <template #default="{ row }">{{ fmtNum(row.totalAsset) }}</template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<style scoped>
.page { max-width: 1400px; }
.header h2 { margin: 4px 0 12px; font-size: 20px; }
.cards { margin-bottom: 16px; }
.k { font-size: 12px; color: #888; }
.v { font-size: 16px; font-weight: 600; margin-top: 4px; word-break: break-all; }
.v.warn { color: #e6a23c; }
.chart-card .card-title {
  display: flex; justify-content: space-between; align-items: center;
}
.sub { color: #999; font-size: 12px; font-weight: normal; }
.chart { height: 420px; width: 100%; }
:deep(.el-table__row) { cursor: pointer; }
</style>
