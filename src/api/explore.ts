import { api, type ApiResult } from './http'

// ---- Types ----
export interface DisplayCriteria {
  intent: string
  filter: string
  output: string
}

export interface ResolvedTerm {
  original: string
  resolvedAs: string
  source: string
  reason: string
}

export interface ParseResult {
  status: string
  clarifiedQuestion: string
  analysisTemplate: string
  displayCriteria: DisplayCriteria
  resolvedTerms: ResolvedTerm[]
  filterConditions: string[]
  templateParams: Record<string, any> | null
  clarification: Record<string, string> | null
  suggestedQuestions: string[] | null
  sessionId: string
  criteriaVersion: number
  exploreHistoryId: number | null
  fromHistory: boolean
}

export interface ExecuteResult {
  status: string
  executionId: string
  statistics: Record<string, any>
  conclusion: string
  warning: string
  details: {
    title: string
    columns: string[]
    total: number
  }
  sqlInfo: {
    statisticsSql: string
    detailSql: string
  }
  exploreHistoryId: number | null
}

export interface StatementInfo {
  taskId: string
  totalCount: number
  dateRange: string
  currency: string
}

export interface RecommendQuestion {
  id: number
  question: string
  sortNo: number
}

export interface HistoryQuestion {
  id: number
  userNo: string
  taskId: string
  question: string
  createdAt: string
  clarifiedQuestion: string
}

// ---- API ----
export function getStatementInfo(taskId: string) {
  return api.get<ApiResult<StatementInfo>>(`/open-api/exploration/statement/${taskId}`)
}

export function postParse(taskId: string, userNo: string, question: string) {
  return api.post<ApiResult<ParseResult>>('/open-api/exploration/parse', {
    taskId, userNo, question,
  })
}

export function postRevise(data: {
  taskId: string
  sessionId: string
  userNo: string
  modification: string
  criteriaVersion: number
}) {
  return api.post<ApiResult<ParseResult>>('/open-api/exploration/revise', data)
}

export function postExecute(data: {
  taskId: string
  sessionId: string
  userNo: string
  criteriaVersion: number
}) {
  return api.post<ApiResult<ExecuteResult>>('/open-api/exploration/execute', data)
}

export function getDetails(executionId: string, userNo: string, page = 1, pageSize = 20) {
  return api.get<ApiResult<{ rows: any[]; total: number; page: number; pageSize: number }>>(
    `/open-api/exploration/${executionId}/details`,
    { params: { userNo, page, pageSize } },
  )
}

export function getRecommendQuestions() {
  return api.get<ApiResult<RecommendQuestion[]>>('/open-api/exploration/recommend-questions')
}

export function getHistoryQuestions(userNo: string, pageNum = 1, pageSize = 20) {
  return api.get<ApiResult<{ rows: HistoryQuestion[]; total: number }>>(
    '/open-api/exploration/history-questions',
    { params: { userNo, pageNum, pageSize } },
  )
}

export function postLikeOrNot(data: {
  id: number
  type: string
  likeOrNot: boolean
  feedbackComment?: string
  userNo: string
}) {
  return api.post<ApiResult<any>>('/open-api/exploration/likeornot', data)
}
