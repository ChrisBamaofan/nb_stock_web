<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  getBacktestStrategies,
  runBacktest,
  getBacktestJob,
  getBacktestJobs,
  cancelBacktestJob,
  type StrategyItem,
  type BacktestJob,
} from '../../api/backtest'

const router = useRouter()
const loadingMeta = ref(false)
const submitting = ref(false)
const strategies = ref<StrategyItem[]>([])
const strategyId = ref('S1')
const start = ref('2019-01-01')
const end = ref('2024-12-31')
const initialCash = ref(1000000)
const note = ref('')
const busy = ref(false)

const currentJob = ref<BacktestJob | null>(null)
const recentJobs = ref<BacktestJob[]>([])
const cancelling = ref(false)
let pollTimer: number | null = null

async function loadMeta() {
  loadingMeta.value = true
  try {
    const { data: res } = await getBacktestStrategies()
    if (res.code === 200 && res.data) {
      strategies.value = res.data.strategies || []
      const d = res.data.defaults
      if (d) {
        start.value = d.start
        end.value = d.end
        strategyId.value = d.strategyId
        initialCash.value = d.initialCash
        note.value = d.note || ''
      }
      busy.value = !!res.data.busy
    }
  } catch (e: any) {
    ElMessage.error('加载策略失败: ' + (e.message || e))
  } finally {
    loadingMeta.value = false
  }
}

async function loadJobs() {
  try {
    const { data: res } = await getBacktestJobs()
    if (res.code === 200) recentJobs.value = res.data || []
  } catch {
    /* ignore */
  }
}

function stopPoll() {
  if (pollTimer != null) {
    window.clearInterval(pollTimer)
    pollTimer = null
  }
}

function startPoll(jobId: string) {
  stopPoll()
  pollTimer = window.setInterval(async () => {
    try {
      const { data: res } = await getBacktestJob(jobId)
      if (res.code !== 200 || !res.data) return
      currentJob.value = res.data
      if (res.data.status === 'DONE' || res.data.status === 'FAILED' || res.data.status === 'CANCELLED') {
        stopPoll()
        busy.value = false
        cancelling.value = false
        await loadJobs()
        if (res.data.status === 'DONE') {
          ElMessage.success(res.data.message || '回测完成')
        } else if (res.data.status === 'CANCELLED') {
          ElMessage.warning(res.data.message || '回测已停止')
        } else {
          ElMessage.error(res.data.error || res.data.message || '回测失败')
        }
      }
    } catch {
      /* keep polling */
    }
  }, 2000)
}

async function handleRun() {
  if (!start.value || !end.value || !strategyId.value) {
    ElMessage.warning('请填写策略与区间')
    return
  }
  submitting.value = true
  try {
    const { data: res } = await runBacktest({
      start: start.value,
      end: end.value,
      strategyId: strategyId.value,
    })
    if (res.code === 200 && res.data) {
      currentJob.value = res.data
      busy.value = true
      ElMessage.success('回测已提交，请等待…')
      startPoll(res.data.jobId)
      await loadJobs()
    } else {
      ElMessage.error(res.message || '提交失败')
    }
  } catch (e: any) {
    const msg = e?.response?.data?.message || e.message || String(e)
    ElMessage.error(msg)
  } finally {
    submitting.value = false
  }
}

function goOverview(summaryId?: string | number) {
  if (summaryId == null || summaryId === '') {
    ElMessage.warning('尚无 summaryId')
    return
  }
  router.push({ path: `/backtest/overview/${summaryId}` })
}

function goList() {
  router.push({ path: '/backtest/list' })
}

async function handleCancel(jobId?: string) {
  const id = jobId || currentJob.value?.jobId
  if (!id) return
  cancelling.value = true
  try {
    const { data: res } = await cancelBacktestJob(id)
    if (res.code === 200 && res.data) {
      currentJob.value = res.data
      if (res.data.status === 'CANCELLED') {
        stopPoll()
        busy.value = false
        ElMessage.warning(res.data.message || '回测已停止')
        await loadJobs()
      } else {
        ElMessage.info('已发送停止请求，等待任务退出…')
        startPoll(id)
      }
    } else {
      ElMessage.error(res.message || '停止失败')
    }
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e.message || '停止失败')
  } finally {
    cancelling.value = false
  }
}

function statusType(s?: string) {
  if (s === 'DONE') return 'success'
  if (s === 'FAILED') return 'danger'
  if (s === 'CANCELLED') return 'info'
  if (s === 'RUNNING') return 'warning'
  return 'info'
}

function canStop(s?: string) {
  return s === 'QUEUED' || s === 'RUNNING'
}

onMounted(async () => {
  await loadMeta()
  await loadJobs()
  const alive = recentJobs.value.find((j) => j.status === 'RUNNING' || j.status === 'QUEUED')
  if (alive) {
    currentJob.value = alive
    busy.value = true
    startPoll(alive.jobId)
  }
})

