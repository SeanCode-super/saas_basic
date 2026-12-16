<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { useAuthStore } from "@/stores/modules/auth";
import {
  dispatchDormantWakeupTasks,
  getAiIntentGrading,
  getDormantWakeupCandidates,
  getFeedRoiDashboard,
  getGoldenRescueRadar,
  getTeamCallPlaybook,
  getVisitConversionRadar,
  rescueReassignLead,
  saveAdChannelBudget,
  type AiIntentGradingResponse,
  type ChannelRoiRow,
  type DormantWakeupResponse,
  type FeedRoiDashboardResponse,
  type GoldenRescueResponse,
  type TeamCallPlaybookResponse,
  type VisitConversionResponse
} from "@/api/modules/real-estate-feed-ai";
import ReTablePager from "./ReTablePager.vue";
import { useClientPagination } from "./useTablePagination";
import ReCallDeepAnalysisDrawer from "./ReCallDeepAnalysisDrawer.vue";
import ReAiStandardsConfigPanel from "./ReAiStandardsConfigPanel.vue";

const router = useRouter();
const authStore = useAuthStore();
const isCompanyAdmin = computed(
  () =>
    authStore.hasPermission("biz_real_estate:governance") ||
    authStore.currentUser?.username === "admin"
);
const isTeamManager = computed(
  () =>
    isCompanyAdmin.value ||
    authStore.hasPermission("biz_real_estate:manage") ||
    authStore.hasPermission("biz_real_estate:assign") ||
    authStore.hasPermission("biz_real_estate:lead_dispatch")
);

const activeTab = ref<"roi" | "rescue" | "visit" | "grading" | "wakeup" | "playbook" | "standards">("roi");
const loading = ref(false);
const playbook = ref<TeamCallPlaybookResponse | null>(null);
const visitRadar = ref<VisitConversionResponse | null>(null);
const { page: visitPage, size: visitSize, total: visitTotal, pagedRows: pagedVisitLeads } = useClientPagination(
  () => visitRadar.value?.leads || [],
  10
);
const deepDrawerVisible = ref(false);
const deepCallId = ref<number | undefined>(undefined);
function openDeepCall(id: number) {
  deepCallId.value = id;
  deepDrawerVisible.value = true;
}

// --- 1. 信息流 ROI 归因 ---
const roi = ref<FeedRoiDashboardResponse | null>(null);
const budgetModalVisible = ref(false);
const budgetSaving = ref(false);
const budgetForm = reactive({
  budgetMonth: new Date().toISOString().slice(0, 7),
  channelCode: "",
  channelName: "",
  platformName: "抖音巨量",
  monthlySpend: 50000,
  reportedLeads: 300,
  remark: ""
});

// --- 2. 黄金 5 分钟首呼抢救 + 赛马配客 ---
const rescue = ref<GoldenRescueResponse | null>(null);
const reassigningId = ref<number | null>(null);
const { page: rescuePage, size: rescueSize, total: rescueTotal, pagedRows: pagedRescueLeads } = useClientPagination(
  () => rescue.value?.rescueLeads || [],
  10
);

// --- 3. AI 录音/微信自动 A+ 分级 ---
const grading = ref<AiIntentGradingResponse | null>(null);
const gradeFilter = ref<"ALL" | "A+" | "A" | "B" | "C">("ALL");
const filteredGrades = computed(() => {
  const list = grading.value?.items || [];
  if (gradeFilter.value === "ALL") return list;
  return list.filter((i) => i.grade === gradeFilter.value);
});
const { page: gradePage, size: gradeSize, total: gradeTotal, pagedRows: pagedGrades } = useClientPagination(
  filteredGrades,
  10
);

// --- 4. 沉睡老客 AI 二次淘金唤醒 ---
const wakeup = ref<DormantWakeupResponse | null>(null);
const wakeupLoading = ref(false);
const wakeupDispatching = ref(false);
const selectedWakeupIds = ref<number[]>([]);
const wakeupQuery = reactive({
  triggerType: "DISCOUNT_SPECIAL",
  projectName: "",
  hookDetail: ""
});
const { page: wakeupPage, size: wakeupSize, total: wakeupTotal, pagedRows: pagedWakeups } = useClientPagination(
  () => wakeup.value?.leads || [],
  10
);

