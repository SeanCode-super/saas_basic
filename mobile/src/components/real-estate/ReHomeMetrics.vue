<script setup lang="ts">
import { computed, ref, watch, onUnmounted } from "vue";
import AppIcon from "../ui/AppIcon.vue";
import { openCrm } from "../../utils/crm-navigation";
import { mobileWorkUrl } from "../../utils/re-navigation";
import { cachedMetrics, metricQuery, refreshMetrics, type Metric } from "../../utils/re-home-data";
import { estateViewScope } from "../../utils/re-navigation";

const props = defineProps<{paths:string[]; revision:number; crm:boolean; integrated:boolean}>();

const cards = [
  {key:"visits", label:"今日带看", unit:"场", icon:"visit", path:"visits/schedule", tone:"blue"},
  {key:"plans", label:"今日计划", unit:"项", icon:"clock", path:"work/calendar", tone:"indigo"},
  {key:"demands", label:"待接购房需求", unit:"条", icon:"building", path:"customers/pool", tone:"amber"},
  {key:"people", label:"待领客户", unit:"人", icon:"users", path:"", tone:"emerald"}
] as const;
const allowed = computed(() => cards.filter(card => card.key==="people" ? props.crm : props.paths.includes(card.path)));
const counts = ref<Partial<Record<Metric,number>>>({});
const failed = ref(false);
const busy = ref(true);
let serial = 0, previousScope = "";
async function load() {
  const id = ++serial;
  const query = metricQuery(props.paths, props.crm);
  if (query.scope !== previousScope) {
    previousScope = query.scope;
    counts.value = cachedMetrics(query) ?? {};
    failed.value = false;
  }
  busy.value = true;
  const result = await refreshMetrics(query);
  if (id !== serial || query.view !== estateViewScope()) return;
  counts.value = result.counts;
  failed.value = result.failed;
  busy.value = false;
}
function open(key:Metric) {
  if(key==="people") return openCrm({tab:"pool"});
  if(key==="demands" && props.crm && props.integrated) return openCrm({tab:"demands"});
  const path=cards.find(c=>c.key===key)!.path.split("/");
  uni.navigateTo({url:mobileWorkUrl(path[0],path[1])+(key==="visits" || key==="plans" ? "&agenda="+key : "")});
}
watch(()=>[props.revision,props.paths.join("|"),props.crm],load,{immediate:true});
onUnmounted(()=>{serial++;});
</script>
<template>
  <view v-if="allowed.length" class="estate-metrics">
    <view class="metric-grid">
      <button v-for="card in allowed" :key="card.key" class="metric" :class="'metric-'+card.tone" @click="open(card.key)">
        <view class="metric-heading"><AppIcon :name="card.icon" :size="16"/><text>{{card.label}}</text></view>
        <view class="metric-total"><text :class="{'metric-placeholder':busy && counts[card.key]==null && !failed}">{{counts[card.key] ?? (failed ? '未取得' : '')}}</text><text v-if="counts[card.key]!=null" class="metric-unit">{{card.unit}}</text></view>
      </button>
    </view>
    <button v-if="failed && !busy" class="metric-retry" @click="load">部分指标读取失败，重新读取</button>
  </view>
</template>
<style scoped>
.estate-metrics{margin:0 0 16px}.metric-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.metric{width:100%;min-height:87px;padding:13px 15px;margin:0;text-align:left;border-radius:var(--ios-radius-md);border:1px solid var(--metric-border);background:var(--metric-bg);color:var(--metric-ink);line-height:1.3;box-shadow:var(--ios-glass-shadow-sm)}
.metric-blue{--metric-bg:#edf5ff;--metric-border:#cbdff7;--metric-ink:#28548c}.metric-indigo{--metric-bg:#f0f1ff;--metric-border:#d8dafa;--metric-ink:#4b5189}
.metric-amber{--metric-bg:#fcf6e9;--metric-border:#eee1c4;--metric-ink:#805d20}.metric-emerald{--metric-bg:#eaf6f2;--metric-border:#cbe7dd;--metric-ink:#2f6956}
.metric-heading,.metric-total{display:flex;align-items:center;gap:6px}.metric-heading{font-size:13px;font-weight:550}.metric-total{margin-top:7px;align-items:baseline;color:var(--ios-text-primary);font-size:26px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.1}.metric-unit{font-size:12px;font-weight:500;color:var(--ios-text-secondary)}
.metric-placeholder{display:block;width:2em;height:24px;border-radius:5px;background:var(--metric-border)}
.metric-retry{margin:4px 0 0;min-height:38px;line-height:1.5;background:transparent;font-size:13px;color:var(--ios-primary)}
</style>
