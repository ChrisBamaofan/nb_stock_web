import { api, type ApiResult } from './http'

export function getDeskOverview(account?: string) {
  return api.get<ApiResult<any>>('/desk/overview', { params: { account } })
}

export function resetDesk(account?: string) {
  return api.post<ApiResult<any>>('/desk/reset', { account })
}

export function getDeskIntents(week?: string, account?: string) {
  return api.get<ApiResult<any[]>>('/desk/intents', { params: { week, account } })
}

export function createDeskIntents(week: string, items: { stockId: string; stockName?: string }[], account?: string) {
  return api.post<ApiResult<any[]>>('/desk/intents', { week, items, account })
}

export function allocateDesk(week: string, weights?: Record<string, number>, account?: string) {
  return api.post<ApiResult<any[]>>('/desk/allocate', { week, weights: weights || {}, account })
}

export function buyDesk(week: string, opts?: { tradeDate?: string; priceOverrides?: Record<string, number>; account?: string }) {
  return api.post<ApiResult<any>>('/desk/buy', {
    week,
    tradeDate: opts?.tradeDate,
    priceOverrides: opts?.priceOverrides || {},
    account: opts?.account,
  })
}

export function sellDesk(stockId: string, opts?: { shares?: number; price?: number; tradeDate?: string; account?: string }) {
  return api.post<ApiResult<any>>('/desk/sell', {
    stockId,
    shares: opts?.shares,
    price: opts?.price,
    tradeDate: opts?.tradeDate,
    account: opts?.account,
  })
}

export function getDeskMonitor(account?: string) {
  return api.get<ApiResult<any>>('/desk/monitor', { params: { account } })
}

export function getDeskEquityCurve(account?: string) {
  return api.get<ApiResult<any[]>>('/desk/equity-curve', { params: { account } })
}

export function markDeskEquity(asOfDate?: string, account?: string) {
  return api.post<ApiResult<any>>('/desk/mark', { asOfDate, account })
}

export function getDeskFills(account?: string) {
  return api.get<ApiResult<any[]>>('/desk/fills', { params: { account } })
}

export function getDeskTunnel(account?: string) {
  return api.get<ApiResult<{ active: boolean; startDate?: string; asOfDate?: string }>>('/desk/tunnel', {
    params: { account },
  })
}

export function enterDeskTunnel(startDate: string, account?: string) {
  return api.post<ApiResult<any>>('/desk/tunnel/enter', { startDate, account })
}

export function advanceDeskTunnel(days = 1, account?: string) {
  return api.post<ApiResult<any>>('/desk/tunnel/advance', { days, account })
}

export function jumpDeskTunnelAnchor(anchor: 'friday' | 'monday' | 'next_friday', account?: string) {
  return api.post<ApiResult<any>>('/desk/tunnel/jump-anchor', { anchor, account })
}

/** 跳到下周五：有已分配意向则先开盘买入，再推进模拟日并切换股票池 */
export function jumpDeskTunnelNextFriday(week?: string, account?: string) {
  return api.post<ApiResult<any>>('/desk/tunnel/jump-next-friday', { week, account })
}

export function jumpDeskTunnelWeek(week: string, account?: string) {
  return api.post<ApiResult<any>>('/desk/tunnel/jump-week', { week, account })
}

export function exitDeskTunnel(account?: string) {
  return api.post<ApiResult<any>>('/desk/tunnel/exit', { account })
}
