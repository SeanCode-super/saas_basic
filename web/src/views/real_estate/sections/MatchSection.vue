<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  createPublicReShare,
  getRePurchaseSituation,
  listReAutoRecommendations,
  listReShareGrants,
  matchReAiUnits,
  requestReUnitHold,
  revokeReShareGrant,
  triggerReAutoRecommend,
  type ReAiMatchedUnit,
  type RePurchaseSituation
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { useReWorkPage } from "../useReWorkPage";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { familyShareNotes, revisitQuestions } from "@/utils/re-share-feedback";
import { formatExactMoney, formatExactMoneyRange } from "@/utils/re-money";
import { estimatePurchaseCost } from "@/utils/re-purchase-cost";
import ReMoneyInput from "../ReMoneyInput.vue";

const authStore = useAuthStore();
const store = useRealEstateStore();
const {page,handle,pageLabel} = useReWorkPage();

const emit = defineEmits<{
  (e: "goQuote", oppId?: number, projectId?: number, unitId?: number): void;
  (e: "scheduleVisit", oppId: number, projectCode?: string, unitLabel?: string, shareId?: number): void;
  (e: "openCustomer", oppId: number): void;
}>();

const canTrade = computed(() => authStore.hasPermission("biz_real_estate:trade"));

const financing=reactive({down:undefined as number|undefined,years:undefined as number|undefined,rate:undefined as number|undefined});
function financingFor(price:number) {
  const {down,years,rate}=financing;
  if(down==null || years==null || rate==null) return [];
  const estimate=estimatePurchaseCost(price,down,years,rate);
  return estimate ? [["首付款",estimate.downPayment],["贷款额",estimate.principal],["月供",estimate.monthly],["总利息",estimate.interest]].map(([label,value])=>({label,value:Number(value)})) : [];
}
const loading = ref(false);
const situation = ref<RePurchaseSituation | null>(null);
const matchResult = ref<{ summary: string; disclaimer: string; candidates: ReAiMatchedUnit[] } | null>(null);
const autoRecommendations = ref<any[]>([]);
const shareGrants = ref<any[]>([]);

const filterForm = reactive({
  projectId: undefined as number | undefined,
  maxBudget: undefined as number | undefined,
  layoutKeyword: ""
});

const selectedUnitIds = ref<number[]>([]);
const compareDrawerVisible = ref(false);
const recipientPhoneLast4 = ref("");
const lastCreatedShareUrl = ref("");

const selectedCandidates = computed(() => {
  const candidates = matchResult.value?.candidates || [];
  return candidates.filter((item) => selectedUnitIds.value.includes(item.unit.id));
});

async function initData() {
  await Promise.all([store.ensureOpportunities(), store.ensureProjects()]);
  if (store.selectedOpportunityId) {
    await loadCustomerMatchWorkspace();
  }
}

let loadSequence = 0;
async function loadCustomerMatchWorkspace() {
  const sequence = ++loadSequence;
  matchResult.value = null; selectedUnitIds.value = []; situation.value = null;
  autoRecommendations.value = []; shareGrants.value = [];
  if (!store.selectedOpportunityId) return;
  loading.value = true;
  try {
    const oppId = store.selectedOpportunityId;
    const [sit, autoList, shares] = await Promise.all([
      getRePurchaseSituation(oppId).catch(() => null),
      listReAutoRecommendations(oppId).catch(() => []),
      listReShareGrants(oppId).catch(() => [])
    ]);
    if (sequence !== loadSequence) return;
    situation.value = sit;
    autoRecommendations.value = autoList;
    shareGrants.value = shares;

    if (store.selectedOpportunity?.budgetMax && !filterForm.maxBudget) {
      filterForm.maxBudget = store.selectedOpportunity.budgetMax;
    }

    const result = await matchReAiUnits({
      opportunityId: oppId,
      projectId: filterForm.projectId,
      maxBudget: filterForm.maxBudget,
      layoutKeyword: filterForm.layoutKeyword.trim() || undefined
    });
    if (sequence !== loadSequence) return;
    matchResult.value = result;
    selectedUnitIds.value = [];
  } catch (err: any) {
    if (sequence === loadSequence) ElMessage.error(err?.response?.data?.message || err?.message || "加载智能选房单失败");
  } finally {
    if (sequence === loadSequence) loading.value = false;
  }
}

