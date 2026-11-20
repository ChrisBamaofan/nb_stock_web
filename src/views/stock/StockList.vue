<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { getStockList, type StockBasicInfo } from '../../api/stock'

const router = useRouter()
const keyword = ref('')
const loading = ref(false)
const tableData = ref<StockBasicInfo[]>([])
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)

async function fetchData() {
  loading.value = true
  try {
    const { data: res } = await getStockList(
      keyword.value.trim() || undefined,
      currentPage.value,
      pageSize.value,
    )
    if (res.code === 200) {
      tableData.value = res.data?.rows ?? []
      total.value = res.data?.total ?? 0
    } else {
      ElMessage.error(res.message)
    }
  } catch (e: any) {
    ElMessage.error('请求失败: ' + (e.message || e))
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  currentPage.value = 1
  fetchData()
}

function handlePageChange(page: number) {
  currentPage.value = page
  fetchData()
}

function handleSizeChange(size: number) {
  pageSize.value = size
  currentPage.value = 1
  fetchData()
}

function goDetail(row: StockBasicInfo) {
  router.push({
    path: `/stock/detail/${row.stockId}`,
    query: { from: 'list', keyword: keyword.value || undefined, page: String(currentPage.value) },
  })
}

function formatMv(value: number): string {
  if (!value) return '-'
  if (value >= 1e8) return (value / 1e8).toFixed(2) + ' 亿'
  if (value >= 1e4) return (value / 1e4).toFixed(2) + ' 万'
  return value.toFixed(2)
}

function formatLocation(loc: string): string {
  const map: Record<string, string> = {
    'china.shanghai': '上交所',
    'china.shenzhen': '深交所',
    'china.beijing': '北交所',
  }
  return map[loc] || loc || '-'
}

function formatDate(dt: string): string {
  if (!dt) return '-'
  return dt.replace('T', ' ').substring(0, 10)
}

onMounted(fetchData)
</script>

<template>
  <div>
    <el-card shadow="never" style="margin-bottom: 16px">
      <el-form inline>
        <el-form-item label="搜索">
          <el-input
            v-model="keyword"
            placeholder="代码 / 名称 / 拼音 / 行业"
            clearable
            style="width: 280px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="handleSearch">查询</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card shadow="never">
      <el-table
        :data="tableData"
        v-loading="loading"
        border
        stripe
        style="width: 100%"
        max-height="640"
        @row-click="goDetail"
        :row-style="{ cursor: 'pointer' }"
      >
        <el-table-column prop="stockId" label="代码" width="100" />
        <el-table-column prop="stockName" label="名称" width="120" />
        <el-table-column prop="industry" label="行业" width="120" />
        <el-table-column label="市场" width="100">
          <template #default="{ row }">{{ row.market || '-' }}</template>
        </el-table-column>
        <el-table-column label="交易所" width="100">
          <template #default="{ row }">{{ formatLocation(row.location) }}</template>
        </el-table-column>
        <el-table-column label="总市值" width="130" align="right">
          <template #default="{ row }">{{ formatMv(row.totalMarketValue) }}</template>
        </el-table-column>
        <el-table-column label="流通市值" width="130" align="right">
          <template #default="{ row }">{{ formatMv(row.circulatingMarketValue) }}</template>
        </el-table-column>
        <el-table-column label="上市日期" width="120">
          <template #default="{ row }">{{ formatDate(row.launchDate) }}</template>
        </el-table-column>
        <el-table-column label="沪深港通" width="90" align="center">
          <template #default="{ row }">
            <el-tag v-if="row.isHs === 'H'" size="small" type="danger">沪股通</el-tag>
            <el-tag v-else-if="row.isHs === 'S'" size="small" type="warning">深股通</el-tag>
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="80" fixed="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" link @click.stop="goDetail(row)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div style="display: flex; justify-content: flex-end; margin-top: 16px">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :page-sizes="[20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @current-change="handlePageChange"
          @size-change="handleSizeChange"
        />
      </div>
    </el-card>
  </div>
</template>
