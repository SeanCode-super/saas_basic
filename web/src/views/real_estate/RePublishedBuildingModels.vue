<script setup lang="ts">
import { computed } from "vue";
import type { ReProjectRow } from "@/api/modules/real-estate";

const props = defineProps<{ bindings?: ReProjectRow["modelBindings"]; summaryOnly?: boolean }>();
const published = computed(() => (props.bindings || []).filter(model =>
  model.published && model.verifyStatus === "VERIFIED" && model.modelUrl && /^(https?:[/][/]|[/](?![/\\]))/.test(model.modelUrl)
));
</script>

<template>
  <div v-if="published.length && summaryOnly" class="published-summary">
    <b>已核验的楼栋模型</b>
    <p>{{ published.map(model => model.buildingCode).join("、") }}，可在详情中打开。</p>
  </div>
  <div v-else-if="published.length" class="building-models" aria-label="已核验的楼栋模型">
    <a v-for="model in published" :key="model.id" :href="model.modelUrl" rel="noopener noreferrer" target="_blank">
      打开 {{ model.buildingCode }} 的已核验模型
    </a>
  </div>
</template>

<style scoped>
.building-models { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-block: 8px; }
.building-models a { color: var(--sb-primary-color); overflow-wrap: anywhere; }
.published-summary { padding-top: 14px; }
.published-summary p { margin: 5px 0; overflow-wrap: anywhere; }
</style>
