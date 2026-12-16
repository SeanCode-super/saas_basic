<script setup lang="ts">
import { onMounted, ref } from "vue";
import { apiListReVisitorRadar } from "../../api/real-estate";

const loading = ref(false);
const items = ref<any[]>([]);

function eventLabel(ev: string) {
  const map: Record<string, string> = {
    OPEN_SHARE: "打开选房单",
    VIEW_FLOOR_PLAN: "细看户型图",
    FAVORITE_UNIT: "收藏房源",
    DURATION_PING: "深度浏览",
    ASK_AI: "咨询 AI"
  };
  return map[ev] || "访客动态";
}

function shortTime(ts: string) {
  return ts ? String(ts).replace("T", " ").slice(5, 16) : "";
}

async function load() {
  loading.value = true;
  try {
    items.value = (await apiListReVisitorRadar(undefined, 4)) || [];
  } catch {
    items.value = [];
  } finally {
    loading.value = false;
  }
}

function openOpp(oppId: number) {
  uni.navigateTo({ url: `/pages/real-estate/opportunities?opportunityId=${oppId}` });
}

onMounted(load);
</script>

<template>
  <view v-if="items.length" class="mrad-card">
    <view class="mrad-head">
      <view class="mrad-title-wrap">
        <view class="mrad-dot" />
        <text class="mrad-title">客户访客雷达（{{ items.length }}）</text>
      </view>
      <text class="mrad-refresh" @click="load">{{ loading ? "刷新中" : "刷新" }}</text>
    </view>

    <view v-for="item in items" :key="item.id" class="mrad-row" @click="openOpp(item.opportunityId)">
      <view class="mrad-row-top">
        <text class="mrad-badge" :class="{ hot: item.eventType === 'FAVORITE_UNIT' }">
          {{ eventLabel(item.eventType) }}
        </text>
        <text class="mrad-opp">{{ item.opportunityTitle }}</text>
        <text class="mrad-time">{{ shortTime(item.createdAt) }}</text>
      </view>
      <text class="mrad-detail">{{ item.detailText }}</text>
    </view>
  </view>
</template>

<style scoped>
.mrad-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px;
  margin-bottom: 10px;
}

.mrad-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.mrad-title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mrad-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #16a34a;
}

.mrad-title {
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
}

.mrad-refresh {
  font-size: 12px;
  color: #2563eb;
}

.mrad-row {
  padding: 8px 0;
  border-top: 1px solid #f1f5f9;
}

.mrad-row-top {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mrad-badge {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: #eff6ff;
  color: #2563eb;
  flex-shrink: 0;
}

.mrad-badge.hot {
  background: #fef2f2;
  color: #dc2626;
}

.mrad-opp {
  font-size: 12.5px;
  font-weight: 600;
  color: #0f172a;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mrad-time {
  font-size: 11px;
  color: #94a3b8;
  flex-shrink: 0;
}

.mrad-detail {
  display: block;
  margin-top: 3px;
  font-size: 12px;
  color: #64748b;
  line-height: 1.45;
}
</style>
