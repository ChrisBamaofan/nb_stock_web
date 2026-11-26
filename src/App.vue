<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { clearAuth, getUser, isAdmin } from './auth/session'
import { logoutApi } from './api/auth'

const route = useRoute()
const router = useRouter()
const activeMenu = ref(route.path)
const user = ref(getUser())
const isLoginPage = computed(() => route.path === '/login')
const showBacktestMenu = computed(() => isAdmin())

watch([() => route.path, () => route.query], ([path]) => {
  user.value = getUser()
  if (path.startsWith('/quote/') || path.startsWith('/stock/detail')) {
    const from = route.query.from
    activeMenu.value = from === 'pool' ? '/forecast/pool' : from === 'desk' ? '/trade/desk' : '/stock/list'
  } else if (path.startsWith('/backtest/')) {
    activeMenu.value = '/backtest/list'
  } else {
    activeMenu.value = path as string
  }
}, { immediate: true })

async function onLogout() {
  try {
    await logoutApi()
  } catch {
    // ignore
  }
  clearAuth()
  ElMessage.success('已退出')
  router.replace('/login')
}
</script>

<template>
  <router-view v-if="isLoginPage" />
  <el-container v-else class="app-shell">
    <el-header class="app-header" style="display: flex; align-items: center; background: #1d1e1f; color: #fff">
      <h2 style="margin: 0; font-size: 18px; white-space: nowrap">NB Stock</h2>
      <el-menu
        mode="horizontal"
        background-color="#1d1e1f"
        text-color="#ccc"
        active-text-color="#409eff"
        router
        :default-active="activeMenu"
        style="margin-left: 40px; border-bottom: none; flex: 1"
      >
        <el-menu-item index="/stock/list">股票列表</el-menu-item>
        <el-menu-item index="/forecast/pool">每周精选</el-menu-item>
        <el-menu-item index="/trade/desk">交易台</el-menu-item>
        <el-menu-item v-if="showBacktestMenu" index="/backtest/list">量化回测</el-menu-item>
        <el-menu-item index="/explore">流水问数</el-menu-item>
        <el-sub-menu index="/finance">
          <template #title>财报管理</template>
          <el-menu-item index="/finance/income">利润表</el-menu-item>
          <el-menu-item index="/finance/balance">资产负债表</el-menu-item>
          <el-menu-item index="/finance/cashflow">现金流量表</el-menu-item>
        </el-sub-menu>
      </el-menu>
      <div v-if="user" class="user-bar">
        <span class="uname">{{ user.username }}</span>
        <el-tag size="small" :type="user.role === 'ADMIN' ? 'danger' : 'info'" effect="dark">
          {{ user.role === 'ADMIN' ? '管理员' : '交易员' }}
        </el-tag>
        <el-button link type="primary" style="color: #9ecbff" @click="onLogout">退出</el-button>
      </div>
    </el-header>
    <el-main class="app-main">
      <router-view />
    </el-main>
  </el-container>
</template>

<style>
html {
  /* 预留滚动条槽，避免滚动条忽隐忽现导致整页左右抖 */
  scrollbar-gutter: stable;
}
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
}
/* 只用文档滚动；Element Plus 的 .el-main { overflow:auto } 会再出一根条 */
.app-shell {
  min-height: 100vh;
  overflow: visible;
}
.app-header {
  height: 60px;
  flex-shrink: 0;
}
.app-main {
  padding: 20px;
  background: #f5f7fa;
  overflow: visible !important;
}
.user-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
  margin-left: 12px;
}
.user-bar .uname {
  color: #e8eef6;
  font-size: 13px;
}
</style>
