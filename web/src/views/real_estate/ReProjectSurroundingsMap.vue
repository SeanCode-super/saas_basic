<script setup lang="ts">
import "./real-estate-map.scss";
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { ReProjectMapMarker, ReTenantMapConfig } from "@/api/modules/real-estate";
import { formatExactMoney } from "@/utils/re-money";
import ReBaiduBaseMap, {type BaiduMapPoint} from "./ReBaiduBaseMap.vue";
import { nearbyDistance } from "../../../../shared/real-estate/project-nearby";
import { DEFAULT_MAP_ZOOM, defaultMapCenter } from "../../../../shared/real-estate/map-location";
import { cityBaseProvider, configureProjectBasemap } from "./project-map-tiles";

import {cityBasemap, initialBasemapStatus} from "../../../../shared/real-estate/city-basemap";
import {cityViewportCenter} from "../../../../shared/real-estate/city-viewports";
import "../../../../shared/real-estate/reference-labels.css";
import ReMapLoadStatus from "./ReMapLoadStatus.vue";

const props = defineProps<{
  markers: ReProjectMapMarker[];
  config: ReTenantMapConfig;
  selectedId?: number;
  pickingMode?: boolean;
}>();

const emit = defineEmits<{
  (e: "select", project: ReProjectMapMarker): void;
  (e: "pickCoordinate", coords: { lng: number; lat: number }): void;
  (e: "refresh"): void;
}>();

const mapContainerRef = ref<HTMLElement | null>(null);
const layerStyle = ref<"VECTOR" | "SATELLITE">("VECTOR");
let leafletMod: typeof import("leaflet") | null = null;
let mapInstance: import("leaflet").Map | null = null;
let basemap: ReturnType<typeof cityBasemap> | undefined;
const baseStatus=shallowRef(initialBasemapStatus);
let markerGroup: import("leaflet").LayerGroup | null = null;
let resizeObserver: ResizeObserver | undefined;

const selectedProject = computed(() =>
  props.selectedId ? props.markers.find((m) => m.id === props.selectedId) || null : props.markers[0] || null
);
const baidu = computed(()=>props.config.mapProvider==="BAIDU");
const osm = computed(()=>cityBaseProvider(props.config)==="OSM");
const baseName = computed(()=>baidu.value?"百度地图":osm.value?"OpenStreetMap":props.config.mapProvider==="AMAP"?"高德地图":"天地图");
const bdPoints = computed(() => {
  const result: BaiduMapPoint[] = [];
  for (const m of props.markers) {
    if (m.bd09Lng == null || m.bd09Lat == null) continue;
    result.push({id:String(m.id),lng:m.bd09Lng,lat:m.bd09Lat,label:m.projectName+" · "+m.availableUnitCount+" 套可售",focus:m.id===props.selectedId});
    if (m.id !== props.selectedId) continue;
    for (const poi of m.pois || []) if (poi.bd09Lng != null && poi.bd09Lat != null) {
      result.push({id:"poi-"+poi.id,lng:poi.bd09Lng,lat:poi.bd09Lat,label:poi.poiName+" · "+nearbyDistance(poi.distanceMeters),poi:true,adverse:poi.adverseFlag});
    }
  }
  return result;
});
function selectBaiduPoint(id:string) { const item=props.markers.find(m=>m.id===Number(id)); if(item)emit("select",item); }

function resolveCenterCoords(m: ReProjectMapMarker): [number, number] | null {
  const system=props.config.mapProvider==="AMAP"?"GCJ02":"WGS84";
  const native=m.coordSystem===system || (system==="WGS84" && m.coordSystem==="CGCS2000");
  const lat=(system==="GCJ02"?m.gcj02Lat:m.wgs84Lat) ?? (native?m.latitude:null);
  const lng=(system==="GCJ02"?m.gcj02Lng:m.wgs84Lng) ?? (native?m.longitude:null);
  return lat!=null && lng!=null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat)<=90 && Math.abs(lng)<=180
    ? [lat,lng] : null;
}

