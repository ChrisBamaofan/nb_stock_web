<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  getBacktestSummaries,
  fmtDate, fmtNum, fmtPct,
  type SummaryItem,
} from '../../api/backtest'

const router = useRouter()
const loading = ref(false)
const rows = ref<SummaryItem[]>([])

async function load() {
  loading.value = true
  try {
    const { data: res } = await getBacktestSummaries()
    if (res.code === 200) {
      rows.value = res.data || []
    } else {
      ElMessage.error(res.message || '加载失败')
    }
  } catch (e: any) {
    ElMessage.error(e?.message || '加载失败')
  } finally {
    loading.value = false
  }
}

function goOverview(row: SummaryItem) {
  router.push({ path: `/backtest/overview/${row.id}` })
}

onMounted(load)
</script>

<template>
  <div class="page">
    <div class="header">
      <h2>历史回测记录</h2>
      <div style="display:flex; gap:8px">
        <el-button @click="router.push('/backtest/run')">新建回测</el-button>
        <el-button type="primary" @click="load" :loading="loading">刷新</el-button>
      </div>
    </div>
    <p class="hint">点击某一行进入总览看板，再点击资产曲线上的点进入周详情做人工校验。也可先「新建回测」异步跑批。</p>

    <el-table
      :data="rows"
      v-loading="loading"
      border
      stripe
      highlight-current-row
      style="width: 100%"
      @row-click="goOverview"
    >
      <el-table-column prop="id" label="ID" width="80" />
      <el-table-column prop="strategyId" label="策略" width="90" />
      <el-table-column prop="accountNumber" label="账户" width="120" />
      <el-table-column label="开始时间" min-width="120">
        <template #default="{ row }">{{ fmtDate(row.startDate) }}</template>
      </el-table-column>
      <el-table-column label="结束时间" min-width="120">
        <template #default="{ row }">{{ fmtDate(row.endDate) }}</template>
      </el-table-column>
      <el-table-column label="年化收益" width="110">
        <template #default="{ row }">{{ fmtPct(row.annualizedReturn) }}</template>
      </el-table-column>
      <el-table-column label="最大回撤" width="110">
        <template #default="{ row }">{{ fmtPct(row.maxDrawdown) }}</template>
      </el-table-column>
      <el-table-column label="夏普" width="90">
        <template #default="{ row }">{{ fmtNum(row.sharpeRatio) }}</template>
      </el-table-column>
      <el-table-column label="胜率" width="90">
        <template #default="{ row }">{{ fmtPct(row.winRate) }}</template>
      </el-table-column>
      <el-table-column label="盈亏比" width="90">
        <template #default="{ row }">{{ fmtNum(row.profitLossRatio) }}</template>
      </el-table-column>
      <el-table-column prop="totalTrades" label="交易笔数" width="100" />
      <el-table-column label="创建时间" min-width="160">
        <template #default="{ row }">{{ row.createTime || '-' }}</template>
      </el-table-column>
    </el-table>
  </div>
</template>

<style scoped>
.page { max-width: 1400px; }
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.header h2 { margin: 0; font-size: 20px; }
.hint { color: #666; margin: 0 0 16px; font-size: 13px; }
:deep(.el-table__row) { cursor: pointer; }
</style>
