<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  createPublicReShare,
  getRePurchaseSituation,
  listReAutoRecommendations,
  listReMatchRejections,
  listReShareGrants,
  matchReAiUnits,
  rejectReMatchedUnit,
  requestReUnitHold,
  restoreReMatchRejection,
  revokeReShareGrant,
  triggerReAutoRecommend,
  type ReAiMatchedUnit,
  type ReMatchRejectionRow,
  type RePurchaseSituation
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { useMenuStore } from "@/stores/modules/menu";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { useReWorkPage } from "../useReWorkPage";
import { familyShareNotes, revisitQuestions, summarizeShareReactions } from "@/utils/re-share-feedback";
import { formatExactMoney, formatExactMoneyRange } from "@/utils/re-money";
import ReMoneyInput from "../ReMoneyInput.vue";
import MatchNeedsPane from "./matching/MatchNeedsPane.vue";
import MatchComparePane from "./matching/MatchComparePane.vue";
import MatchWaitlistPane from "./matching/MatchWaitlistPane.vue";
import ReTablePager from "../components/ReTablePager.vue";
import { useClientPagination } from "../components/useTablePagination";

const router = useRouter();
const authStore = useAuthStore();
const menuStore = useMenuStore();
const store = useRealEstateStore();
const { page, handle, pageLabel } = useReWorkPage();

const emit = defineEmits<{
  (e: "goQuote", oppId?: number, projectId?: number, unitId?: number): void;
  (e: "scheduleVisit", oppId: number, projectCode?: string, unitLabel?: string, shareId?: number): void;
  (e: "openCustomer", oppId: number): void;
}>();

const canTrade = computed(() => authStore.hasPermission("biz_real_estate:trade"));

type MatchStepKey = "needs" | "recommendations" | "compare" | "shares" | "waitlist";
const STEPS: Array<{ key: MatchStepKey; label: string }> = [
  { key: "needs", label: "客户购房需求" },
  { key: "recommendations", label: "AI 好房推荐" },
  { key: "compare", label: "对比与费用测算" },
  { key: "shares", label: "家庭选房单" },
  { key: "waitlist", label: "候补与置换计划" }
];

const visibleSteps = computed(() => {
  const allowedPaths = new Set(
    menuStore.enabledMenus
      .filter((m) => m.appCode === "real_estate" && m.visible && m.menuType === "MENU")
      .map((m) => m.routePath)
  );
  const filtered = STEPS.filter((s) => allowedPaths.has(`/apps/real_estate/matching/${s.key}`));
  return filtered.length ? filtered : STEPS.filter((s) => s.key === activeStep.value);
});

const activeStep = computed<MatchStepKey>(() => {
  const p = page.value as MatchStepKey;
  if (STEPS.some((s) => s.key === p)) return p;
  return "recommendations";
});

function goStep(step: MatchStepKey) {
  const oppId = store.selectedOpportunityId;
  const query = oppId ? { opportunityId: String(oppId) } : undefined;
  void router.push({ path: `/apps/real_estate/matching/${step}`, query });
}

const loading = ref(false);
const situation = ref<RePurchaseSituation | null>(null);
const matchResult = ref<{ summary: string; disclaimer: string; candidates: ReAiMatchedUnit[] } | null>(null);
const autoRecommendations = ref<any[]>([]);
const shareGrants = ref<any[]>([]);
const rejections = ref<ReMatchRejectionRow[]>([]);
const { page: candPage, size: candSize, total: candTotal, pagedRows: pagedCandidates } = useClientPagination(() => matchResult.value?.candidates || [], 10);
const { page: sharePage, size: shareSize, total: shareTotal, pagedRows: pagedShareGrants } = useClientPagination(shareGrants, 20);

const filterForm = reactive({
  projectId: undefined as number | undefined,
  maxBudget: undefined as number | undefined,
  layoutKeyword: "",
  productType: "",
  minArea: undefined as number | undefined,
  maxArea: undefined as number | undefined,
  orientation: "",
  floorBand: ""
});

const selectedUnitIds = ref<number[]>([]);
const recipientPhoneLast4 = ref("");
const shareValidDays = ref(7);
const sharePreviewVisible = ref(false);
const lastCreatedShareUrl = ref("");

