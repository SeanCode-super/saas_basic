<script setup lang="ts">
import ReAccountingPeriods from "../ReAccountingPeriods.vue";
import ReLedgerPolicies from "../ReLedgerPolicies.vue";
import ReVoucherSources from "../ReVoucherSources.vue";
import { readVoucherTotals, voucherAmount, voucherStates } from "@/utils/re-vouchers";
import { localWorkDate } from "../../../../../shared/real-estate/calendar";
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import * as echarts from "echarts";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  createReCrossStoreCoop,
  decideReCrossStoreCoop,
  generateReLegalEntityBatches,
  getReGroupConsolidatedReport,
  getReCockpitOrgTree,
  importReLegacyData,
  listReCrossStoreCoops,
  queryReAiManagerInsight,
  resolveReGroupPolicyEffective,
  saveReGroupPolicy,
  type ReAiManagerInsight,
  type ReGroupConsolidatedReport,
  type ReLegalEntityBatch,
  type ReOrgNodeItem
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { downloadCsvFile, parseLegacyRowsFromTableText, legacyTemplates, type LegacyKind, type ParsedLegacyImportRow } from "@/utils/re-excel";
import { formatExactMoney } from "@/utils/re-money";
import { useReWorkPage } from "../useReWorkPage";
import { estateTeamMembers, type TeamMember } from "@/api/modules/real-estate-operations";
import { fetchWorkflowDefinitions, type ProcessDefinitionRow } from "@/api/modules/workflow";
import ReBusinessQueue from "../ReBusinessQueue.vue";
import ReOaApprovalCenter from "../ReOaApprovalCenter.vue";
import ReTablePager from "../components/ReTablePager.vue";
import { useClientPagination } from "../components/useTablePagination";

const authStore = useAuthStore();
const store = useRealEstateStore();

const { handle,pageLabel,recordId } = useReWorkPage();
const permit = (p: string) => authStore.hasPermission("biz_real_estate:" + p);
const showCoops = computed(() => (permit("cooperate") || permit("team")) && (!handle.value || handle.value==="team/cooperation"));
const showOa = computed(() => permit("oa") && (!handle.value || handle.value.startsWith("oa/")));
const showPolicies = computed(() => permit("governance") && (!handle.value || handle.value==="settings/policies"));
const showBatches = computed(() => permit("cash_review") && (!handle.value || handle.value==="funds/reconciliation"));
const showImports = computed(() => permit("governance") && (!handle.value || handle.value==="settings/imports"));
const showDashboard = computed(() => permit("analytics") && (!handle.value || handle.value==="analytics/group"));
const activeTab = ref(showCoops.value || showOa.value ? "coop_oa" : showPolicies.value || showBatches.value ? "policy_legal" : showImports.value ? "legacy" : "dashboard");
const members = ref<TeamMember[]>([]);
const workflows = ref<ProcessDefinitionRow[]>([]);
const actionLabels:Record<string,string>={ACCEPT:"同意合作",CANCEL:"撤销申请",DISPUTE:"发起争议",ADJUDICATE:"确认裁决"};
const statusLabels:Record<string,string>={PENDING:"待对方确认",PROPOSED:"待对方确认",ACTIVE:"合作中",DISPUTED:"等待裁决",ADJUDICATED:"已裁决",CANCELLED:"已撤销"};
const loading = ref(false);

const coops = ref<any[]>([]);
const oaItems = ref<any[]>([]);
const consolidatedReport = ref<ReGroupConsolidatedReport | null>(null);
const legalEntityBatches = ref<ReLegalEntityBatch[]>([]);
const { page: coopPage, size: coopSize, total: coopTotal, pagedRows: pagedCoops } = useClientPagination(coops, 20);
const { page: batchPage, size: batchSize, total: batchTotal, pagedRows: pagedBatches } = useClientPagination(legalEntityBatches, 20);
const aiInsight = ref<ReAiManagerInsight | null>(null);
const aiQuestion = ref("本月哪个项目转化高，跨店协作与隐私保护客户如何分布？");

