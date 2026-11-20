import { api, type ApiResult } from './http'

export interface StockBasicInfo {
  pid: number
  stockName: string
  stockId: string
  location: string
  launchDate: string
  industry: string
  circulatingMarketValue: number
  totalMarketValue: number
  circulatingStock: number
  totalStock: number
  isRetired: boolean
  isNew: boolean
  fullname: string
  enname: string
  cnspell: string
  market: string
  isHs: string
  currType: string
  delistDate: string
  actName: string
  actEntType: string
  /** 来自 stock_daily_basic 最新日 */
  peTtm?: number | null
  pe?: number | null
  dvTtm?: number | null
  dvRatio?: number | null
  metricsDate?: string | null
  /** 来自 stock_company_info */
  introduction?: string | null
  mainBusiness?: string | null
  website?: string | null
  office?: string | null
}

export interface StockListData {
  total: number
  page: number
  size: number
  rows: StockBasicInfo[]
}

export function getStockList(keyword?: string, page = 1, size = 20) {
  return api.get<ApiResult<StockListData>>('/stock/list', {
    params: { keyword, page, size },
  })
}

export function getStockDetail(stockId: string) {
  return api.get<ApiResult<StockBasicInfo>>('/stock/detail', {
    params: { stockId },
  })
}

export interface KlineRow {
  date: string
  open: number
  close: number
  high: number
  low: number
  volume: number
  amount: number
  changePercent: number
  turnoverRatio: number
  ma5: number | null
  ma10: number | null
  ma20: number | null
  ma30: number | null
  ma60: number | null
}

export interface KlineData {
  stockId: string
  scope: string
  total: number
  rows: KlineRow[]
}

/** limit 默认 250；before=向前翻页；asOf=时光隧道截止日（含当日） */
export function getKline(
  stockId: string,
  scope = 'day',
  limit = 250,
  before?: string,
  asOf?: string,
) {
  return api.get<ApiResult<KlineData>>('/stock/kline', {
    params: {
      stockId,
      scope,
      limit,
      ...(before ? { before } : {}),
      ...(asOf ? { asOf: asOf.substring(0, 10) } : {}),
    },
  })
}

/** before: 时光隧道用，只返回 ≤ 该日的周；不传则最近 52 周 */
export function getForecastWeeks(before?: string) {
  return api.get<ApiResult<string[]>>('/forecast/pool/weeks', {
    params: before ? { before: before.substring(0, 10) } : undefined,
  })
}

export interface ForecastPoolData {
  week: string
  total: number
  rows: ForecastPoolRow[]
}

export interface ForecastPoolRow {
  id: number
  strategyId: string
  stockId: string
  stockName: string
  tracebackTime: string
  forecastShortType: number
  forecastMiddleType: number
  forecastLongType: number
  industry: string
}

export function getForecastPool(week: string, strategyId?: string) {
  return api.get<ApiResult<ForecastPoolData>>('/forecast/pool', {
    params: { week, strategyId: strategyId ?? '' },
  })
}

/** 后端 TimeUtils 解析为 yyyy-MM-dd HH:mm:ss */
function toForecastTimeParam(ymd: string): string {
  if (!ymd) return ''
  return ymd.includes(' ') ? ymd : `${ymd} 00:00:00`
}

/**
 * GET /forecast — ForecastController.forecast
 * 空 stockId、空 strategyName 时由后端按全市场票池与默认多策略执行。
 */
export function runForecast(params: {
  time: string
  stockId?: string
  strategyName?: string
}) {
  return api.get<number>('/forecast', {
    params: {
      stockId: params.stockId ?? '',
      time: toForecastTimeParam(params.time),
      strategyName: params.strategyName ?? '',
    },
    timeout: 600000,
  })
}

// ---- concepts ----
export function getStockConcepts(stockId: string) {
  return api.get<ApiResult<string[]>>('/stock/concepts', {
    params: { stockId },
  })
}

// ---- recommend ----
export interface StockRecommend {
  id?: number
  stockId: string
  recommendReason?: string
  recommendStar?: number
  riskLevel?: number
  status?: number
  createTime?: string
}

export function getRecommend(stockId: string) {
  return api.get<ApiResult<StockRecommend | null>>('/stock/recommend', {
    params: { stockId },
  })
}

export function saveRecommend(data: {
  stockId: string
  recommendReason?: string
  recommendStar?: number
  riskLevel?: number
}) {
  return api.post<ApiResult<any>>('/stock/recommend', data)
}

export function cancelRecommend(stockId: string) {
  return api.delete<ApiResult<any>>('/stock/recommend', {
    params: { stockId },
  })
}

/** status===1 为有效收藏 */
export function getRecommendList() {
  return api.get<ApiResult<StockRecommend[]>>('/stock/recommend/list')
}