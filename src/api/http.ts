import axios from 'axios'
import { getToken, clearAuth } from '../auth/session'

export interface ApiResult<T = any> {
  code: number
  message: string
  data: T
}

/** 构建时用 VITE_API_BASE：未设置→本机8083；设为空字符串→同源反代；设为 URL→直连 API */
const _viteApi = import.meta.env.VITE_API_BASE as string | undefined
const API_BASE = _viteApi === undefined
  ? 'http://localhost:8083'
  : String(_viteApi).trim()

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 60000,
})

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) {
    config.headers = config.headers || {}
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

function redirectLogin() {
  clearAuth()
  if (typeof window === 'undefined') return
  if (window.location.pathname.startsWith('/login')) return
  window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`
}

api.interceptors.response.use(
  (res) => {
    const url = String(res?.config?.url || '')
    if (res?.data?.code === 401 && !url.includes('/auth/login')) {
      redirectLogin()
    }
    return res
  },
  (err) => {
    if (err?.response?.status === 401) {
      redirectLogin()
    }
    return Promise.reject(err)
  },
)
