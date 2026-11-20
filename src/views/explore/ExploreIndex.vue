<script setup lang="ts">
import { ref, reactive, onMounted, computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  getStatementInfo, postParse, postRevise, postExecute,
  getDetails, getRecommendQuestions, getHistoryQuestions,
  postLikeOrNot,
  type ParseResult, type ExecuteResult, type StatementInfo,
  type RecommendQuestion, type HistoryQuestion,
} from '../../api/explore'

// ---- 常量 ----
const TASK_ID = 'TEST_FILE_001'
const USER_NO = 'test_user'

// ---- 页面状态机 ----
type PageState = 'initial' | 'parsing' | 'confirming' | 'analyzing' | 'done' | 'noResult' | 'failed' | 'clarify'
const pageState = ref<PageState>('initial')

// ---- 数据源信息 ----
const stmtInfo = ref<StatementInfo | null>(null)

// ---- 提问 ----
const question = ref('')
const recommendQuestions = ref<RecommendQuestion[]>([])
const historyQuestions = ref<HistoryQuestion[]>([])
const historyTotal = ref(0)
const historyPage = ref(1)
const showHistory = ref(false)

// ---- Parse 结果 ----
const parseResult = ref<ParseResult | null>(null)
const showCaliberDialog = ref(false)
const modifyInput = ref('')

// ---- Execute 结果 ----
const executeResult = ref<ExecuteResult | null>(null)
const detailRows = ref<any[]>([])
const detailTotal = ref(0)
const detailPage = ref(1)
const detailPageSize = ref(20)

// ---- 反馈 ----
const feedbackComment = ref('')

// ---- 初始化 ----
onMounted(async () => {
  try {
    const [stmtRes, recRes] = await Promise.all([
      getStatementInfo(TASK_ID),
      getRecommendQuestions(),
    ])
    stmtInfo.value = stmtRes.data.data
    recommendQuestions.value = recRes.data.data || []
  } catch (e: any) {
    console.error('初始化失败', e)
  }
})

// ---- 提问 ----
async function onAsk() {
  if (!question.value.trim()) {
    ElMessage.warning('请输入问题')
    return
  }
  pageState.value = 'parsing'
  parseResult.value = null
  executeResult.value = null

  try {
    const res = await postParse(TASK_ID, USER_NO, question.value.trim())
    const data = res.data.data
    parseResult.value = data

    if (data.status === 'OK') {
      showCaliberDialog.value = true
      pageState.value = 'confirming'
    } else if (data.status === 'NEED_CLARIFICATION') {
      pageState.value = 'clarify'
    } else if (data.status === 'MULTI_QUESTION') {
      pageState.value = 'clarify'
    } else {
      pageState.value = 'failed'
      ElMessage.error(data.clarifiedQuestion || '无法分析该问题')
    }
  } catch (e: any) {
    pageState.value = 'failed'
    ElMessage.error('解析失败: ' + (e.response?.data?.message || e.message))
  }
}

function onClickRecommend(q: string) {
  question.value = q
  onAsk()
}

// ---- 确认口径 → 执行 ----
async function onConfirm() {
  if (!parseResult.value) return
  showCaliberDialog.value = false
  pageState.value = 'analyzing'

  try {
    const res = await postExecute({
      taskId: TASK_ID,
      sessionId: parseResult.value.sessionId,
      userNo: USER_NO,
      criteriaVersion: parseResult.value.criteriaVersion,
    })
    const data = res.data.data
    executeResult.value = data

    if (data.status === 'SUCCESS') {
      pageState.value = 'done'
      loadDetails(data.executionId, 1)
      loadHistory()
    } else if (data.status === 'NO_RESULT') {
      pageState.value = 'noResult'
    } else {
      pageState.value = 'failed'
      ElMessage.error(data.conclusion || '分析失败')
    }
  } catch (e: any) {
    pageState.value = 'failed'
    ElMessage.error('执行失败: ' + (e.response?.data?.message || e.message))
  }
}

// ---- 修改口径 ----
async function onRevise() {
  if (!parseResult.value || !modifyInput.value.trim()) return
  pageState.value = 'parsing'

  try {
    const res = await postRevise({
      taskId: TASK_ID,
      sessionId: parseResult.value.sessionId,
      userNo: USER_NO,
      modification: modifyInput.value.trim(),
      criteriaVersion: parseResult.value.criteriaVersion,
    })
    parseResult.value = res.data.data
    modifyInput.value = ''
    question.value = parseResult.value?.clarifiedQuestion || question.value
    showCaliberDialog.value = true
    pageState.value = 'confirming'
  } catch (e: any) {
    pageState.value = 'confirming'
    showCaliberDialog.value = true
    ElMessage.error('修改失败: ' + (e.response?.data?.message || e.message))
  }
}

