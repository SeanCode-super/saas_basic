<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  compareReQuotes,
  listReQuotes,
  type ReAiMatchedUnit,
  type ReQuoteRow
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import {
  calculateFullPurchasePlan,
  defaultDeedTaxRatePct,
  type LoanType,
  type RepaymentMethod
} from "@/utils/re-purchase-cost";

const props = defineProps<{
  opportunityId: number;
  selectedCandidates: ReAiMatchedUnit[];
  allCandidates: ReAiMatchedUnit[];
}>();

const emit = defineEmits<{
  (e: "goShare"): void;
  (e: "goQuote", oppId: number, projectId: number, unitId: number): void;
  (e: "scheduleVisit", oppId: number, projectCode?: string, unitLabel?: string): void;
}>();

const authStore = useAuthStore();
const store = useRealEstateStore();
const canSeeInternalCost = computed(
  () => authStore.hasPermission("biz_real_estate:team") || authStore.hasPermission("biz_real_estate:manage")
);

const activeSubTab = ref<"units" | "benefits">("units");

// 完整购置测算参数
const calc = reactive({
  downPaymentPercent: 30,
  years: 30,
  loanType: "COMMERCIAL" as LoanType,
  repaymentMethod: "EQUAL_INSTALLMENT" as RepaymentMethod,
  commercialRatePct: 3.35,
  providentRatePct: 2.85,
  providentLoanAmount: 600000,
  firstHome: true,
  customDeedTaxRatePct: undefined as number | undefined,
  maintenanceFundPerSqm: 100,
  miscFees: 500
});

const compareUnits = computed(() =>
  props.selectedCandidates.length > 0 ? props.selectedCandidates : props.allCandidates.slice(0, 3)
);

function projectFacts(projectId: number): Record<string, string> {
  const proj: any = store.projects.find((p) => p.id === projectId);
  return proj?.dossier?.facts || {};
}

function planForUnit(item: ReAiMatchedUnit) {
  const area = Number(item.unit.areaSqm || 0);
  const deedTaxRatePct =
    calc.customDeedTaxRatePct != null ? calc.customDeedTaxRatePct : defaultDeedTaxRatePct(area, calc.firstHome);
  return calculateFullPurchasePlan({
    totalPrice: Number(item.unit.totalPrice || 0),
    areaSqm: area,
    downPaymentPercent: calc.downPaymentPercent,
    years: calc.years,
    loanType: calc.loanType,
    repaymentMethod: calc.repaymentMethod,
    commercialRatePct: calc.commercialRatePct,
    providentRatePct: calc.providentRatePct,
    providentLoanAmount: calc.providentLoanAmount,
    deedTaxRatePct,
    maintenanceFundPerSqm: calc.maintenanceFundPerSqm,
    miscFees: calc.miscFees
  });
}

// 优惠方案对比（FR-05 / U15）
const quotes = ref<ReQuoteRow[]>([]);
const quoteIdA = ref<number | undefined>(undefined);
const quoteIdB = ref<number | undefined>(undefined);
const quoteComparison = ref<any>(null);
const loadingQuotes = ref(false);

async function loadQuotes() {
  if (!props.opportunityId) return;
  loadingQuotes.value = true;
  try {
    const list = await listReQuotes(undefined, props.opportunityId);
    quotes.value = list;
    if (list.length >= 2) {
      quoteIdA.value = list[0].id;
      quoteIdB.value = list[1].id;
      await runQuoteCompare();
    } else {
      quoteComparison.value = null;
    }
  } catch {
    quotes.value = [];
  } finally {
    loadingQuotes.value = false;
  }
}

async function runQuoteCompare() {
  if (!quoteIdA.value || !quoteIdB.value || quoteIdA.value === quoteIdB.value) {
    ElMessage.warning("请选择两份不同的报价/优惠方案进行对比");
    return;
  }
  try {
    quoteComparison.value = await compareReQuotes(quoteIdA.value, quoteIdB.value);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "对比方案加载失败");
  }
}

watch(() => props.opportunityId, loadQuotes, { immediate: true });
</script>