function buildAmapUri(m: ReProjectMapMarker): string {
  const lng = m.gcj02Lng;
  const lat = m.gcj02Lat;
  return `https://uri.amap.com/marker?position=${lng},${lat}&name=${encodeURIComponent(m.projectName)}`;
}

function buildBaiduUri(m: ReProjectMapMarker): string {
  const lng = m.bd09Lng;
  const lat = m.bd09Lat;
  return `https://api.map.baidu.com/marker?location=${lat},${lng}&title=${encodeURIComponent(m.projectName)}&output=html`;
}

function rebuildTileLayers() {
  if (!leafletMod || !mapInstance || !basemap) return;
  mapInstance.setMaxZoom(osm.value ? 19 : 18);
  configureProjectBasemap(basemap,leafletMod,props.config,layerStyle.value === "SATELLITE",selectedProject.value?.city || "");
}

let lastView = "";
function renderMarkers() {
  if (baidu.value || !leafletMod || !mapInstance || !markerGroup) return;
  if (!mapInstance.getContainer().clientWidth || !mapInstance.getContainer().clientHeight) return;
  markerGroup.clearLayers();
  const bounds: [number, number][] = [];

  for (const m of props.markers) {
    const coords = resolveCenterCoords(m);
    if (!coords) continue;
    bounds.push(coords);

    const iconHtml=document.createElement("div");
    iconHtml.className="re-map-pin"+(m.id===props.selectedId?" is-active":"");
    const name=document.createElement("span"), count=document.createElement("strong");
    name.textContent=m.projectName; count.textContent=m.availableUnitCount+"套可售"; iconHtml.append(name,count);
    const icon = leafletMod.divIcon({
      html: iconHtml,
      className: "re-map-div-icon",
      iconSize: [130, 34],
      iconAnchor: [65, 17]
    });
    const marker = leafletMod.marker(coords, { icon, title: m.projectName, alt: m.projectName }).addTo(markerGroup);
    marker.on("click", () => emit("select", m));

    if (m.id === props.selectedId) {
      for (const poi of m.pois || []) {
        const pLat = props.config.mapProvider === "AMAP" ? poi.gcj02Lat : poi.wgs84Lat;
        const pLng = props.config.mapProvider === "AMAP" ? poi.gcj02Lng : poi.wgs84Lng;
        if (pLat!=null && pLng!=null && Number.isFinite(pLat) && Number.isFinite(pLng)) {
          const label = document.createElement("span");
          label.textContent=poi.poiName+" · "+nearbyDistance(poi.distanceMeters);
          leafletMod.circleMarker([pLat, pLng], {
            radius: 6,
            className: "re-map-poi",
            color: poi.adverseFlag ? "var(--sb-danger-color)" : "var(--sb-primary-color)",
            fillOpacity: 0.85
          })
            .bindTooltip(label)
            .addTo(markerGroup);
        }
      }
    }
  }

  if (props.selectedId) {
    const active = props.markers.find((m) => m.id === props.selectedId);
    const activeCoords = active ? resolveCenterCoords(active) : null;
    if (activeCoords) {
      const view=props.selectedId+"/"+activeCoords.join("/");
      if(view!==lastView)mapInstance.flyTo(activeCoords, 13, { duration: 0.5 });
      lastView=view;
      return;
    }
  }
  const view=bounds.map(pair=>pair.join(",")).join("/");
  if (bounds.length > 0 && view!==lastView) {
    mapInstance.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
    lastView=view;
  } else if (!bounds.length) {
    const system = props.config.mapProvider === "AMAP" ? "GCJ02" : "WGS84";
    const center = cityViewportCenter(selectedProject.value?.city || "",system) ?? defaultMapCenter(system);
    const view = [system,center.lng,center.lat].join("/");
    if (view !== lastView) mapInstance.setView([center.lat, center.lng], DEFAULT_MAP_ZOOM);
    lastView = view;
  }
}

