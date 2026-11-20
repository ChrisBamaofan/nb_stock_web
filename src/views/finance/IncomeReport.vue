<script setup lang="ts">
import { ref, reactive } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getReportList, saveReport, deleteReport } from '../../api/finance'

/* ---- 字段中英文映射 ---- */
const fieldLabels: Record<string, string> = {
  ts: '时间戳',
  ts_code: '股票代码',
  ann_date: '公告日期',
  f_ann_date: '实际公告日期',
  end_date: '报告期',
  report_type: '报告类型',
  comp_type: '公司类型',
  end_type: '报告期类型',
  basic_eps: '基本每股收益',
  diluted_eps: '稀释每股收益',
  total_revenue: '营业总收入',
  revenue: '营业收入',
  total_cogs: '营业总成本',
  oper_cost: '营业成本',
  sell_exp: '销售费用',
  admin_exp: '管理费用',
  rd_exp: '研发费用',
  fin_exp: '财务费用',
  oper_profit: '营业利润',
  non_oper_income: '营业外收入',
  non_oper_exp: '营业外支出',
  total_profit: '利润总额',
  income_tax: '所得税费用',
  n_income: '净利润',
  n_income_attr_p: '归母净利润',
  net_after_nr_lp_correct: '扣非净利润',
  ebit: '息税前利润',
  ebitda: '息税折旧摊销前利润',
  update_flag: '更新标识',
}

const displayFields = [
  'ts', 'ts_code', 'ann_date', 'f_ann_date', 'end_date',
  'report_type', 'comp_type', 'end_type',
  'basic_eps', 'diluted_eps',
  'total_revenue', 'revenue',
  'total_cogs', 'oper_cost',
  'sell_exp', 'admin_exp', 'rd_exp', 'fin_exp',
  'oper_profit', 'non_oper_income', 'non_oper_exp',
  'total_profit', 'income_tax', 'n_income',
  'n_income_attr_p', 'net_after_nr_lp_correct', 'ebit', 'ebitda',
  'update_flag',
]

/* ---- 表格数据 ---- */
const stockId = ref('')
const loading = ref(false)
const tableData = ref<Record<string, any>[]>([])

async function handleSearch() {
  if (!stockId.value.trim()) {
    ElMessage.warning('请输入股票代码')
    return
  }
  loading.value = true
  try {
    const { data: res } = await getReportList(stockId.value.trim())
    if (res.code === 200) {
      tableData.value = res.data?.rows ?? []
      if (tableData.value.length === 0) {
        ElMessage.info('该股票暂无利润表数据')
      }
    } else {
      ElMessage.error(res.message)
    }
  } catch (e: any) {
    ElMessage.error('请求失败: ' + (e.message || e))
  } finally {
    loading.value = false
  }
}

/* ---- 编辑弹窗 ---- */
const dialogVisible = ref(false)
const dialogTitle = ref('新增')
const isEdit = ref(false)
const editOriginalTs = ref('')
const formData = reactive<Record<string, any>>({})

const editableFields = [
  'ts', 'ts_code', 'ann_date', 'f_ann_date', 'end_date',
  'report_type', 'comp_type', 'end_type',
  'basic_eps', 'diluted_eps',
  'total_revenue', 'revenue',
  'total_cogs', 'oper_cost',
  'sell_exp', 'admin_exp', 'rd_exp', 'fin_exp',
  'oper_profit', 'non_oper_income', 'non_oper_exp',
  'total_profit', 'income_tax', 'n_income',
  'n_income_attr_p', 'net_after_nr_lp_correct', 'ebit', 'ebitda',
  'update_flag',
]

function openAdd() {
  if (!stockId.value.trim()) {
    ElMessage.warning('请先输入股票代码')
    return
  }
  dialogTitle.value = '新增利润表记录'
  isEdit.value = false
  editOriginalTs.value = ''
  editableFields.forEach((f) => (formData[f] = ''))
  formData.ts_code = stockId.value.trim()
  dialogVisible.value = true
}

