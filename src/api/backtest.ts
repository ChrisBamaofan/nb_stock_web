import { api, type ApiResult } from './http'

export interface SummaryItem {
  id: number
  strategyId: string
  accountNumber: string
  startDate: string
  endDate: string
  annualizedReturn: number
  maxDrawdown: number
  sharpeRatio: number
  winRate: number
  profitLossRatio: number
  totalTrades: number
  createTime: string
}

export interface CurvePoint {
  date: string
  totalAsset: number
  profit: number
  buyCount: number
  sellCount: number
}

export interface WeekBrief {
  date: string
  buyCount: number
  sellCount: number
  totalAsset: number
}

export interface Overview {
  summary: SummaryItem
  curve: CurvePoint[]
  weeksWithTrades: WeekBrief[]
}

export interface PriceCheck {
  signalWeek: string
  execWeek: string
  histOpen: number
  expectedWithSlippage: number
  actual: number
  diffVsOpen: number
  diffVsExpected: number
  matchOpen: boolean
  matchSlippage: boolean
  note: string
}

export interface RuleDetail {
  ruleId: string
  pass: boolean
  detail: string
  metrics?: Record<string, any>
}

export interface StrategyCheck {
  strategyId: string
  allPass: boolean
  rules: RuleDetail[]
  sellReason?: string
  sellRulePass?: boolean | null
  sellDetail?: string
}

export interface TradeRow {
  orderNumber: string
  transactionNumber?: string
  stockId: string
  direction: string
  reason: string
  price: number
  amount: number
  profit?: number
  tradeTime: string
  priceCheck: PriceCheck
  strategyCheck: StrategyCheck
}

export interface PositionRow {
  stockId: string
  amount: number
  costPrice: number
  marketValue: number
  profit: number
  buyTime: string
}

export interface WeekDetail {
  weekDate: string
  nextWeekDate: string
  totalAsset: number
  weekProfit: number
  trades: TradeRow[]
  positions: PositionRow[]
}

export interface StrategyItem {
  id: string
  desc: string
  registered: boolean
}

export interface BacktestJob {
  jobId: string
  status: 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELLED' | string
  strategyId: string
  start: string
  end: string
  createdAt: string
  startedAt?: string
  finishedAt?: string
  message?: string
  summaryId?: string | number
  error?: string
}

export function getBacktestStrategies() {
  return api.get<ApiResult<{
    strategies: StrategyItem[]
    defaults: { start: string; end: string; strategyId: string; initialCash: number; note: string }
    busy: boolean
  }>>('/backtest/strategies')
}

export function runBacktest(payload: { start: string; end: string; strategyId: string }) {
  return api.post<ApiResult<BacktestJob>>('/backtest/run', payload, { timeout: 15000 })
}

export function getBacktestJob(jobId: string) {
  return api.get<ApiResult<BacktestJob>>(`/backtest/jobs/${jobId}`, { timeout: 15000 })
}

export function getBacktestJobs() {
  return api.get<ApiResult<BacktestJob[]>>('/backtest/jobs', { timeout: 15000 })
}

export function cancelBacktestJob(jobId: string) {
  return api.post<ApiResult<BacktestJob>>(`/backtest/jobs/${jobId}/cancel`, {}, { timeout: 15000 })
}

export function getBacktestSummaries() {
  return api.get<ApiResult<SummaryItem[]>>('/backtest/audit/summaries')
}

export function getBacktestOverview(summaryId: number) {
  return api.get<ApiResult<Overview>>('/backtest/audit/overview', {
    params: { summaryId },
  })
}

export function getBacktestWeek(summaryId: number, weekDate: string) {
  const date = weekDate.length > 10 ? weekDate.slice(0, 10) : weekDate
  return api.get<ApiResult<WeekDetail>>('/backtest/audit/week', {
    params: { summaryId, weekDate: date },
  })
}

export function checkBacktestTrade(summaryId: number, orderNumber: string) {
  return api.get<ApiResult<{ trade: TradeRow; priceCheck: PriceCheck; strategyCheck: StrategyCheck }>>(
    '/backtest/audit/trade/check',
    { params: { summaryId, orderNumber } },
  )
}

export function fmtDate(v?: string | null) {
  if (!v) return '-'
  return String(v).slice(0, 10)
}

export function fmtNum(v?: number | null, digits = 2) {
  if (v == null || Number.isNaN(Number(v))) return '-'
  return Number(v).toFixed(digits)
}

export function fmtPct(v?: number | null, digits = 2) {
  if (v == null || Number.isNaN(Number(v))) return '-'
  return Number(v).toFixed(digits) + '%'
}

export function fmtYi(v?: number | null) {
  if (v == null) return '-'
  return (Number(v) / 1e8).toFixed(2) + '亿'
}
