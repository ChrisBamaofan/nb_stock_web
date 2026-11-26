import { createRouter, createWebHistory } from 'vue-router'
import { isAdmin, isLoggedIn } from '../auth/session'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/login/Login.vue'),
    meta: { public: true },
  },
  {
    path: '/',
    redirect: '/stock/list',
  },
  {
    path: '/stock/list',
    name: 'StockList',
    component: () => import('../views/stock/StockList.vue'),
  },
  {
    // 注意：勿用 /stock/detail/* —— 与后端 API /stock/** 前缀冲突。
    // 外网同源反代时，新标签整页打开会打到 API 并返回 401 JSON。
    path: '/quote/:stockId',
    name: 'StockDetail',
    component: () => import('../views/stock/StockDetail.vue'),
    props: true,
  },
  {
    path: '/stock/detail/:stockId',
    redirect: (to) => ({
      path: `/quote/${to.params.stockId}`,
      query: to.query,
    }),
  },
  {
    path: '/forecast/pool',
    name: 'ForecastPool',
    component: () => import('../views/forecast/ForecastPool.vue'),
  },
  {
    path: '/finance/income',
    name: 'IncomeReport',
    component: () => import('../views/finance/IncomeReport.vue'),
  },
  {
    path: '/finance/balance',
    name: 'BalanceSheet',
    component: () => import('../views/finance/BalanceSheet.vue'),
  },
  {
    path: '/finance/cashflow',
    name: 'CashFlow',
    component: () => import('../views/finance/CashFlow.vue'),
  },
  {
    path: '/backtest/list',
    name: 'BacktestList',
    component: () => import('../views/backtest/BacktestList.vue'),
    meta: { requiresAdmin: true },
  },
  {
    path: '/backtest/run',
    name: 'BacktestRun',
    component: () => import('../views/backtest/BacktestRun.vue'),
    meta: { requiresAdmin: true },
  },
  {
    path: '/backtest/overview/:id',
    name: 'BacktestOverview',
    component: () => import('../views/backtest/BacktestOverview.vue'),
    meta: { requiresAdmin: true },
  },
  {
    path: '/backtest/week/:id',
    name: 'BacktestWeek',
    component: () => import('../views/backtest/BacktestWeek.vue'),
    meta: { requiresAdmin: true },
  },
  {
    path: '/explore',
    name: 'Explore',
    component: () => import('../views/explore/ExploreIndex.vue'),
  },
  {
    path: '/trade/desk',
    name: 'TradeDesk',
    component: () => import('../views/trade/TradeDesk.vue'),
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach((to) => {
  if (to.meta.public) {
    if (to.path === '/login' && isLoggedIn()) {
      return (to.query.redirect as string) || '/stock/list'
    }
    return true
  }
  if (!isLoggedIn()) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }
  if (to.meta.requiresAdmin && !isAdmin()) {
    return { path: '/stock/list' }
  }
  return true
})

export default router