// 标记不合适弹窗
const rejectDialogVisible = ref(false);
const rejectTarget = ref<ReAiMatchedUnit | null>(null);
const rejectForm = reactive({ reasonCode: "PRICE_HIGH", reasonNote: "" });
const REJECT_REASONS = [
  { value: "PRICE_HIGH", label: "总价偏高 / 超预算" },
  { value: "LAYOUT_UNFIT", label: "户型格局不满意" },
  { value: "FLOOR_LIGHT", label: "楼层 / 采光不合适" },
  { value: "LOCATION_COMMUTE", label: "地段 / 通勤不便" },
  { value: "DELIVERY_TIME", label: "交付时间不匹配" },
  { value: "ADVERSE_CONCERN", label: "介意周边不利因素" }
];

const selectedCandidates = computed(() => {
  const candidates = matchResult.value?.candidates || [];
  return candidates.filter((item) => selectedUnitIds.value.includes(item.unit.id));
});

const top3Candidates = computed(() => (matchResult.value?.candidates || []).slice(0, 3));

function toggleUnitSelected(unitId: number) {
  if (selectedUnitIds.value.includes(unitId)) {
    selectedUnitIds.value = selectedUnitIds.value.filter((id) => id !== unitId);
  } else {
    selectedUnitIds.value = [...selectedUnitIds.value, unitId];
  }
}

async function initData() {
  await Promise.all([store.ensureOpportunities(), store.ensureProjects()]);
  if (store.selectedOpportunityId) {
    await loadCustomerMatchWorkspace();
  }
}

let loadSequence = 0;
async function loadCustomerMatchWorkspace() {
  const sequence = ++loadSequence;
  matchResult.value = null;
  situation.value = null;
  autoRecommendations.value = [];
  shareGrants.value = [];
  rejections.value = [];
  if (!store.selectedOpportunityId) return;
  loading.value = true;
  try {
    const oppId = store.selectedOpportunityId;
    const [sit, autoList, shares, rejList] = await Promise.all([
      getRePurchaseSituation(oppId).catch(() => null),
      listReAutoRecommendations(oppId).catch(() => []),
      listReShareGrants(oppId).catch(() => []),
      listReMatchRejections(oppId).catch(() => [])
    ]);
    if (sequence !== loadSequence) return;
    situation.value = sit;
    autoRecommendations.value = autoList;
    shareGrants.value = shares;
    rejections.value = rejList;

    if (store.selectedOpportunity?.budgetMax && !filterForm.maxBudget) {
      filterForm.maxBudget = store.selectedOpportunity.budgetMax;
    }

    const result = await matchReAiUnits({
      opportunityId: oppId,
      projectId: filterForm.projectId,
      maxBudget: filterForm.maxBudget,
      productType: filterForm.productType || undefined,
      layoutKeyword: filterForm.layoutKeyword.trim() || undefined,
      minArea: filterForm.minArea,
      maxArea: filterForm.maxArea,
      orientation: filterForm.orientation || undefined,
      floorBand: filterForm.floorBand || undefined,
      limit: 10
    });
    if (sequence !== loadSequence) return;
    matchResult.value = result;
    const validIds = new Set(result.candidates.map((c) => c.unit.id));
    selectedUnitIds.value = selectedUnitIds.value.filter((id) => validIds.has(id));
  } catch (err: any) {
    if (sequence === loadSequence) ElMessage.error(err?.response?.data?.message || err?.message || "加载智能选房单失败");
  } finally {
    if (sequence === loadSequence) loading.value = false;
  }
}

watch(() => store.selectedOpportunityId, () => {
  recipientPhoneLast4.value = "";
  lastCreatedShareUrl.value = "";
  selectedUnitIds.value = [];
  filterForm.maxBudget = store.selectedOpportunity?.budgetMax;
  loadCustomerMatchWorkspace();
});

async function handleAutoRecommend() {
  if (!store.selectedOpportunityId) return;
  const id = store.selectedOpportunityId;
  await triggerReAutoRecommend(id, "MANUAL_RECALC");
  if (id !== store.selectedOpportunityId) return;
  ElMessage.success("已触发 Top-3 智能重算");
  autoRecommendations.value = await listReAutoRecommendations(store.selectedOpportunityId);
}