// ECharts
const chartContainerRef = ref<HTMLElement | null>(null);
let chartInstance: echarts.ECharts | null = null;

function renderDashboardChart() {
  if (!chartContainerRef.value || !consolidatedReport.value) return;
  if (!chartInstance) {
    chartInstance = echarts.init(chartContainerRef.value);
  }
  const rows = consolidatedReport.value.storeBreakdown || [];
  chartInstance.setOption({
    tooltip: { trigger: "axis" },
    xAxis: {
      type: "category",
      data: rows.length ? rows.map((r) => `门店 #${r.deptId}`) : ["总部汇总"]
    },
    yAxis: { type: "value", name: "分摊GMV(元)" },
    series: [
      {
        name: "去重分摊 GMV",
        type: "bar",
        itemStyle: { color: "#2563eb", borderRadius: [4, 4, 0, 0] },
        data: rows.length ? rows.map((r) => Number(r.allocatedGmv || 0)) : [Number(consolidatedReport.value.deduplicatedSignedGmv || 0)]
      }
    ]
  });
}

async function initData() {
  await Promise.all([
    showCoops.value ? store.ensureOpportunities() : undefined,
    showOa.value ? store.ensureProjects() : undefined
  ]);
  if (showOa.value && authStore.hasFeature("workflow")) {
    try { workflows.value=await fetchWorkflowDefinitions({status:"PUBLISHED"}); }
    catch { ElMessage.warning("审批模板未能加载，请检查工作流权限后重试"); }
  }
  await loadGroupData();
}

async function loadGroupData() {
  loading.value = true;
  try {
    const [coopRows, orgTreeRes, report] = await Promise.all([
      showCoops.value ? listReCrossStoreCoops() : [],
      showPolicies.value ? getReCockpitOrgTree().catch(() => null) : null,
      showDashboard.value ? getReGroupConsolidatedReport() : null
    ]);
    coops.value = coopRows.filter((r) => !recordId.value || r.id === recordId.value);
    if (orgTreeRes?.nodes?.length) {
      policyOrgOptions.value = orgTreeRes.nodes;
      if (!policyForm.orgNodeId) {
        policyForm.orgNodeId = orgTreeRes.nodes[0].id;
      }
    }
    consolidatedReport.value = report;
    if (activeTab.value === "dashboard") {
      await nextTick();
      renderDashboardChart();
    }
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "加载门店与集团经营数据失败");
  } finally {
    loading.value = false;
  }
}

watch(activeTab, async (val) => {
  if (val === "dashboard") {
    await nextTick();
    renderDashboardChart();
  }
});

// --- 2. 跨店联卖与门店 OA ---
const coopDialogVisible = ref(false);
const coopForm = reactive({
  opportunityId: undefined as number | undefined,
  orderId: undefined as number | undefined,
  partnerUserId: undefined as number | undefined,
  partnerSplitPct: 40
});

let latestMemberSearch=0;
async function searchPartners(keyword:string) {
  const search=++latestMemberSearch;const result=await estateTeamMembers(keyword,true);
  if(search===latestMemberSearch) members.value=result;
}
async function openCoopModal() {
  coopForm.opportunityId = store.selectedOpportunityId;
  coopForm.partnerUserId = undefined;
  await searchPartners("");
  coopDialogVisible.value = true;
}

async function submitCoop() {
  const partner=members.value.find(m=>m.id===coopForm.partnerUserId);
  if (!coopForm.opportunityId || !partner) {
    ElMessage.warning("请选择客户机会与协作顾问");
    return;
  }
  await createReCrossStoreCoop({
    opportunityId: coopForm.opportunityId,
    orderId: coopForm.orderId,
    partnerDeptId: partner.deptId,
    partnerUserId: partner.id,
    partnerSplitPct: coopForm.partnerSplitPct
  });
  ElMessage.success("跨店联卖协作已发起");
  coopDialogVisible.value = false;
  await loadGroupData();
}

async function handleDecideCoop(coop: any, action: string) {
  const { value: reason } = await ElMessageBox.prompt("请输入确认或仲裁说明：", actionLabels[action], {
    inputValidator: (value:string) => !!value?.trim() || "请填写办理说明"
  });
  await decideReCrossStoreCoop(coop.id, action, reason);
  ElMessage.success("跨店联卖状态已更新");
  await loadGroupData();
}