function fmtMoney(n?: number): string {
  return "¥" + Number(n || 0).toLocaleString("zh-CN", { maximumFractionDigits: 0 });
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(`${label}已复制，可直接发给客户微信/短信`);
  } catch {
    ElMessage.info(text);
  }
}

async function loadAll() {
  loading.value = true;
  try {
    const [r1, r2, r3, r4, r5, r6] = await Promise.all([
      getFeedRoiDashboard(),
      getGoldenRescueRadar(),
      getAiIntentGrading(),
      getDormantWakeupCandidates({ ...wakeupQuery }),
      getTeamCallPlaybook(),
      getVisitConversionRadar()
    ]);
    roi.value = r1;
    rescue.value = r2;
    grading.value = r3;
    wakeup.value = r4;
    playbook.value = r5;
    visitRadar.value = r6;
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "加载信息流 AI 引擎数据失败");
  } finally {
    loading.value = false;
  }
}

function openBudgetModal(row?: ChannelRoiRow) {
  if (row) {
    Object.assign(budgetForm, {
      budgetMonth: row.budgetMonth,
      channelCode: row.channelCode,
      channelName: row.channelName,
      platformName: row.platformName,
      monthlySpend: Number(row.monthlySpend || 0),
      reportedLeads: row.totalLeads,
      remark: row.remark || ""
    });
  } else {
    Object.assign(budgetForm, {
      budgetMonth: roi.value?.budgetMonth || new Date().toISOString().slice(0, 7),
      channelCode: "",
      channelName: "",
      platformName: "抖音巨量",
      monthlySpend: 50000,
      reportedLeads: 300,
      remark: ""
    });
  }
  budgetModalVisible.value = true;
}

async function submitBudget() {
  if (!budgetForm.channelName.trim()) {
    ElMessage.warning("请填写信息流计划名称");
    return;
  }
  budgetSaving.value = true;
  try {
    roi.value = await saveAdChannelBudget({ ...budgetForm });
    ElMessage.success("信息流投放计划花费已更新，AI 已重新计算渠道 ROI");
    budgetModalVisible.value = false;
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "保存失败");
  } finally {
    budgetSaving.value = false;
  }
}

async function handleRescueReassign(oppId: number, targetUserId?: number) {
  if (!targetUserId) {
    ElMessage.warning("暂无可改派的目标顾问");
    return;
  }
  reassigningId.value = oppId;
  try {
    const res = await rescueReassignLead(oppId, targetUserId);
    await copyText(res.icebreakerScript, `已抢救改派给「${res.newOwnerName}」，破冰话术`);
    rescue.value = await getGoldenRescueRadar();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "改派失败");
  } finally {
    reassigningId.value = null;
  }
}

async function runWakeupScan() {
  wakeupLoading.value = true;
  try {
    wakeup.value = await getDormantWakeupCandidates({ ...wakeupQuery });
    ElMessage.success(`AI 已捞出 ${wakeup.value.matchedCount} 组高匹配沉睡老客`);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "扫描失败");
  } finally {
    wakeupLoading.value = false;
  }
}

function handleWakeupSelect(rows: any[]) {
  selectedWakeupIds.value = rows.map((r) => r.opportunityId);
}

async function dispatchWakeup(ids?: number[]) {
  const target = ids && ids.length ? ids : selectedWakeupIds.value;
  if (!target.length) {
    ElMessage.warning("请先勾选要唤醒的沉睡老客");
    return;
  }
  wakeupDispatching.value = true;
  try {
    const res = await dispatchDormantWakeupTasks({
      opportunityIds: target,
      triggerLabel: wakeup.value?.triggerLabel,
      projectName: wakeupQuery.projectName,
      hookDetail: wakeupQuery.hookDetail
    });
    ElMessage.success(res.message);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || "下发失败");
  } finally {
    wakeupDispatching.value = false;
  }
}

