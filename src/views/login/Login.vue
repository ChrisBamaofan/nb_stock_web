<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { loginApi } from '../../api/auth'
import { saveAuth } from '../../auth/session'

const router = useRouter()
const route = useRoute()

const username = ref('test1')
const password = ref('test1')
const loading = ref(false)

async function onLogin() {
  const u = username.value.trim()
  const p = password.value.trim()
  if (!u || !p) {
    ElMessage.warning('请输入用户名和密码')
    return
  }
  loading.value = true
  try {
    const { data: res } = await loginApi(u, p)
    if (res.code !== 200 || !res.data?.token) {
      ElMessage.error(res.message || '登录失败')
      return
    }
    saveAuth(res.data, res.data.token)
    ElMessage.success(`欢迎，${res.data.username}`)
    const redirect = (route.query.redirect as string) || '/stock/list'
    router.replace(redirect)
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || '登录失败')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <div class="card">
      <h1>NB Stock</h1>
      <p class="sub">登录后使用行情站与交易台</p>
      <el-form label-position="top" @submit.prevent="onLogin">
        <el-form-item label="用户名">
          <el-input v-model="username" placeholder="admin / test1 / test2" clearable @keyup.enter="onLogin" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input
            v-model="password"
            type="password"
            show-password
            placeholder="与用户名相同"
            @keyup.enter="onLogin"
          />
        </el-form-item>
        <el-button type="primary" style="width: 100%" :loading="loading" @click="onLogin">登录</el-button>
      </el-form>
      <p class="hint">内置账号：admin / test1 / test2，密码与账号名一致</p>
    </div>
  </div>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(145deg, #0e1218 0%, #1a2330 50%, #152033 100%);
}
.card {
  width: 380px;
  padding: 32px 28px 24px;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
}
h1 {
  margin: 0 0 4px;
  font-size: 22px;
  color: #1d1e1f;
}
.sub {
  margin: 0 0 20px;
  color: #909399;
  font-size: 13px;
}
.hint {
  margin: 16px 0 0;
  font-size: 12px;
  color: #a0a4ab;
  line-height: 1.5;
}
</style>