function openEdit(row: Record<string, any>) {
  dialogTitle.value = '编辑利润表记录'
  isEdit.value = true
  editOriginalTs.value = String(row.ts ?? '')
  editableFields.forEach((f) => (formData[f] = row[f] ?? ''))
  dialogVisible.value = true
}

async function handleSave() {
  const payload: Record<string, any> = {}
  editableFields.forEach((f) => {
    const v = formData[f]
    payload[f] = v === '' ? null : v
  })

  try {
    if (isEdit.value && editOriginalTs.value) {
      await deleteReport(stockId.value.trim(), 'is', editOriginalTs.value)
    }
    const { data: res } = await saveReport(stockId.value.trim(), 'is', payload)
    if (res.code === 200) {
      ElMessage.success('保存成功')
      dialogVisible.value = false
      await handleSearch()
    } else {
      ElMessage.error(res.message)
    }
  } catch (e: any) {
    ElMessage.error('保存失败: ' + (e.message || e))
  }
}

/* ---- 删除 ---- */
async function handleDelete(row: Record<string, any>) {
  const tsVal = String(row.ts ?? '')
  try {
    await ElMessageBox.confirm('确定删除该条记录？', '提示', { type: 'warning' })
  } catch {
    return
  }
  try {
    const { data: res } = await deleteReport(stockId.value.trim(), 'is', tsVal)
    if (res.code === 200) {
      ElMessage.success('删除成功')
      await handleSearch()
    } else {
      ElMessage.error(res.message)
    }
  } catch (e: any) {
    ElMessage.error('删除失败: ' + (e.message || e))
  }
}

/* ---- 格式化单元格 ---- */
function formatCell(value: any, field: string): string {
  if (value == null || value === '') return '-'
  if (field === 'ts') {
    return String(value)
  }
  const numericFields = [
    'basic_eps', 'diluted_eps', 'total_revenue', 'revenue',
    'total_cogs', 'oper_cost', 'sell_exp', 'admin_exp', 'rd_exp', 'fin_exp',
    'oper_profit', 'non_oper_income', 'non_oper_exp', 'total_profit',
    'income_tax', 'n_income', 'n_income_attr_p', 'net_after_nr_lp_correct', 'ebit', 'ebitda',
  ]
  if (numericFields.includes(field)) {
    const num = Number(value)
    if (!isNaN(num)) {
      if (Math.abs(num) >= 1e8) return (num / 1e8).toFixed(2) + ' 亿'
      if (Math.abs(num) >= 1e4) return (num / 1e4).toFixed(2) + ' 万'
      return num.toFixed(4)
    }
  }
  return String(value)
}
</script>

<template>
  <div>
    <!-- 搜索栏 -->
    <el-card shadow="never" style="margin-bottom: 16px">
      <el-form inline>
        <el-form-item label="股票代码">
          <el-input
            v-model="stockId"
            placeholder="例如 600479"
            clearable
            style="width: 200px"
            @keyup.enter="handleSearch"
          />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="handleSearch">查询</el-button>
          <el-button type="success" @click="openAdd">新增</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <!-- 数据表格 -->
    <el-card shadow="never">
      <el-table
        :data="tableData"
        v-loading="loading"
        border
        stripe
        style="width: 100%"
        max-height="600"
        :default-sort="{ prop: 'end_date', order: 'descending' }"
      >
        <el-table-column
          v-for="field in displayFields"
          :key="field"
          :prop="field"
          :label="fieldLabels[field] || field"
          :min-width="field === 'total_revenue' || field === 'n_income' ? 140 : 120"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            {{ formatCell(row[field], field) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" link disabled>编辑</el-button>
            <el-button size="small" type="danger" link disabled>删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 编辑/新增弹窗 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="720px" destroy-on-close>
      <el-form label-width="140px" style="max-height: 60vh; overflow-y: auto; padding-right: 12px">
        <el-form-item v-for="field in editableFields" :key="field" :label="fieldLabels[field] || field">
          <el-input v-model="formData[field]" :placeholder="field" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>