onUnmounted(stopPoll)
</script>

<template>
  <div class="page" v-loading="loadingMeta">
    <div class="header">
      <h2>执行回测</h2>
      <div style="display:flex; gap:8px">
        <el-button @click="goList">历史记录</el-button>
        <el-button type="primary" :loading="submitting" :disabled="busy" @click="handleRun">
          {{ busy ? '回测进行中…' : '运行回测' }}
        </el-button>
      </div>
    </div>
    <p class="hint">
      异步单飞任务（同时只能跑一个）。完成后写入 backtest_summary，可进总览/周详情做校验。
      初始资金 {{ initialCash.toLocaleString() }} 元（引擎内置）。
    </p>
    <p v-if="note" class="hint">{{ note }}</p>

    <el-card shadow="never" style="margin-bottom:16px; max-width:720px">
      <el-form label-width="100px">
        <el-form-item label="策略">
          <el-select v-model="strategyId" style="width:100%" filterable>
            <el-option
              v-for="s in strategies"
              :key="s.id"
              :label="`${s.id} · ${s.desc}`"
              :value="s.id"
              :disabled="!s.registered"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="开始日期">
          <el-date-picker v-model="start" type="date" value-format="YYYY-MM-DD" style="width:100%" />
        </el-form-item>
        <el-form-item label="结束日期">
          <el-date-picker v-model="end" type="date" value-format="YYYY-MM-DD" style="width:100%" />
        </el-form-item>
        <el-form-item label="市场">
          <el-select model-value="A股" disabled style="width:100%">
            <el-option label="A股" value="A股" />
            <el-option label="港股（未接入）" value="HK" disabled />
            <el-option label="美股（未接入）" value="US" disabled />
          </el-select>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card v-if="currentJob" shadow="never" style="margin-bottom:16px; max-width:720px">
      <template #header>
        <div style="display:flex; align-items:center; gap:8px">
          <span>当前任务</span>
          <el-tag :type="statusType(currentJob.status)" size="small">{{ currentJob.status }}</el-tag>
        </div>
      </template>
      <el-descriptions :column="1" size="small" border>
        <el-descriptions-item label="jobId">{{ currentJob.jobId }}</el-descriptions-item>
        <el-descriptions-item label="策略">{{ currentJob.strategyId }}</el-descriptions-item>
        <el-descriptions-item label="区间">{{ currentJob.start }} ~ {{ currentJob.end }}</el-descriptions-item>
        <el-descriptions-item label="进度">{{ currentJob.message || '-' }}</el-descriptions-item>
        <el-descriptions-item v-if="currentJob.error" label="错误">
          <span style="color:#f56c6c">{{ currentJob.error }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="summaryId">{{ currentJob.summaryId || '-' }}</el-descriptions-item>
      </el-descriptions>
      <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap">
        <el-button
          type="danger"
          plain
          :loading="cancelling"
          :disabled="!canStop(currentJob.status)"
          @click="handleCancel(currentJob.jobId)"
        >
          停止回测
        </el-button>
        <el-button
          type="primary"
          :disabled="currentJob.status !== 'DONE' || !currentJob.summaryId"
          @click="goOverview(currentJob.summaryId)"
        >
          打开校验总览
        </el-button>
      </div>
      <el-progress
        v-if="currentJob.status === 'QUEUED' || currentJob.status === 'RUNNING'"
        :percentage="currentJob.status === 'QUEUED' ? 8 : 55"
        :indeterminate="true"
        style="margin-top:12px"
      />
    </el-card>

    <el-card shadow="never" style="max-width:960px">
      <template #header><span>本会话任务</span></template>
      <el-table :data="recentJobs" size="small" empty-text="暂无（重启 API 后内存任务会清空）">
        <el-table-column prop="createdAt" label="提交时间" width="160" />
        <el-table-column prop="jobId" label="jobId" min-width="140" />
        <el-table-column prop="strategyId" label="策略" width="70" />
        <el-table-column label="区间" min-width="160">
          <template #default="{ row }">{{ row.start }} ~ {{ row.end }}</template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="statusType(row.status)" size="small">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="summaryId" label="summaryId" width="100" />
        <el-table-column label="操作" width="140" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="canStop(row.status)"
              link
              type="danger"
              :loading="cancelling && currentJob?.jobId === row.jobId"
              @click="handleCancel(row.jobId)"
            >
              停止
            </el-button>
            <el-button
              link
              type="primary"
              :disabled="row.status !== 'DONE' || !row.summaryId"
              @click="goOverview(row.summaryId)"
            >
              总览
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<style scoped>
.page { max-width: 1100px; }
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  gap: 12px;
  flex-wrap: wrap;
}
.header h2 { margin: 0; font-size: 20px; }
.hint { color: #666; margin: 0 0 12px; font-size: 13px; }
</style>
