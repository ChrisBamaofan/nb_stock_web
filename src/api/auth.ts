import { api, type ApiResult } from './http'
import type { AuthProfile } from '../auth/session'

export function loginApi(username: string, password: string) {
  return api.post<ApiResult<AuthProfile & { token: string }>>('/auth/login', { username, password })
}

export function meApi() {
  return api.get<ApiResult<AuthProfile>>('/auth/me')
}

export function logoutApi() {
  return api.post<ApiResult<null>>('/auth/logout')
}
