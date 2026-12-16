<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { readReview, postReview, type SalesReport, type UnitReview } from "@/api/modules/real-estate-reviews";
import { estateTeamMembers, type TeamMember } from "@/api/modules/real-estate-operations";
import {
  getReConversionRadar,
  listReProjects,
  nudgeReOpportunityConversion,
  type ReConversionRadarResponse,
  type ReProjectRow,
  type ReStalledLeadItem
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import ReAiDealCopilotDrawer from "./ReAiDealCopilotDrawer.vue";
import ReFeedAiHubPanel from "./components/ReFeedAiHubPanel.vue";
import ReTablePager from "./components/ReTablePager.vue";
import { useClientPagination } from "./components/useTablePagination";

const router = useRouter();
const auth = useAuthStore();

// Tab 模式：信息流 AI 提转化四大引擎 vs 6阶转化漏斗 vs 实勘房号改选复盘
const activeView = ref<"feed_ai" | "radar" | "units">("feed_ai");
const sourceFilter = ref<"ALL" | "COMPANY" | "SELF">("ALL");
const bucketFilter = ref<string>("ALL");

const radarLoading = ref(false);
const radar = ref<ReConversionRadarResponse | null>(null);
const nudgingId = ref<number | null>(null);

const copilotVisible = ref(false);
const copilotOppId = ref<number | undefined>(undefined);
const copilotOppTitle = ref("");

// 原有房号带看改选复盘保留
const today = new Date();
const format = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
const period = ref<[string, string]>([format(new Date(today.getFullYear(), today.getMonth(), 1)), format(today)]);
const project = ref<number>();
const projects = ref<ReProjectRow[]>([]);
const report = ref<SalesReport>();
const problem = ref("");
const busy = ref(false);
const task = ref<UnitReview>();
const open = ref(false);
const members = ref<TeamMember[]>([]);
const person = ref<number>();
const title = ref("");
const due = ref(format(today));

const filteredStalledLeads = computed(() => {
  const list = radar.value?.stalledLeads || [];
  if (bucketFilter.value === "ALL") return list;
  return list.filter((item) => item.bottleneckType === bucketFilter.value);
});

const { page: stalledPage, size: stalledSize, total: stalledTotal, pagedRows: pagedStalledLeads } = useClientPagination(filteredStalledLeads, 10);
const { page: unitPage, size: unitSize, total: unitTotal, pagedRows: pagedReportUnits } = useClientPagination(() => report.value?.units || [], 20);

async function loadRadar() {
  radarLoading.value = true;
  try {
    radar.value = await getReConversionRadar(sourceFilter.value);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "转化漏斗诊断读取失败");
  } finally {
    radarLoading.value = false;
  }
}

function copyScript(script: string) {
  void navigator.clipboard?.writeText(script);
  ElMessage.success("AI 专属促单微信话术已复制，可直接粘贴发送给客户");
}

async function handleNudge(row: ReStalledLeadItem) {
  if (nudgingId.value) return;
  nudgingId.value = row.opportunityId;
  try {
    const res = await nudgeReOpportunityConversion(row.opportunityId, {
      actionTitle: `【AI促单督办】${row.bottleneckLabel} · ${row.suggestedAction}`,
      customScript: row.wechatBoostScript
    });
    void navigator.clipboard?.writeText(res.wechatBoostScript);
    ElMessage.success(`已向「${res.assignedTo}」派发 4 小时必办促单任务，并同步复制微信促单话术！`);
    window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
    await loadRadar();
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "派发促单军令失败");
  } finally {
    nudgingId.value = null;
  }
}

function openCopilot(row: ReStalledLeadItem) {
  copilotOppId.value = row.opportunityId;
  copilotOppTitle.value = row.title;
  copilotVisible.value = true;
}

