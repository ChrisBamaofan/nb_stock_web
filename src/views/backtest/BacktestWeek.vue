<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  getBacktestWeek, checkBacktestTrade,
  fmtDate, fmtNum,
  type WeekDetail, type TradeRow,
} from '../../api/backtest'

const route = useRoute()
const router = useRouter()
const summaryId = computed(() => Number(route.params.id))
const weekDate = computed(() => String(route.query.date || ''))

const loading = ref(false)
const detail = ref<WeekDetail | null>(null)
const selected = ref<TradeRow | null>(null)
const checking = ref(false)

async function load() {
  if (!summaryId.value || !weekDate.value) return
  loading.value = true
  selected.value = null
  try {
    const { data: res } = await getBacktestWeek(summaryId.value, weekDate.value)
    if (res.code === 200) {
      detail.value = res.data
      if (res.data?.trades?.length) selected.value = res.data.trades[0]
    } else {
      ElMessage.error(res.message || '加载失败')
    }
  } catch (e: any) {
    ElMessage.error(e?.message || '加载失败')
  } finally {
    loading.value = false
  }
}

async function recheck(row: TradeRow) {
  checking.value = true
  try {
    const { data: res } = await checkBacktestTrade(summaryId.value, row.orderNumber)
    if (res.code === 200 && res.data) {
      row.priceCheck = res.data.priceCheck
      row.strategyCheck = res.data.strategyCheck
      selected.value = { ...row }
      ElMessage.success('已重新校验')
    } else {
      ElMessage.error(res.message || '校验失败')
    }
  } catch (e: any) {
    ElMessage.error(e?.message || '校验失败')
  } finally {
    checking.value = false
  }
}

function selectTrade(row: TradeRow) {
  selected.value = row
}

function goOverview() {
  router.push(`/backtest/overview/${summaryId.value}`)
}

function goStock(stockId: string) {
  router.push({ path: `/stock/detail/${stockId}`, query: { from: 'backtest' } })
}

function passTag(ok?: boolean | null) {
  if (ok === true) return 'success'
  if (ok === false) return 'danger'
  return 'info'
}

watch([summaryId, weekDate], load)
onMounted(load)
</script>

