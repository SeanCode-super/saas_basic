<script setup lang="ts">
import ReConversionReview from "./ReConversionReview.vue";
import RePolicyRules from "./RePolicyRules.vue";
import { computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/modules/auth";
import EstateJobContext from "@/components/platform/EstateJobContext.vue";
import { useRealEstateStore } from "@/stores/modules/real-estate";
import ReBusinessQueue from "./ReBusinessQueue.vue";
import TeamCommandCenter from "./TeamCommandCenter.vue";
import LeadDispatchCenter from "./LeadDispatchCenter.vue";
import ProjectFilingCenter from "./ProjectFilingCenter.vue";
import SalesLeaderboardView from "./SalesLeaderboardView.vue";
import WorkphoneAndEcCenter from "./WorkphoneAndEcCenter.vue";
import { useReWorkPage } from "./useReWorkPage";
import WorkbenchSection from "./sections/WorkbenchSection.vue";
import OpportunitiesSection from "./sections/OpportunitiesSection.vue";
import ProjectsSection from "./sections/ProjectsSection.vue";
import MatchSection from "./sections/MatchSection.vue";
import TradeSection from "./sections/TradeSection.vue";
import OpeningSection from "./sections/OpeningSection.vue";
import FinanceSection from "./sections/FinanceSection.vue";
import AfterSalesSection from "./sections/AfterSalesSection.vue";
import GroupSection from "./sections/GroupSection.vue";

export type ReSection =
  | "workbench"
  | "opportunities"
  | "projects"
  | "match"
  | "trade"
  | "opening"
  | "finance"
  | "after_sales"
  | "group";

const SECTION_KEYS: ReSection[] = [
  "workbench",
  "opportunities",
  "projects",
  "match",
  "trade",
  "opening",
  "finance",
  "after_sales",
  "group"
];

const props = defineProps<{
  initialSection?: ReSection;
}>();

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const store = useRealEstateStore();

function resolveSectionFromPath(path: string): ReSection | null {
  const clean = path.split("?")[0].replace(/\/+$/, "");
  const seg = clean.split("/").pop() as ReSection | undefined;
  return seg && SECTION_KEYS.includes(seg) ? seg : null;
}

const {handle, domain, recordId} = useReWorkPage();
const cityMapHome = computed(() => handle.value === "projects/list" && !recordId.value && route?.query?.view !== "ledger");
const queueHandles = new Set([
  "customers/assignments", "visits/invitations", "visits/records",
  "funds/accounts", "funds/invoices", "funds/partners", "commissions/contributions", "commissions/payments",
  "team/roster", "team/pipeline", "team/coaching", "team/transfers", "oa/notices", "oa/training",
  "analytics/inventory", "analytics/conversion", "analytics/targets", "analytics/revenue",
  "settings/access", "settings/privacy", "settings/offline"
]);
const domainSections: Record<string, ReSection> = {
  work:"workbench", customers:"opportunities", visits:"opportunities", projects:"projects", matching:"match",
  onsite:"trade", contracts:"trade", funds:"finance", commissions:"finance", aftersales:"after_sales",
  team:"group", oa:"group", analytics:"group", settings:"group"
};
const specializedSections: Record<string,ReSection> = {
  "onsite/registrations":"opening", "onsite/opening":"opening", "contracts/claims":"opening",
  "visits/schedule":"workbench", "oa/leave":"workbench",
  "funds/reconciliation":"group"
};
const activeSection = computed(() => specializedSections[handle.value] || domainSections[domain.value] || props.initialSection || resolveSectionFromPath(route?.path || "") || "opportunities");
const isQueue = computed(() => queueHandles.has(handle.value));
const legacyDestinations: Record<ReSection,string> = {
  workbench:"work/today",opportunities:"customers/opportunities",projects:"projects/list",match:"matching/recommendations",
  trade:"contracts/orders",opening:"onsite/filings",finance:"funds/receipts",after_sales:"aftersales/tickets",group:"team/cooperation"
};
function go(destination: string, query: Record<string,string|number|undefined>={}) {
  void router.push({path:"/apps/real_estate/"+destination,query});
}
function navigateSection(section: ReSection) { go(legacyDestinations[section]); }
watch(() => route?.fullPath, () => {
  const query = route?.query || {};
  const id = recordId.value;
  if (((domain.value==="customers" && handle.value!=="customers/assignments") || ["visits/followups","visits/recordings","matching/needs","matching/recommendations","matching/compare","matching/shares"].includes(handle.value)) && id) store.selectedOpportunityId=id;
  if (domain.value==="projects" && id) store.selectedProjectId=id;
  if (Number(query.opportunityId)>0) store.selectedOpportunityId=Number(query.opportunityId);
  if (Number(query.projectId)>0) store.selectedProjectId=Number(query.projectId);
  if (Number(query.orderId)>0) store.selectedOrderId=Number(query.orderId);
}, {immediate:true});
function handleOpenCustomer(oppId:number) {go("customers/opportunities/"+oppId);}
function handleGoMatch(oppId?:number) {go("matching/recommendations"+(oppId?"/"+oppId:""));}
function handleScheduleVisit(oppId:number,projectCode?:string,unitLabel?:string,shareId?:number) {
  store.pendingIntent={type:"SCHEDULE_VISIT",opportunityId:oppId,projectCode,unitLabel};
  go("visits/schedule",{opportunityId:oppId,projectCode,unitLabel,shareId});
}
function handleGoQuoteTrade(oppId?:number,projectId?:number,unitId?:number) {
  if (oppId) store.pendingIntent={type:"CREATE_QUOTE",opportunityId:oppId,projectId,unitId};
  go("contracts/quotes",{opportunityId:oppId,projectId,unitId});
}
function handleGoFinanceReceipt(orderId:number,projectId?:number) {
  store.pendingIntent={type:"RECORD_RECEIPT",orderId,projectId};go("funds/receipts",{orderId,projectId});
}
function handleGoAfterSales(orderId:number,projectId?:number) {
  store.pendingIntent={type:"CREATE_TICKET",orderId,projectId};go("aftersales/tickets",{orderId,projectId});
}
function handleCreateReferralCustomer(salutation?:string,mobile?:string) {
  store.pendingIntent={type:"CREATE_REFERRAL",salutation,mobile};go("customers/opportunities");
}
const operatorDisplay = computed(
  () => authStore.currentUser?.nickname || authStore.currentUser?.username || "置业顾问"
);
const innerViewKey = computed(() => {
  if (
    activeSection.value === "projects" &&
    !isQueue.value &&
    !["analytics/rankings", "team/roster", "analytics/targets", "analytics/group", "customers/dispatch", "onsite/filings", "visits/recordings", "settings/integrations", "analytics/conversion", "settings/policies"].includes(handle.value)
  ) {
    return "section::projects";
  }
  return handle.value || activeSection.value;
});
</script>

<template>
  <div class="re-shell" :class="{ 're-shell--city-map': cityMapHome }" :data-re-watermark="`${operatorDisplay} · 天枢房产工作台`">
    <EstateJobContext />
    <div v-if="!isQueue && ['match','trade','opening'].includes(activeSection) && store.selectedOpportunity" class="re-context-strip">
      <div class="re-ctx-items">
        <el-tag
          type="primary"
          effect="light"
          size="small"
          closable
          @close="store.selectedOpportunityId = undefined"
        >
          服务客户：{{ store.selectedOpportunity.title }} ({{ store.selectedOpportunity.opportunityCode }})
        </el-tag>
      </div>
      <div class="re-ctx-actions">
        <el-button v-if="activeSection !== 'match'" size="small" link type="primary" @click="handleGoMatch(store.selectedOpportunity.id)">
          帮该客户选房
        </el-button>
        <el-button v-if="activeSection !== 'trade'" size="small" link type="primary" @click="handleGoQuoteTrade(store.selectedOpportunity.id)">
          查看/发起交易
        </el-button>
      </div>
    </div>

    <Transition name="sb-page-flow" mode="out-in">
      <div :key="innerViewKey" class="re-content-body">
      <SalesLeaderboardView v-if="handle === 'analytics/rankings'" />
      <TeamCommandCenter v-else-if="['team/roster', 'analytics/targets', 'analytics/group'].includes(handle)" />
      <LeadDispatchCenter v-else-if="handle === 'customers/dispatch'" />
      <ProjectFilingCenter v-else-if="handle === 'onsite/filings'" />
      <WorkphoneAndEcCenter v-else-if="['visits/recordings', 'settings/integrations'].includes(handle)" />
      <ReConversionReview v-else-if="handle==='analytics/conversion'"/>
      <RePolicyRules v-else-if="handle==='settings/policies'"/>
      <ReBusinessQueue v-else-if="isQueue" />
      <WorkbenchSection
        v-else-if="activeSection === 'workbench'"
        @open-customer="handleOpenCustomer"
        @go-match="handleGoMatch"
      />
      <OpportunitiesSection
        v-else-if="activeSection === 'opportunities'"
        @go-match="handleGoMatch"
        @schedule-visit="handleScheduleVisit"
        @go-trade="handleGoQuoteTrade"
      />
      <ProjectsSection
        v-else-if="activeSection === 'projects'"
        @go-match="handleGoMatch"
        @schedule-visit="handleScheduleVisit"
        @go-quote="handleGoQuoteTrade"
      />
      <MatchSection
        v-else-if="activeSection === 'match'"
        @go-quote="handleGoQuoteTrade"
        @schedule-visit="handleScheduleVisit"
        @open-customer="handleOpenCustomer"
      />
      <TradeSection
        v-else-if="activeSection === 'trade'"
        @go-finance-receipt="handleGoFinanceReceipt"
        @go-after-sales="handleGoAfterSales"
        @go-opening="navigateSection('opening')"
      />
      <OpeningSection
        v-else-if="activeSection === 'opening'"
        @go-trade="navigateSection('trade')"
        @open-customer="handleOpenCustomer"
      />
      <FinanceSection v-else-if="activeSection === 'finance'" />
      <AfterSalesSection
        v-else-if="activeSection === 'after_sales'"
        @create-referral="handleCreateReferralCustomer"
      />
      <GroupSection v-else-if="activeSection === 'group'" />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.re-shell :deep(.re-single-tab > .el-tabs__header) {
  display: none;
}

.re-shell {
  padding: 14px 20px 28px;
  background: var(--sb-surface-bg, #f8fafc);
  min-height: calc(100vh - 64px);
}

.re-context-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 12px;
  margin-bottom: 12px;
  background: var(--sb-stage-bg);
  border: 1px solid var(--sb-border-subtle);
  border-radius: 8px;
}

.re-ctx-items,
.re-ctx-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-ctx-module {
  font-size: 13px;
  font-weight: 600;
  color: var(--sb-text-primary);
}

.re-operator {
  font-size: 12px;
  color: var(--sb-text-muted);
}

.re-content-body {
  width: 100%;
}

:global(.console-shell__stage > .console-shell__workspace:has(> .re-shell--city-map)) {
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}
.re-shell.re-shell--city-map {
  display: flex;
  flex-direction: column;
  background: var(--sb-stage-bg);
  flex: 1;
  height: 100%;
  min-height: 0;
  padding: 0;
}
.re-shell--city-map :deep(.estate-job-context) {
  flex: none;
  padding: 5px 14px;
  margin: 0;
  font-size: 12px;
  background: var(--el-bg-color);
}
.re-shell--city-map .re-context-strip { flex: none; margin: 0; border-radius: 0; padding: 3px 14px; }
.re-shell--city-map .re-content-body { flex: 1; min-height: 0; }
</style>