function handleSelectionChange(rows: ReAiMatchedUnit[]) {
  selectedUnitIds.value = rows.map((r) => r.unit.id);
}

async function handleLockUnitFromMatch(unitId: number, unitLabel: string) {
  if (!store.selectedOpportunityId) return;
  await requestReUnitHold({ unitId, opportunityId: store.selectedOpportunityId });
  ElMessage.success(`已为 ${unitLabel} 提交锁房申请`);
}

function openRejectDialog(item: ReAiMatchedUnit) {
  rejectTarget.value = item;
  rejectForm.reasonCode = "PRICE_HIGH";
  rejectForm.reasonNote = "";
  rejectDialogVisible.value = true;
}

async function confirmRejectUnit() {
  if (!store.selectedOpportunityId || !rejectTarget.value) return;
  await rejectReMatchedUnit(store.selectedOpportunityId, {
    unitId: rejectTarget.value.unit.id,
    reasonCode: rejectForm.reasonCode,
    reasonNote: rejectForm.reasonNote.trim() || undefined
  });
  ElMessage.success(`已将 ${rejectTarget.value.unit.unitLabel} 标记为不合适并移出推荐`);
  rejectDialogVisible.value = false;
  await loadCustomerMatchWorkspace();
}

async function handleRestoreRejection(unitId: number) {
  if (!store.selectedOpportunityId) return;
  await restoreReMatchRejection(store.selectedOpportunityId, unitId);
  ElMessage.success("已恢复该房源进入推荐候选");
  await loadCustomerMatchWorkspace();
}

function openSharePreview() {
  if (!store.selectedOpportunityId) {
    ElMessage.warning("请先选定客户家庭");
    return;
  }
  if (!selectedUnitIds.value.length) {
    ElMessage.warning("请至少勾选一套房源后再生成外客分享页");
    return;
  }
  if (!/^\d{4}$/.test(recipientPhoneLast4.value.trim())) {
    ElMessage.warning("请输入受邀家人手机号末4位数字");
    return;
  }
  sharePreviewVisible.value = true;
}

