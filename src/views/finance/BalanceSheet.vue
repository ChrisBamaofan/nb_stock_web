<script setup lang="ts">
import { ref, reactive } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getReportList, saveReport, deleteReport } from '../../api/finance'

const fieldLabels: Record<string, string> = {
  ts: '时间戳',
  ts_code: '股票代码',
  ann_date: '公告日期',
  f_ann_date: '实际公告日期',
  end_date: '报告期',
  report_type: '报告类型',
  comp_type: '公司类型',
  end_type: '报告期类型',
  total_assets: '总资产',
  total_cur_assets: '流动资产合计',
  total_nca: '非流动资产合计',
  total_liab: '总负债',
  total_cur_liab: '流动负债合计',
  total_ncl: '非流动负债合计',
  total_hldr_eqy_exc_min_int: '归母股东权益',
  total_hldr_eqy_inc_min_int: '股东权益合计(含少数)',
  total_liab_hldr_eqy: '负债和权益总计',
  money_cap: '货币资金',
  accounts_receiv: '应收账款',
  inventories: '存货',
  fix_assets: '固定资产',
  intan_assets: '无形资产',
  goodwill: '商誉',
  lt_borr: '长期借款',
  st_borr: '短期借款',
  notes_payable: '应付票据',
  acct_payable: '应付账款',
  total_share: '股本',
  cap_rese: '资本公积',
  undistr_porfit: '未分配利润',
  surplus_rese: '盈余公积',
  update_flag: '更新标识',
}

const displayFields = [
  'ts', 'ts_code', 'ann_date', 'f_ann_date', 'end_date',
  'report_type', 'comp_type', 'end_type',
  'total_assets', 'total_cur_assets', 'total_nca',
  'total_liab', 'total_cur_liab', 'total_ncl',
  'total_hldr_eqy_exc_min_int', 'total_hldr_eqy_inc_min_int', 'total_liab_hldr_eqy',
  'money_cap', 'accounts_receiv', 'inventories',
  'fix_assets', 'intan_assets', 'goodwill',
  'lt_borr', 'st_borr', 'notes_payable', 'acct_payable',
  'total_share', 'cap_rese', 'undistr_porfit', 'surplus_rese',
  'update_flag',
]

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
    const { data: res } = await getReportList(stockId.value.trim(), 'bs')
    if (res.code === 200) {
      tableData.value = res.data?.rows ?? []
      if (tableData.value.length === 0) ElMessage.info('该股票暂无资产负债表数据')
    } else {
      ElMessage.error(res.message)
    }
  } catch (e: any) {
    ElMessage.error('请求失败: ' + (e.message || e))
  } finally {
    loading.value = false
  }
}

const dialogVisible = ref(false)
const dialogTitle = ref('新增')
const isEdit = ref(false)
const editOriginalTs = ref('')
const formData = reactive<Record<string, any>>({})

function openAdd() {
  if (!stockId.value.trim()) { ElMessage.warning('请先输入股票代码'); return }
  dialogTitle.value = '新增资产负债表记录'
  isEdit.value = false
  editOriginalTs.value = ''
  displayFields.forEach((f) => (formData[f] = ''))
  formData.ts_code = stockId.value.trim()
  dialogVisible.value = true
}

function openEdit(row: Record<string, any>) {
  dialogTitle.value = '编辑资产负债表记录'
  isEdit.value = true
  editOriginalTs.value = String(row.ts ?? '')
  displayFields.forEach((f) => (formData[f] = row[f] ?? ''))
  dialogVisible.value = true
}

async function handleSave() {
  const payload: Record<string, any> = {}
  displayFields.forEach((f) => { payload[f] = formData[f] === '' ? null : formData[f] })
  try {
    if (isEdit.value && editOriginalTs.value) {
      await deleteReport(stockId.value.trim(), 'bs', editOriginalTs.value)
    }
    const { data: res } = await saveReport(stockId.value.trim(), 'bs', payload)
    if (res.code === 200) {
      ElMessage.success('保存成功')
      dialogVisible.value = false
      await handleSearch()
    } else { ElMessage.error(res.message) }
  } catch (e: any) { ElMessage.error('保存失败: ' + (e.message || e)) }
}

async function handleDelete(row: Record<string, any>) {
  try { await ElMessageBox.confirm('确定删除该条记录？', '提示', { type: 'warning' }) } catch { return }
  try {
    const { data: res } = await deleteReport(stockId.value.trim(), 'bs', String(row.ts ?? ''))
    if (res.code === 200) { ElMessage.success('删除成功'); await handleSearch() }
    else { ElMessage.error(res.message) }
  } catch (e: any) { ElMessage.error('删除失败: ' + (e.message || e)) }
}

function formatCell(value: any, field: string): string {
  if (value == null || value === '') return '-'
  if (field === 'ts') return String(value)
  const numericFields = [
    'total_assets', 'total_cur_assets', 'total_nca', 'total_liab', 'total_cur_liab',
    'total_ncl', 'total_hldr_eqy_exc_min_int', 'total_hldr_eqy_inc_min_int',
    'total_liab_hldr_eqy', 'money_cap', 'accounts_receiv', 'inventories',
    'fix_assets', 'intan_assets', 'goodwill', 'lt_borr', 'st_borr',
    'notes_payable', 'acct_payable', 'total_share', 'cap_rese',
    'undistr_porfit', 'surplus_rese',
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
    <el-card shadow="never" style="margin-bottom: 16px">
      <el-form inline>
        <el-form-item label="股票代码">
          <el-input v-model="stockId" placeholder="例如 600479" clearable style="width: 200px" @keyup.enter="handleSearch" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="loading" @click="handleSearch">查询</el-button>
          <el-button type="success" @click="openAdd">新增</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card shadow="never">
      <el-table :data="tableData" v-loading="loading" border stripe style="width: 100%" max-height="600" :default-sort="{ prop: 'end_date', order: 'descending' }">
        <el-table-column v-for="field in displayFields" :key="field" :prop="field" :label="fieldLabels[field] || field" :min-width="140" show-overflow-tooltip>
          <template #default="{ row }">{{ formatCell(row[field], field) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" link disabled>编辑</el-button>
            <el-button size="small" type="danger" link disabled>删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="720px" destroy-on-close>
      <el-form label-width="140px" style="max-height: 60vh; overflow-y: auto; padding-right: 12px">
        <el-form-item v-for="field in displayFields" :key="field" :label="fieldLabels[field] || field">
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