async function startLeaflet() {
  const container = mapContainerRef.value;
  if (typeof window === "undefined" || !container || baidu.value || mapInstance) return;
  await import("leaflet/dist/leaflet.css");
  const L = await import("leaflet");
  if (mapContainerRef.value !== container || !container.isConnected || baidu.value || mapInstance) return;
  leafletMod = L;
  const system = props.config.mapProvider === "AMAP" ? "GCJ02" : "WGS84";
  const center = cityViewportCenter(selectedProject.value?.city || "",system) ?? defaultMapCenter(system);
  mapInstance = L.map(container, { center: [center.lat, center.lng], zoom: DEFAULT_MAP_ZOOM, minZoom:3, maxZoom:19, zoomAnimation:false });
  basemap=cityBasemap(L,mapInstance,new URL("/maps/",document.baseURI).href,status=>{baseStatus.value=status;});
  mapInstance.on("moveend zoomend resize",()=>basemap?.sync(selectedProject.value?.city || ""));
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      if (container.clientWidth && container.clientHeight) {
        mapInstance?.invalidateSize({ animate: false });
        if (!lastView) renderMarkers();
      }
    });
    resizeObserver.observe(container);
  }
  markerGroup = L.layerGroup().addTo(mapInstance);
  mapInstance.on("click", (evt: import("leaflet").LeafletMouseEvent) => {
    if (props.pickingMode) {
      emit("pickCoordinate", {
        lng: Number(evt.latlng.lng.toFixed(6)),
        lat: Number(evt.latlng.lat.toFixed(6))
      });
    }
  });
  rebuildTileLayers();
  renderMarkers();
}

function stopLeaflet() {
  resizeObserver?.disconnect();
  basemap?.dispose(); basemap=undefined;
  mapInstance?.remove();
  mapInstance = null; markerGroup = null; lastView = "";
}

onMounted(startLeaflet);

watch(() => [props.config.mapProvider, props.config.mapApiKey, layerStyle.value], () => {
  if (baidu.value) { stopLeaflet(); return; }
  if (!mapInstance) { void startLeaflet(); return; }
  rebuildTileLayers();
  renderMarkers();
}, { flush:"post" });

watch(() => [props.markers, props.selectedId], () => {
  renderMarkers();
}, { deep: true });

onBeforeUnmount(stopLeaflet);
</script>

<template>
  <div class="re-map-panel re-map-theme">
    <div class="re-map-controls">
      <el-radio-group v-model="layerStyle" size="small">
        <el-radio-button value="VECTOR">标准路网</el-radio-button>
        <el-radio-button value="SATELLITE" :disabled="osm">卫星影像</el-radio-button>
      </el-radio-group>
      <el-tag type="info" size="small">
        {{ baseName }} · {{ markers.length }} 个已定位项目
      </el-tag>
      <el-button size="small" @click="emit('refresh')">刷新实时点位</el-button>
    </div>

    <div class="re-map-layout">
      <ReBaiduBaseMap v-if="baidu" :api-key="config.mapApiKey" :city="selectedProject?.city" :points="bdPoints" :satellite="layerStyle==='SATELLITE'" :picking="pickingMode" @pick="emit('pickCoordinate',$event)" @select="selectBaiduPoint"/>
      <div v-show="!baidu" class="re-surroundings-surface">
        <div ref="mapContainerRef" class="re-leaflet-canvas" />
        <ReMapLoadStatus :status="baseStatus" @retry="basemap?.sync(selectedProject?.city || '',true)" />
        <div v-if="markers.length === 0" class="re-map-empty-hint">
          暂无带经纬度的在售项目，点击上方「新增/录入在售项目」保存后将实时显示于地图
        </div>
      </div>

      <el-card v-if="selectedProject" class="re-map-sidebar" shadow="never">
        <template #header>
          <div class="re-map-card-title">
            <strong>{{ selectedProject.projectName }}</strong>
            <el-tag size="small" type="success">{{ selectedProject.saleStatus }}</el-tag>
          </div>
        </template>
        <p class="re-map-meta">城市区域：{{ selectedProject.city }} · {{ selectedProject.district || "-" }}</p>
        <p class="re-map-meta">售楼处：{{ selectedProject.salesOfficeAddress || selectedProject.address || "-" }}</p>
        <p class="re-map-meta">可售房源：<strong>{{ selectedProject.availableUnitCount }}</strong> 套</p>
        <p v-if="selectedProject.minTotalPrice" class="re-map-meta">
          在售总价：{{ formatExactMoney(selectedProject.minTotalPrice) }} ~ {{ formatExactMoney(selectedProject.maxTotalPrice) }}
        </p>
        <div class="re-map-actions">
          <a v-if="selectedProject.gcj02Lat!=null && selectedProject.gcj02Lng!=null" :href="buildAmapUri(selectedProject)" target="_blank" rel="noreferrer">高德导航</a>
          <a v-if="selectedProject.bd09Lat!=null && selectedProject.bd09Lng!=null" :href="buildBaiduUri(selectedProject)" target="_blank" rel="noreferrer">在百度地图打开</a>
          <a v-if="selectedProject.panoramaUrl" :href="selectedProject.panoramaUrl" target="_blank" rel="noreferrer">
            720° 航拍全景
          </a>
        </div>
        <h5 class="re-poi-heading">已核验周边配套 &amp; 不利因素（直线测距）</h5>
        <div v-if="!selectedProject.pois?.length" class="re-map-meta">暂未录入周边配套点位</div>
        <div v-for="poi in selectedProject.pois" :key="poi.id" class="re-poi-row">
          <el-tag :type="poi.adverseFlag ? 'danger' : 'primary'" size="small">{{ poi.poiType }}</el-tag>
          <span>{{ poi.poiName }}</span>
          <span class="re-poi-dist">{{ nearbyDistance(poi.distanceMeters) }}</span>
        </div>
      </el-card>
    </div>
  </div>