<template>
  <el-tabs v-model="activeSubTab">
    <!-- Tab 1: 多套房源横向对比 + 完整购置费用测算 -->
    <el-tab-pane :label="`多房源对比与月供税费测算 (${compareUnits.length})`" name="units">
      <el-card shadow="never" style="margin-bottom: 12px">
        <template #header>
          <div class="re-card-header">
            <strong>贷款与购置税费测算参数（纯商贷 / 公积金 / 组合贷 · 等额本息 / 等额本金）</strong>
            <el-button size="small" type="primary" plain @click="emit('goShare')">去生成家庭选房单 →</el-button>
          </div>
        </template>
        <el-form inline size="small">
          <el-form-item label="贷款方式">
            <el-select v-model="calc.loanType" style="width: 110px">
              <el-option label="纯商贷" value="COMMERCIAL" />
              <el-option label="纯公积金" value="PROVIDENT" />
              <el-option label="组合贷" value="MIXED" />
            </el-select>
          </el-form-item>
          <el-form-item label="还款方式">
            <el-select v-model="calc.repaymentMethod" style="width: 110px">
              <el-option label="等额本息" value="EQUAL_INSTALLMENT" />
              <el-option label="等额本金" value="EQUAL_PRINCIPAL" />
            </el-select>
          </el-form-item>
          <el-form-item label="首付(%)">
            <el-input-number v-model="calc.downPaymentPercent" :min="0" :max="100" :step="5" style="width: 100px" />
          </el-form-item>
          <el-form-item label="年限">
            <el-input-number v-model="calc.years" :min="1" :max="30" style="width: 90px" />
          </el-form-item>
          <el-form-item v-if="calc.loanType !== 'PROVIDENT'" label="商贷利率(%)">
            <el-input-number v-model="calc.commercialRatePct" :min="0" :max="20" :precision="2" :step="0.05" style="width: 105px" />
          </el-form-item>
          <el-form-item v-if="calc.loanType !== 'COMMERCIAL'" label="公积金利率(%)">
            <el-input-number v-model="calc.providentRatePct" :min="0" :max="15" :precision="2" :step="0.05" style="width: 105px" />
          </el-form-item>
          <el-form-item v-if="calc.loanType === 'MIXED'" label="公积金贷款额(元)">
            <el-input-number v-model="calc.providentLoanAmount" :min="0" :step="50000" style="width: 135px" />
          </el-form-item>
          <el-form-item label="套数">
            <el-radio-group v-model="calc.firstHome">
              <el-radio-button :value="true">首套</el-radio-button>
              <el-radio-button :value="false">二套</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="维修基金(元/㎡)">
            <el-input-number v-model="calc.maintenanceFundPerSqm" :min="0" :step="10" style="width: 105px" />
          </el-form-item>
        </el-form>
        <div class="re-muted">提示：契税按首套/二套与 140㎡ 分界自动估算，实际税费与利率以签约当日银行及税务核定为准。</div>
      </el-card>

      <el-empty v-if="!compareUnits.length" description="请先在「AI 好房推荐」中筛选或勾选 2~4 套房源" />
      <div v-else class="re-compare-grid">
        <el-card v-for="item in compareUnits" :key="item.unit.id" shadow="never" class="re-compare-card">
          <template #header>
            <div class="re-card-header">
              <strong>{{ item.projectName }} · {{ item.unit.unitLabel }}</strong>
              <el-tag size="small" type="primary">{{ formatExactMoney(item.unit.totalPrice) }}</el-tag>
            </div>
          </template>
          <div class="re-compare-sec">
            <p><strong>户型面积：</strong>{{ item.unit.layoutText || "-" }} · {{ item.unit.areaSqm || "-" }} ㎡ · {{ item.unit.orientation || "朝向待补" }}</p>
            <p><strong>楼层与核验：</strong>{{ item.unit.floorNo ? `${item.unit.floorNo} 层` : "-" }} · 核验于 {{ String(item.unit.lastVerifiedAt || "").slice(0, 16) || "待核" }}</p>
            <p><strong>物业 / 水电：</strong>{{ projectFacts(item.unit.projectId).propertyFee ? `${projectFacts(item.unit.projectId).propertyFee}元/㎡·月` : "待补" }} / {{ projectFacts(item.unit.projectId).waterTariff || "-" }}水 {{ projectFacts(item.unit.projectId).electricityTariff || "-" }}电</p>
          </div>
          <div v-if="planForUnit(item)" class="re-cost-box">
            <div class="re-cost-row"><span>预计首付款</span><strong>{{ formatExactMoney(planForUnit(item)!.downPayment) }}</strong></div>
            <div class="re-cost-row"><span>贷款总额</span><span>{{ formatExactMoney(planForUnit(item)!.totalPrincipal) }}</span></div>
            <div class="re-cost-row">
              <span>{{ calc.repaymentMethod === "EQUAL_INSTALLMENT" ? "参考月供" : "首月月供" }}</span>
              <strong style="color: #2563eb">{{ formatExactMoney(planForUnit(item)!.firstMonthPayment) }} / 月</strong>
            </div>
            <div v-if="calc.repaymentMethod === 'EQUAL_PRINCIPAL'" class="re-cost-row">
              <span>末月月供（逐月递减）</span>
              <span>{{ formatExactMoney(planForUnit(item)!.lastMonthPayment) }} / 月</span>
            </div>
            <div class="re-cost-row"><span>总利息</span><span>{{ formatExactMoney(planForUnit(item)!.totalInterest) }}</span></div>
            <div class="re-cost-row"><span>预估契税 + 维修基金</span><span>{{ formatExactMoney(planForUnit(item)!.totalTaxesAndFees) }}</span></div>
            <div class="re-cost-row re-cost-total"><span>首付+税费总准备金</span><strong>{{ formatExactMoney(planForUnit(item)!.totalUpfrontCash) }}</strong></div>
          </div>
          <div class="re-compare-sec">
            <p><strong>匹配理由：</strong>{{ item.matchReason }}</p>
            <p v-if="item.tradeOffs?.length"><strong>权衡点：</strong>{{ item.tradeOffs.join("；") }}</p>
            <p v-if="item.adverseFactorNotes?.length" style="color: #dc2626"><strong>不利因素：</strong>{{ item.adverseFactorNotes.join("；") }}</p>
          </div>
          <div class="re-card-actions">
            <el-button size="small" type="primary" plain @click="emit('scheduleVisit', opportunityId, store.projects.find(p => p.id===item.unit.projectId)?.projectCode, item.unit.unitLabel)">约看</el-button>
            <el-button size="small" type="warning" plain @click="emit('goQuote', opportunityId, item.unit.projectId, item.unit.id)">发起报价</el-button>
          </div>
        </el-card>
      </div>
    </el-tab-pane>

    <!-- Tab 2: 优惠与报价方案对比（FR-05 / U15） -->
    <el-tab-pane :label="`优惠与报价方案对比 (${quotes.length})`" name="benefits">
      <el-card v-loading="loadingQuotes" shadow="never">
        <div class="re-toolbar" style="margin-bottom: 12px">
          <el-select v-model="quoteIdA" placeholder="选择方案 A" style="width: 240px">
            <el-option v-for="q in quotes" :key="q.id" :label="`报价 #${q.id} · ${q.unitLabel || q.unitId} · 实付 ${formatExactMoney(q.payableTotalPrice)}`" :value="q.id" />
          </el-select>
          <el-select v-model="quoteIdB" placeholder="选择方案 B" style="width: 240px">
            <el-option v-for="q in quotes" :key="q.id" :label="`报价 #${q.id} · ${q.unitLabel || q.unitId} · 实付 ${formatExactMoney(q.payableTotalPrice)}`" :value="q.id" />
          </el-select>
          <el-button type="primary" :disabled="!quoteIdA || !quoteIdB" @click="runQuoteCompare">对比两套优惠方案</el-button>
        </div>

        <el-empty v-if="!quoteComparison" description="该客户至少需要 2 份报价/优惠方案才可横向对比（可从房源发起报价）" />
        <el-descriptions v-else :column="2" border size="small">
          <el-descriptions-item label="方案 A 客户实付">{{ formatExactMoney(quoteComparison.quoteA?.payableTotalPrice) }}</el-descriptions-item>
          <el-descriptions-item label="方案 B 客户实付">{{ formatExactMoney(quoteComparison.quoteB?.payableTotalPrice) }}</el-descriptions-item>
          <el-descriptions-item label="方案 A 优惠 / 权益">{{ quoteComparison.quoteA?.benefitsJson || `直减 ${formatExactMoney(quoteComparison.quoteA?.discountAmount)}` }}</el-descriptions-item>
          <el-descriptions-item label="方案 B 优惠 / 权益">{{ quoteComparison.quoteB?.benefitsJson || `直减 ${formatExactMoney(quoteComparison.quoteB?.discountAmount)}` }}</el-descriptions-item>
          <el-descriptions-item label="客户实付差额" :span="2">
            <el-tag type="warning">{{ formatExactMoney(quoteComparison.payableDiff) }}</el-tag>
          </el-descriptions-item>
          <template v-if="canSeeInternalCost">
            <el-descriptions-item label="方案 A 门店承担 / 成本（经理可见）">
              {{ quoteComparison.quoteA?.costBearer || "-" }} · {{ formatExactMoney(quoteComparison.quoteA?.storeSubsidyCost || 0) }}
            </el-descriptions-item>
            <el-descriptions-item label="方案 B 门店承担 / 成本（经理可见）">
              {{ quoteComparison.quoteB?.costBearer || "-" }} · {{ formatExactMoney(quoteComparison.quoteB?.storeSubsidyCost || 0) }}
            </el-descriptions-item>
            <el-descriptions-item label="门店成本差额（经理可见）" :span="2">
              <el-tag type="danger">{{ formatExactMoney(quoteComparison.storeCostDiff || 0) }}</el-tag>
            </el-descriptions-item>
          </template>
        </el-descriptions>
      </el-card>
    </el-tab-pane>
  </el-tabs>
</template>

<style scoped>
.re-card-header,
.re-toolbar,
.re-card-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-compare-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 12px;
}

.re-compare-sec {
  font-size: 13px;
  line-height: 1.55;
  margin-bottom: 10px;
}

.re-compare-sec p {
  margin: 4px 0;
}

.re-cost-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px;
  margin-bottom: 10px;
}

.re-cost-row {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  padding: 3px 0;
}

.re-cost-total {
  border-top: 1px dashed #cbd5e1;
  margin-top: 4px;
  padding-top: 6px;
  color: #0f172a;
}

.re-muted {
  color: #64748b;
  font-size: 12px;
}
</style>