async function handleCreateShare() {
  if (!store.selectedOpportunityId) return;
  const expires = new Date(Date.now() + shareValidDays.value * 86400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const expiresAt = `${expires.getFullYear()}-${pad(expires.getMonth() + 1)}-${pad(expires.getDate())}T${pad(expires.getHours())}:${pad(expires.getMinutes())}:00`;
  const share = await createPublicReShare({
    opportunityId: store.selectedOpportunityId,
    unitIds: selectedUnitIds.value,
    recipientPhoneLast4: recipientPhoneLast4.value.trim(),
    expiresAt
  });
  sharePreviewVisible.value = false;
  const token = share.shareToken || "";
  lastCreatedShareUrl.value = `${window.location.origin}/public/re-share/${token}`;
  ElMessage.success(`已生成包含 ${selectedUnitIds.value.length} 套房源的外客分享页（有效期 ${shareValidDays.value} 天）`);
  shareGrants.value = await listReShareGrants(store.selectedOpportunityId);
}

async function copyShareUrl(tokenOrUrl: string) {
  const full = tokenOrUrl.startsWith("http")
    ? tokenOrUrl
    : `${window.location.origin}/public/re-share/${tokenOrUrl}`;
  try {
    await navigator.clipboard.writeText(full);
    ElMessage.success("分享链接已复制到剪贴板");
  } catch {
    ElMessage.info(full);
  }
}

async function handleRevokeShare(shareId: number) {
  await ElMessageBox.confirm("撤回后外客将无法再打开此选房单，确认立即撤回？", "撤回外客分享");
  await revokeReShareGrant(shareId);
  ElMessage.success("分享链接已撤回");
  if (store.selectedOpportunityId) {
    shareGrants.value = await listReShareGrants(store.selectedOpportunityId);
  }
}

function parseFeedbackNote(jsonStr?: string): string {
  return familyShareNotes(jsonStr)
    .filter((entry) => entry.note)
    .map((entry) => (entry.room ? entry.room + " · " : "") + entry.note)
    .join("；") || "暂未收到文字留言";
}

function shareReactionEntries(jsonStr?: string) {
  return Object.entries(summarizeShareReactions(jsonStr));
}

onMounted(initData);
</script>

<template>
  <section class="re-match-page">
    <div class="re-top-bar">
      <div>
        <h2>{{ pageLabel || "帮客户选房" }}</h2>
        <div class="re-step-strip">
          <el-button
            v-for="(s, idx) in visibleSteps"
            :key="s.key"
            size="small"
            :type="activeStep === s.key ? 'primary' : 'default'"
            :plain="activeStep !== s.key"
            @click="goStep(s.key)"
          >
            {{ idx + 1 }}. {{ s.label }}
          </el-button>
        </div>
      </div>
      <div class="re-toolbar">
        <el-select v-model="store.selectedOpportunityId" filterable :teleported="true" placeholder="选定客户家庭" style="width: 260px">
          <el-option v-for="o in store.opportunities" :key="o.id" :label="o.title" :value="o.id" />
        </el-select>
        <el-button v-if="store.selectedOpportunityId" @click="loadCustomerMatchWorkspace">刷新数据</el-button>
      </div>
    </div>

    <!-- 5. 候补与置换计划（可查看本人全部计划，不强依赖先选单个客户） -->
    <MatchWaitlistPane
      v-if="activeStep === 'waitlist'"
      :opportunity-id="store.selectedOpportunityId"
      @go-quote="(oppId, projectId, unitId) => emit('goQuote', oppId, projectId, unitId)"
      @schedule-visit="(oppId, projectCode, unitLabel) => emit('scheduleVisit', oppId, projectCode, unitLabel)"
      @open-customer="(oppId) => emit('openCustomer', oppId)"
    />

    <el-empty v-else-if="!store.selectedOpportunityId" description="请先在上方选择或去「客户」列表选定一位购房客户" />

    <template v-else>
      <!-- 1. 客户购房需求独立画布 -->
      <MatchNeedsPane
        v-if="activeStep === 'needs'"
        :opportunity-id="store.selectedOpportunityId"
        :situation="situation"
        @updated="loadCustomerMatchWorkspace"
        @go-recommend="goStep('recommendations')"
        @open-customer="(id) => emit('openCustomer', id)"
      />

      <!-- 3. 房源对比与费用/优惠测算 -->
      <MatchComparePane
        v-else-if="activeStep === 'compare'"
        :opportunity-id="store.selectedOpportunityId"
        :selected-candidates="selectedCandidates"
        :all-candidates="matchResult?.candidates || []"
        @go-share="goStep('shares')"
        @go-quote="(oppId, projectId, unitId) => emit('goQuote', oppId, projectId, unitId)"
        @schedule-visit="(oppId, projectCode, unitLabel) => emit('scheduleVisit', oppId, projectCode, unitLabel)"
      />

      <!-- 2. AI 好房推荐 / 4. 家庭选房单 -->
      <template v-else>
        <!-- 已确认约束与补问摘要 -->
        <el-card v-if="store.selectedOpportunity" shadow="never" style="margin-bottom: 12px">
          <div class="re-constraint-bar">
            <div>
              <strong :title="store.selectedOpportunity.opportunityCode">{{ store.selectedOpportunity.title }}</strong>
              <div class="re-muted">
                负责人：{{ store.selectedOpportunity.ownerUserName || "-" }} · 预算区间：{{ formatExactMoneyRange(store.selectedOpportunity.budgetMin, store.selectedOpportunity.budgetMax) }}
              </div>
            </div>
            <div class="re-toolbar">
              <el-tag v-for="q in (situation?.nextVerificationItems || []).slice(0, 2)" :key="q" type="warning" effect="plain">
                待补充：{{ q }}
              </el-tag>
              <el-button size="small" link type="primary" @click="goStep('needs')">修改需求标准</el-button>
            </div>
          </div>
          <el-alert v-if="matchResult?.disclaimer" :title="matchResult.disclaimer" type="info" :closable="false" style="margin-top: 8px" />
        </el-card>

        <!-- 完整实战筛选条（推荐与选房共用） -->
        <el-card shadow="never" style="margin-bottom: 12px">
          <div class="re-toolbar">
            <el-select v-model="filterForm.projectId" clearable placeholder="限定项目" style="width: 155px">
              <el-option v-for="p in store.projects" :key="p.id" :label="p.projectName" :value="p.id" />
            </el-select>
            <el-input v-model="filterForm.layoutKeyword" clearable placeholder="户型如 三室" style="width: 120px" />
            <el-select v-model="filterForm.productType" clearable placeholder="产品类型" style="width: 115px">
              <el-option label="住宅" value="RESIDENTIAL" />
              <el-option label="洋房" value="GARDEN_HOUSE" />
              <el-option label="公寓" value="APARTMENT" />
              <el-option label="车位" value="PARKING" />
            </el-select>
            <div class="re-inline-field">
              <span class="re-filter-lbl">预算上限</span>
              <ReMoneyInput v-model="filterForm.maxBudget" placeholder="最高预算(元)" />
            </div>
            <el-input-number v-model="filterForm.minArea" :min="0" :controls="false" placeholder="最小㎡" style="width: 85px" />
            <span>-</span>
            <el-input-number v-model="filterForm.maxArea" :min="0" :controls="false" placeholder="最大㎡" style="width: 85px" />
            <el-select v-model="filterForm.orientation" clearable placeholder="朝向" style="width: 100px">
              <el-option label="南北通透" value="南北" />
              <el-option label="朝南" value="南" />
              <el-option label="东向" value="东" />
              <el-option label="西向" value="西" />
            </el-select>
            <el-select v-model="filterForm.floorBand" clearable placeholder="楼层段" style="width: 105px">
              <el-option label="低层(1-5F)" value="LOW" />
              <el-option label="中层(6-15F)" value="MID" />
              <el-option label="高层(16F+)" value="HIGH" />
            </el-select>
            <el-button type="primary" :loading="loading" @click="loadCustomerMatchWorkspace">重算匹配</el-button>
            <el-button v-if="!handle || activeStep === 'recommendations'" @click="handleAutoRecommend">生成 Top-3 方案</el-button>
          </div>
        </el-card>

        <!-- Top-3 可解释推荐卡片（AI 好房推荐专享） -->
        <div v-if="activeStep === 'recommendations' && top3Candidates.length" class="re-top3-grid" style="margin-bottom: 14px">
          <el-card v-for="(item, idx) in top3Candidates" :key="item.unit.id" shadow="hover" class="re-top3-card">
            <template #header>
              <div class="re-card-header">
                <span>
                  <el-tag size="small" type="success" effect="dark" style="margin-right: 6px">TOP {{ idx + 1 }}</el-tag>
                  <strong>{{ item.projectName }} · {{ item.unit.unitLabel }}</strong>
                </span>
                <strong style="color: #2563eb">{{ formatExactMoney(item.unit.totalPrice) }}</strong>
              </div>
            </template>
            <div class="re-top3-meta">
              {{ item.unit.layoutText || "-" }} · {{ item.unit.areaSqm || "-" }}㎡ · {{ item.unit.orientation || "朝向待补" }} · {{ item.unit.floorNo ? `${item.unit.floorNo}层` : "-" }}
            </div>
            <div class="re-muted" style="margin-bottom: 6px">
              房态核验：{{ String(item.unit.lastVerifiedAt || "").slice(0, 16) || "实时在售" }}
            </div>
            <p class="re-top3-line"><strong>为何合适：</strong>{{ item.matchReason }}</p>
            <p v-if="item.tradeOffs?.length" class="re-top3-line"><strong>取舍提示：</strong>{{ item.tradeOffs.join("；") }}</p>
            <p v-if="item.adverseFactorNotes?.length" class="re-top3-line" style="color: #dc2626"><strong>不利因素：</strong>{{ item.adverseFactorNotes.join("；") }}</p>
            <div class="re-top3-actions">
              <el-button
                size="small"
                :type="selectedUnitIds.includes(item.unit.id) ? 'primary' : 'default'"
                plain
                @click="toggleUnitSelected(item.unit.id)"
              >
                {{ selectedUnitIds.includes(item.unit.id) ? "已勾选对比/分享" : "+ 加入对比/分享" }}
              </el-button>
              <el-button v-if="canTrade" size="small" link type="primary" @click="emit('scheduleVisit', store.selectedOpportunityId!, store.projects.find(p => p.id===item.unit.projectId)?.projectCode, item.unit.unitLabel)">约看</el-button>
              <el-button v-if="canTrade" size="small" link type="warning" @click="emit('goQuote', store.selectedOpportunityId!, item.unit.projectId, item.unit.id)">报价</el-button>
              <el-button size="small" link type="danger" @click="openRejectDialog(item)">标记不合适</el-button>
            </div>
          </el-card>
        </div>

        <!-- 候选房源明细表 -->
        <el-card shadow="never" style="margin-bottom: 14px">
          <template #header>
            <div class="re-card-header">
              <strong>{{ activeStep === "shares" ? "勾选要发给家人的在售房源" : "实时可售候选房源清单" }}（已选 {{ selectedUnitIds.length }} 套）</strong>
              <div class="re-toolbar">
                <el-button size="small" :disabled="selectedCandidates.length < 1" @click="goStep('compare')">
                  去横向对比与月供测算（{{ selectedCandidates.length }}）
                </el-button>
                <el-button v-if="activeStep !== 'shares'" size="small" type="primary" plain :disabled="selectedCandidates.length < 1" @click="goStep('shares')">
                  去生成家庭选房单
                </el-button>
              </div>
            </div>
          </template>

          <el-table v-loading="loading" :data="pagedCandidates" size="small" border @selection-change="handleSelectionChange">
            <el-table-column type="selection" width="44" />
            <el-table-column prop="projectName" label="项目" width="130" />
            <el-table-column label="房号 / 户型 / 朝向" min-width="175">
              <template #default="{ row }">
                <strong>{{ row.unit.unitLabel }}</strong>
                <div class="re-muted">{{ row.unit.layoutText || "-" }} · {{ row.unit.areaSqm || "-" }}㎡ · {{ row.unit.orientation || "-" }}</div>
              </template>
            </el-table-column>
            <el-table-column label="参考总价" width="135">
              <template #default="{ row }">{{ formatExactMoney(row.unit.totalPrice) }}</template>
            </el-table-column>
            <el-table-column prop="matchReason" label="为何合适" min-width="190" />
            <el-table-column label="权衡与风险提示" min-width="190">
              <template #default="{ row }">
                <div v-if="row.tradeOffs?.length">{{ row.tradeOffs.join("；") }}</div>
                <div v-if="row.adverseFactorNotes?.length" style="color: #dc2626">注意：{{ row.adverseFactorNotes.join("；") }}</div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="240" fixed="right">
              <template #default="{ row }">
                <el-button v-if="canTrade" size="small" link type="primary" @click="emit('scheduleVisit', store.selectedOpportunityId!, store.projects.find(p => p.id===row.unit.projectId)?.projectCode, row.unit.unitLabel)">约看</el-button>
                <el-button v-if="canTrade" size="small" link type="warning" @click="emit('goQuote', store.selectedOpportunityId!, row.unit.projectId, row.unit.id)">报价</el-button>
                <el-button v-if="canTrade" size="small" link type="success" @click="handleLockUnitFromMatch(row.unit.id, row.unit.unitLabel)">锁房</el-button>
                <el-button size="small" link type="danger" @click="openRejectDialog(row)">不合适</el-button>
              </template>
            </el-table-column>
          </el-table>
          <ReTablePager v-model:page="candPage" v-model:size="candSize" :total="candTotal" hide-when-empty />

          <!-- 按勾选清单生成外客分享（支持自定义有效期 + 发送前预览） -->
          <div v-if="activeStep === 'shares' || !handle" class="re-share-composer">
            <div>
              <strong>对受邀家庭成员发出只读选房单</strong>
              <div class="re-muted">
                已选 {{ selectedUnitIds.length }} 套：{{ selectedCandidates.map((c) => c.unit.unitLabel).join("、") || "暂未勾选" }}
              </div>
            </div>
            <div class="re-toolbar">
              <el-select v-model="shareValidDays" style="width: 115px">
                <el-option label="有效 3 天" :value="3" />
                <el-option label="有效 7 天" :value="7" />
                <el-option label="有效 14 天" :value="14" />
                <el-option label="有效 30 天" :value="30" />
              </el-select>
              <el-input v-model="recipientPhoneLast4" maxlength="4" placeholder="受邀人手机末4位" style="width: 145px" />
              <el-button type="primary" :disabled="!selectedUnitIds.length" @click="openSharePreview">预览并生成分享链接</el-button>
              <el-button v-if="lastCreatedShareUrl" @click="copyShareUrl(lastCreatedShareUrl)">复制最新链接</el-button>
            </div>
          </div>
        </el-card>

        <!-- 下半区：已发分享与家人投票反馈 / Top-3 历史与已排除房源 -->
        <el-row :gutter="14">
          <el-col v-if="activeStep === 'shares' || !handle" :xs="24" :lg="24">
            <el-card shadow="never">
              <template #header><strong>已发外客选房单 · 家人收藏/排除与复看问题（支持即时撤回）</strong></template>
              <el-table :data="pagedShareGrants" size="small" border>
                <el-table-column prop="shareToken" label="分享凭证" width="120">
                  <template #default="{ row }">{{ String(row.shareToken || "").slice(0, 10) }}…</template>
                </el-table-column>
                <el-table-column prop="revoked" label="状态" width="90">
                  <template #default="{ row }">
                    <el-tag size="small" :type="!row.revoked ? 'success' : 'info'">{{ !row.revoked ? "生效中" : "已撤回" }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column prop="expiresAt" label="有效期至" width="140">
                  <template #default="{ row }">{{ String(row.expiresAt || "").slice(0, 16) || "-" }}</template>
                </el-table-column>
                <el-table-column label="家人收藏 / 排除汇总" min-width="180">
                  <template #default="{ row }">
                    <template v-if="shareReactionEntries(row.memberFeedbackJson).length">
                      <el-tag
                        v-for="[unitLbl, stat] in shareReactionEntries(row.memberFeedbackJson)"
                        :key="unitLbl"
                        size="small"
                        type="info"
                        style="margin: 2px 4px 2px 0"
                      >
                        {{ unitLbl }}：收藏 {{ stat.favorites }} / 排除 {{ stat.excludes }}
                      </el-tag>
                    </template>
                    <span v-else class="re-muted">暂无标记</span>
                  </template>
                </el-table-column>
                <el-table-column label="获准分享的现场问题 / 意见" min-width="190">
                  <template #default="{ row }">{{ parseFeedbackNote(row.memberFeedbackJson) }}</template>
                </el-table-column>
                <el-table-column label="操作" width="190" fixed="right">
                  <template #default="{ row }">
                    <el-button v-if="!row.revoked && revisitQuestions(row.memberFeedbackJson)" size="small" link type="primary"
                      @click="emit('scheduleVisit', row.opportunityId, undefined, undefined, row.id)">带着问题约复看</el-button>
                    <el-button size="small" link type="primary" @click="copyShareUrl(row.shareToken)">复制</el-button>
                    <el-button v-if="!row.revoked" size="small" link type="danger" @click="handleRevokeShare(row.id)">撤回</el-button>
                  </template>
                </el-table-column>
              </el-table>
              <ReTablePager v-model:page="sharePage" v-model:size="shareSize" :total="shareTotal" />
            </el-card>
          </el-col>

          <el-col v-if="activeStep === 'recommendations'" :xs="24" :lg="14">
            <el-card shadow="never">
              <template #header><strong>自动推盘 Top-3 历史批次</strong></template>
              <el-table :data="autoRecommendations" size="small" border>
                <el-table-column label="触发来源" width="120">
                  <template #default="{ row }">
                    {{
                      row.triggerSource === "ON_CREATE"
                        ? "建档自动触发"
                        : row.triggerSource === "ON_UPDATE"
                        ? "需求变更触发"
                        : row.triggerSource === "MANUAL"
                        ? "手动推盘"
                        : row.triggerSource || "系统触发"
                    }}
                  </template>
                </el-table-column>
                <el-table-column label="房源与待核实信息" min-width="200">
                  <template #default="{ row }">
                    <p v-if="row.status !== 'ACTIVE'" class="re-muted">{{ row.invalidReason || "历史结果已失效" }}</p>
                    <template v-else>
                      <p v-for="item in row.topRecommendations" :key="item.unit.id">{{ item.projectName }} · {{ item.unit.unitLabel }} · {{ formatExactMoney(item.unit.totalPrice) }}</p>
                      <p v-if="!row.topRecommendations.length">暂无匹配房源</p>
                    </template>
                    <p v-for="q in row.followUpQuestions" :key="q" class="re-muted">补问：{{ q }}</p>
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>

          <el-col v-if="activeStep === 'recommendations'" :xs="24" :lg="10">
            <el-card shadow="never">
              <template #header><strong>已标记不合适的房源（自动排除 · 可恢复）({{ rejections.length }})</strong></template>
              <el-empty v-if="!rejections.length" :image-size="48" description="暂无已排除房源" />
              <el-table v-else :data="rejections" size="small" border>
                <el-table-column label="房源" min-width="130">
                  <template #default="{ row }">{{ row.projectName }} · {{ row.unitLabel }}</template>
                </el-table-column>
                <el-table-column label="原因" min-width="120">
                  <template #default="{ row }">
                    {{ REJECT_REASONS.find((r) => r.value === row.reasonCode)?.label || row.reasonCode }}
                    <div v-if="row.reasonNote" class="re-muted">{{ row.reasonNote }}</div>
                  </template>
                </el-table-column>
                <el-table-column label="操作" width="70">
                  <template #default="{ row }">
                    <el-button size="small" link type="primary" @click="handleRestoreRejection(row.unitId)">恢复</el-button>
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </template>
    </template>

    <!-- 标记不合适弹窗 -->
    <el-dialog v-model="rejectDialogVisible" title="标记该房源不合适（自动移出后续推荐）" width="440px">
      <p v-if="rejectTarget"><strong>{{ rejectTarget.projectName }} · {{ rejectTarget.unit.unitLabel }}</strong></p>
      <el-form label-position="top" size="small">
        <el-form-item label="不合适原因" required>
          <el-select v-model="rejectForm.reasonCode" style="width: 100%">
            <el-option v-for="r in REJECT_REASONS" :key="r.value" :label="r.label" :value="r.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="补充说明（选填）">
          <el-input v-model="rejectForm.reasonNote" type="textarea" :rows="2" placeholder="如：客户介意临主干道噪音" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rejectDialogVisible = false">取消</el-button>
        <el-button type="danger" @click="confirmRejectUnit">确认排除</el-button>
      </template>
    </el-dialog>

    <!-- 发送前合规预览弹窗 -->
    <el-dialog v-model="sharePreviewVisible" title="发送前外客选房单合规预览" width="600px">
      <el-alert
        type="warning"
        :closable="false"
        title="隐私与合规校验通过：已自动过滤内部底价、佣金提成、未批补贴与内部结算电话，外客需输入手机尾号后 4 位核验查看。"
        style="margin-bottom: 12px"
      />
      <p><strong>受邀核验尾号：</strong>{{ recipientPhoneLast4 }} · <strong>有效期：</strong>{{ shareValidDays }} 天</p>
      <el-table :data="selectedCandidates" size="small" border>
        <el-table-column prop="projectName" label="项目" width="130" />
        <el-table-column label="房号 / 户型" min-width="150">
          <template #default="{ row }">{{ row.unit.unitLabel }} · {{ row.unit.layoutText || "-" }}</template>
        </el-table-column>
        <el-table-column label="对外参考总价" width="135">
          <template #default="{ row }">{{ formatExactMoney(row.unit.totalPrice) }}</template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="sharePreviewVisible = false">返回修改</el-button>
        <el-button type="primary" @click="handleCreateShare">确认生成外客链接</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.re-top-bar,
.re-card-header,
.re-constraint-bar,
.re-share-composer,
.re-top3-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-top-bar {
  margin-bottom: 12px;
}

.re-top-bar h2 {
  margin: 0 0 8px;
}

.re-step-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.re-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-inline-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.re-filter-lbl {
  font-size: 12px;
  color: #475569;
  white-space: nowrap;
}

.re-top3-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 12px;
}

.re-top3-meta {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 4px;
}

.re-top3-line {
  font-size: 13px;
  margin: 4px 0;
  line-height: 1.5;
}

.re-top3-actions {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed #e2e8f0;
}

.re-share-composer {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed #e2e8f0;
}

.re-muted {
  color: #64748b;
  font-size: 12px;
}
</style>
