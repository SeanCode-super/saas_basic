<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { apiGetReConversionRadar, apiNudgeReOpportunityConversion } from "../../api/real-estate";
import { mobileWorkUrl } from "../../utils/re-navigation";
import ReMobileFeedAiHub from "./ReMobileFeedAiHub.vue";

const mode = ref<"feed_ai" | "funnel">("feed_ai");
const loading = ref(false);
const sourceFilter = ref<"ALL" | "COMPANY" | "SELF">("ALL");
const bucketFilter = ref<string>("ALL");
const radar = ref<any>(null);
const nudgingId = ref<number | null>(null);

const filteredLeads = computed(() => {
  const all = radar.value?.stalledLeads || [];
  if (bucketFilter.value === "ALL") return all;
  return all.filter((x: any) => x.bottleneckType === bucketFilter.value);
});

async function load() {
  loading.value = true;
  try {
    radar.value = await apiGetReConversionRadar(sourceFilter.value);
  } catch (e: any) {
    uni.showToast({ title: e?.message || "转化诊断加载失败", icon: "none" });
  } finally {
    loading.value = false;
  }
}

function setSource(s: "ALL" | "COMPANY" | "SELF") {
  sourceFilter.value = s;
  void load();
}

function copyScript(script: string) {
  uni.setClipboardData({
    data: script,
    success: () => uni.showToast({ title: "AI逼定微信话术已复制", icon: "success" })
  });
}

async function handleNudge(row: any) {
  if (nudgingId.value) return;
  nudgingId.value = row.opportunityId;
  try {
    const res = await apiNudgeReOpportunityConversion(row.opportunityId, {
      actionTitle: `【AI促单督办】${row.bottleneckLabel} · ${row.suggestedAction}`,
      customScript: row.wechatBoostScript
    });
    uni.setClipboardData({ data: res.wechatBoostScript });
    uni.showToast({ title: "已派促单军令并复制话术", icon: "success" });
    await load();
  } catch (e: any) {
    uni.showToast({ title: e?.message || "派发失败", icon: "none" });
  } finally {
    nudgingId.value = null;
  }
}

function openOpp(id: number) {
  uni.navigateTo({ url: mobileWorkUrl("customers", "opportunities", id) });
}

onMounted(() => {
  void load();
});
</script>

<template>
  <view class="mconv-wrap">
    <view class="mconv-pills">
      <button class="mpill" :class="{ on: mode === 'feed_ai' }" @click="mode = 'feed_ai'">🔥 信息流AI提转化</button>
      <button class="mpill" :class="{ on: mode === 'funnel' }" @click="mode = 'funnel'">6阶转化漏斗</button>
    </view>

    <ReMobileFeedAiHub v-if="mode === 'feed_ai'" />

    <template v-else>
    <view class="mconv-pills">
      <button class="mpill" :class="{ on: sourceFilter === 'ALL' }" @click="setSource('ALL')">全部客资</button>
      <button class="mpill" :class="{ on: sourceFilter === 'COMPANY' }" @click="setSource('COMPANY')">公司资源</button>
      <button class="mpill" :class="{ on: sourceFilter === 'SELF' }" @click="setSource('SELF')">自拓资源</button>
    </view>

    <view v-if="loading && !radar" class="mconv-empty">AI 正在扫描全链路转化漏斗…</view>

    <template v-if="radar">
      <view class="mconv-diag">
        <text class="mconv-badge">✨ AI 渠道促转化诊断</text>
        <text class="mconv-head">{{ radar.aiHeadline }}</text>
        <text class="mconv-sub">{{ radar.aiSummary }}</text>
      </view>

      <view class="mconv-card">
        <text class="mconv-card-title">北京新房渠道 6 阶转化漏斗</text>
        <view v-for="st in radar.funnel" :key="st.stageKey" class="mf-row">
          <view class="mf-top">
            <text class="mf-lbl">{{ st.stageLabel }}</text>
            <text class="mf-val" :class="{ bad: st.bottleneck }">
              {{ st.count }}组 {{ st.stageKey !== 'TOTAL' ? `· 环节 ${st.rateFromPrev}%` : '' }}
            </text>
          </view>
          <view class="mf-track">
            <view class="mf-fill" :class="{ bad: st.bottleneck }" :style="{ width: `${Math.max(8, st.rateFromTop)}%` }" />
          </view>
        </view>
      </view>

      <view class="mconv-card">
        <text class="mconv-card-title">🎯 AI 待促单卡点客户（{{ filteredLeads.length }} 组）</text>
        <view class="mconv-buckets">
          <button class="bchip" :class="{ on: bucketFilter === 'ALL' }" @click="bucketFilter = 'ALL'">全部</button>
          <button class="bchip" :class="{ on: bucketFilter === 'GOLDEN_24H_UNTOUCHED' }" @click="bucketFilter = 'GOLDEN_24H_UNTOUCHED'">待首联/报备</button>
          <button class="bchip" :class="{ on: bucketFilter === 'FILED_NOT_VISITED' }" @click="bucketFilter = 'FILED_NOT_VISITED'">报备未到访</button>
          <button class="bchip" :class="{ on: bucketFilter === 'VISITED_NO_QUOTE' }" @click="bucketFilter = 'VISITED_NO_QUOTE'">带看未算价</button>
        </view>

        <view v-if="!filteredLeads.length" class="mconv-empty" style="margin-top: 8px;">当前分类无卡点滞留客户</view>

        <view v-for="row in filteredLeads" :key="row.opportunityId" class="mlead-box">
          <view class="mlead-top">
            <text class="mlead-name" @click="openOpp(row.opportunityId)">{{ row.title }}</text>
            <text class="mlead-score">潜力 {{ row.winScore }}分</text>
          </view>
          <view class="mlead-tags">
            <text class="mtag">{{ row.originBadge }}</text>
            <text v-if="row.acquisitionTag" class="mtag warn">{{ row.acquisitionTag }}</text>
            <text class="mtag danger">{{ row.bottleneckLabel }}</text>
            <text class="mlead-owner">负责：{{ row.ownerUserName }}</text>
          </view>
          <text class="mlead-diag">{{ row.diagnosis }}</text>
          <view class="mlead-script">{{ row.wechatBoostScript }}</view>
          <view class="mlead-acts">
            <button class="mact primary" @click="copyScript(row.wechatBoostScript)">复制微信话术</button>
            <button class="mact warn" :disabled="nudgingId === row.opportunityId" @click="handleNudge(row)">派促单军令</button>
            <button class="mact" @click="openOpp(row.opportunityId)">客户档案</button>
          </view>
        </view>
      </view>
    </template>
    </template>
  </view>