onMounted(() => void loadAll());
</script>

<template>
  <div v-loading="loading" class="re-feed-ai-hub">
    <el-tabs v-model="activeTab" type="border-card">
      <!-- 1. 信息流 30 万 ROI 归因与止损看板 -->
      <el-tab-pane label="① 信息流 ROI 归因与止损" name="roi">
        <div class="hub-top-bar">
          <el-alert
            v-if="roi"
            :title="roi.aiExecutiveSummary"
            type="warning"
            show-icon
            :closable="false"
            style="flex: 1"
          />
          <el-button v-if="isCompanyAdmin" type="primary" @click="openBudgetModal()">+ 录入/调整投放花费</el-button>
        </div>

        <el-row v-if="roi" :gutter="12" style="margin: 12px 0">
          <el-col :xs="12" :md="6">
            <el-card shadow="never" class="kpi-card">
              <div class="k-lbl">本月信息流总花费 ({{ roi.budgetMonth }})</div>
              <div class="k-val">{{ fmtMoney(roi.totalMonthlySpend) }}</div>
              <div class="k-sub">共 {{ roi.channels.length }} 个在投计划</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :md="6">
            <el-card shadow="never" class="kpi-card">
              <div class="k-lbl">信息流总线索 / 单条均价 (CPL)</div>
              <div class="k-val">{{ roi.totalLeads }} 条</div>
              <div class="k-sub">综合均价 {{ fmtMoney(roi.avgCostPerLead) }} / 条</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :md="6">
            <el-card shadow="never" class="kpi-card">
              <div class="k-lbl">当前成单 / 转化率 / 单均获客成本</div>
              <div class="k-val danger">{{ roi.totalDeals }} 单 ({{ roi.overallConversionPct }}%)</div>
              <div class="k-sub">单均获客成本 {{ fmtMoney(roi.avgCostPerDeal) }} / 单</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :md="6">
            <el-card shadow="never" class="kpi-card">
              <div class="k-lbl">AI 提效目标转化率 & 预计增量</div>
              <div class="k-val ok">{{ roi.targetConversionPct }}% (+{{ roi.projectedExtraDeals }} 单/月)</div>
              <div class="k-sub">同等预算单均获客成本可压降 35%~45%</div>
            </el-card>
          </el-col>
        </el-row>

        <el-table :data="roi?.channels || []" size="small" border>
          <el-table-column label="投放计划 / 平台" min-width="200">
            <template #default="{ row }">
              <strong>{{ row.channelName }}</strong>
              <div class="muted">{{ row.platformName }} · {{ row.channelCode }}</div>
            </template>
          </el-table-column>
          <el-table-column label="月花费 / 线索数" width="150">
            <template #default="{ row }">
              <div><strong>{{ fmtMoney(row.monthlySpend) }}</strong></div>
              <div class="muted">{{ row.totalLeads }} 条 (均价 {{ fmtMoney(row.costPerLead) }})</div>
            </template>
          </el-table-column>
          <el-table-column label="真实接通 / 有效通时率" width="165">
            <template #default="{ row }">
              <div>接通 {{ row.connectRatePct }}%</div>
              <div class="muted">有效通时(≥30秒) {{ row.validCallRatePct }}%</div>
            </template>
          </el-table-column>
          <el-table-column label="AI 真意向率" width="110">
            <template #default="{ row }">
              <strong :style="{ color: row.highIntentRatePct >= 20 ? '#16a34a' : row.highIntentRatePct < 10 ? '#dc2626' : '#d97706' }">
                {{ row.highIntentRatePct }}%
              </strong>
            </template>
          </el-table-column>
          <el-table-column label="成单 / 单均成本(CAC)" width="155">
            <template #default="{ row }">
              <div><strong>{{ row.dealCount }} 单</strong> (带看 {{ row.visitCount }})</div>
              <div class="muted">CAC {{ fmtMoney(row.costPerDeal) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="AI 投放止损/扩量决策" min-width="270">
            <template #default="{ row }">
              <el-tag :type="row.aiDecisionType" size="small" effect="dark" style="margin-bottom: 4px">
                {{ row.aiDecision }}
              </el-tag>
              <div style="font-size: 12px; color: #334155">{{ row.aiReason }}</div>
            </template>
          </el-table-column>
          <el-table-column v-if="isCompanyAdmin" label="操作" width="85" fixed="right">
            <template #default="{ row }">
              <el-button size="small" link type="primary" @click="openBudgetModal(row)">调预算</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- 2. 黄金 5 分钟首呼抢救 + 销冠赛马配客 -->
      <el-tab-pane :label="`② 黄金5分钟首呼抢救 (${rescue?.totalAtRisk || 0})`" name="rescue">
        <el-alert
          v-if="rescue"
          :title="rescue.aiSummary"
          :type="rescue.criticalOver5Min > 0 ? 'error' : 'success'"
          show-icon
          :closable="false"
          style="margin-bottom: 12px"
        />

        <!-- 销冠赛马配客推荐条 -->
        <div v-if="rescue?.horseRaceRanking?.length" class="horse-strip">
          <div class="horse-title">🏇 AI 顾问赛马配客榜（按真实有效通时率实时推荐）：</div>
          <div class="horse-list">
            <el-tag
              v-for="(h, idx) in rescue.horseRaceRanking.slice(0, 5)"
              :key="h.advisorUserId"
              :type="idx === 0 ? 'danger' : idx < 3 ? 'success' : 'info'"
              effect="light"
              size="default"
            >
              #{{ idx + 1 }} {{ h.advisorName }} · {{ h.horseScore }}分 (有效通时率 {{ h.validRatePct }}% · 在跟 {{ h.activeLeads }} 客)
            </el-tag>
          </div>
        </div>

        <el-table :data="pagedRescueLeads" size="small" border>
          <el-table-column label="新进信息流客户" min-width="175">
            <template #default="{ row }">
              <el-button link type="primary" @click="router.push('/apps/real_estate/customers/opportunities/' + row.opportunityId)">
                <strong>{{ row.customerName }}</strong>
              </el-button>
              <div class="muted">{{ row.phoneMasked }} · {{ row.sourceChannel }}</div>
            </template>
          </el-table-column>
          <el-table-column label="超时与首呼状态" width="175">
            <template #default="{ row }">
              <el-tag :type="row.urgencyLevel === 'CRITICAL' ? 'danger' : 'warning'" size="small" effect="dark">
                已等待 {{ row.elapsedMinutes }} 分钟
              </el-tag>
              <div class="muted" style="margin-top: 3px">{{ row.rescueStatus }}</div>
            </template>
          </el-table-column>
          <el-table-column label="当前归属 → AI 推荐抢救销冠" min-width="215">
            <template #default="{ row }">
              <div>当前：<strong>{{ row.ownerUserName }}</strong></div>
              <div style="color: #2563eb; font-size: 12px">建议改派：<strong>{{ row.recommendedAdvisorName }}</strong> ({{ row.recommendedReason }})</div>
            </template>
          </el-table-column>
          <el-table-column label="AI 未接/挂断破冰微信钩子" min-width="280">
            <template #default="{ row }">
              <div class="script-preview">{{ row.aiIcebreakerWechat }}</div>
            </template>
          </el-table-column>
          <el-table-column label="抢救动作" width="185" fixed="right">
            <template #default="{ row }">
              <el-button size="small" link type="primary" @click="copyText(row.aiIcebreakerWechat, 'AI破冰微信钩子')">
                复制破冰微信
              </el-button>
              <el-button
                v-if="isTeamManager && row.recommendedAdvisorId && row.recommendedAdvisorId !== row.ownerUserId"
                size="small"
                type="danger"
                plain
                :loading="reassigningId === row.opportunityId"
                @click="handleRescueReassign(row.opportunityId, row.recommendedAdvisorId)"
              >
                抢救改派
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="rescuePage" v-model:size="rescueSize" :total="rescueTotal" />
      </el-tab-pane>

      <!-- 3. AI 听录音/读微信自动 A+ 必成客分级 -->
      <el-tab-pane :label="`③ 录音微信自动 A+ 必成榜 (${grading?.aPlusCount || 0})`" name="grading">
        <el-alert
          v-if="grading"
          :title="grading.aiSummary"
          type="info"
          show-icon
          :closable="false"
          style="margin-bottom: 12px"
        />

        <div style="margin-bottom: 10px">
          <el-radio-group v-model="gradeFilter" size="small">
            <el-radio-button value="ALL">全部 ({{ grading?.totalScanned || 0 }})</el-radio-button>
            <el-radio-button value="A+">🔥 A+ 必成红标 ({{ grading?.aPlusCount || 0 }})</el-radio-button>
            <el-radio-button value="A">⭐ A 高潜 ({{ grading?.aCount || 0 }})</el-radio-button>
            <el-radio-button value="B">📌 B 培育 ({{ grading?.bCount || 0 }})</el-radio-button>
            <el-radio-button value="C">⏳ C 观望 ({{ grading?.cCount || 0 }})</el-radio-button>
          </el-radio-group>
        </div>

        <el-table :data="pagedGrades" size="small" border>
          <el-table-column label="AI 意向分级" width="145">
            <template #default="{ row }">
              <el-tag
                :type="row.grade === 'A+' ? 'danger' : row.grade === 'A' ? 'warning' : row.grade === 'B' ? 'primary' : 'info'"
                effect="dark"
                size="small"
              >
                {{ row.gradeLabel }} · {{ row.aiScore }}分
              </el-tag>
              <div v-if="row.hasRiskAlert" style="color: #dc2626; font-size: 11px; margin-top: 3px">🚨 含防飞单预警</div>
            </template>
          </el-table-column>
          <el-table-column label="客户 / 顾问" width="165">
            <template #default="{ row }">
              <el-button link type="primary" @click="router.push('/apps/real_estate/customers/opportunities/' + row.opportunityId)">
                <strong>{{ row.customerName }}</strong>
              </el-button>
              <div class="muted">{{ row.ownerUserName }} · {{ row.sourceLabel }}</div>
            </template>
          </el-table-column>
          <el-table-column label="AI 捕捉的硬成交信号（来自真实录音与微信）" min-width="290">
            <template #default="{ row }">
              <div style="display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 4px">
                <el-tag v-for="sig in row.buyingSignals" :key="sig" size="small" type="success" effect="plain">
                  {{ sig }}
                </el-tag>
              </div>
              <div class="muted">{{ row.evidenceSnippet }}</div>
            </template>
          </el-table-column>
          <el-table-column label="AI 推进动作建议" min-width="210">
            <template #default="{ row }">{{ row.recommendedAction }}</template>
          </el-table-column>
          <el-table-column label="操作" width="145" fixed="right">
            <template #default="{ row }">
              <el-button size="small" link type="primary" @click="copyText(row.closingScript, 'AI逼定微信话术')">
                复制逼定话术
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="gradePage" v-model:size="gradeSize" :total="gradeTotal" />
      </el-tab-pane>

      <!-- 4. 沉睡老客 AI 二次淘金唤醒 -->
      <el-tab-pane label="④ 沉睡老客 AI 二次淘金" name="wakeup">
        <el-card shadow="never" style="margin-bottom: 12px; background: #f8fafc">
          <div class="wakeup-bar">
            <el-select v-model="wakeupQuery.triggerType" style="width: 210px">
              <el-option label="合作楼盘内部特价 / 工抵房直降" value="DISCOUNT_SPECIAL" />
              <el-option label="新开楼栋加推 / 稀缺好楼层" value="NEW_LAUNCH" />
              <el-option label="首付比例 / 房贷利率政策利好" value="POLICY_RATE" />
            </el-select>
            <el-input v-model="wakeupQuery.projectName" placeholder="触发楼盘名称" style="width: 180px" />
            <el-input v-model="wakeupQuery.hookDetail" placeholder="具体利好钩子（如：直降35万、送车位）" style="flex: 1; min-width: 240px" />
            <el-button type="primary" :loading="wakeupLoading" @click="runWakeupScan">AI 扫描匹配老客</el-button>
            <el-button type="success" :loading="wakeupDispatching" @click="dispatchWakeup()">
              批量下发唤醒任务 ({{ selectedWakeupIds.length }})
            </el-button>
          </div>
          <div v-if="wakeup" style="margin-top: 8px; font-size: 13px; color: #16a34a; font-weight: 600">
            💡 {{ wakeup.estimatedValueHint }}
          </div>
        </el-card>

        <el-table :data="pagedWakeups" size="small" border @selection-change="handleWakeupSelect">
          <el-table-column type="selection" width="44" />
          <el-table-column label="历史沉睡老客" width="165">
            <template #default="{ row }">
              <el-button link type="primary" @click="router.push('/apps/real_estate/customers/opportunities/' + row.opportunityId)">
                <strong>{{ row.customerName }}</strong>
              </el-button>
              <div class="muted">{{ row.ownerUserName }} · 沉睡 {{ row.dormantDays }} 天</div>
            </template>
          </el-table-column>
          <el-table-column label="匹配度" width="95">
            <template #default="{ row }">
              <el-tag :type="row.matchScore >= 90 ? 'danger' : 'warning'" size="small" effect="dark">
                {{ row.matchScore }}分
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="历史对话记忆锚点 & 唤醒理由" min-width="240">
            <template #default="{ row }">
              <div style="font-weight: 600; color: #1e293b">{{ row.memoryAnchor }}</div>
              <div class="muted">{{ row.wakeupHookReason }}</div>
            </template>
          </el-table-column>
          <el-table-column label="AI 定制带记忆唤醒微信话术" min-width="300">
            <template #default="{ row }">
              <div class="script-preview">{{ row.aiWakeupWechatScript }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="160" fixed="right">
            <template #default="{ row }">
              <el-button size="small" link type="primary" @click="copyText(row.aiWakeupWechatScript, 'AI老客唤醒话术')">
                复制话术
              </el-button>
              <el-button size="small" link type="success" @click="dispatchWakeup([row.opportunityId])">
                派发提醒
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="wakeupPage" v-model:size="wakeupSize" :total="wakeupTotal" />
      </el-tab-pane>

      <!-- 5. 团队纵向录音基因库：高频抗性 TOP 榜 + 销冠金句库 + 顾问辅导矩阵 -->
      <el-tab-pane label="⑤ 录音销冠基因与抗性库" name="playbook">
        <el-alert
          v-if="playbook"
          :title="playbook.aiPlaybookSummary"
          type="success"
          show-icon
          :closable="false"
          style="margin-bottom: 12px"
        />

        <el-row :gutter="14" style="margin-bottom: 14px">
          <el-col :xs="24" :lg="11">
            <el-card shadow="never">
              <template #header><strong>客户高频隐性抗性 TOP 榜 & AI 标准化解策略</strong></template>
              <el-table :data="playbook?.topObjections || []" size="small" border>
                <el-table-column prop="objectionName" label="高频抗性" min-width="150" />
                <el-table-column label="占比" width="80">
                  <template #default="{ row }">
                    <strong style="color: #dc2626">{{ row.sharePct }}%</strong>
                  </template>
                </el-table-column>
                <el-table-column prop="aiCounterStrategy" label="AI 标准化解策略" min-width="200" />
              </el-table>
            </el-card>
          </el-col>
          <el-col :xs="24" :lg="13">
            <el-card shadow="never">
              <template #header><strong>🏆 销冠实战高分金句库（从真实高分录音自动沉淀）</strong></template>
              <el-empty v-if="!playbook?.championQuotes?.length" description="暂未沉淀高分录音金句，同步通话录音后自动提炼" />
              <div v-for="(q, idx) in playbook?.championQuotes || []" :key="idx" class="quote-row">
                <div class="q-head">
                  <el-tag size="small" type="success" effect="dark">{{ q.scenarioTag }}</el-tag>
                  <span class="muted">来自销冠：{{ q.advisorName }} (本通 {{ q.callScore }} 分)</span>
                  <div>
                    <el-button size="small" link type="primary" @click="copyText(q.quoteText, '销冠实战金句')">复制金句</el-button>
                    <el-button size="small" link type="success" @click="openDeepCall(q.callId)">看原录音解剖</el-button>
                  </div>
                </div>
                <div class="q-text">“{{ q.quoteText }}”</div>
              </div>
            </el-card>
          </el-col>
        </el-row>

        <el-card shadow="never">
          <template #header><strong>销售顾问 SOP 能力诊断与定向辅导矩阵</strong></template>
          <el-table :data="playbook?.advisorCoachingBoard || []" size="small" border>
            <el-table-column prop="advisorName" label="销售顾问" width="120" />
            <el-table-column prop="analyzedCalls" label="剖析通次" width="90" />
            <el-table-column label="平均 SOP 得分" width="120">
              <template #default="{ row }">
                <strong :style="{ color: row.avgSopScore >= 80 ? '#16a34a' : row.avgSopScore >= 60 ? '#d97706' : '#dc2626' }">
                  {{ row.avgSopScore }} 分
                </strong>
              </template>
            </el-table-column>
            <el-table-column label="顾问开口占比" width="115">
              <template #default="{ row }">{{ row.avgTalkPct }}%</template>
            </el-table-column>
            <el-table-column prop="topStrength" label="核心优势动作" width="150" />
            <el-table-column prop="biggestWeakness" label="最大失分短板" width="150" />
            <el-table-column prop="coachingAdvice" label="AI 晨会定向辅导建议" min-width="240" />
          </el-table>
        </el-card>
      </el-tab-pane>

      <!-- 6. 多模型统一 AI 分析标准与底层话术知识库 -->
      <el-tab-pane label="⑥ AI分析标准与底层话术库" name="standards">
        <ReAiStandardsConfigPanel />
      </el-tab-pane>

      <!-- 7. AI 邀约带看攻坚（真实把客户约出来完成带看） -->
      <el-tab-pane :label="`⑦ AI邀约带看攻坚 (${visitRadar?.readyToPushCount || 0})`" name="visit">
        <el-alert
          v-if="visitRadar"
          :title="visitRadar.aiSummary"
          type="success"
          show-icon
          :closable="false"
          style="margin-bottom: 12px"
        />
        <el-row v-if="visitRadar" :gutter="10" style="margin-bottom: 12px">
          <el-col :xs="12" :md="6">
            <el-card shadow="never" class="kpi-card">
              <div class="k-lbl">怕超预算 / 怕白跑</div>
              <div class="k-val danger">{{ visitRadar.blockerBudgetCount }} 组</div>
              <div class="k-sub">先发2套低总价一房一价表</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :md="6">
            <el-card shadow="never" class="kpi-card">
              <div class="k-lbl">家人意见未统一</div>
              <div class="k-val">{{ visitRadar.blockerFamilyCount }} 组</div>
              <div class="k-sub">打包实拍视频+周末家庭约看</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :md="6">
            <el-card shadow="never" class="kpi-card">
              <div class="k-lbl">嫌麻烦 / 没时间出门</div>
              <div class="k-val">{{ visitRadar.blockerTimeCount }} 组</div>
              <div class="k-sub">专车点对点 + 30分钟极速看</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :md="6">
            <el-card shadow="never" class="kpi-card">
              <div class="k-lbl">怕推销 / 防备心强</div>
              <div class="k-val ok">{{ visitRadar.blockerDefenseCount }} 组</div>
              <div class="k-sub">承诺绝不逼单 · 多盘客观横评</div>
            </el-card>
          </el-col>
        </el-row>

        <el-table :data="pagedVisitLeads" size="small" border>
          <el-table-column label="未到访客户" min-width="155">
            <template #default="{ row }">
              <el-button link type="primary" @click="router.push('/apps/real_estate/customers/opportunities/' + row.opportunityId)">
                <strong>{{ row.customerName }}</strong>
              </el-button>
              <div class="muted">{{ row.phoneMasked }} · {{ row.ownerUserName }}</div>
            </template>
          </el-table-column>
          <el-table-column label="约看优先级 / 真实卡点" width="185">
            <template #default="{ row }">
              <el-tag :type="row.visitPriorityScore >= 80 ? 'danger' : 'warning'" size="small" effect="dark">
                约看分 {{ row.visitPriorityScore }} · {{ row.blockerLabel }}
              </el-tag>
              <div class="muted" style="margin-top: 3px">{{ row.blockerEvidence }}</div>
            </template>
          </el-table-column>
          <el-table-column label="AI 破冰邀约钩子" min-width="200">
            <template #default="{ row }">
              <div style="font-size: 12.5px; color: #0f172a; font-weight: 500">{{ row.recommendedVisitHook }}</div>
            </template>
          </el-table-column>
          <el-table-column label="一键约看定制微信话术" min-width="280">
            <template #default="{ row }">
              <div class="script-preview">{{ row.tailoredInviteWechatScript }}</div>
            </template>
          </el-table-column>
          <el-table-column label="攻坚动作" width="115" fixed="right">
            <template #default="{ row }">
              <el-button size="small" type="primary" plain @click="copyText(row.tailoredInviteWechatScript, '定制约看微信话术')">
                复制约看话术
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="visitPage" v-model:size="visitSize" :total="visitTotal" />
      </el-tab-pane>
    </el-tabs>

    <ReCallDeepAnalysisDrawer v-model="deepDrawerVisible" :call-id="deepCallId" />

    <!-- 录入/调整信息流计划花费弹窗 -->
    <el-dialog v-model="budgetModalVisible" title="录入 / 调整信息流月度投放花费" width="480px">
      <el-form label-width="110px" size="small">
        <el-form-item label="投放月份">
          <el-input v-model="budgetForm.budgetMonth" placeholder="YYYY-MM" />
        </el-form-item>
        <el-form-item label="投放平台">
          <el-select v-model="budgetForm.platformName" style="width: 100%">
            <el-option label="抖音巨量" value="抖音巨量" />
            <el-option label="微信朋友圈" value="微信朋友圈" />
            <el-option label="百度搜索" value="百度搜索" />
            <el-option label="小红书聚光" value="小红书聚光" />
            <el-option label="贝壳/安居客端口" value="贝壳/安居客端口" />
          </el-select>
        </el-form-item>
        <el-form-item label="计划名称" required>
          <el-input v-model="budgetForm.channelName" placeholder="如：抖音-海淀学区三居信息流" />
        </el-form-item>
        <el-form-item label="当月花费(元)" required>
          <el-input-number v-model="budgetForm.monthlySpend" :min="0" :step="10000" style="width: 100%" />
        </el-form-item>
        <el-form-item label="回传线索条数">
          <el-input-number v-model="budgetForm.reportedLeads" :min="0" :step="50" style="width: 100%" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="budgetForm.remark" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="budgetModalVisible = false">取消</el-button>
        <el-button type="primary" :loading="budgetSaving" @click="submitBudget">保存并重算 ROI</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.re-feed-ai-hub {
  margin-bottom: 16px;
}
.hub-top-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.kpi-card {
  border-radius: 10px;
}
.k-lbl {
  font-size: 12px;
  color: #64748b;
}
.k-val {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
  margin: 4px 0;
}
.k-val.danger {
  color: #dc2626;
}
.k-val.ok {
  color: #16a34a;
}
.k-sub {
  font-size: 12px;
  color: #64748b;
}
.muted {
  font-size: 12px;
  color: #64748b;
}
.horse-strip {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 12px;
}
.horse-title {
  font-size: 12.5px;
  font-weight: 600;
  color: #334155;
  margin-bottom: 6px;
}
.horse-list {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.script-preview {
  font-size: 12.5px;
  color: #1e3a8a;
  background: #eff6ff;
  padding: 6px 8px;
  border-radius: 6px;
  line-height: 1.5;
}
.wakeup-bar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.quote-row {
  padding: 10px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  margin-bottom: 8px;
  background: #f8fafc;
}
.q-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.q-text {
  font-size: 13px;
  color: #0f172a;
  line-height: 1.55;
}
</style>
