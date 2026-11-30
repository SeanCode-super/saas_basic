<script setup lang="ts">
import type { BasemapStatus } from "../../../../shared/real-estate/city-basemap";
import "../../../../shared/real-estate/map-entry-progress.css";

defineProps<{status:BasemapStatus}>();
defineEmits<{retry:[]}>();
</script>
<template>
    <div v-if="status.progress" class="estate-map-progress" role="progressbar" :aria-label="status.progress.label"
         aria-valuemin="0" aria-valuemax="100" :aria-valuenow="status.progress.percent">
      <div class="estate-map-progress-label"><span>{{status.progress.label}}</span><span v-if="status.progress.percent!=null">{{status.progress.percent}}%</span></div>
      <div class="estate-map-progress-track"><span class="estate-map-progress-fill" :class="{'is-indeterminate':status.progress.percent==null}" :style="{width:status.progress.percent==null?undefined:status.progress.percent+'%'}"/></div>
    </div>
    <div v-else-if="status.warning" class="map-warning" role="status">
      <span>{{ status.warning }}</span>
      <button type="button" @click="$emit('retry')">重试</button>
      <slot />
    </div>
</template>
<style scoped>
.map-warning { position:absolute; z-index:430; bottom:23px; right:9px; display:flex; align-items:center; gap:5px; padding:3px 7px; border:1px solid var(--sb-border-strong); border-radius:var(--sb-radius-control); background:var(--re-map-paper); color:var(--sb-text-secondary); box-shadow:var(--sb-shadow-md); font:11px/18px system-ui,sans-serif; }
.map-warning :deep(button) { padding:0 3px; border:0; background:var(--re-map-paper); color:inherit; font:inherit; text-decoration:underline; cursor:pointer; }
.map-warning :deep(button:focus-visible) { outline:2px solid var(--sb-primary-color); }
</style>