// ---- 明细分页 ----
async function loadDetails(executionId: string, page: number) {
  try {
    const res = await getDetails(executionId, USER_NO, page, detailPageSize.value)
    detailRows.value = res.data.data.rows || []
    detailTotal.value = res.data.data.total
    detailPage.value = page
  } catch (e: any) {
    console.error('加载明细失败', e)
  }
}

function onDetailPageChange(page: number) {
  if (executeResult.value) {
    loadDetails(executeResult.value.executionId, page)
  }
}

// ---- 历史 ----
async function loadHistory() {
  try {
    const res = await getHistoryQuestions(USER_NO, historyPage.value)
    historyQuestions.value = res.data.data.rows || []
    historyTotal.value = res.data.data.total
  } catch (e: any) {
    console.error('加载历史失败', e)
  }
}

function onShowHistory() {
  showHistory.value = true
  loadHistory()
}

function onHistoryClick(h: HistoryQuestion) {
  question.value = h.question
  showHistory.value = false
  onAsk()
}

// ---- 反馈 ----
async function onLike(type: string) {
  if (!executeResult.value?.exploreHistoryId) return
  try {
    await postLikeOrNot({
      id: executeResult.value.exploreHistoryId,
      type,
      likeOrNot: true,
      userNo: USER_NO,
    })
    ElMessage.success('感谢您的反馈！')
  } catch (e: any) {
    ElMessage.error('反馈失败')
  }
}

async function onDislike(type: string) {
  if (!executeResult.value?.exploreHistoryId) return
  try {
    const { value } = await ElMessageBox.prompt('请说明差评原因', '反馈', {
      confirmButtonText: '提交',
      cancelButtonText: '取消',
    })
    await postLikeOrNot({
      id: executeResult.value.exploreHistoryId,
      type,
      likeOrNot: false,
      feedbackComment: value,
      userNo: USER_NO,
    })
    ElMessage.success('感谢您的反馈！')
  } catch (e: any) {
    // 取消了
  }
}

// ---- 重新提问 ----
function onReset() {
  pageState.value = 'initial'
  parseResult.value = null
  executeResult.value = null
  question.value = ''
  detailRows.value = []
}

// ---- 统计结果格式化 ----
const statEntries = computed(() => {
  if (!executeResult.value?.statistics) return []
  const s = executeResult.value.statistics
  if (Array.isArray(s.rows)) {
    return s.rows as Record<string, any>[]
  }
  return [s]
})
</script>