watch(() => store.selectedOpportunityId, () => {
  recipientPhoneLast4.value = ""; lastCreatedShareUrl.value = ""; selectedUnitIds.value = [];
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

async function handleCreateShare() {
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
  const share = await createPublicReShare({
    opportunityId: store.selectedOpportunityId,
    unitIds: selectedUnitIds.value,
    recipientPhoneLast4: recipientPhoneLast4.value.trim()
  });
  const token = share.shareToken || "";
  lastCreatedShareUrl.value = `${window.location.origin}/public/re-share/${token}`;
  ElMessage.success(`已生成包含 ${selectedUnitIds.value.length} 套房源的外客分享页`);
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
  return familyShareNotes(jsonStr).map((entry) => (entry.room ? entry.room + " · " : "") + entry.note).join("；") || "暂未收到可共享的意见";
}

onMounted(initData);
</script>

<template>
  <section class="re-match-page">
    <div class="re-top-bar">
      <h2>{{pageLabel || "帮客户选房"}}</h2>
      <div class="re-toolbar">
        <el-select v-model="store.selectedOpportunityId" filterable placeholder="选定客户家庭" style="width: 260px">
          <el-option v-for="o in store.opportunities" :key="o.id" :label="`${o.title} (${o.opportunityCode})`" :value="o.id" />
        </el-select>
        <el-select v-model="filterForm.projectId" clearable placeholder="限定项目" style="width: 170px">
          <el-option v-for="p in store.projects" :key="p.id" :label="p.projectName" :value="p.id" />
        </el-select>
        <el-input v-model="filterForm.layoutKeyword" clearable placeholder="户型关键词如 三室" style="width: 150px" />
        <ReMoneyInput v-model="filterForm.maxBudget" placeholder="最高预算(元)" />
        <el-button type="primary" :loading="loading" @click="loadCustomerMatchWorkspace">重算匹配</el-button>
        <el-button v-if="!handle || page==='recommendations'" @click="handleAutoRecommend">生成 Top-3 方案</el-button>
      </div>
    </div>

    <el-empty v-if="!store.selectedOpportunityId" description="请先在上方选择或去「客户」列表选定一位购房客户" />

    <template v-else>
      <!-- 已确认约束与矛盾/补问提示 -->
      <el-card v-if="store.selectedOpportunity" shadow="never" style="margin-bottom: 12px">
        <div class="re-constraint-bar">
          <div>
            <strong>{{ store.selectedOpportunity.title }}（{{ store.selectedOpportunity.opportunityCode }}）</strong>
            <div class="re-muted">
              负责人：{{ store.selectedOpportunity.ownerUserName || "-" }} · 预算区间：{{ formatExactMoneyRange(store.selectedOpportunity.budgetMin, store.selectedOpportunity.budgetMax) }}
            </div>
          </div>
          <div v-if="situation?.nextVerificationItems?.length" class="re-questions">
            <el-tag v-for="q in situation.nextVerificationItems.slice(0, 2)" :key="q" type="warning" effect="plain">
              待补充确认：{{ q }}
            </el-tag>
          </div>
        </div>
        <el-alert v-if="matchResult?.disclaimer" :title="matchResult.disclaimer" type="info" :closable="false" style="margin-top: 8px" />
      </el-card>

      <!-- 候选匹配列表 -->
      <el-card shadow="never" style="margin-bottom: 14px">
        <template #header>
          <div class="re-card-header">
            <strong>{{page==='compare' ? "选择要对比的房源" : page==='shares' ? "选择要分享的房源" : "推荐房源清单"}}（已勾选 {{ selectedUnitIds.length }} 套）</strong>
            <div class="re-toolbar">
              <el-button size="small" v-if="!handle || page==='compare'" :disabled="selectedCandidates.length < 2" @click="compareDrawerVisible = true">
                横向对比已选（{{ selectedCandidates.length }}）
              </el-button>
            </div>
          </div>
        </template>

        <el-table
          v-loading="loading"
          :data="matchResult?.candidates || []"
          size="small"
          border
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" width="44" />
          <el-table-column prop="projectName" label="项目" width="130" />
          <el-table-column label="房号 / 户型" min-width="160">
            <template #default="{ row }">
              <strong>{{ row.unit.unitLabel }}</strong>
              <div class="re-muted">{{ row.unit.layoutText || "-" }} · {{ row.unit.areaSqm || "-" }}㎡</div>
            </template>
          </el-table-column>
          <el-table-column label="参考总价" width="140">
            <template #default="{ row }">{{ formatExactMoney(row.unit.totalPrice) }}</template>
          </el-table-column>
          <el-table-column prop="matchReason" label="为何合适" min-width="200" />
          <el-table-column label="权衡与风险提示" min-width="200">
            <template #default="{ row }">
              <div v-if="row.tradeOffs?.length">{{ row.tradeOffs.join("；") }}</div>
              <div v-if="row.adverseFactorNotes?.length" style="color: #dc2626">
                注意：{{ row.adverseFactorNotes.join("；") }}
              </div>
            </template>
          </el-table-column>
          <el-table-column v-if="canTrade" label="操作" width="210" fixed="right">
            <template #default="{ row }">
              <el-button size="small" link type="primary" @click="emit('scheduleVisit', store.selectedOpportunityId!, store.projects.find(p => p.id===row.unit.projectId)?.projectCode, row.unit.unitLabel)">
                约看
              </el-button>
              <el-button size="small" link type="warning" @click="emit('goQuote', store.selectedOpportunityId!, row.unit.projectId, row.unit.id)">
                去报价
              </el-button>
              <el-button size="small" link type="success" @click="handleLockUnitFromMatch(row.unit.id, row.unit.unitLabel)">
                锁房
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <!-- 按勾选清单生成分享 -->
        <div class="re-share-composer">
          <div>
            <strong>对选定家庭成员发出外客选房单</strong>
            <div class="re-muted">
              将实际发出已勾选的 {{ selectedUnitIds.length }} 套：{{ selectedCandidates.map((c) => c.unit.unitLabel).join("、") || "暂未勾选" }}
            </div>
          </div>
          <div class="re-toolbar">
            <el-input v-model="recipientPhoneLast4" maxlength="4" placeholder="受邀人手机末4位" style="width: 150px" />
            <el-button type="primary" :disabled="!selectedUnitIds.length" @click="handleCreateShare">生成受邀分享链接</el-button>
            <el-button v-if="lastCreatedShareUrl" @click="copyShareUrl(lastCreatedShareUrl)">复制最新链接</el-button>
          </div>
        </div>
      </el-card>

      <!-- Top-3 重算记录与已发分享管理 -->
      <el-row :gutter="14">
        <el-col v-if="!handle || page==='shares'" :xs="24" :lg="handle ? 24 : 14">
          <el-card shadow="never">
            <template #header><strong>已发外客分享与家人反馈（支持即时撤回）</strong></template>
            <el-table :data="shareGrants" size="small" border>
              <el-table-column prop="shareToken" label="分享凭证" min-width="110">
                <template #default="{ row }">{{ String(row.shareToken || "").slice(0, 10) }}…</template>
              </el-table-column>
              <el-table-column prop="revoked" label="状态" width="90">
                <template #default="{ row }">
                  <el-tag size="small" :type="!row.revoked ? 'success' : 'info'">
                    {{ !row.revoked ? "生效中" : "已撤回" }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="expiresAt" label="有效期" width="135">
                <template #default="{ row }">{{ String(row.expiresAt || "").slice(0, 16) || "-" }}</template>
              </el-table-column>
              <el-table-column label="家人反馈内容" min-width="180">
                <template #default="{ row }">{{ parseFeedbackNote(row.memberFeedbackJson) }}</template>
              </el-table-column>
              <el-table-column label="操作" width="140">
                <template #default="{ row }">
                  <el-button v-if="!row.revoked && revisitQuestions(row.memberFeedbackJson)" size="small" link type="primary"
                    @click="emit('scheduleVisit',row.opportunityId,undefined,undefined,row.id)">带着问题约复看</el-button>
                  <el-button size="small" link type="primary" @click="copyShareUrl(row.shareToken)">复制</el-button>
                  <el-button v-if="!row.revoked" size="small" link type="danger" @click="handleRevokeShare(row.id)">
                    撤回
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-card>
        </el-col>
        <el-col v-if="!handle || page==='recommendations'" :xs="24" :lg="handle ? 24 : 10">
          <el-card shadow="never">
            <template #header><strong>自动推盘 Top-3 历史批次</strong></template>
            <el-table :data="autoRecommendations" size="small" border>
              <el-table-column prop="triggerSource" label="触发来源" width="130" />
              <el-table-column label="房源与待核实信息" min-width="200">
                <template #default="{ row }">
                  <p v-if="row.status !== 'ACTIVE'">{{ row.invalidReason || '历史结果已失效' }}</p>
                  <template v-else>
                    <p v-for="item in row.topRecommendations" :key="item.unit.id">{{ item.projectName }} · {{ item.unit.unitLabel }} · {{ formatExactMoney(item.unit.totalPrice) }}</p>
                    <p v-if="!row.topRecommendations.length">暂无匹配房源</p>
                  </template>
                  <p v-for="q in row.followUpQuestions" :key="q">{{ q }}</p>
                </template>
              </el-table-column>
            </el-table>
          </el-card>
        </el-col>
      </el-row>
    </template>

    <!-- 多套横向对比抽屉 -->
    <el-drawer v-model="compareDrawerVisible" title="多套房源横向对比" size="760px">
      <el-form inline label-position="top">
        <el-form-item label="首付比例（%）"><el-input-number v-model="financing.down" :min="0" :max="100" :precision="2"/></el-form-item>
        <el-form-item label="贷款期限（年）"><el-input-number v-model="financing.years" :min="1" :max="40" :precision="0"/></el-form-item>
        <el-form-item label="年利率（%）"><el-input-number v-model="financing.rate" :min="0" :max="100" :precision="3"/></el-form-item>
      </el-form>
      <p>等额本息试算，首付和利率按客户提供的条件填写，结果不含税费。</p>
      <div class="re-compare-grid">
        <el-card v-for="item in selectedCandidates" :key="item.unit.id" shadow="never">
          <template #header>
            <strong>{{ item.projectName }} · {{ item.unit.unitLabel }}</strong>
          </template>
          <p><strong>参考总价：</strong>{{ formatExactMoney(item.unit.totalPrice) }}</p>
          <p v-for="line in financingFor(Number(item.unit.totalPrice))" :key="String(line.label)">{{line.label}} {{formatExactMoney(line.value)}} 元</p>
          <p><strong>户型面积：</strong>{{ item.unit.layoutText || "-" }} / {{ item.unit.areaSqm || "-" }} ㎡</p>
          <p><strong>推荐原因：</strong>{{ item.matchReason }}</p>
          <p><strong>权衡点：</strong>{{ item.tradeOffs?.join("；") || "无" }}</p>
          <p style="color: #b45309"><strong>风险/不利因素：</strong>{{ item.adverseFactorNotes?.join("；") || "暂未标注不利因素" }}</p>
        </el-card>
      </div>
    </el-drawer>
  </section>
</template>

<style scoped>
.re-top-bar,
.re-card-header,
.re-constraint-bar,
.re-share-composer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.re-top-bar {
  margin-bottom: 14px;
}

.re-top-bar h2 {
  margin: 0;
}

.re-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-questions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.re-share-composer {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed #e2e8f0;
}

.re-compare-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}

.re-muted {
  color: #64748b;
  font-size: 13px;
}
</style>
