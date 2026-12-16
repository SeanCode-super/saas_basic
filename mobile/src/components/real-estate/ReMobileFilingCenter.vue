<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import {
  apiListAllReFilings,
  apiMarkReFilingVisited,
  apiRenewReFiling,
  type ReMobileFilingRecord
} from "../../api/real-estate";
import { reGet } from "../../utils/re-queues";
import ReMobileFilingSheet from "./ReMobileFilingSheet.vue";

const loading = ref(false);
const rows = ref<ReMobileFilingRecord[]>([]);
const statusFilter = ref<"ALL" | "ACTIVE" | "EXPIRING" | "VISITED" | "EXPIRED">("ALL");
const keyword = ref("");
const actingId = ref<number | null>(null);

const sheetVisible = ref(false);
const customers = ref<any[]>([]);
const pickedOppId = ref<number>(0);

const kpis = computed(() => {
  const all = rows.value;
  let active = 0, expiring = 0, visited = 0, expired = 0;
  for (const r of all) {
    const st = String(r.status || "").toUpperCase();
    const hrs = Number(r.hoursRemaining ?? 999);
    if (st === "VISITED") visited++;
    else if (st === "EXPIRED" || hrs <= 0) expired++;
    else {
      active++;
      if (hrs <= 48) expiring++;
    }
  }
  return { total: all.length, active, expiring, visited, expired };
});