<template>
  <div style="max-width: 1200px; margin: 0 auto">
    <h2 style="margin-bottom: 20px">🔍 流水智能问数</h2>

    <!-- 数据源信息 -->
    <el-card v-if="stmtInfo" shadow="never" style="margin-bottom: 16px">
      <el-descriptions :column="4" size="small" border>
        <el-descriptions-item label="流水文件">{{ stmtInfo.taskId }}</el-descriptions-item>
        <el-descriptions-item label="总笔数">{{ stmtInfo.totalCount }}</el-descriptions-item>
        <el-descriptions-item label="日期范围">{{ stmtInfo.dateRange }}</el-descriptions-item>
        <el-descriptions-item label="币种">{{ stmtInfo.currency }}</el-descriptions-item>
      </el-descriptions>
    </el-card>

    <!-- 提问区域 -->
    <el-card shadow="never" style="margin-bottom: 16px">
      <div style="display: flex; gap: 10px; margin-bottom: 12px">
        <el-input
          v-model="question"
          placeholder="请输入您想分析的问题，例如：统计前5名交易对手的金额和占比"
          clearable
          @keyup.enter="onAsk"
          :disabled="pageState === 'parsing' || pageState === 'analyzing'"
          style="flex: 1"
        />
        <el-button type="primary" @click="onAsk"
                   :loading="pageState === 'parsing'"
                   :disabled="pageState === 'analyzing'">
          分析
        </el-button>
        <el-button @click="onShowHistory">历史</el-button>
        <el-button v-if="pageState !== 'initial'" @click="onReset">重置</el-button>
      </div>

      <!-- 推荐问题 -->
      <div v-if="recommendQuestions.length > 0 && pageState === 'initial'">
        <span style="color: #909399; font-size: 13px; margin-right: 8px">推荐问题：</span>
        <el-tag
          v-for="rq in recommendQuestions" :key="rq.id"
          style="cursor: pointer; margin-right: 8px; margin-bottom: 4px"
          @click="onClickRecommend(rq.question)"
          effect="plain"
        >{{ rq.question }}</el-tag>
      </div>
    </el-card>

    <!-- 解析进度 -->
    <el-card v-if="pageState === 'parsing'" shadow="never" style="margin-bottom: 16px; text-align: center; padding: 40px 0">
      <el-icon class="is-loading" style="font-size: 32px; color: #409eff"><i class="el-icon-loading" /></el-icon>
      <div style="margin-top: 12px; color: #606266">正在解析您的问题...</div>
    </el-card>

    <!-- 分析中 -->
    <el-card v-if="pageState === 'analyzing'" shadow="never" style="margin-bottom: 16px; text-align: center; padding: 40px 0">
      <el-icon class="is-loading" style="font-size: 32px; color: #e6a23c"><i class="el-icon-loading" /></el-icon>
      <div style="margin-top: 12px; color: #606266">正在生成SQL并执行分析，请稍候...</div>
    </el-card>

    <!-- 需澄清 -->
    <el-card v-if="pageState === 'clarify' && parseResult" shadow="never" style="margin-bottom: 16px">
      <h4>{{ parseResult.status === 'MULTI_QUESTION' ? '问题包含多个独立意图，建议拆分' : '需要澄清' }}</h4>
      <p v-if="parseResult.clarification">{{ parseResult.clarification.question || parseResult.clarifiedQuestion }}</p>
      <div v-if="parseResult.suggestedQuestions">
        <p>建议子问题：</p>
        <el-tag
          v-for="(sq, i) in parseResult.suggestedQuestions" :key="i"
          style="cursor: pointer; margin-right: 8px; margin-bottom: 4px"
          @click="question = sq; onAsk()"
          effect="plain"
        >{{ sq }}</el-tag>
      </div>
    </el-card>

    <!-- 口径确认弹窗 -->
    <el-dialog v-model="showCaliberDialog" title="分析口径确认" width="600px" :close-on-click-modal="false">
      <template v-if="parseResult">
        <el-descriptions :column="1" border size="small">
          <el-descriptions-item label="完善后的问题">
            <span style="font-weight: 600">{{ parseResult.clarifiedQuestion }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="分析目标 (intent)">
            {{ parseResult.displayCriteria?.intent }}
          </el-descriptions-item>
          <el-descriptions-item label="筛选条件 (filter)">
            {{ parseResult.displayCriteria?.filter }}
          </el-descriptions-item>
          <el-descriptions-item label="结果形式 (output)">
            {{ parseResult.displayCriteria?.output }}
          </el-descriptions-item>
          <el-descriptions-item label="分析模板">
            {{ parseResult.analysisTemplate }}
          </el-descriptions-item>
        </el-descriptions>

        <div v-if="parseResult.resolvedTerms && parseResult.resolvedTerms.length > 0"
             style="margin-top: 12px">
          <span style="font-size: 13px; color: #909399">模糊词解析：</span>
          <el-tag v-for="rt in parseResult.resolvedTerms" :key="rt.original"
                  size="small" style="margin: 4px"
                  :title="rt.reason">
            「{{ rt.original }}」→ {{ rt.resolvedAs }} ({{ rt.source }})
          </el-tag>
        </div>

        <div v-if="parseResult.filterConditions && parseResult.filterConditions.length > 0"
             style="margin-top: 12px">
          <span style="font-size: 13px; color: #909399">筛选条件：</span>
          <el-tag v-for="(fc, i) in parseResult.filterConditions" :key="i"
                  size="small" type="info" style="margin: 4px">
            {{ fc }}
          </el-tag>
        </div>

        <el-divider />

        <div style="display: flex; gap: 10px">
          <el-input v-model="modifyInput" placeholder="输入修改指令，如：只看前3名 / 改成按月统计" style="flex: 1" />
          <el-button @click="onRevise" :disabled="!modifyInput.trim()">修改</el-button>
        </div>
      </template>

      <template #footer>
        <el-button @click="showCaliberDialog = false; pageState = 'initial'">取消</el-button>
        <el-button type="primary" @click="onConfirm">确认分析</el-button>
      </template>
    </el-dialog>

    <!-- 分析结果 -->
    <template v-if="pageState === 'done' && executeResult">
      <!-- 结论 -->
      <el-card shadow="never" style="margin-bottom: 16px">
        <div style="display: flex; justify-content: space-between; align-items: flex-start">
          <div>
            <h4 style="margin: 0 0 8px 0">📊 分析结论</h4>
            <p style="line-height: 1.8; margin: 0">{{ executeResult.conclusion }}</p>
            <p style="color: #e6a23c; font-size: 12px; margin-top: 8px">⚠ {{ executeResult.warning }}</p>
          </div>
          <div style="display: flex; gap: 8px; flex-shrink: 0">
            <el-button size="small" @click="onLike('RESULT')" circle>👍</el-button>
            <el-button size="small" @click="onDislike('RESULT')" circle>👎</el-button>
          </div>
        </div>
      </el-card>

      <!-- 统计数据 -->
      <el-card shadow="never" style="margin-bottom: 16px" v-if="statEntries.length > 0">
        <h4 style="margin: 0 0 12px 0">📈 统计数据</h4>
        <el-table :data="statEntries" border size="small" style="width: 100%">
          <el-table-column
            v-for="key in Object.keys(statEntries[0])" :key="key"
            :prop="key" :label="key" min-width="120"
          />
        </el-table>
      </el-card>

      <!-- SQL 展示 -->
      <el-card shadow="never" style="margin-bottom: 16px" v-if="executeResult.sqlInfo">
        <el-collapse>
          <el-collapse-item title="查看生成的SQL" name="sql">
            <div style="margin-bottom: 8px">
              <strong>统计SQL：</strong>
              <pre style="background: #f5f7fa; padding: 10px; border-radius: 4px; overflow-x: auto; font-size: 12px">{{ executeResult.sqlInfo.statisticsSql }}</pre>
            </div>
            <div>
              <strong>明细SQL：</strong>
              <pre style="background: #f5f7fa; padding: 10px; border-radius: 4px; overflow-x: auto; font-size: 12px">{{ executeResult.sqlInfo.detailSql }}</pre>
            </div>
          </el-collapse-item>
        </el-collapse>
      </el-card>

      <!-- 明细表 -->
      <el-card shadow="never" style="margin-bottom: 16px">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px">
          <h4 style="margin: 0">📋 交易明细 (共 {{ detailTotal }} 笔)</h4>
          <div style="display: flex; gap: 8px">
            <el-button size="small" @click="onLike('DETAIL')" circle>👍</el-button>
            <el-button size="small" @click="onDislike('DETAIL')" circle>👎</el-button>
          </div>
        </div>

        <el-table :data="detailRows" border size="small" style="width: 100%" max-height="500">
          <el-table-column prop="transaction_date" label="交易日期" width="110" />
          <el-table-column prop="transaction_time" label="交易时间" width="100" />
          <el-table-column prop="direction_code" label="方向" width="60" />
          <el-table-column prop="amount_value" label="金额" width="120" align="right" />
          <el-table-column prop="balance_value" label="余额" width="120" align="right" />
          <el-table-column prop="counterparty_name" label="对方户名" min-width="150" />
          <el-table-column prop="counterparty_account" label="对方账号" min-width="150" />
          <el-table-column prop="channel" label="渠道" width="80" />
          <el-table-column prop="bank_name" label="银行" width="100" />
          <el-table-column prop="summary" label="摘要" min-width="120" />
        </el-table>

        <el-pagination
          v-if="detailTotal > detailPageSize"
          style="margin-top: 12px; justify-content: flex-end"
          layout="prev, pager, next"
          :total="detailTotal"
          :page-size="detailPageSize"
          :current-page="detailPage"
          @current-change="onDetailPageChange"
        />
      </el-card>
    </template>

    <!-- 无结果 -->
    <el-card v-if="pageState === 'noResult'" shadow="never" style="margin-bottom: 16px; text-align: center; padding: 40px 0">
      <el-empty description="未查询到符合条件的数据">
        <el-button type="primary" @click="onReset">重新提问</el-button>
      </el-empty>
    </el-card>

    <!-- 失败 -->
    <el-card v-if="pageState === 'failed'" shadow="never" style="margin-bottom: 16px; text-align: center; padding: 40px 0">
      <el-result icon="error" title="分析失败" :sub-title="parseResult?.clarifiedQuestion || '请调整问题后重试'">
        <template #extra>
          <el-button type="primary" @click="onReset">重新提问</el-button>
        </template>
      </el-result>
    </el-card>

    <!-- 历史弹窗 -->
    <el-dialog v-model="showHistory" title="历史分析" width="700px">
      <el-table :data="historyQuestions" size="small" style="width: 100%"
                @row-click="onHistoryClick" highlight-current-row>
        <el-table-column prop="question" label="问题" min-width="250" />
        <el-table-column prop="clarifiedQuestion" label="完善后的问题" min-width="300" />
        <el-table-column prop="createdAt" label="提问时间" width="170" />
      </el-table>
      <el-pagination
        v-if="historyTotal > 20"
        style="margin-top: 12px"
        layout="prev, pager, next"
        :total="historyTotal"
        :page-size="20"
        :current-page="historyPage"
        @current-change="(p: number) => { historyPage = p; loadHistory() }"
      />
    </el-dialog>
  </div>
</template>