// --- 3. 集团政策树与多法人并账（结构化业务规则配置，彻底告别裸 ID 与裸 JSON） ---
interface PolicyTemplate {
  key: string;
  label: string;
  kind: "number" | "boolean";
  valueLabel: string;
  field: string;
  unit: string;
  defaultVal: number | boolean;
  min?: number;
  max?: number;
}

const POLICY_TEMPLATES: PolicyTemplate[] = [
  { key: "FILING_PROTECTION_DAYS", label: "报备保护期（天）", kind: "number", valueLabel: "保护天数", field: "protectionDays", unit: "天", defaultVal: 7, min: 1, max: 90 },
  { key: "HOLD_MAX_HOURS", label: "锁房最长保留时长", kind: "number", valueLabel: "保留小时", field: "maxHoldHours", unit: "小时", defaultVal: 48, min: 1, max: 720 },
  { key: "POOL_DROP_OVERDUE_DAYS", label: "客户逾期掉公海天数", kind: "number", valueLabel: "逾期天数", field: "overdueDays", unit: "天", defaultVal: 7, min: 1, max: 180 },
  { key: "DISCOUNT_APPROVAL_FLOOR", label: "案场特批折扣底线", kind: "number", valueLabel: "最低折扣(%)", field: "minDiscountPct", unit: "%", defaultVal: 95, min: 50, max: 100 },
  { key: "COOP_DEFAULT_SPLIT_PCT", label: "跨店联卖默认分成", kind: "number", valueLabel: "合作分成(%)", field: "partnerSplitPct", unit: "%", defaultVal: 40, min: 5, max: 95 },
  { key: "VISIT_RECORDING_REQUIRED", label: "带看强制录音合规", kind: "boolean", valueLabel: "强制录音", field: "recordingRequired", unit: "", defaultVal: true }
];

const POLICY_SCOPE_LABELS: Record<string, string> = {
  HEADQUARTERS: "集团总部",
  CITY_REGION: "区域 / 城市",
  STORE: "门店 / 案场"
};

const policyOrgOptions = ref<ReOrgNodeItem[]>([]);
const policyForm = reactive({
  scopeLevel: "HEADQUARTERS",
  orgNodeId: undefined as number | undefined,
  policyKey: "FILING_PROTECTION_DAYS",
  policyJson: JSON.stringify({ protectionDays: 7 })
});
const policyNumVal = ref<number>(7);
const policyBoolVal = ref<boolean>(true);
const activePolicyTpl = computed(() => POLICY_TEMPLATES.find((t) => t.key === policyForm.policyKey) || POLICY_TEMPLATES[0]);
const resolvedPolicyResult = ref<any | null>(null);

function syncPolicyValueFromTemplate() {
  const tpl = activePolicyTpl.value;
  if (tpl.kind === "boolean") {
    policyBoolVal.value = Boolean(tpl.defaultVal);
  } else {
    policyNumVal.value = Number(tpl.defaultVal);
  }
}

function buildPolicyJson() {
  const tpl = activePolicyTpl.value;
  const val = tpl.kind === "boolean" ? policyBoolVal.value : policyNumVal.value;
  return JSON.stringify({ [tpl.field]: val });
}

function formatPolicyReadable(key: string, jsonStr: string) {
  const tpl = POLICY_TEMPLATES.find((t) => t.key === key);
  try {
    const obj = JSON.parse(jsonStr || "{}");
    if (tpl && tpl.field in obj) {
      const v = obj[tpl.field];
      if (tpl.kind === "boolean") return `${tpl.label}：${v ? "强制开启" : "不强制"}`;
      return `${tpl.label}：${v}${tpl.unit}`;
    }
  } catch {
    // fallback
  }
  return jsonStr;
}

