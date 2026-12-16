<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { apiListReProjectFloorPlans } from "../../api/real-estate";
import { resolveActiveReUserIdentity } from "../../utils/re-offline-cache";

const props = defineProps<{
  projectId: number;
  projectName?: string;
}>();

const emit = defineEmits<{
  (e: "filter-layout", roomStructure: string): void;
}>();

const loading = ref(false);
const items = ref<any[]>([]);
const activeFilter = ref("ALL");
const expandedId = ref<number | null>(null);

const filterPills = computed(() => {
  const counts = new Map<number, number>();
  for (const fp of items.value) {
    const b = Number(fp.bedrooms || 3);
    counts.set(b, (counts.get(b) || 0) + 1);
  }
  const list = [{ key: "ALL", label: `全部(${items.value.length})` }];
  Array.from(counts.keys())
    .sort((a, b) => a - b)
    .forEach((b) => list.push({ key: `B_${b}`, label: `${b}居(${counts.get(b)})` }));
  return list;
});

const filtered = computed(() => {
  if (activeFilter.value === "ALL") return items.value;
  if (activeFilter.value.startsWith("B_")) {
    const b = Number(activeFilter.value.slice(2));
    return items.value.filter((i) => Number(i.bedrooms || 0) === b);
  }
  return items.value;
});

function fmtWan(min?: number, max?: number) {
  if (!min && !max) return "一房一价";
  const f = (v: number) => (v >= 10000 ? `${(v / 10000).toFixed(1).replace(/\.0$/, "")}万` : `${v}元`);
  if (min && max && Math.abs(min - max) > 1000) return `约 ${f(min)}-${f(max)}`;
  return `约 ${f(min || max || 0)}`;
}

async function load() {
  if (!props.projectId) return;
  loading.value = true;
  try {
    items.value = (await apiListReProjectFloorPlans(props.projectId)) || [];
    activeFilter.value = "ALL";
  } catch {
    items.value = [];
  } finally {
    loading.value = false;
  }
}

watch(() => props.projectId, load, { immediate: true });

function previewImg(url?: string) {
  const src = url || "/floor-plans/layout-3r2h2b.svg";
  const abs = src.startsWith("http") ? src : `${window.location.origin}${src}`;
  uni.previewImage({ urls: [abs], current: abs });
}

function copyPitch(text?: string) {
  if (!text) return;
  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: "讲盘话术已复制", icon: "none" })
  });
}

function copyPublicLink(plan: any) {
  const uid = resolveActiveReUserIdentity()?.userId;
  const origin = typeof window !== "undefined" ? window.location.origin.replace(":5174", ":9528") : "";
  const link = `${origin}/public/re-floor-plan/${plan.id}${uid ? `?advisor=${uid}` : ""}`;
  uni.setClipboardData({
    data: link,
    success: () => uni.showToast({ title: "外客户型预约链接已复制", icon: "none" })
  });
}
</script>

