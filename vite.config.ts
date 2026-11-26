import { defineConfig, type ProxyOptions } from 'vite'
import vue from '@vitejs/plugin-vue'
import type { IncomingMessage } from 'http'

// https://vite.dev/config/
// 同源反代 API → 8083。前端路由与 API 前缀重叠时：
// - /stock/detail/:id 仅前端（API 是 /stock/detail?stockId=）
// - /forecast/pool、/stock/list 等：页面导航与 XHR 同 path，靠 Accept / Fetch 元数据区分
const apiTarget = 'http://127.0.0.1:8083'

function isDocumentNavigation(req: IncomingMessage): boolean {
  const accept = String(req.headers.accept || '')
  const dest = String(req.headers['sec-fetch-dest'] || '')
  const mode = String(req.headers['sec-fetch-mode'] || '')
  // 浏览器打开新标签 / 地址栏进入
  if (dest === 'document' || mode === 'navigate') return true
  // 典型 HTML 导航 Accept 以 text/html 开头
  if (accept.startsWith('text/html')) return true
  return false
}

function shouldBypassToSpa(req: IncomingMessage): boolean {
  const raw = req.url || ''
  const path = raw.split('?')[0]

  // 详情页路径只属于 SPA（API 无此 path）
  if (/^\/stock\/detail\/[^/]+/.test(path)) return true

  // 其余重叠 path：仅文档导航走 SPA，XHR/fetch(JSON) 必须反代
  const spaOrApiSamePath =
    path === '/stock/list' ||
    path === '/forecast/pool' ||
    path === '/finance/income' ||
    path === '/finance/balance' ||
    path === '/finance/cashflow' ||
    path === '/backtest/list' ||
    path === '/backtest/run' ||
    path === '/explore' ||
    /^\/backtest\/overview\//.test(path) ||
    /^\/backtest\/week\//.test(path) ||
    path.startsWith('/trade/')

  if (spaOrApiSamePath && isDocumentNavigation(req)) return true
  return false
}

function apiProxy(): ProxyOptions {
  return {
    target: apiTarget,
    changeOrigin: true,
    bypass(req) {
      if (shouldBypassToSpa(req)) return req.url || '/'
      return undefined
    },
  }
}

export default defineConfig({
  plugins: [vue()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/auth': apiProxy(),
      '/desk': apiProxy(),
      '/stock': apiProxy(),
      '/forecast': apiProxy(),
      '/backtest': apiProxy(),
      '/explore': apiProxy(),
      '/finance': apiProxy(),
      '/market-bar': apiProxy(),
    },
  },
})
