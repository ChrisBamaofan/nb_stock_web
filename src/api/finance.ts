import { api, type ApiResult } from './http'

export interface ReportListData {
  columns: string[]
  rows: Record<string, any>[]
}

export function getReportList(stockId: string, type = 'is') {
  return api.get<ApiResult<ReportListData>>('/finance/report/list', {
    params: { stockId, type },
  })
}

export function getReportDetail(stockId: string, type: string, endDate: string) {
  return api.get<ApiResult<Record<string, any>>>('/finance/report/detail', {
    params: { stockId, type, endDate },
  })
}

export function saveReport(stockId: string, type: string, data: Record<string, any>) {
  return api.post<ApiResult<null>>('/finance/report/save', {
    stockId,
    type,
    data,
  })
}

export function deleteReport(stockId: string, type: string, ts: string) {
  return api.delete<ApiResult<null>>('/finance/report/delete', {
    params: { stockId, type, ts },
  })
}

export function getChartData(stockId: string, type = 'is') {
  return api.get<ApiResult<ReportListData>>('/finance/report/list', {
    params: { stockId, type },
  })
}