</template>

<style scoped>
.re-map-panel {
  margin-bottom: 16px;
}

.re-map-controls {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.re-map-layout {
  display: grid;
  grid-template-columns: 1fr 340px;
  gap: 12px;
}

.re-surroundings-surface { position: relative; isolation: isolate; display: grid; }
.re-leaflet-canvas {
  min-height: 360px;
  border-radius: var(--sb-radius-glass-md);
  border: 1px solid var(--sb-border-color);
  background: #f4f2eb;
  position: relative;
  overflow: hidden;
}

.re-map-empty-hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--sb-text-muted);
  font-size: 13px;
  pointer-events: none;
  z-index: 400;
}

.re-map-sidebar {
  border-radius: var(--sb-radius-glass-md);
}

.re-map-card-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.re-map-meta {
  font-size: 13px;
  color: var(--sb-text-secondary);
  margin: 0 0 6px;
}

.re-map-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin: 10px 0;
  font-size: 12px;
}

.re-map-actions a {
  color: var(--sb-badge-primary-text);
  text-decoration: none;
}

.re-poi-heading {
  margin: 12px 0 8px;
  font-size: 13px;
  color: var(--sb-text-primary);
}

.re-poi-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  padding: 4px 0;
  border-bottom: 1px dashed var(--sb-border-color);
}

.re-poi-dist {
  margin-left: auto;
  color: var(--sb-text-primary);
  font-weight: 600;
}

:deep(.re-map-div-icon) {
  background: transparent;
  border: none;
}

:deep(.re-map-pin) {
  background: var(--re-map-paper);
  color: var(--sb-text-primary);
  border: 1px solid var(--sb-border-strong);
  padding: 4px 8px;
  border-radius: 16px;
  font-size: 11px;
  white-space: nowrap;
  box-shadow: var(--sb-shadow-md);
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

:deep(.re-map-div-icon:hover .re-map-pin), :deep(.re-map-div-icon:focus-visible .re-map-pin) {
  border-color: var(--sb-primary-color);
  box-shadow: var(--sb-shadow-lg);
}
:deep(.re-map-div-icon:focus-visible) { outline: 2px solid var(--sb-primary-color); outline-offset: 2px; }
:deep(.re-map-pin.is-active) {
  background: var(--sb-primary-color);
  border-color: var(--sb-primary-color);
  color: var(--sb-on-primary);
}
</style>