const filteredRows = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return rows.value.filter((r) => {
    const st = String(r.status || "").toUpperCase();
    const hrs = Number(r.hoursRemaining ?? 999);
    if (statusFilter.value === "ACTIVE" && (st === "VISITED" || st === "EXPIRED" || hrs <= 0)) return false;
    if (statusFilter.value === "EXPIRING" && !(st !== "VISITED" && st !== "EXPIRED" && hrs > 0 && hrs <= 48)) return false;
    if (statusFilter.value === "VISITED" && st !== "VISITED") return false;
    if (statusFilter.value === "EXPIRED" && !(st === "EXPIRED" || (st !== "VISITED" && hrs <= 0))) return false;
    if (kw) {
      const hay = `${r.projectName || ""} ${r.customerName || ""} ${r.customerMobileMasked || ""} ${r.advisorName || ""}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
});

const selectedOpp = computed(() => customers.value.find((c) => Number(c.id) === Number(pickedOppId.value)) || null);

async function loadAll() {
  loading.value = true;
  try {
    rows.value = (await apiListAllReFilings()) || [];
  } catch (e: any) {
    uni.showToast({ title: e?.message || "报备台账读取失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

async function openNewFiling() {
  if (!customers.value.length) {
    try {
      const res: any = await reGet("opportunities", { page: 1, size: 100 });
      customers.value = Array.isArray(res) ? res : res?.records || res?.rows || [];
    } catch {
      customers.value = [];
    }
  }
  if (!customers.value.length) {
    uni.showToast({ title: "暂无可报备客户，请先新建客户", icon: "none" });
    return;
  }
  if (!pickedOppId.value) pickedOppId.value = Number(customers.value[0].id);
  sheetVisible.value = true;
}

function onPickOpp(e: any) {
  const idx = Number(e?.detail?.value ?? 0);
  if (customers.value[idx]) pickedOppId.value = Number(customers.value[idx].id);
}

async function handleRenew(row: ReMobileFilingRecord) {
  if (actingId.value) return;
  actingId.value = row.id;
  try {
    await apiRenewReFiling(row.id, 15);
    uni.showToast({ title: "已一键续报保护期", icon: "success" });
    await loadAll();
  } catch (e: any) {
    uni.showToast({ title: e?.message || "续报失败", icon: "none" });
  } finally {
    actingId.value = null;
  }
}

async function handleVisited(row: ReMobileFilingRecord) {
  if (actingId.value) return;
  actingId.value = row.id;
  try {
    await apiMarkReFilingVisited(row.id);
    uni.showToast({ title: "已确认客户到访", icon: "success" });
    await loadAll();
  } catch (e: any) {
    uni.showToast({ title: e?.message || "更新失败", icon: "none" });
  } finally {
    actingId.value = null;
  }
}

function copyTemplate(row: ReMobileFilingRecord) {
  const text = [
    `【新房报备】${row.projectName || "-"}`,
    `客户称呼：${row.customerName || "-"}`,
    `客户电话：${row.customerMobileMasked || "现场核验"}`,
    `预计到访：${(row.expectedVisitAt || "").replace("T", " ").slice(0, 16) || "近期到访"}`,
    `保护截止：${(row.expiresAt || "").replace("T", " ").slice(0, 16) || "-"}`,
    `渠道顾问：${row.advisorName || "-"}`
  ].join("\n");
  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: "微信报备话术已复制", icon: "success" })
  });
}

function statusBadge(row: ReMobileFilingRecord) {
  const st = String(row.status || "").toUpperCase();
  const hrs = Number(row.hoursRemaining ?? 999);
  if (st === "VISITED") return { text: "已到访确认", cls: "visited" };
  if (st === "EXPIRED" || hrs <= 0) return { text: "保护已失效", cls: "expired" };
  if (hrs <= 48) return { text: `剩 ${Math.max(1, Math.round(hrs))}h 到期`, cls: "expiring" };
  return { text: `保护中 · 剩 ${Math.ceil(hrs / 24)} 天`, cls: "active" };
}

onMounted(() => {
  void loadAll();
});
</script>

<template>
  <view class="fc-wrap">
    <view class="fc-kpi-grid">
      <view class="fc-kpi" :class="{ on: statusFilter === 'ALL' }" @click="statusFilter = 'ALL'">
        <text class="fc-kpi-num">{{ kpis.total }}</text>
        <text class="fc-kpi-lbl">全部报备</text>
      </view>
      <view class="fc-kpi" :class="{ on: statusFilter === 'ACTIVE' }" @click="statusFilter = 'ACTIVE'">
        <text class="fc-kpi-num primary">{{ kpis.active }}</text>
        <text class="fc-kpi-lbl">保护期中</text>
      </view>
      <view class="fc-kpi" :class="{ on: statusFilter === 'EXPIRING' }" @click="statusFilter = 'EXPIRING'">
        <text class="fc-kpi-num warn">{{ kpis.expiring }}</text>
        <text class="fc-kpi-lbl">48h临期</text>
      </view>
      <view class="fc-kpi" :class="{ on: statusFilter === 'VISITED' }" @click="statusFilter = 'VISITED'">
        <text class="fc-kpi-num ok">{{ kpis.visited }}</text>
        <text class="fc-kpi-lbl">已到访</text>
      </view>
    </view>

    <view class="fc-toolbar">
      <input v-model="keyword" class="fc-search" placeholder="搜楼盘 / 客户 / 顾问" />
      <button class="fc-new-btn" @click="openNewFiling">+ 新建报备</button>
    </view>

    <view v-if="customers.length > 0 && sheetVisible" class="fc-opp-bar">
      <picker :range="customers" range-key="title" @change="onPickOpp">
        <view class="fc-opp-picker">报备客户：{{ selectedOpp?.title || "点击切换客户" }} ▾</view>
      </picker>
    </view>

    <view v-if="loading && !rows.length" class="fc-empty">正在读取报备与保护期台账…</view>
    <view v-else-if="!filteredRows.length" class="fc-empty">
      <text>当前筛选下暂无楼盘报备记录</text>
      <button class="fc-new-btn" style="margin-top: 10px" @click="openNewFiling">发起首笔报备</button>
    </view>

    <view v-for="row in filteredRows" :key="row.id" class="fc-card">
      <view class="fc-card-top">
        <text class="fc-proj">{{ row.projectName || "在售楼盘" }}</text>
        <text class="fc-badge" :class="statusBadge(row).cls">{{ statusBadge(row).text }}</text>
      </view>
      <text class="fc-meta">客户：{{ row.customerName || "-" }}（{{ row.customerMobileMasked || "隐号保护" }}）</text>
      <text class="fc-meta">顾问：{{ row.advisorName || "-" }} · 保护至 {{ (row.expiresAt || "-").replace("T", " ").slice(0, 16) }}</text>
      <view class="fc-actions">
        <button class="fc-act" @click="copyTemplate(row)">复制报备话术</button>
        <button v-if="row.status !== 'VISITED'" class="fc-act warn" :disabled="actingId === row.id" @click="handleRenew(row)">一键续报</button>
        <button v-if="row.status !== 'VISITED'" class="fc-act ok" :disabled="actingId === row.id" @click="handleVisited(row)">标记已到访</button>
      </view>
    </view>

    <ReMobileFilingSheet
      v-model:visible="sheetVisible"
      :opportunity-id="pickedOppId || undefined"
      :customer-name="selectedOpp?.primaryCustomerName || selectedOpp?.title"
      :customer-phone-masked="selectedOpp?.primaryCustomerPhoneMasked || ''"
      :advisor-name="selectedOpp?.ownerUserName"
      @updated="loadAll"
    />
  </view>
</template>

<style scoped>
.fc-wrap { padding: 8px 0 20px; }
.fc-kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }
.fc-kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 6px; text-align: center; display: flex; flex-direction: column; gap: 2px; }
.fc-kpi.on { border-color: #2563eb; background: #eff6ff; }
.fc-kpi-num { font-size: 18px; font-weight: 800; color: #0f172a; }
.fc-kpi-num.primary { color: #2563eb; }
.fc-kpi-num.warn { color: #d97706; }
.fc-kpi-num.ok { color: #16a34a; }
.fc-kpi-lbl { font-size: 11px; color: #64748b; }
.fc-toolbar { display: flex; gap: 8px; margin-bottom: 10px; align-items: center; }
.fc-search { flex: 1; height: 38px; background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 0 12px; font-size: 13px; }
.fc-new-btn { margin: 0; height: 38px; padding: 0 14px; border-radius: 10px; background: #2563eb; color: #fff; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; }
.fc-new-btn::after, .fc-act::after { border: none; }
.fc-opp-bar { margin-bottom: 8px; }
.fc-opp-picker { background: #eff6ff; color: #1d4ed8; padding: 8px 12px; border-radius: 10px; font-size: 13px; font-weight: 600; }
.fc-empty { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 28px 16px; text-align: center; color: #64748b; font-size: 13px; display: flex; flex-direction: column; align-items: center; }
.fc-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 12px 14px; margin-bottom: 10px; display: flex; flex-direction: column; gap: 5px; }
.fc-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.fc-proj { font-size: 15px; font-weight: 700; color: #0f172a; }
.fc-badge { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
.fc-badge.active { background: #eff6ff; color: #1d4ed8; }
.fc-badge.expiring { background: #fef3c7; color: #b45309; }
.fc-badge.visited { background: #dcfce7; color: #15803d; }
.fc-badge.expired { background: #f1f5f9; color: #64748b; }
.fc-meta { font-size: 12.5px; color: #475569; }
.fc-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; padding-top: 8px; border-top: 1px solid #f1f5f9; }
.fc-act { margin: 0; height: 32px; padding: 0 10px; border-radius: 8px; font-size: 12px; font-weight: 600; background: #f1f5f9; color: #334155; display: inline-flex; align-items: center; }
.fc-act.warn { background: #fff7ed; color: #c2410c; }
.fc-act.ok { background: #dcfce7; color: #15803d; }
</style>
