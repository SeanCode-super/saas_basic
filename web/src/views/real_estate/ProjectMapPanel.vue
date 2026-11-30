<script setup lang="ts">
import { ref } from "vue";
import type { ReProjectMapMarker, ReProjectPoiRow, ReTenantMapConfig } from "@/api/modules/real-estate";
import type { ProjectDirectoryItem } from "../../../../shared/real-estate/project-directory";
import type { MapPick } from "../../../../shared/real-estate/project-nearby";
import ReCityProjectMap from "./ReCityProjectMap.vue";
import ReProjectSurroundingsMap from "./ReProjectSurroundingsMap.vue";

withDefaults(defineProps<{
  mode?: "surroundings" | "city";
  markers?: ReProjectMapMarker[];
  cityMarkers?: ProjectDirectoryItem[];
  city?: string;
  config: ReTenantMapConfig;
  selectedId?: number | null;
  pickingMode?: boolean; nearby?: boolean; pois?:ReProjectPoiRow[]; poiId?:number;
}>(), {
  mode: "surroundings", markers: () => [], cityMarkers: () => [], city: "",
  selectedId: undefined,
});

const emit = defineEmits<{
  select: [project: ReProjectMapMarker];
  selectProject: [id: number];
  pickCoordinate: [coordinate: { lng: number; lat: number }];
  refresh: []; selectPoi:[id:number]; pickNearby:[value:MapPick];
}>();
const cityMap = ref<InstanceType<typeof ReCityProjectMap>>();
defineExpose({
  focusNearby: () => cityMap.value?.focusNearby(),
  focusPoi: (id:number) => cityMap.value?.focusPoi(id),
  resetView: () => cityMap.value?.resetView(),
  focusProject: (id: number) => cityMap.value?.focusProject(id),
});
</script>

<template>
  <ReCityProjectMap v-if="mode === 'city'" ref="cityMap" :items="cityMarkers" :city="city" :config="config"
                    :nearby="nearby" :pois="pois" :poi-id="poiId" :picking="pickingMode" @select-poi="emit('selectPoi',$event)" @pick-nearby="emit('pickNearby',$event)"
                    :selected-id="selectedId" @select="emit('selectProject', $event)" />
  <ReProjectSurroundingsMap v-else :markers="markers" :config="config" :selected-id="selectedId ?? undefined"
                          :picking-mode="pickingMode" @select="emit('select', $event)"
                          @pick-coordinate="emit('pickCoordinate', $event)" @refresh="emit('refresh')" />
</template>
