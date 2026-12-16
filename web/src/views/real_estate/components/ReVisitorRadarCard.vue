<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { RefreshCw } from "@lucide/vue";
import ReMicroMotionBadge from "@/components/real_estate/ReMicroMotionBadge.vue";
import { listRecentVisitorRadar, type VisitorRadarItem } from "@/api/modules/real-estate-commercial";

const props = withDefaults(
  defineProps<{
    opportunityId?: number;
    limit?: number;
  }>(),
  {
    limit: 5
  }
);

const router = useRouter();
const loading = ref(false);
const items = ref<VisitorRadarItem[]>([]);

function eventLabel(ev: string) {
  const map: Record<string, string> = {
    OPEN_SHARE: "打开选房单",
    VIEW_FLOOR_PLAN: "细看户型图",
    FAVORITE_UNIT: "收藏房源",
    DURATION_PING: "深度停留",
    ASK_AI: "咨询 AI 顾问"
  };
  return map[ev] || "浏览动态";
}

function shortTime(ts: string) {
  if (!ts) return "";
  return ts.replace("T", " ").slice(5, 16);
}

async function load() {
  loading.value = true;
  try {
    items.value = await listRecentVisitorRadar(props.opportunityId, props.limit);
  } catch {
    items.value = [];
  } finally {
    loading.value = false;
  }
}

function goCustomer(item: VisitorRadarItem) {
  void router.push(`/apps/real_estate/customers/opportunities/${item.opportunityId}`);
}

onMounted(load);
defineExpose({ refresh: load });
</script>

<template>
  <el-card shadow="never" class="radar-card">
    <template #header>
      <div class="radar-head">
        <div class="radar-title-wrap">
          <ReMicroMotionBadge :variant="items.length ? 'radar-pulse' : 'live-dot'" />
          <strong>客户访客雷达</strong>
          <span v-if="items.length" class="radar-count re-tabular">近 {{ items.length }} 条实时动态</span>
        </div>
        <el-button size="small" :loading="loading" @click="load">
          <RefreshCw :size="12" class="re-lucide-icon" style="margin-right: 4px" />
          刷新
        </el-button>
      </div>
    </template>

    <div v-if="!items.length" class="radar-empty">
      发送选房单或算价海报给客户后，客户打开查看或收藏房源时这里会实时提醒。
    </div>

    <div v-else class="radar-list">
      <div
        v-for="item in items"
        :key="item.id"
        class="radar-row"
        @click="goCustomer(item)"
      >
        <div class="radar-row-top">
          <span class="radar-badge" :class="item.eventType === 'FAVORITE_UNIT' ? 'is-hot' : ''">
            {{ eventLabel(item.eventType) }}
          </span>
          <strong class="radar-opp">{{ item.opportunityTitle }}</strong>
          <span class="radar-time">{{ shortTime(item.createdAt) }}</span>
        </div>
        <p class="radar-detail">{{ item.detailText }}</p>
      </div>
    </div>
  </el-card>
</template>

<style scoped>
.radar-card {
  margin-bottom: 12px;
}

.radar-card :deep(.el-card__body) {
  padding: 10px 14px;
}

.radar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.radar-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.radar-pulse {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #16a34a;
  box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.16);
}

.radar-count {
  font-size: 11.5px;
  color: #64748b;
}

.radar-empty {
  padding: 12px 4px;
  font-size: 12.5px;
  color: #94a3b8;
  text-align: center;
}

.radar-list {
  display: flex;
  flex-direction: column;
}

.radar-row {
  padding: 8px 6px;
  border-bottom: 1px solid #f1f5f9;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s;
}

.radar-row:last-child {
  border-bottom: 0;
}

.radar-row:hover {
  background: #f8fafc;
}

.radar-row-top {
  display: flex;
  align-items: center;
  gap: 7px;
}

.radar-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: #eff6ff;
  color: #2563eb;
  flex-shrink: 0;
}

.radar-badge.is-hot {
  background: #fef2f2;
  color: #dc2626;
}

.radar-opp {
  font-size: 13px;
  color: #0f172a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.radar-time {
  font-size: 11.5px;
  color: #94a3b8;
  flex-shrink: 0;
}

.radar-detail {
  margin: 4px 0 0;
  font-size: 12px;
  color: #64748b;
  line-height: 1.45;
}
</style>