<template>
  <view class="mfp-box">
    <view class="mfp-head">
      <text class="mfp-title">在售户型图库与讲盘（{{ items.length }}）</text>
      <text v-if="loading" class="mfp-muted">读取中…</text>
    </view>

    <scroll-view v-if="items.length" scroll-x :show-scrollbar="false" class="mfp-pills">
      <view
        v-for="p in filterPills"
        :key="p.key"
        class="mfp-pill"
        :class="{ active: activeFilter === p.key }"
        @click="activeFilter = p.key"
      >
        {{ p.label }}
      </view>
    </scroll-view>

    <view v-if="!loading && !filtered.length" class="mfp-empty">暂未录入户型图</view>

    <view v-for="fp in filtered" :key="fp.id" class="mfp-card">
      <view class="mfp-thumb" @click="previewImg(fp.imageUrl)">
        <image
          :src="fp.imageUrl || '/floor-plans/layout-3r2h2b.svg'"
          mode="aspectFit"
          class="mfp-img"
        />
        <text class="mfp-code">{{ fp.layoutCode }}</text>
        <text class="mfp-stock" :class="{ zero: !fp.availableUnitCount }">
          {{ fp.availableUnitCount > 0 ? `可售 ${fp.availableUnitCount} 套` : "待推" }}
        </text>
      </view>

      <view class="mfp-body">
        <view class="mfp-row-top">
          <text class="mfp-name">{{ fp.layoutName }}</text>
          <text class="mfp-price">{{ fmtWan(fp.priceMin, fp.priceMax) }}</text>
        </view>
        <text class="mfp-spec">
          {{ fp.roomStructure }}{{ fp.areaSqm ? ` · 约${fp.areaSqm}㎡` : "" }}{{ fp.orientation ? ` · ${fp.orientation}` : "" }}{{ fp.efficiencyRate ? ` · 得房${fp.efficiencyRate}%` : "" }}
        </text>

        <view v-if="fp.highlights?.length" class="mfp-tags">
          <text v-for="t in fp.highlights.slice(0, 4)" :key="t" class="mfp-tag">{{ t }}</text>
        </view>

        <view v-if="expandedId === fp.id && fp.aiPitchScript" class="mfp-pitch">
          <text class="mfp-pitch-txt">{{ fp.aiPitchScript }}</text>
        </view>

        <view class="mfp-actions">
          <button size="mini" class="mfp-btn-pri" @click="previewImg(fp.imageUrl)">高清看图</button>
          <button size="mini" class="mfp-btn" @click="emit('filter-layout', fp.roomStructure)">
            看同户型({{ fp.availableUnitCount || 0 }})
          </button>
          <button size="mini" class="mfp-btn" @click="expandedId = expandedId === fp.id ? null : fp.id">
            {{ expandedId === fp.id ? "收起话术" : "讲盘话术" }}
          </button>
          <button size="mini" class="mfp-btn" @click="copyPitch(fp.aiPitchScript)">复制话术</button>
          <button size="mini" class="mfp-btn-link" @click="copyPublicLink(fp)">发外客预约页</button>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.mfp-box {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px;
  margin: 10px 0;
}

.mfp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.mfp-title {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
}

.mfp-muted {
  font-size: 12px;
  color: #94a3b8;
}

.mfp-pills {
  white-space: nowrap;
  margin-bottom: 10px;
}

.mfp-pill {
  display: inline-block;
  padding: 4px 10px;
  margin-right: 6px;
  border-radius: 99px;
  font-size: 12px;
  border: 1px solid #e2e8f0;
  color: #475569;
  background: #f8fafc;
}

.mfp-pill.active {
  background: #2563eb;
  border-color: #2563eb;
  color: #ffffff;
  font-weight: 600;
}

.mfp-empty {
  text-align: center;
  padding: 16px 0;
  font-size: 12px;
  color: #94a3b8;
}

.mfp-card {
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  overflow: hidden;
  margin-bottom: 10px;
  background: #ffffff;
}

.mfp-card:last-child {
  margin-bottom: 0;
}

.mfp-thumb {
  position: relative;
  background: #f8fafc;
  height: 170px;
  padding: 28px 8px 8px;
  box-sizing: border-box;
}

.mfp-img {
  width: 100%;
  height: 100%;
}

.mfp-code {
  position: absolute;
  top: 8px;
  left: 8px;
  background: #0f172a;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
}

.mfp-stock {
  position: absolute;
  top: 8px;
  right: 8px;
  background: #ecfdf5;
  color: #15803d;
  border: 1px solid #bbf7d0;
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 99px;
}

.mfp-stock.zero {
  background: #f1f5f9;
  color: #64748b;
  border-color: #e2e8f0;
}

.mfp-body {
  padding: 10px;
}

.mfp-row-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 6px;
}

.mfp-name {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}

.mfp-price {
  font-size: 13px;
  font-weight: 700;
  color: #dc2626;
}

.mfp-spec {
  display: block;
  font-size: 12px;
  color: #64748b;
  margin-top: 4px;
}

.mfp-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 6px;
}

.mfp-tag {
  font-size: 11px;
  background: #f1f5f9;
  color: #334155;
  padding: 2px 6px;
  border-radius: 4px;
}

.mfp-pitch {
  margin-top: 8px;
  padding: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
}

.mfp-pitch-txt {
  font-size: 12px;
  color: #334155;
  line-height: 1.5;
}

.mfp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid #f1f5f9;
}

.mfp-btn-pri {
  background: #2563eb;
  color: #ffffff;
  font-size: 11.5px;
  margin: 0;
  padding: 0 9px;
  line-height: 26px;
}

.mfp-btn {
  background: #f1f5f9;
  color: #334155;
  font-size: 11.5px;
  margin: 0;
  padding: 0 9px;
  line-height: 26px;
}

.mfp-btn-link {
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11.5px;
  margin: 0;
  padding: 0 9px;
  line-height: 26px;
}
</style>
