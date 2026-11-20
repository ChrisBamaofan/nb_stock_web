<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  getForecastWeeks,
  getForecastPool,
  getRecommendList,
  type ForecastPoolRow,
} from '../../api/stock'

const router = useRouter()
const weeks = ref<string[]>([])
const selectedWeek = ref('')
const allRows = ref<ForecastPoolRow[]>([])
const loading = ref(false)
const favoritesOnly = ref(false)
const strategyFilter = ref('')
const favoriteIdSet = ref<Set<string>>(new Set())

async function loadFavoriteIds() {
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

const displayRows = computed(() => {
  if (!favoritesOnly.value) return allRows.value
  return allRows.value.filter((r) => favoriteIdSet.value.has(r.stockId))
})

const total = computed(() => displayRows.value.length)

function todayYmd(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const forecastDate = ref(todayYmd())

async function loadWeeks() {
  try {
    const { data: res } = await getForecastWeeks()
    if (res.code === 200 && res.data) {
      weeks.value = res.data
      if (res.data.length > 0) {
        selectedWeek.value = res.data[0]
      }
    }
  } catch (e: any) {
    ElMessage.error('加载周列表失败: ' + (e.message || e))
  }
}

async function loadPool() {
  if (!selectedWeek.value) return
  loading.value = true
  try {
    const { data: res } = await getForecastPool(selectedWeek.value, strategyFilter.value)
    if (res.code === 200 && res.data) {
      allRows.value = res.data.rows || []
    }
  } catch (e: any) {
    ElMessage.error('加载票池失败: ' + (e.message || e))
  } finally {
    loading.value = false
  }
}

watch([selectedWeek, strategyFilter], () => {
  loadPool()
})

async function toggleFavoritesOnly() {
  favoritesOnly.value = !favoritesOnly.value
  if (favoritesOnly.value) await loadFavoriteIds()
}

function goDetail(row: ForecastPoolRow) {
  router.push({
    path: '/stock/detail/' + row.stockId,
    query: { from: 'pool', week: selectedWeek.value },
  })
}

function forecastLabel(val: number | null): string {
  if (val == null) return '-'
  if (val === 1) return '看多'
  if (val === -1) return '看空'
  if (val === 0) return '中性'
  return String(val)
}

function forecastType(val: number | null): string {
  if (val === 1) return 'danger'
  if (val === -1) return 'success'
  return 'info'
}

onMounted(() => {
  loadWeeks()
  loadFavoriteIds()
})
</script>

<template>
  <div>
    <el-card shadow="never">
      <div style="display: flex; align-items: center; margin-bottom: 16px; gap: 16px">
        <span style="font-size: 16px; font-weight: 600">每周精选股票池</span>
        <el-select v-model="selectedWeek" placeholder="选择周" style="width: 200px" filterable>
          <el-option v-for="w in weeks" :key="w" :label="w" :value="w" />
        </el-select>
        <el-tag type="info">共 {{ total }} 只</el-tag>
        <el-input
          v-model="strategyFilter"
          placeholder="策略编号筛选，如 S1"
          style="width: 180px"
          clearable
          size="default"
        />
        <span style="color: var(--el-text-color-secondary); font-size: 13px">回溯日期</span>
        <el-date-picker
          v-model="forecastDate"
          type="date"
          value-format="YYYY-MM-DD"
          placeholder="选择日期"
          style="width: 160px"
        />
        <el-button
          size="default"
          :type="favoritesOnly ? 'primary' : 'default'"
          @click="toggleFavoritesOnly"
        >
          仅显示标记为收藏的股票
        </el-button>
      </div>

      <el-table
        :data="displayRows"
        v-loading="loading"
        border
        stripe
        highlight-current-row
        style="width: 100%"
        @row-click="goDetail"
      >
        <el-table-column prop="stockId" label="股票代码" width="120" />
        <el-table-column prop="stockName" label="股票名称" width="120" />
        <el-table-column prop="industry" label="行业" width="120" />
        <el-table-column prop="strategyId" label="策略" width="160" />
        <el-table-column label="短期" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="forecastType(row.forecastShortType)" size="small">
              {{ forecastLabel(row.forecastShortType) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="中期" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="forecastType(row.forecastMiddleType)" size="small">
              {{ forecastLabel(row.forecastMiddleType) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="长期" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="forecastType(row.forecastLongType)" size="small">
              {{ forecastLabel(row.forecastLongType) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" align="center">
          <template #default="{ row }">
            <el-button type="primary" link @click.stop="goDetail(row)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>