</template>

<style scoped>
.mconv-wrap { padding: 8px 0 24px; display: flex; flex-direction: column; gap: 10px; }
.mconv-pills, .mconv-buckets { display: flex; flex-wrap: wrap; gap: 6px; }
.mpill, .bchip { margin: 0; height: 30px; padding: 0 12px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #fff; border: 1px solid #cbd5e1; color: #475569; display: inline-flex; align-items: center; }
.mpill.on, .bchip.on { background: #2563eb; border-color: #2563eb; color: #fff; }
.mpill::after, .bchip::after, .mact::after { border: none; }
.mconv-diag { background: linear-gradient(135deg, #eff6ff, #f8fafc); border: 1px solid #bfdbfe; border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
.mconv-badge { align-self: flex-start; background: #2563eb; color: #fff; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
.mconv-head { font-size: 14px; font-weight: 700; color: #1e3a8a; }
.mconv-sub { font-size: 12px; color: #334155; line-height: 1.5; }
.mconv-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.mconv-card-title { font-size: 14.5px; font-weight: 700; color: #0f172a; }
.mf-row { display: flex; flex-direction: column; gap: 4px; }
.mf-top { display: flex; justify-content: space-between; font-size: 12.5px; }
.mf-lbl { font-weight: 600; color: #1e293b; }
.mf-val { color: #2563eb; font-weight: 600; }
.mf-val.bad { color: #dc2626; }
.mf-track { height: 10px; background: #f1f5f9; border-radius: 999px; overflow: hidden; }
.mf-fill { height: 100%; background: #2563eb; border-radius: 999px; }
.mf-fill.bad { background: #dc2626; }
.mconv-empty { padding: 20px; text-align: center; color: #64748b; font-size: 13px; background: #fff; border-radius: 12px; }
.mlead-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; background: #f8fafc; display: flex; flex-direction: column; gap: 6px; margin-top: 4px; }
.mlead-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.mlead-name { font-size: 14px; font-weight: 700; color: #0f172a; }
.mlead-score { font-size: 12px; font-weight: 700; color: #2563eb; flex-shrink: 0; }
.mlead-tags { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.mtag { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: #dbeafe; color: #1d4ed8; font-weight: 600; }
.mtag.warn { background: #fef3c7; color: #b45309; }
.mtag.danger { background: #fee2e2; color: #b91c1c; }
.mlead-owner { font-size: 11.5px; color: #64748b; }
.mlead-diag { font-size: 12px; color: #475569; }
.mlead-script { font-size: 12px; color: #1e293b; background: #fff; border-left: 3px solid #2563eb; padding: 6px 8px; border-radius: 6px; line-height: 1.5; }
.mlead-acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.mact { margin: 0; height: 30px; padding: 0 10px; border-radius: 8px; font-size: 12px; font-weight: 600; background: #e2e8f0; color: #334155; display: inline-flex; align-items: center; }
.mact.primary { background: #2563eb; color: #fff; }
.mact.warn { background: #f59e0b; color: #fff; }
</style>