async function submitGroupPolicy() {
  policyForm.policyJson = buildPolicyJson();
  await saveReGroupPolicy({
    scopeLevel: policyForm.scopeLevel,
    orgNodeId: policyForm.orgNodeId,
    policyKey: policyForm.policyKey.trim(),
    policyJson: policyForm.policyJson
  });
  ElMessage.success(`已发布规则：${activePolicyTpl.value.label}`);
}

async function testResolveGroupPolicy() {
  resolvedPolicyResult.value = await resolveReGroupPolicyEffective(
    policyForm.policyKey,
    policyForm.scopeLevel === "CITY_REGION" ? policyForm.orgNodeId : undefined,
    policyForm.scopeLevel === "STORE" ? policyForm.orgNodeId : undefined
  );
}

const batchMonth = localWorkDate().slice(0, 7);
function suggestedBatchNo(month: string) {
  return `DZ-${month.replace("-", "")}-${authStore.currentUser?.userId || "0"}-${Date.now().toString(36).toUpperCase()}`;
}
const batchForm = reactive({ batchNo: suggestedBatchNo(batchMonth), settlementMonth: batchMonth });
const generating = ref(false);
const generated = ref(false);
const batchError = ref("");
const periodsView = ref<InstanceType<typeof ReAccountingPeriods>>();
function resetBatch() {
  legalEntityBatches.value = [];
  generated.value = false;
  batchError.value = "";
}
watch(() => batchForm.settlementMonth, month => { batchForm.batchNo = suggestedBatchNo(month || ""); });
watch(() => batchForm.batchNo, resetBatch);
function refreshReconciliation() {
  return handle.value === "funds/reconciliation" ? periodsView.value?.reload() : loadGroupData();
}
async function handleGenerateBatches() {
  if (generating.value) return;
  if (!batchForm.batchNo.trim() || !batchForm.settlementMonth) {
    batchError.value = "请选择结算月并填写批次号"; return;
  }
  generating.value = true;
  resetBatch();
  try {
    legalEntityBatches.value = await generateReLegalEntityBatches(batchForm.batchNo.trim(),batchForm.settlementMonth);
    generated.value = true;
    if (legalEntityBatches.value.length) {
      const [first] = legalEntityBatches.value;
      void periodsView.value?.showBatch(first.legalEntityName,batchForm.settlementMonth);
    }
  } catch (error) {
    batchError.value = error instanceof Error ? error.message : "对账单生成失败，请重试";
  } finally {
    generating.value = false;
  }
}

// --- 4. 存量历史 Excel/CSV 迁移 ---
const legacyKind = ref<LegacyKind>("OPPORTUNITY");
const legacyRawText = ref("");
const legacyParsedRows = ref<ParsedLegacyImportRow[]>([]);
const legacyErrors = ref<string[]>([]);
const legacyPreviewResult = ref<any | null>(null);

function downloadLegacyTemplate() {
  downloadCsvFile(
    `legacy-${legacyKind.value.toLowerCase()}-template.csv`,
    legacyTemplates[legacyKind.value],
    []
  );
}

function handleLegacyCsvUpload(file: File) {
  const reader = new FileReader();
  reader.onload = () => {
    legacyRawText.value = String(reader.result || "");
    parseLegacyText();
  };
  reader.readAsText(file, "utf-8");
  return false;
}

function parseLegacyText() {
  const res = parseLegacyRowsFromTableText(legacyRawText.value, legacyKind.value);
  legacyParsedRows.value = res.rows;
  legacyErrors.value = res.errors;
  legacyPreviewResult.value = null;
}

async function runLegacyImport(previewOnly: boolean) {
  if (!legacyParsedRows.value.length) {
    ElMessage.warning("请先粘贴或上传有效的存量迁移数据");
    return;
  }
  legacyPreviewResult.value = await importReLegacyData({
    importKind: legacyKind.value,
    previewOnly,
    rows: legacyParsedRows.value
  });
  if (!previewOnly) {
    ElMessage.success(`正式迁入完成：成功 ${legacyPreviewResult.value.successCount} / ${legacyPreviewResult.value.totalCount} 条`);
  }
}

// --- 5. AI 经理洞察 & 导出合并报表 ---
async function askAiInsight() {
  if (!aiQuestion.value.trim()) return;
  aiInsight.value = await queryReAiManagerInsight(aiQuestion.value.trim());
}

