<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
  Bell,
  Calendar,
  CircleCheck,
  Money,
  Refresh,
  Stamp,
  Timer,
  WarningFilled
} from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";
import ReReminderInbox from "@/views/real_estate/ReReminderInbox.vue";
import {
  claimRePoolOpportunity,
  getReMenuBadges,
  markAllReNotificationsRead,
  type ReBusinessReminderItem
} from "@/api/modules/real-estate";

type BizCategory = "ALL" | "POOL" | "FOLLOWUP" | "APPROVAL" | "FINANCE";

const router = useRouter();
const route = useRoute();

const activeCategory = ref<BizCategory>("ALL");
const popoverVisible = ref(false);
const loading = ref(false);
const claimingId = ref<number | null>(null);
const estateRevision = ref(0);
const totalUnread = ref(0);
const bizItems = ref<ReBusinessReminderItem[]>([]);
let pollTimer: ReturnType<typeof setInterval> | null = null;

const poolCount = computed(() => bizItems.value.filter((i) => i.category === "POOL").length);

const filteredBizItems = computed(() => {
  if (activeCategory.value === "ALL") return bizItems.value;
  if (activeCategory.value === "FOLLOWUP") {
    return bizItems.value.filter((i) => i.category === "FOLLOWUP" || i.category === "VISIT");
  }
  return bizItems.value.filter((i) => i.category === activeCategory.value);
});

async function refreshBusinessReminders() {
  loading.value = true;
  try {
    const res = await getReMenuBadges();
    bizItems.value = res.items || [];
    totalUnread.value = Number(res.totalCount || 0);
    window.dispatchEvent(new CustomEvent("re-badges-updated", { detail: res.badges || {} }));
  } catch {
    // 静默容错，避免非房产空间报错
  } finally {
    loading.value = false;
  }
}

async function handleReadAll() {
  try {
    await markAllReNotificationsRead();
    estateRevision.value += 1;
    await refreshBusinessReminders();
    ElMessage.success("业务提醒已全部标为已读");
  } catch {
    ElMessage.error("标记已读失败");
  }
}

async function handleBizItemClick(item: ReBusinessReminderItem) {
  if (item.routePath) {
    await router.push(item.routePath);
  }
  popoverVisible.value = false;
}

const categoryPortalMap: Record<BizCategory, { label: string; path: string }> = {
  ALL: { label: "进入今日工作台", path: "/apps/real_estate/work/today" },
  POOL: { label: "进入公海抢客池", path: "/apps/real_estate/customers/pool" },
  FOLLOWUP: { label: "进入跟进与带看", path: "/apps/real_estate/visits/schedule" },
  APPROVAL: { label: "进入审批中心", path: "/apps/real_estate/oa/approvals" },
  FINANCE: { label: "进入资金佣金", path: "/apps/real_estate/commissions/mine" }
};

async function goCategoryPortal(cat: BizCategory) {
  const target = categoryPortalMap[cat] || categoryPortalMap.ALL;
  await router.push(target.path);
  popoverVisible.value = false;
}

function handleInboxNavigate() {
  popoverVisible.value = false;
}

async function handleQuickClaim(item: ReBusinessReminderItem) {
  if (!item.opportunityId || claimingId.value) return;
  claimingId.value = item.opportunityId;
  try {
    await claimRePoolOpportunity(item.opportunityId);
    ElMessage.success("抢入成功！客户已归入您的「我的客户」");
    popoverVisible.value = false;
    await refreshBusinessReminders();
    void router.push(`/apps/real_estate/customers/opportunities/${item.opportunityId}`);
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || err?.message || "手慢一步，客户已被其他顾问抢入");
    await refreshBusinessReminders();
  } finally {
    claimingId.value = null;
  }
}

function onExternalRefresh() {
  void refreshBusinessReminders();
}

watch(popoverVisible, (open) => {
  if (open) {
    estateRevision.value += 1;
    void refreshBusinessReminders();
  }
});

watch(
  () => route.path,
  () => {
    void refreshBusinessReminders();
  }
);

onMounted(() => {
  void refreshBusinessReminders();
  window.addEventListener("re-refresh-reminders", onExternalRefresh);
  pollTimer = setInterval(() => {
    void refreshBusinessReminders();
  }, 60_000);
});

onUnmounted(() => {
  window.removeEventListener("re-refresh-reminders", onExternalRefresh);
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
});
</script>