async function loadUnitReview() {
  if (!period.value) return;
  busy.value = true;
  problem.value = "";
  try {
    report.value = await readReview<SalesReport>("analytics/visit-conversion", {
      from: period.value[0],
      through: period.value[1],
      projectId: project.value
    });
  } catch (e) {
    report.value = undefined;
    problem.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

async function findProjects(q: string) {
  projects.value = await listReProjects(false, { keyword: q, size: 50 });
}

async function assign(row: UnitReview) {
  task.value = row;
  person.value = undefined;
  title.value = "核实改选原因并补充楼盘资料";
  members.value = await estateTeamMembers();
  open.value = true;
}

async function save() {
  if (!task.value || !person.value || !title.value.trim()) return;
  await postReview("analytics/units/" + task.value.id + "/review-task", {
    userId: person.value,
    title: title.value,
    due: due.value
  });
  open.value = false;
  ElMessage.success("已加入负责人的工作计划");
}

function bucketTagType(t: string): "danger" | "warning" | "primary" | "success" {
  if (t === "VISITED_NO_QUOTE") return "danger";
  if (t === "FILED_NOT_VISITED") return "warning";
  if (t === "GOLDEN_24H_UNTOUCHED") return "primary";
  return "success";
}

onMounted(() => {
  void loadRadar();
  void findProjects("");
  void loadUnitReview();
});
</script>

<template>
  <section class="conv-page">
    <div class="conv-header">
      <div>
        <h2 class="conv-title">AI 全链路转化漏斗与促单作战中心</h2>
        <p class="conv-sub">贯通「建档 → 首联 → 报备 → 到访 → 算价锁房 → 认购签约」，自动抓取高潜卡点客资并生成一对一微信逼定方案</p>
      </div>
      <div class="conv-header-actions">
        <el-radio-group v-model="activeView" size="small">
          <el-radio-button value="feed_ai">信息流 AI 提转化与 ROI</el-radio-button>
          <el-radio-button value="radar">6阶转化漏斗与督办</el-radio-button>
          <el-radio-button value="units">带看房号改选复盘</el-radio-button>
        </el-radio-group>
        <el-select v-if="activeView === 'radar'" v-model="sourceFilter" size="small" style="width: 145px" @change="loadRadar">
          <el-option value="ALL" label="全部渠道客资" />
          <el-option value="COMPANY" label="仅公司派单资源" />
          <el-option value="SELF" label="仅顾问自拓资源" />
        </el-select>
        <el-button v-if="activeView === 'radar'" size="small" type="primary" plain :loading="radarLoading" @click="loadRadar">
          刷新诊断
        </el-button>
      </div>
    </div>

    <!-- 视图零：信息流 AI 提转化四大引擎（30万ROI归因 / 黄金5分钟抢救 / 录音微信A+评级 / 沉睡老客唤醒） -->
    <ReFeedAiHubPanel v-if="activeView === 'feed_ai'" />

    <!-- 视图一：AI 促转化作战雷达 -->
    <div v-else-if="activeView === 'radar'" v-loading="radarLoading" class="conv-body">
      <!-- 1. AI 诊断总览横幅 -->
      <div v-if="radar" class="ai-diag-banner">
        <div class="ai-diag-badge">✨ AI 渠道转化诊断</div>
        <div class="ai-diag-main">
          <strong>{{ radar.aiHeadline }}</strong>
          <p>{{ radar.aiSummary }}</p>
          <div class="ai-prescriptions">
            <span v-for="(p, idx) in radar.prescriptions" :key="idx" class="ai-presc-pill">
              {{ p }}
            </span>
          </div>
        </div>
      </div>

      <!-- 2. 6阶转化漏斗 + 公司资源 vs 自拓资源对比 -->
      <el-row v-if="radar" :gutter="14" style="margin-top: 14px;">
        <el-col :xs="24" :lg="15">
          <el-card shadow="never" class="conv-card">
            <template #header>
              <div class="card-head-flex">
                <strong>北京新房渠道 6 阶转化漏斗</strong>
                <span class="muted-note">红色标记代表低于北京渠道行业基准率</span>
              </div>
            </template>
            <div class="funnel-list">
              <div v-for="st in radar.funnel" :key="st.stageKey" class="funnel-row">
                <div class="funnel-label">
                  <strong>{{ st.stageLabel }}</strong>
                  <small>{{ st.hint }}</small>
                </div>
                <div class="funnel-bar-wrap">
                  <div
                    class="funnel-bar"
                    :class="{ 'is-bottleneck': st.bottleneck }"
                    :style="{ width: `${Math.max(8, st.rateFromTop)}%` }"
                  />
                </div>
                <div class="funnel-metrics">
                  <span class="funnel-cnt">{{ st.count }} 组</span>
                  <el-tag v-if="st.stageKey !== 'TOTAL'" :type="st.bottleneck ? 'danger' : 'success'" size="small" effect="light">
                    环节 {{ st.rateFromPrev }}%
                  </el-tag>
                </div>
              </div>
            </div>
          </el-card>
        </el-col>

        <el-col :xs="24" :lg="9">
          <el-card shadow="never" class="conv-card">
            <template #header>
              <strong>公司派单 vs 顾问自拓转化对比</strong>
            </template>
            <div class="channel-comp-stack">
              <div v-for="ch in radar.channelComparison" :key="ch.channelKey" class="channel-box">
                <div class="channel-box-top">
                  <strong>{{ ch.channelLabel }}</strong>
                  <el-tag size="small" :type="ch.channelKey === 'COMPANY' ? 'primary' : 'success'">
                    共 {{ ch.totalLeads }} 组
                  </el-tag>
                </div>
                <div class="channel-kpis">
                  <div><span>已报备</span><b>{{ ch.filedLeads }}</b></div>
                  <div><span>已到访</span><b>{{ ch.visitedLeads }} ({{ ch.visitRate }}%)</b></div>
                  <div><span>算价意向</span><b>{{ ch.intentOrQuotedLeads }}</b></div>
                  <div><span>认购签约</span><b class="highlight">{{ ch.signedOrders }} ({{ ch.signRate }}%)</b></div>
                </div>
              </div>
            </div>
          </el-card>
        </el-col>
      </el-row>

      <!-- 3. AI 筛出的 4 大卡点待促单客户作战表 -->
      <el-card v-if="radar" shadow="never" class="conv-card" style="margin-top: 14px;">
        <template #header>
          <div class="card-head-flex">
            <div>
              <strong>🎯 AI 高潜卡点客户促单清单（{{ filteredStalledLeads.length }} 组）</strong>
              <span class="muted-note" style="margin-left: 8px;">直接复制一对一微信逼定话术，或一键向顾问派发 4 小时促单军令</span>
            </div>
            <div class="bucket-pills">
              <el-check-tag :checked="bucketFilter === 'ALL'" @change="bucketFilter = 'ALL'">
                全部 ({{ radar.stalledLeads.length }})
              </el-check-tag>
              <el-check-tag :checked="bucketFilter === 'GOLDEN_24H_UNTOUCHED'" @change="bucketFilter = 'GOLDEN_24H_UNTOUCHED'">
                待首联/报备 ({{ radar.bucketCounts.GOLDEN_24H_UNTOUCHED || 0 }})
              </el-check-tag>
              <el-check-tag :checked="bucketFilter === 'FILED_NOT_VISITED'" @change="bucketFilter = 'FILED_NOT_VISITED'">
                已报备未到访 ({{ radar.bucketCounts.FILED_NOT_VISITED || 0 }})
              </el-check-tag>
              <el-check-tag :checked="bucketFilter === 'VISITED_NO_QUOTE'" @change="bucketFilter = 'VISITED_NO_QUOTE'">
                带看未算价 ({{ radar.bucketCounts.VISITED_NO_QUOTE || 0 }})
              </el-check-tag>
              <el-check-tag :checked="bucketFilter === 'HIGH_INTENT_DORMANT'" @change="bucketFilter = 'HIGH_INTENT_DORMANT'">
                高意向唤醒 ({{ radar.bucketCounts.HIGH_INTENT_DORMANT || 0 }})
              </el-check-tag>
            </div>
          </div>
        </template>

        <el-empty v-if="!filteredStalledLeads.length" description="当前分类暂无卡点滞留客户，全员推进高效！" />

        <template v-else>
        <el-table :data="pagedStalledLeads" size="small" border>
          <el-table-column label="客户与来源归属" min-width="195">
            <template #default="{ row }">
              <div style="font-weight: 600; color: #0f172a;">{{ row.title }}</div>
              <div style="display: flex; gap: 4px; align-items: center; margin-top: 4px; flex-wrap: wrap;">
                <el-tag size="small" :type="row.originBadge === '公司资源' ? 'primary' : 'success'" effect="light">
                  {{ row.originBadge }}
                </el-tag>
                <el-tag v-if="row.acquisitionTag" size="small" type="warning" effect="plain">
                  {{ row.acquisitionTag }}
                </el-tag>
                <span class="muted-note">负责：{{ row.ownerUserName }}</span>
              </div>
            </template>
          </el-table-column>

          <el-table-column label="AI 赢单分 & 卡点诊断" min-width="250">
            <template #default="{ row }">
              <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 4px;">
                <el-tag size="small" :type="bucketTagType(row.bottleneckType)" effect="dark">
                  {{ row.bottleneckLabel }}
                </el-tag>
                <strong style="color: #2563eb;">赢单潜力 {{ row.winScore }}分</strong>
              </div>
              <div style="font-size: 12px; color: #475569; line-height: 1.45;">{{ row.diagnosis }}</div>
            </template>
          </el-table-column>

          <el-table-column label="AI 专属微信逼定话术（可直接发客户）" min-width="300">
            <template #default="{ row }">
              <div class="script-preview">{{ row.wechatBoostScript }}</div>
            </template>
          </el-table-column>

          <el-table-column label="一键促转化动作" width="245" fixed="right">
            <template #default="{ row }">
              <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                <el-button size="small" type="primary" plain @click="copyScript(row.wechatBoostScript)">
                  复制话术
                </el-button>
                <el-button
                  size="small"
                  type="warning"
                  :loading="nudgingId === row.opportunityId"
                  @click="handleNudge(row)"
                >
                  派促单军令
                </el-button>
                <el-button size="small" link type="primary" @click="openCopilot(row)">
                  AI副驾驶
                </el-button>
                <el-button
                  size="small"
                  link
                  @click="router.push(`/apps/real_estate/customers/opportunities/${row.opportunityId}`)"
                >
                  档案
                </el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
        <ReTablePager v-model:page="stalledPage" v-model:size="stalledSize" :total="stalledTotal" />
        </template>
      </el-card>
    </div>

    <!-- 视图二：原有实勘带看房号改选复盘（无损保留） -->
    <div v-else class="conv-body">
      <el-card shadow="never" class="conv-card">
        <div class="review-filters">
          <el-date-picker v-model="period" type="daterange" value-format="YYYY-MM-DD" range-separator="至" aria-label="统计期间" />
          <el-select v-model="project" placeholder="所有项目" filterable remote clearable :remote-method="findProjects" style="width: 200px">
            <el-option v-for="p in projects" :key="p.id" :label="p.projectName" :value="p.id" />
          </el-select>
          <el-button type="primary" :loading="busy" @click="loadUnitReview">查看统计</el-button>
        </div>
        <el-alert v-if="problem" type="error" :title="problem" style="margin-top: 10px;" />
        <template v-if="report">
          <dl class="totals">
            <div><dt>邀约赴约率</dt><dd>{{ report.attendancePercent == null ? "无样本" : report.attendancePercent + "%" }}</dd><small>实到 {{ report.fulfilled }} 组 / 到期已接受 {{ report.due }} 组</small></div>
            <div><dt>提前双方取消</dt><dd>{{ report.cancelled }} 组</dd></div>
            <div><dt>自然到访</dt><dd>{{ report.walkIns }} 组</dd></div>
            <div><dt>净签约</dt><dd>{{ report.netSigned }} 套</dd><small>签约 {{ report.signed }} 套 · 撤约 {{ report.rescinded }} 套</small></div>
          </dl>
          <h3 style="margin: 14px 0 8px;">看过后改选的房号</h3>
          <el-table :data="pagedReportUnits" empty-text="所选期间暂无已登记房号的实际带看" size="small" border>
            <el-table-column prop="project" label="项目" />
            <el-table-column prop="unitLabel" label="房号" />
            <el-table-column prop="samples" label="实际带看组数" />
            <el-table-column prop="changed" label="改选组数" />
            <el-table-column prop="unknownReasons" label="原因待核" />
            <el-table-column label="已知原因" min-width="150">
              <template #default="{ row }">价格 {{ row.priceReasons }} · 户型 {{ row.layoutReasons }} · 环境 {{ row.surroundingsReasons }}</template>
            </el-table-column>
            <el-table-column v-if="auth.hasPermission('biz_real_estate:team')" label="跟进">
              <template #default="{ row }"><el-button link type="primary" @click="assign(row)">派资料核查</el-button></template>
            </el-table-column>
          </el-table>
          <ReTablePager v-model:page="unitPage" v-model:size="unitSize" :total="unitTotal" />
        </template>
      </el-card>
    </div>

    <ReAiDealCopilotDrawer
      v-model="copilotVisible"
      :opportunity-id="copilotOppId"
      :opportunity-title="copilotOppTitle"
    />

    <el-dialog v-model="open" title="指派资料核查" width="460px">
      <el-form label-position="top">
        <el-form-item label="核查房号">{{ task?.project }} {{ task?.unitLabel }}</el-form-item>
        <el-form-item label="负责人">
          <el-select v-model="person" filterable>
            <el-option v-for="m in members" :key="m.id" :value="m.id" :label="m.label" />
          </el-select>
        </el-form-item>
        <el-form-item label="核查事项"><el-input v-model="title" maxlength="160" /></el-form-item>
        <el-form-item label="完成日期"><el-date-picker v-model="due" value-format="YYYY-MM-DD" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button type="primary" :disabled="!person || !due || !title.trim()" @click="save">加入负责人工作计划</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.conv-page { display: flex; flex-direction: column; gap: 12px; }
.conv-header { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; }
.conv-title { margin: 0; font-size: 20px; font-weight: 700; color: #0f172a; }
.conv-sub { margin: 4px 0 0; font-size: 13px; color: #64748b; }
.conv-header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ai-diag-banner {
  background: linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%);
  border: 1px solid #bfdbfe;
  border-radius: 12px;
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ai-diag-badge {
  display: inline-flex;
  align-self: flex-start;
  padding: 2px 10px;
  border-radius: 999px;
  background: #2563eb;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}
.ai-diag-main strong { font-size: 15px; color: #1e3a8a; }
.ai-diag-main p { margin: 4px 0 8px; font-size: 13px; color: #334155; }
.ai-prescriptions { display: flex; flex-wrap: wrap; gap: 8px; }
.ai-presc-pill {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 8px;
  background: #fff;
  border: 1px solid #dbeafe;
  color: #1d4ed8;
}
.conv-card { border-radius: 12px; }
.card-head-flex { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
.muted-note { font-size: 12px; color: #64748b; font-weight: 400; }
.funnel-list { display: flex; flex-direction: column; gap: 12px; }
.funnel-row { display: grid; grid-template-columns: 150px 1fr 135px; align-items: center; gap: 12px; }
.funnel-label { display: flex; flex-direction: column; }
.funnel-label strong { font-size: 13.5px; color: #0f172a; }
.funnel-label small { font-size: 11.5px; color: #64748b; }
.funnel-bar-wrap { height: 18px; background: #f1f5f9; border-radius: 999px; overflow: hidden; }
.funnel-bar { height: 100%; background: linear-gradient(90deg, #2563eb, #3b82f6); border-radius: 999px; transition: width 0.35s ease; }
.funnel-bar.is-bottleneck { background: linear-gradient(90deg, #dc2626, #f97316); }
.funnel-metrics { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
.funnel-cnt { font-weight: 700; font-size: 13px; color: #0f172a; }
.channel-comp-stack { display: flex; flex-direction: column; gap: 12px; }
.channel-box { padding: 12px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; }
.channel-box-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.channel-kpis { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; font-size: 12.5px; }
.channel-kpis div { display: flex; justify-content: space-between; padding: 4px 8px; background: #fff; border-radius: 6px; }
.channel-kpis span { color: #64748b; }
.channel-kpis b.highlight { color: #16a34a; }
.bucket-pills { display: flex; gap: 6px; flex-wrap: wrap; }
.script-preview {
  font-size: 12px;
  color: #1e293b;
  background: #f8fafc;
  padding: 6px 8px;
  border-radius: 6px;
  border-left: 3px solid #3b82f6;
  line-height: 1.5;
}
.review-filters, .totals { display: flex; align-items: center; flex-wrap: wrap; gap: 16px; }
.totals div { min-width: 140px; padding: 10px 0; }
.totals dd { margin: 6px 0; font-size: 25px; font-weight: 600; }
.totals small { color: var(--el-text-color-secondary); }
</style>