<template>
  <div class="page" v-loading="loading">
    <div class="header">
      <div>
        <el-button link type="primary" @click="goOverview">← 返回总览</el-button>
        <h2>周详情 {{ weekDate }}</h2>
        <div class="meta" v-if="detail">
          执行周(下周开盘): {{ fmtDate(detail.nextWeekDate) }}
          · 总资产 {{ fmtNum(detail.totalAsset) }}
          · 周盈亏 {{ fmtNum(detail.weekProfit) }}
          · 成交 {{ detail.trades?.length || 0 }} 笔
          · 持仓 {{ detail.positions?.length || 0 }}
        </div>
      </div>
    </div>

    <el-row :gutter="16">
      <el-col :span="14">
        <el-card shadow="never">
          <template #header>本周买卖（点选右侧审核）</template>
          <el-table
            :data="detail?.trades || []"
            size="small"
            highlight-current-row
            @row-click="selectTrade"
            empty-text="本周无成交"
          >
            <el-table-column prop="direction" label="方向" width="70">
              <template #default="{ row }">
                <el-tag :type="row.direction === 'BUY' ? 'success' : 'warning'" size="small">
                  {{ row.direction }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="stockId" label="股票" width="90" />
            <el-table-column label="成交价" width="90">
              <template #default="{ row }">{{ fmtNum(row.price) }}</template>
            </el-table-column>
            <el-table-column prop="amount" label="数量" width="90" />
            <el-table-column label="盈亏" width="100">
              <template #default="{ row }">
                <span v-if="row.profit != null" :class="row.profit >= 0 ? 'up' : 'down'">
                  {{ fmtNum(row.profit) }}
                </span>
                <span v-else>-</span>
              </template>
            </el-table-column>
            <el-table-column label="价格✓" width="80">
              <template #default="{ row }">
                <el-tag :type="passTag(row.priceCheck?.matchSlippage)" size="small">
                  {{ row.priceCheck?.matchSlippage ? 'OK' : '查' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="策略✓" width="80">
              <template #default="{ row }">
                <el-tag :type="passTag(row.strategyCheck?.allPass)" size="small">
                  {{ row.strategyCheck?.allPass ? 'OK' : '查' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="reason" label="原因" min-width="120" show-overflow-tooltip />
          </el-table>
        </el-card>

        <el-card shadow="never" style="margin-top: 16px">
          <template #header>当周持仓快照 (position_snapshot)</template>
          <el-table :data="detail?.positions || []" size="small" empty-text="空仓">
            <el-table-column prop="stockId" label="股票" width="90" />
            <el-table-column prop="amount" label="数量" width="90" />
            <el-table-column label="成本" width="90">
              <template #default="{ row }">{{ fmtNum(row.costPrice) }}</template>
            </el-table-column>
            <el-table-column label="市值" width="110">
              <template #default="{ row }">{{ fmtNum(row.marketValue) }}</template>
            </el-table-column>
            <el-table-column label="浮动盈亏" width="110">
              <template #default="{ row }">
                <span :class="row.profit >= 0 ? 'up' : 'down'">{{ fmtNum(row.profit) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="建仓日" min-width="110">
              <template #default="{ row }">{{ fmtDate(row.buyTime) }}</template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>

      <el-col :span="10">
        <el-card shadow="never" class="panel" v-if="selected">
          <template #header>
            <div class="panel-head">
              <span>审核面板 · {{ selected.stockId }} · {{ selected.direction }}</span>
              <div>
                <el-button size="small" @click="goStock(selected.stockId)">个股</el-button>
                <el-button size="small" type="primary" :loading="checking" @click="recheck(selected)">重算</el-button>
              </div>
            </div>
          </template>

          <h4>价格核对（应对齐执行周周一开盘 ± 滑点）</h4>
          <el-descriptions :column="1" border size="small">
            <el-descriptions-item label="信号周">{{ fmtDate(selected.priceCheck?.signalWeek) }}</el-descriptions-item>
            <el-descriptions-item label="执行周">{{ fmtDate(selected.priceCheck?.execWeek) }}</el-descriptions-item>
            <el-descriptions-item label="历史开盘价">{{ fmtNum(selected.priceCheck?.histOpen) }}</el-descriptions-item>
            <el-descriptions-item label="期望(含滑点)">{{ fmtNum(selected.priceCheck?.expectedWithSlippage) }}</el-descriptions-item>
            <el-descriptions-item label="实际成交价">{{ fmtNum(selected.priceCheck?.actual) }}</el-descriptions-item>
            <el-descriptions-item label="vs 开盘差">{{ fmtNum(selected.priceCheck?.diffVsOpen) }}</el-descriptions-item>
            <el-descriptions-item label="vs 期望差">{{ fmtNum(selected.priceCheck?.diffVsExpected) }}</el-descriptions-item>
            <el-descriptions-item label="对齐开盘">
              <el-tag :type="passTag(selected.priceCheck?.matchOpen)" size="small">
                {{ selected.priceCheck?.matchOpen ? '通过' : '未通过' }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="对齐滑点价">
              <el-tag :type="passTag(selected.priceCheck?.matchSlippage)" size="small">
                {{ selected.priceCheck?.matchSlippage ? '通过' : '未通过' }}
              </el-tag>
            </el-descriptions-item>
          </el-descriptions>
          <p class="note">{{ selected.priceCheck?.note }}</p>

          <h4 style="margin-top: 20px">
            {{ selected.direction === 'BUY' ? 'S1 策略规则重放' : '卖出规则' }}
          </h4>

          <template v-if="selected.direction === 'BUY'">
            <el-tag :type="passTag(selected.strategyCheck?.allPass)" style="margin-bottom: 10px">
              整体 {{ selected.strategyCheck?.allPass ? '全部通过' : '存在未通过' }}
            </el-tag>
            <div
              v-for="r in selected.strategyCheck?.rules || []"
              :key="r.ruleId"
              class="rule"
            >
              <div class="rule-head">
                <strong>{{ r.ruleId }}</strong>
                <el-tag :type="passTag(r.pass)" size="small">{{ r.pass ? '通过' : '未通过' }}</el-tag>
              </div>
              <div class="rule-detail">{{ r.detail }}</div>
              <pre v-if="r.metrics" class="metrics">{{ JSON.stringify(r.metrics, null, 2) }}</pre>
            </div>
          </template>
          <template v-else>
            <el-descriptions :column="1" border size="small">
              <el-descriptions-item label="原因">{{ selected.strategyCheck?.sellReason || selected.reason }}</el-descriptions-item>
              <el-descriptions-item label="复验">
                <el-tag :type="passTag(selected.strategyCheck?.sellRulePass)" size="small">
                  {{ selected.strategyCheck?.sellRulePass === true ? '通过'
                    : selected.strategyCheck?.sellRulePass === false ? '未通过' : '待人工' }}
                </el-tag>
              </el-descriptions-item>
              <el-descriptions-item label="说明">{{ selected.strategyCheck?.sellDetail }}</el-descriptions-item>
              <el-descriptions-item label="实现盈亏">
                <span :class="(selected.profit || 0) >= 0 ? 'up' : 'down'">{{ fmtNum(selected.profit) }}</span>
              </el-descriptions-item>
            </el-descriptions>
          </template>
        </el-card>
        <el-empty v-else description="选择一笔成交查看审核明细" />
      </el-col>
    </el-row>
  </div>
</template>

<style scoped>
.page { max-width: 1400px; }
.header h2 { margin: 4px 0 6px; font-size: 20px; }
.meta { color: #666; font-size: 13px; margin-bottom: 12px; }
.panel-head {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
}
h4 { margin: 0 0 8px; font-size: 14px; }
.note { color: #888; font-size: 12px; margin: 8px 0 0; }
.rule {
  border: 1px solid #ebeef5;
  border-radius: 6px;
  padding: 10px;
  margin-bottom: 8px;
  background: #fafafa;
}
.rule-head {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 4px;
}
.rule-detail { font-size: 13px; color: #333; }
.metrics {
  margin: 8px 0 0;
  padding: 8px;
  background: #fff;
  border-radius: 4px;
  font-size: 12px;
  color: #555;
  overflow: auto;
}
.up { color: #f56c6c; }
.down { color: #67c23a; }
:deep(.el-table__row) { cursor: pointer; }
</style>
