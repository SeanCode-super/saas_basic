<script setup lang="ts">
import { computed } from "vue";
import type { ReProjectPoiRow } from "@/api/modules/real-estate";
import { nearbyDistance } from "../../../../shared/real-estate/project-nearby";
const props = defineProps<{ rows: ReProjectPoiRow[]; positions: {id:number;x:number;y:number}[]; selectedId?:number; origin?:{x:number;y:number}; picking:boolean }>();
const emit = defineEmits<{ select: [id:number] }>();
const byId = computed(() => new Map(props.positions.map(p=>[p.id,p])));
const visible = computed(() => props.rows.flatMap((row,index) => {
  const p=byId.value.get(row.id); return p ? [{...p,row,number:index+1}] : [];
}));
const chosen = computed(() => visible.value.find(p=>p.id===props.selectedId));
</script>
<template>
  <div class="nearby-map-points" role="group" aria-label="楼盘周边地点" :class="{picking}">
    <svg v-if="chosen && origin" width="100%" height="100%" aria-hidden="true"><line :x1="origin.x" :y1="origin.y" :x2="chosen.x" :y2="chosen.y"/></svg>
    <button v-for="p in visible" :key="p.id" type="button" class="nearby-dot" :class="{adverse:p.row.adverseFlag,active:p.id===selectedId}"
      :style="{left:p.x+'px',top:p.y+'px'}" :aria-pressed="p.id===selectedId" :aria-label="p.row.poiName+'，'+nearbyDistance(p.row.distanceMeters)"
      :title="p.row.poiName+' · '+nearbyDistance(p.row.distanceMeters)" :tabindex="picking?-1:0" @click.stop="emit('select',p.id)">
      {{ p.row.adverseFlag ? '!' : p.number }}
    </button>
    <span v-if="chosen && !picking" class="point-caption" :style="{left:chosen.x+'px',top:chosen.y+'px'}">{{ chosen.row.poiName }} · {{ nearbyDistance(chosen.row.distanceMeters) }}</span>
  </div>
</template>
<style scoped>
.nearby-map-points { position:absolute; inset:0; z-index:415; pointer-events:none; overflow:hidden; }
.nearby-map-points svg { position:absolute; inset:0; }
.nearby-map-points line { stroke:var(--sb-primary-color); stroke-width:2; stroke-dasharray:5 4; }
.nearby-dot { position:absolute; transform:translate(-50%,-50%); pointer-events:auto; display:grid; place-items:center; width:27px; height:27px; padding:0; border:2px solid var(--sb-primary-color); border-radius:50%; background:var(--sb-stage-bg); color:var(--sb-badge-primary-text); font:700 13px/1 var(--sb-font-family); box-shadow:var(--sb-shadow-md); cursor:pointer; }
.nearby-dot.adverse { border-color:var(--sb-danger-color); color:var(--sb-text-primary); border-radius:6px; }
.nearby-dot.active,.nearby-dot:focus-visible { z-index:2; outline:3px solid var(--sb-primary-color); outline-offset:2px; }
.nearby-map-points.picking .nearby-dot { pointer-events:none; }
.point-caption { position:absolute; transform:translate(-50%,17px); z-index:3; max-width:190px; border:1px solid var(--sb-border-strong); border-radius:var(--sb-radius-sm); color:var(--sb-text-primary); background:var(--sb-stage-bg); padding:3px 6px; font-size:12px; text-align:center; }
</style>