function exportConsolidatedCsv() {
  if (!consolidatedReport.value) return;
  downloadCsvFile(
    `group-consolidated-${new Date().toISOString().slice(0, 10)}.csv`,
    ["门店/法人维度", "名称", "金额/签约GMV(元)", "联卖订单数"],
    [
      ["集团去重合计", "去重签约GMV", consolidatedReport.value.deduplicatedSignedGmv, consolidatedReport.value.deduplicatedOrderCount],
      ...(consolidatedReport.value.storeBreakdown || []).map((s) => ["门店分摊", `门店#${s.deptId}`, s.allocatedGmv, s.coopOrderCount]),
      ...Object.entries(consolidatedReport.value.legalEntityBreakdown || {}).map(([k, v]) => ["收款法人", k, v, "-"])
    ]
  );
}

onMounted(initData);
onBeforeUnmount(() => {
  chartInstance?.dispose();
  chartInstance = null;
});
</script>

<template>
  <section class="re-group-page">
    <div class="re-top-bar">
      <h2>{{pageLabel || "门店与集团经营"}}</h2>
      <el-button @click="refreshReconciliation">刷新数据</el-button>
    </div>

    <el-tabs :class="{'re-single-tab':handle}" v-model="activeTab" v-loading="loading">
      <!-- Tab 1: 跨店联卖与门店 OA -->
      <el-tab-pane v-if="showCoops || showOa" :label="`跨店联卖与门店 OA (${coops.length + oaItems.length})`" name="coop_oa">
        <el-row :gutter="14">
          <el-col v-if="showCoops" :xs="24" :lg="handle ? 24 : 12">
            <el-card shadow="never">
              <template #header>
                <div class="re-card-header">
                  <strong>跨店联卖分佣协作</strong>
                  <el-button v-if="permit('team')" type="primary" @click="openCoopModal">发起联卖</el-button>
                </div>
              </template>
              <el-table :data="pagedCoops" size="small" border>
                <el-table-column prop="opportunityId" label="机会ID" width="80" />
                <el-table-column prop="partnerDeptId" label="协作门店" width="90" />
                <el-table-column prop="partnerSplitPct" label="合作分成%" width="95" />
                <el-table-column label="状态" width="120"><template #default="{row}">{{statusLabels[row.coopStatus] || row.coopStatus}}</template></el-table-column>
                <el-table-column label="操作" width="130">
                  <template #default="{ row }">
                    <el-button v-for="action in row.allowedActions" :key="action" link type="primary" @click="handleDecideCoop(row,action)">{{actionLabels[action]}}</el-button>
                  </template>
                </el-table-column>
              </el-table>
              <ReTablePager v-model:page="coopPage" v-model:size="coopSize" :total="coopTotal" />
            </el-card>
          </el-col>
          <el-col v-if="showOa" :xs="24" :lg="handle ? 24 : 12">
            <ReOaApprovalCenter :mode="handle" :workflows="workflows" />
          </el-col>
        </el-row>
      </el-tab-pane>

      <!-- Tab 3: 集团政策树与多法人并账 -->
      <el-tab-pane v-if="showPolicies || showBatches" label="集团政策与多法人对账" name="policy_legal">
        <el-row :gutter="14">
          <el-col v-if="showPolicies" :xs="24" :lg="handle ? 24 : 12">
            <el-card shadow="never">
              <template #header>
                <div class="re-card-header">
                  <strong>组织政策规则配置（集团 → 区域 → 门店逐级继承）</strong>
                </div>
              </template>
              <el-form label-width="105px" size="small">
                <el-row :gutter="12">
                  <el-col :span="12">
                    <el-form-item label="适用层级">
                      <el-select v-model="policyForm.scopeLevel" style="width: 100%">
                        <el-option label="集团总部" value="HEADQUARTERS" />
                        <el-option label="区域 / 城市" value="CITY_REGION" />
                        <el-option label="门店 / 案场" value="STORE" />
                      </el-select>
                    </el-form-item>
                  </el-col>
                  <el-col :span="12">
                    <el-form-item label="适用组织">
                      <el-select v-model="policyForm.orgNodeId" filterable placeholder="选择组织节点" style="width: 100%">
                        <el-option v-for="d in policyOrgOptions" :key="d.id" :label="d.deptName" :value="d.id" />
                      </el-select>
                    </el-form-item>
                  </el-col>
                </el-row>
                <el-row :gutter="12">
                  <el-col :span="12">
                    <el-form-item label="业务规则项">
                      <el-select v-model="policyForm.policyKey" style="width: 100%" @change="syncPolicyValueFromTemplate">
                        <el-option v-for="tpl in POLICY_TEMPLATES" :key="tpl.key" :label="tpl.label" :value="tpl.key" />
                      </el-select>
                    </el-form-item>
                  </el-col>
                  <el-col :span="12">
                    <el-form-item :label="activePolicyTpl.valueLabel">
                      <el-switch
                        v-if="activePolicyTpl.kind === 'boolean'"
                        v-model="policyBoolVal"
                        active-text="强制开启"
                        inactive-text="不强制"
                      />
                      <el-input-number
                        v-else
                        v-model="policyNumVal"
                        :min="activePolicyTpl.min"
                        :max="activePolicyTpl.max"
                        style="width: 100%"
                      />
                    </el-form-item>
                  </el-col>
                </el-row>
                <el-form-item>
                  <el-button type="primary" @click="submitGroupPolicy">保存并发布规则</el-button>
                  <el-button plain @click="testResolveGroupPolicy">试算当前组织生效规则</el-button>
                </el-form-item>
              </el-form>
              <ReBusinessQueue v-if="handle" source="settings/policies" embedded/>
              <el-alert v-if="resolvedPolicyResult" type="success" :closable="false" style="margin-top: 10px">
                生效层级：{{ POLICY_SCOPE_LABELS[resolvedPolicyResult.scopeLevel] || resolvedPolicyResult.scopeLevel }} · 生效配置：{{ formatPolicyReadable(resolvedPolicyResult.policyKey, resolvedPolicyResult.policyJson) }}
              </el-alert>
            </el-card>
          </el-col>
          <el-col v-if="showBatches" :xs="24" :lg="handle ? 24 : 12">
            <el-card shadow="never">
              <template #header><strong>按月生成法人对账单</strong></template>
              <p class="re-reconcile-hint">按收款法人和币种归集已确认实收、已结算退款及佣金。抵房、抵账单列在来源明细中。</p>
              <el-form inline :disabled="generating" @submit.prevent="handleGenerateBatches">
                <el-form-item label="结算月"><el-date-picker v-model="batchForm.settlementMonth" type="month" value-format="YYYY-MM" :clearable="false" /></el-form-item>
                <el-form-item label="批次号"><el-input v-model="batchForm.batchNo" maxlength="64"/></el-form-item>
                <el-form-item><el-button type="primary" native-type="submit" :loading="generating">生成对账单</el-button></el-form-item>
              </el-form>
              <el-alert v-if="batchError" :title="batchError" type="error" :closable="false"/>
              <p v-if="generated && !legalEntityBatches.length" role="status">本月权限范围内没有待归集的单据，可切换结算月，或在下方查找已有批次。</p>
              <p v-if="generated && legalEntityBatches.length" role="status">批次 {{batchForm.batchNo}} 包含 {{legalEntityBatches.length}} 家法人。</p>
              <el-table v-if="legalEntityBatches.length" :data="pagedBatches" border>
                <el-table-column type="expand"><template #default="{row}"><ReLedgerPolicies :snapshot="row.appliedPoliciesJson"/></template></el-table-column>
                <el-table-column prop="legalEntityName" label="法人主体" min-width="150" />
                <el-table-column label="实收净额 / 佣金"><template #default="{row}">
                  <div v-for="t in readVoucherTotals(row.totalsByCurrencyJson)" :key="t.currency">{{voucherAmount(t.receipts,t.currency)}} / {{voucherAmount(t.commissions,t.currency)}}</div>
                  <span v-if="!readVoucherTotals(row.totalsByCurrencyJson).length">该批次未登记币种明细</span>
                </template></el-table-column>
                <el-table-column label="对账状态" width="130"><template #default="{row}">{{voucherStates[row.reconcileStatus] || row.reconcileStatus}}</template></el-table-column>
                <el-table-column label="来源" width="145"><template #default="{row}"><ReVoucherSources v-if="row.voucherKey" :batch="row"/><span v-else>历史汇总</span></template></el-table-column>
              </el-table>
              <ReTablePager v-if="legalEntityBatches.length" v-model:page="batchPage" v-model:size="batchSize" :total="batchTotal" />
              <el-button v-if="generated" link type="primary" @click="batchForm.batchNo = suggestedBatchNo(batchForm.settlementMonth)">使用新批次号</el-button>
              <ReAccountingPeriods v-if="handle" ref="periodsView"/>
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>

      <!-- Tab 4: 存量数据 Excel/CSV 批量迁入 -->
      <el-tab-pane v-if="showImports" label="存量历史迁入" name="legacy">
        <el-card shadow="never">
          <div class="re-toolbar" style="margin-bottom: 10px; justify-content: space-between">
            <div class="re-toolbar">
              <el-radio-group v-model="legacyKind" size="small" @change="legacyRawText='';legacyParsedRows=[];legacyPreviewResult=null;legacyErrors=[]">
                <el-radio-button value="OPPORTUNITY">存量购房机会</el-radio-button>
                <el-radio-button value="UNIT">房源及价表</el-radio-button>
                <el-radio-button value="VISIT">未完预约</el-radio-button>
                <el-radio-button value="COMMISSION_OPENING">未结佣与期初余额</el-radio-button>
              </el-radio-group>
              <el-button size="small" @click="downloadLegacyTemplate">下载模板 CSV</el-button>
              <el-upload :show-file-list="false" accept=".csv,.tsv,.txt" :before-upload="handleLegacyCsvUpload">
                <el-button size="small" type="primary" plain>上传 CSV 文件</el-button>
              </el-upload>
            </div>
            <div class="re-toolbar">
              <el-button size="small" :disabled="!legacyParsedRows.length" @click="runLegacyImport(true)">
                预检（{{ legacyParsedRows.length }} 条）
              </el-button>
              <el-button size="small" type="success" :disabled="!legacyPreviewResult" @click="runLegacyImport(false)">
                确认正式迁入
              </el-button>
            </div>
          </div>
          <el-input
            v-model="legacyRawText"
            type="textarea"
            :rows="5"
            :placeholder="'粘贴带表头的 Excel 内容：' + legacyTemplates[legacyKind].join('、')"
            @input="parseLegacyText"
          />
          <el-alert v-if="legacyErrors.length" type="error" :closable="false" style="margin-top: 8px">
            {{ legacyErrors.join("；") }}
          </el-alert>
          <el-alert v-if="legacyPreviewResult" type="success" :closable="false" style="margin-top: 8px">
            {{ legacyPreviewResult.status === "PREVIEWED" ? "预检" : "迁入" }}：新增 {{ legacyPreviewResult.successCount }} 条，已处理 {{ legacyPreviewResult.skippedCount }} 条，共 {{ legacyPreviewResult.totalCount }} 条。核对金额 {{ legacyPreviewResult.reconciledAmount }} 元。行号从首条数据起算。
            {{ legacyPreviewResult.errorSummary ? `· ${legacyPreviewResult.errorSummary}` : "" }}
          </el-alert>
        </el-card>
        <ReBusinessQueue v-if="handle" source="settings/imports" embedded/>
      </el-tab-pane>

      <!-- Tab 5: 集团去重合并经营看板 (ECharts + AI 洞察) -->
      <el-tab-pane v-if="showDashboard" label="集团去重经营看板" name="dashboard">
        <div class="re-toolbar" style="margin-bottom: 12px; justify-content: flex-end">
          <el-button @click="exportConsolidatedCsv">导出经营汇总 CSV</el-button>
        </div>
        <el-row v-if="consolidatedReport" :gutter="12" style="margin-bottom: 14px">
          <el-col :xs="12" :md="6">
            <el-card shadow="never">
              <div class="re-muted">集团去重成交单</div>
              <div class="re-kpi">{{ consolidatedReport.deduplicatedOrderCount }} 单</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :md="6">
            <el-card shadow="never">
              <div class="re-muted">去重签约 GMV</div>
              <div class="re-kpi">{{ formatExactMoney(consolidatedReport.deduplicatedSignedGmv) }}</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :md="6">
            <el-card shadow="never">
              <div class="re-muted">累计实收</div>
              <div class="re-kpi">{{ formatExactMoney(consolidatedReport.totalReceipts) }}</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :md="6">
            <el-card shadow="never">
              <div class="re-muted">净应发佣金</div>
              <div class="re-kpi">{{ formatExactMoney(consolidatedReport.totalNetCommissions) }}</div>
            </el-card>
          </el-col>
        </el-row>

        <el-row :gutter="14">
          <el-col :xs="24" :lg="14">
            <el-card shadow="never">
              <template #header><strong>门店去重分摊 GMV 分布（联卖按分成比例拆分，杜绝重复统计）</strong></template>
              <div ref="chartContainerRef" style="width: 100%; height: 280px" />
            </el-card>
          </el-col>
          <el-col :xs="24" :lg="10">
            <el-card shadow="never">
              <template #header><strong>AI 经营洞察（遵循个人隐私权限）</strong></template>
              <div class="re-toolbar" style="margin-bottom: 10px">
                <el-input v-model="aiQuestion" placeholder="输入经营分析问题..." style="flex: 1" />
                <el-button type="primary" @click="askAiInsight">提问</el-button>
              </div>
              <div v-if="aiInsight" style="line-height: 1.7">
                <p>{{ aiInsight.answer }}</p>
                <div class="re-muted">
                  纳入公开样本 {{ aiInsight.includedPublicCount }} 组，隐私脱敏 {{ aiInsight.redactedSummaryOnlyCount }} 组
                </div>
              </div>
            </el-card>
          </el-col>
        </el-row>
        <el-alert v-if="consolidatedReport?.unassignedOrderCount" type="warning" :closable="false" :title="`有 ${consolidatedReport.unassignedOrderCount} 笔成交需要核实门店，合计 ${formatExactMoney(consolidatedReport.unassignedSignedGmv)} 元`"/>
        <ReBusinessQueue v-if="consolidatedReport?.unassignedOrderCount && permit('governance')" source="analytics/ownership" embedded/>
      </el-tab-pane>
    </el-tabs>

    <!-- 跨店联卖弹窗 -->
    <el-dialog v-model="coopDialogVisible" title="发起跨店联卖协作" width="480px" align-center>
      <el-form label-width="100px">
        <el-form-item label="客户机会">
          <el-select v-model="coopForm.opportunityId" filterable style="width: 100%">
            <el-option v-for="o in store.opportunities" :key="o.id" :label="`${o.title} (${o.opportunityCode})`" :value="o.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="协作顾问">
          <el-select v-model="coopForm.partnerUserId" filterable remote :remote-method="searchPartners" placeholder="搜索顾问或门店" style="width: 100%">
            <el-option v-for="u in members" :key="u.id" :label="`${u.deptName} · ${u.label}`" :value="u.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="对方分佣(%)"><el-input-number v-model="coopForm.partnerSplitPct" :min="1" :max="99" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="coopDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitCoop">发起协作</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.re-reconcile-hint { color: var(--el-text-color-regular); margin: 0 0 14px; }
.re-top-bar,
.re-card-header,
.re-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-top-bar,
.re-card-header {
  justify-content: space-between;
}

.re-top-bar {
  margin-bottom: 14px;
}

.re-top-bar h2 {
  margin: 0;
}

.re-kpi {
  font-size: 20px;
  font-weight: 600;
  color: #0f172a;
  margin-top: 4px;
}

.re-muted {
  color: #64748b;
  font-size: 13px;
}

.re-oa-header,
.re-oa-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.re-oa-header {
  justify-content: space-between;
}
</style>
