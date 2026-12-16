<script setup lang="ts">
import { computed, ref } from "vue";
import { onPullDownRefresh, onShow } from "@dcloudio/uni-app";
import AppIcon from "../../components/ui/AppIcon.vue";
import AppEmpty from "../../components/ui/AppEmpty.vue";
import AppSkeleton from "../../components/ui/AppSkeleton.vue";
import {
  apiClaimRePoolOpportunity,
  apiListRealEstateOpportunities,
  apiListRePoolOpportunities,
  type MobileReOpportunitySummary
} from "../../api/real-estate";
import { hasReAction, mobileWorkUrl } from "../../utils/re-navigation";
import { opportunityStageLabel } from "../../../../shared/real-estate/follow-up-history";

type TabKey = "ALL" | "COMPANY" | "SELF" | "POOL";

const activeTab = ref<TabKey>("ALL");
const keyword = ref("");
const loading = ref(false);
const loadError = ref("");
const customers = ref<MobileReOpportunitySummary[]>([]);
const poolItems = ref<any[]>([]);
const claimingId = ref<number | null>(null);

const canCreate = computed(() => hasReAction("create"));
const canDispatch = computed(() => hasReAction("lead_dispatch"));
const canPool = computed(() => hasReAction("pool"));

function fmtBudget(min?: number, max?: number) {
  const toWan = (v?: number) => {
    if (!v) return "0";
    const w = v >= 10000 ? v / 10000 : v;
    return Number(w.toFixed(2)).toString();
  };
  return `${toWan(min)}-${max ? toWan(max) : "不限"}万`;
}
function isCompanyLead(item: MobileReOpportunitySummary) {
  const s = (item.sourceType || item.originChannel || "").toUpperCase();
  return s === "COMPANY_ASSIGNED";
}

const companyCount = computed(() => customers.value.filter(isCompanyLead).length);
const selfCount = computed(() => customers.value.filter((x) => !isCompanyLead(x)).length);

const visibleCustomers = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return customers.value.filter((item) => {
    if (activeTab.value === "COMPANY" && !isCompanyLead(item)) return false;
    if (activeTab.value === "SELF" && isCompanyLead(item)) return false;
    if (!kw) return true;
    const hay = `${item.primaryCustomerName || ""} ${item.primaryCustomerPhoneMasked || ""} ${item.title || ""} ${item.ownerUserName || ""}`.toLowerCase();
    return hay.includes(kw);
  });
});

async function loadData() {
  if (!uni.getStorageSync("sb_access_token")) {
    uni.reLaunch({ url: "/pages/login/login" });
    return;
  }
  loading.value = true;
  loadError.value = "";
  try {
    const jobs: Promise<any>[] = [
      apiListRealEstateOpportunities({ page: 1 }).then((rows) => {
        customers.value = Array.isArray(rows) ? rows : [];
      })
    ];
    if (canPool.value) {
      jobs.push(
        apiListRePoolOpportunities()
          .then((rows) => {
            poolItems.value = Array.isArray(rows) ? rows : [];
          })
          .catch(() => {
            poolItems.value = [];
          })
      );
    }
    await Promise.all(jobs);
  } catch (err: any) {
    loadError.value = err?.message || "客户列表加载失败，请稍后重试";
  } finally {
    loading.value = false;
  }
}

async function claimPoolItem(oppId: number) {
  claimingId.value = oppId;
  try {
    await apiClaimRePoolOpportunity(oppId);
    uni.showToast({ title: "认领成功，已加入我的客户", icon: "success" });
    activeTab.value = "ALL";
    await loadData();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "认领失败", icon: "none" });
  } finally {
    claimingId.value = null;
  }
}

function openCustomer(id: number) {
  uni.navigateTo({ url: mobileWorkUrl("customers", "opportunities", id) });
}

function openCreate() {
  uni.navigateTo({ url: mobileWorkUrl("customers", "opportunities") + "&intent=create" });
}

function openDispatch() {
  uni.navigateTo({ url: mobileWorkUrl("customers", "dispatch") });
}

onShow(() => {
  void loadData();
});