<template>
  <el-popover
    v-model:visible="popoverVisible"
    placement="bottom-end"
    :width="400"
    trigger="click"
    popper-class="notification-center-popover"
  >
    <template #reference>
      <button class="notif-trigger-btn" aria-label="业务提醒中心">
        <el-badge
          :value="totalUnread"
          :hidden="totalUnread === 0"
          :max="99"
          class="notif-badge"
        >
          <el-icon class="bell-icon"><Bell /></el-icon>
        </el-badge>
      </button>
    </template>

    <div class="notif-panel">
      <!-- Header -->
      <div class="notif-header">
        <div class="header-left">
          <span class="header-title">业务提醒中心</span>
          <div class="ws-status is-live">
            <span class="pulse-dot" />
            <span class="status-text">实时同步</span>
          </div>
        </div>
        <div class="header-right">
          <el-button
            link
            type="primary"
            size="small"
            :disabled="totalUnread === 0"
            @click="handleReadAll"
          >
            全部已读
          </el-button>
        </div>
      </div>

      <!-- 纯业务维度分类 Tab（彻底剔除系统平台级运维告警） -->
      <div class="notif-tabs">
        <button class="tab-btn" :class="{ 'is-active': activeCategory === 'ALL' }" @click="activeCategory = 'ALL'">
          全部
        </button>
        <button class="tab-btn" :class="{ 'is-active': activeCategory === 'POOL' }" @click="activeCategory = 'POOL'">
          公海抢客{{ poolCount > 0 ? `(${poolCount})` : "" }}
        </button>
        <button class="tab-btn" :class="{ 'is-active': activeCategory === 'FOLLOWUP' }" @click="activeCategory = 'FOLLOWUP'">
          跟进带看
        </button>
        <button class="tab-btn" :class="{ 'is-active': activeCategory === 'APPROVAL' }" @click="activeCategory = 'APPROVAL'">
          待我审批
        </button>
        <button class="tab-btn" :class="{ 'is-active': activeCategory === 'FINANCE' }" @click="activeCategory = 'FINANCE'">
          回款预警
        </button>
      </div>

      <!-- 实时业务提醒列表 -->
      <div v-loading="loading" class="notif-list">
        <div
          v-for="item in filteredBizItems"
          :key="item.id"
          class="notif-item is-unread"
          @click="handleBizItemClick(item)"
        >
          <div class="item-icon-box" :class="`category-${item.category.toLowerCase()}`">
            <el-icon v-if="item.category === 'RISK'" style="color: #dc2626;"><WarningFilled /></el-icon>
            <el-icon v-else-if="item.category === 'APPROVAL'"><Stamp /></el-icon>
            <el-icon v-else-if="item.category === 'VISIT'"><Calendar /></el-icon>
            <el-icon v-else-if="item.category === 'FINANCE'"><Money /></el-icon>
            <el-icon v-else><Timer /></el-icon>
          </div>
          <div class="item-content">
            <div class="item-title-row">
              <span class="item-title">{{ item.title }}</span>
              <span v-if="item.critical" class="unread-dot" />
            </div>
            <p class="item-desc">{{ item.summary }}</p>
            <div class="item-time" style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
              <span>{{ item.timeText }}</span>
              <el-button
                v-if="item.category === 'POOL' && item.opportunityId"
                type="primary"
                size="small"
                :loading="claimingId === item.opportunityId"
                @click.stop="handleQuickClaim(item)"
              >
                立即抢入
              </el-button>
              <el-button
                v-else-if="item.routePath"
                link
                type="primary"
                size="small"
                @click.stop="handleBizItemClick(item)"
              >
                前往办理
              </el-button>
            </div>
          </div>
        </div>

        <ReReminderInbox
          v-if="popoverVisible && activeCategory === 'ALL'"
          embedded
          :page-size="4"
          :revision="estateRevision"
          @read="refreshBusinessReminders"
          @navigate="handleInboxNavigate"
        />

        <div v-if="filteredBizItems.length === 0 && activeCategory !== 'ALL'" class="notif-empty">
          <el-icon :size="30" class="empty-icon"><CircleCheck /></el-icon>
          <span>当前分类暂无待处理业务提醒</span>
          <el-button size="small" type="primary" plain style="margin-top: 8px" @click="goCategoryPortal(activeCategory)">
            {{ categoryPortalMap[activeCategory].label }}
          </el-button>
        </div>
      </div>

      <!-- Footer -->
      <div class="notif-footer">
        <el-button size="small" link type="primary" @click="goCategoryPortal(activeCategory)">
          {{ categoryPortalMap[activeCategory].label }}
        </el-button>
        <el-button size="small" link type="primary" @click="refreshBusinessReminders">
          <el-icon><Refresh /></el-icon> 刷新
        </el-button>
      </div>
    </div>
  </el-popover>
</template>

<style scoped>
.notif-trigger-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  margin-right: 10px;
  flex-shrink: 0;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  color: var(--el-text-color-regular);
  cursor: pointer;
  transition: all 0.2s;
}

.notif-badge :deep(.el-badge__content.is-fixed) {
  top: -3px;
  right: 3px;
  height: 17px;
  line-height: 17px;
  padding: 0 5px;
  font-size: 10px;
  z-index: 2;
}

.notif-trigger-btn:hover {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}

.bell-icon {
  font-size: 17px;
}

.notif-panel {
  display: flex;
  flex-direction: column;
  max-height: 500px;
}

.notif-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.header-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--el-text-color-primary);
}

.ws-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 99px;
  font-size: 11px;
  background: #ecfdf5;
  color: #15803d;
}

.pulse-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #16a34a;
}

.notif-tabs {
  display: flex;
  gap: 6px;
  padding: 10px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.tab-btn {
  border: none;
  background: transparent;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  cursor: pointer;
}

.tab-btn.is-active {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-weight: 600;
}

.notif-list {
  flex: 1;
  overflow-y: auto;
  max-height: 360px;
  padding: 8px 0;
}

.notif-item {
  display: flex;
  gap: 10px;
  padding: 10px 8px;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.15s;
}

.notif-item:hover {
  background: #f8fafc;
}

.item-icon-box {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: #eff6ff;
  color: #2563eb;
}

.item-icon-box.category-approval {
  background: #fef3c7;
  color: #d97706;
}

.item-icon-box.category-finance {
  background: #fee2e2;
  color: #dc2626;
}

.item-icon-box.category-visit {
  background: #dcfce7;
  color: #16a34a;
}

.item-content {
  flex: 1;
  min-width: 0;
}

.item-title-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.item-title {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
}

.unread-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ef4444;
  flex-shrink: 0;
}

.item-desc {
  margin: 3px 0;
  font-size: 12px;
  color: #475569;
  line-height: 1.45;
}

.item-time {
  font-size: 11px;
  color: #94a3b8;
}

.notif-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 28px 0;
  color: #94a3b8;
  font-size: 13px;
}

.notif-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 8px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.footer-hint {
  font-size: 11px;
  color: #94a3b8;
}
</style>