onPullDownRefresh(async () => {
  await loadData();
  uni.stopPullDownRefresh();
});
</script>

<template>
  <view class="re-cust-hub">
    <!-- 顶部标题与快捷入口 -->
    <view class="hub-header">
      <view>
        <text class="hub-title">房产客户</text>
        <text class="hub-sub">私海客户跟进、公司派单与公海认领</text>
      </view>
      <view class="hub-actions">
        <button v-if="canDispatch" class="hub-btn secondary" @click="openDispatch">客资管理</button>
        <button v-if="canCreate" class="hub-btn primary" @click="openCreate">+ 新建客户</button>
      </view>
    </view>

    <!-- 分类胶囊栏 -->
    <scroll-view scroll-x class="chip-scroll" :show-scrollbar="false">
      <view class="chip-row">
        <button class="chip-btn" :class="{ active: activeTab === 'ALL' }" @click="activeTab = 'ALL'">
          全部 ({{ customers.length }})
        </button>
        <button class="chip-btn" :class="{ active: activeTab === 'COMPANY' }" @click="activeTab = 'COMPANY'">
          公司资源 ({{ companyCount }})
        </button>
        <button class="chip-btn" :class="{ active: activeTab === 'SELF' }" @click="activeTab = 'SELF'">
          自拓资源 ({{ selfCount }})
        </button>
        <button v-if="canPool" class="chip-btn" :class="{ active: activeTab === 'POOL' }" @click="activeTab = 'POOL'">
          公海待领 ({{ poolItems.length }})
        </button>
      </view>
    </scroll-view>

    <!-- 搜索栏 -->
    <view v-if="activeTab !== 'POOL'" class="search-bar">
      <AppIcon name="search" :size="16" color="#94a3b8" />
      <input
        v-model="keyword"
        class="search-input"
        placeholder="搜索客户姓名 / 脱敏手机号 / 购房需求 / 负责人"
        confirm-type="search"
      />
      <button v-if="keyword" class="clear-btn" @click="keyword = ''">清空</button>
    </view>

    <!-- 骨架屏 -->
    <view v-if="loading && !customers.length" class="state-box">
      <AppSkeleton type="list" :count="3" />
    </view>

    <!-- 异常态 -->
    <view v-else-if="loadError" class="state-box">
      <AppEmpty :title="loadError" action-text="重新读取" @action="loadData" />
    </view>

    <!-- 公海待领 -->
    <view v-else-if="activeTab === 'POOL'" class="card-list">
      <AppEmpty
        v-if="!poolItems.length"
        title="当前暂无公海待领需求"
        description="当门店或同事交出购房需求时，会实时出现在这里供认领"
      />
      <view v-for="d in poolItems" :key="d.opportunityId || d.id" class="cust-card">
        <view class="card-top">
          <text class="cust-name">{{ d.title || d.opportunityCode || "待认领购房需求" }}</text>
          <text class="tag amber">公海待领</text>
        </view>
        <text v-if="d.dropReason" class="meta-line">退回原因：{{ d.dropReason }}</text>
        <text v-if="d.nextAction" class="next-line">交接待办：{{ d.nextAction }}</text>
        <view class="card-foot">
          <button
            class="claim-btn"
            :disabled="claimingId === (d.opportunityId || d.id)"
            @click="claimPoolItem(d.opportunityId || d.id)"
          >
            {{ claimingId === (d.opportunityId || d.id) ? "认领中..." : "认领该客户" }}
          </button>
        </view>
      </view>
    </view>

    <!-- 我的客户列表 -->
    <view v-else-if="!visibleCustomers.length" class="state-box">
      <AppEmpty
        type="data"
        :title="keyword.trim() ? '没有找到匹配的房产客户' : '当前分类暂无客户'"
        desc="可点击右上角快速建档，或切换至【公海待领】认领客户"
        :action-text="keyword.trim() ? '清空搜索' : '刷新列表'"
        @action="keyword.trim() ? (keyword = '') : loadData()"
      />
    </view>

    <view v-else class="card-list">
      <view
        v-for="item in visibleCustomers"
        :key="item.id"
        class="cust-card"
        @click="openCustomer(item.id)"
      >
        <view class="card-top">
          <view class="cust-head">
            <view class="cust-avatar">{{ (item.primaryCustomerName || item.title || "客").slice(0, 1) }}</view>
            <view class="cust-id">
              <text class="cust-name">{{ item.primaryCustomerName || item.title }}</text>
              <text class="cust-phone">{{ item.primaryCustomerPhoneMasked || "未留手机号" }}</text>
            </view>
          </view>
          <view class="tag-group">
            <text class="tag" :class="isCompanyLead(item) ? 'blue' : 'emerald'">
              {{ isCompanyLead(item) ? "公司资源" : "自拓资源" }}
            </text>
            <text class="tag slate">{{ opportunityStageLabel(item.stage) }}</text>
          </view>
        </view>
        <text class="demand-line">需求：{{ item.title }}</text>
        <text class="meta-line">
          负责人：{{ item.ownerUserName || "-" }}
          <text v-if="item.budgetMin || item.budgetMax"> · 预算：{{ fmtBudget(item.budgetMin, item.budgetMax) }}</text>
        </text>
        <text v-if="item.nextAction" class="next-line">下一步：{{ item.nextAction }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.re-cust-hub {
  min-height: 100vh;
  padding: calc(16px + env(safe-area-inset-top)) 14px calc(124px + env(safe-area-inset-bottom));
  box-sizing: border-box;
}
.hub-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}
.hub-title {
  display: block;
  font-size: 20px;
  font-weight: 750;
  color: #0f172a;
}
.hub-sub {
  display: block;
  font-size: 12px;
  color: #64748b;
  margin-top: 2px;
}
.hub-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.hub-btn {
  margin: 0;
  padding: 0 12px;
  height: 34px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.hub-btn::after,
.chip-btn::after,
.clear-btn::after,
.claim-btn::after {
  border: none;
}
.hub-btn.primary {
  background: #2563eb;
  color: #fff;
}
.hub-btn.secondary {
  background: #eff6ff;
  color: #1d4ed8;
}
.chip-scroll {
  width: 100%;
  white-space: nowrap;
  margin-bottom: 12px;
}
.chip-row {
  display: inline-flex;
  gap: 8px;
}
.chip-btn {
  margin: 0;
  padding: 0 14px;
  height: 32px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid #e2e8f0;
  color: #475569;
  font-size: 12.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.chip-btn.active {
  background: #0f172a;
  border-color: #0f172a;
  color: #fff;
  font-weight: 600;
}
.search-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 42px;
  padding: 0 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid #e2e8f0;
  margin-bottom: 12px;
}
.search-input {
  flex: 1;
  font-size: 13.5px;
  color: #0f172a;
}
.clear-btn {
  margin: 0;
  padding: 0 10px;
  height: 26px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.state-box {
  padding-top: 24px;
}
.card-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cust-card {
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid #e7edf5;
  border-radius: 16px;
  padding: 14px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.03);
}
.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.cust-head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.cust-avatar {
  width: 36px;
  height: 36px;
  border-radius: 999px;
  background: linear-gradient(135deg, #2563eb, #38bdf8);
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.cust-id {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.cust-name {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
}
.cust-phone {
  font-size: 12px;
  color: #64748b;
  margin-top: 2px;
}
.tag-group {
  display: flex;
  gap: 5px;
  flex-shrink: 0;
}
.tag {
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.tag.blue { background: #eff6ff; color: #1d4ed8; }
.tag.emerald { background: #ecfdf5; color: #047857; }
.tag.slate { background: #f1f5f9; color: #334155; }
.tag.amber { background: #fef3c7; color: #b45309; }
.demand-line {
  display: block;
  margin-top: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}
.meta-line {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: #64748b;
}
.next-line {
  display: block;
  margin-top: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  background: #f8fafc;
  font-size: 12px;
  color: #334155;
}
.card-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}
.claim-btn {
  margin: 0;
  padding: 0 14px;
  height: 32px;
  border-radius: 10px;
  background: #2563eb;
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
</style>
