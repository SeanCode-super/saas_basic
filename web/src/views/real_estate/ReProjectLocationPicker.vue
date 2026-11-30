<script setup lang="ts">
import "./real-estate-map.scss";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  reverseReGeocode,
  reDisplayCoordinate,
  searchRePlaces,
  type ReCommunityPlaceItem,
  type RePlaceSearchResult,
  type ReTenantMapConfig
} from "@/api/modules/real-estate";
import ReBaiduBaseMap, {type BaiduMapPoint} from "./ReBaiduBaseMap.vue";
import { DEFAULT_MAP_ZOOM, DEFAULT_PROJECT_CITY } from "../../../../shared/real-estate/map-location";

import {cityViewportCenter} from "../../../../shared/real-estate/city-viewports";
import {cityBasemap, initialBasemapStatus} from "../../../../shared/real-estate/city-basemap";
import "../../../../shared/real-estate/reference-labels.css";
import {cityBaseProvider, configureProjectBasemap} from "./project-map-tiles";
import ReMapLoadStatus from "./ReMapLoadStatus.vue";

export interface ProjectLocationValue {
  projectName?: string;
  city: string;
  district: string;
  address: string;
  salesOfficeAddress: string;
  longitude?: number;
  latitude?: number;
  coordSystem?: string;
  communityName?: string;
}

const props = defineProps<{
  modelValue: ProjectLocationValue;
  config: ReTenantMapConfig;
  visible?: boolean;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: ProjectLocationValue): void;
  (e: "adoptCommunityName", name: string, replace?: boolean): void;
}>();

const searchKeyword = ref("");
const searching = ref(false);
const locating = ref(false);
const resolvingPoint = ref(false);
const searchCity = computed(() => props.modelValue.city.trim() || DEFAULT_PROJECT_CITY);
const result = ref<RePlaceSearchResult>();
const searchIssue = ref("");
const selectedPlace = ref<ReCommunityPlaceItem>();
let searchGeneration = 0;
const sourceNames: Record<string, string> = {
  LOCAL_PROJECT: "已建项目", OSM_REGIONAL: "本地地名库", OSM: "OpenStreetMap", TIANDITU: "天地图", AMAP: "高德地图", BAIDU: "百度地图"
};
const usesOsm = computed(() => result.value?.items.some(p => p.source.startsWith("OSM")) || selectedPlace.value?.source.startsWith("OSM"));
const sourceLink = computed(() => {
  const url = selectedPlace.value?.sourceUrl;
  return url && /^https:\/\/www\.openstreetmap\.org\/(?:way|node|relation)\/\d+\/?$/.test(url) ? url : "";
});
const layerStyle = ref<"VECTOR" | "SATELLITE">("VECTOR");

const mapElRef = ref<HTMLElement | null>(null);
let leafletMod: typeof import("leaflet") | null = null;
let mapInstance: import("leaflet").Map | null = null;
let basemap: ReturnType<typeof cityBasemap> | undefined;
const baseStatus = shallowRef(initialBasemapStatus);
const cityCenter = computed(()=>cityViewportCenter(searchCity.value, displayCoordSystem()));
let pinMarker: import("leaflet").Marker | null = null;
let resizeObserver: ResizeObserver | undefined;

const baidu = computed(()=>props.config.mapProvider==="BAIDU");
const bdPoints=ref<BaiduMapPoint[]>([]);
let coordGeneration=0, pickedGeneration=0;
function displayCoordSystem(): "GCJ02" | "WGS84" | "BD09" {
  return baidu.value ? "BD09" : props.config.mapProvider === "AMAP" ? "GCJ02" : "WGS84";
}
async function displayPosition() {
  const generation=++coordGeneration;
  const {longitude,latitude,coordSystem}=props.modelValue;
  if (longitude == null || latitude == null) {
    bdPoints.value = [];
    pinMarker?.remove();
    pinMarker = null;
    if (mapInstance) {
      const center = cityCenter.value;
      mapInstance.setView(center ? [center.lat, center.lng] : [35,104], center ? DEFAULT_MAP_ZOOM : 4, { animate: false });
    }
    return;
  }
  try {
    const sourceSystem = coordSystem || "WGS84";
    const mapSystem = displayCoordSystem();
    const result = sourceSystem === mapSystem
      ? { lng: longitude, lat: latitude }
      : await reDisplayCoordinate(longitude, latitude, sourceSystem, mapSystem);
    if(generation!==coordGeneration)return;
    if(baidu.value)bdPoints.value=[{id:"project",lng:result.lng,lat:result.lat,label:"项目位置",focus:true}];
    else updatePinOnMap(result.lng,result.lat);
  } catch { if(generation===coordGeneration)ElMessage.warning("地图坐标换算失败，请核对坐标系后重试"); }
}

function rebuildTileLayers() {
  if (!leafletMod || !mapInstance || !basemap) return;
  mapInstance.setMaxZoom(cityBaseProvider(props.config) === "OSM" ? 19 : 18);
  configureProjectBasemap(basemap,leafletMod,props.config,layerStyle.value === "SATELLITE",searchCity.value);
}

function updatePinOnMap(lng: number, lat: number, fly = true) {
  if (!leafletMod || !mapInstance) return;
  if (pinMarker) {
    pinMarker.setLatLng([lat, lng]);
  } else {
    const icon = leafletMod.divIcon({
      html: `<div class="re-picker-pin">项目定位</div>`,
      className: "re-picker-pin-wrap",
      iconSize: [74, 28],
      iconAnchor: [37, 28]
    });
    pinMarker = leafletMod.marker([lat, lng], { draggable: true, icon }).addTo(mapInstance);
    pinMarker.on("dragend", () => {
      const pos = pinMarker?.getLatLng();
      if (pos) void handlePickedCoordinate(Number(pos.lng.toFixed(6)), Number(pos.lat.toFixed(6)), displayCoordSystem());
    });
  }
  if (fly && mapInstance.getContainer().clientWidth && mapInstance.getContainer().clientHeight) {
    mapInstance.flyTo([lat, lng], Math.max(mapInstance.getZoom(), 15), { duration: 0.4 });
  }
}

async function handlePickedCoordinate(lng: number, lat: number, coordSys: string) {
  const generation=++pickedGeneration;
  selectedPlace.value = undefined;
  if (!baidu.value && coordSys===displayCoordSystem()) updatePinOnMap(lng, lat, true);
  resolvingPoint.value = true;
  try {
    const rev = await reverseReGeocode(lng, lat, coordSys);
    if(generation!==pickedGeneration)return;
    const address = rev.source === "COORDINATE_ONLY" ? "" : rev.address;
    const currentOffice = props.modelValue.salesOfficeAddress;
    const nextVal: ProjectLocationValue = {
      ...props.modelValue,
      city: rev.city || props.modelValue.city,
      district: rev.district || props.modelValue.district,
      address: address || props.modelValue.address,
      salesOfficeAddress: currentOffice && currentOffice !== props.modelValue.address ? currentOffice : address || currentOffice,
      longitude: lng,
      latitude: lat,
      coordSystem: coordSys,
      communityName: rev.communityName || props.modelValue.communityName
    };
    emit("update:modelValue", nextVal);
  } catch {
    if(generation!==pickedGeneration)return;
    emit("update:modelValue", {
      ...props.modelValue,
      longitude: lng,
      latitude: lat,
      coordSystem: coordSys
    });
  } finally {
    if(generation===pickedGeneration)resolvingPoint.value = false;
  }
}

function resetSearch() {
  searchGeneration++;
  searching.value = false;
  result.value = undefined;
  searchIssue.value = "";
}
watch([searchKeyword, searchCity], resetSearch, { flush: "sync" });
watch(searchCity, (city) => {
  const previous = selectedPlace.value;
  if (!previous?.city || city.replace(/市$/, "") === previous.city.replace(/市$/, "")) return;
  const current = props.modelValue;
  selectedPlace.value = undefined;
  emit("update:modelValue", {
    ...current,
    district: current.district === previous.district ? "" : current.district,
    address: current.address === previous.address ? "" : current.address,
    salesOfficeAddress: current.salesOfficeAddress === previous.address ? "" : current.salesOfficeAddress,
    longitude: undefined,
    latitude: undefined,
    communityName: ""
  });
});

async function doSearchCommunities() {
  const kw = searchKeyword.value.trim();
  if (!kw) {
    searchIssue.value = "请输入小区、街道或地标名称。";
    return;
  }
  if (searching.value) return;
  const generation = ++searchGeneration;
  searching.value = true;
  result.value = undefined;
  searchIssue.value = "";
  try {
    const response = await searchRePlaces(kw, searchCity.value);
    if (generation === searchGeneration) result.value = response;
  } catch (err: any) {
    if (generation === searchGeneration) searchIssue.value = err?.response?.data?.message || "暂时无法查询地点，请重试。";
  } finally {
    if (generation === searchGeneration) searching.value = false;
  }
}

function searchOnEnter(event: Event) {
  if (event instanceof KeyboardEvent && (event.isComposing || event.keyCode === 229)) return;
  event.preventDefault();
  void doSearchCommunities();
}

function placeAddress(item: ReCommunityPlaceItem) {
  const area = [item.city, item.district].filter(Boolean).join("");
  if (area && item.address?.includes(area)) return item.address;
  return [area, item.address].filter(Boolean).join(" · ");
}

function selectCommunity(item: ReCommunityPlaceItem) {
  pickedGeneration++;
  resolvingPoint.value=false;
  const current = props.modelValue;
  const previousAddress = selectedPlace.value?.address;
  const address = item.address || (current.address !== previousAddress ? current.address : "");
  const alreadyPinned = current.longitude === item.longitude && current.latitude === item.latitude && current.coordSystem === item.coordSystem;
  selectedPlace.value = item;
  emit("adoptCommunityName", item.name);
  emit("update:modelValue", {
    city: item.city || searchCity.value,
    district: item.district || "",
    address,
    salesOfficeAddress: current.salesOfficeAddress && current.salesOfficeAddress !== previousAddress ? current.salesOfficeAddress : item.address || "",
    longitude: Number(item.longitude),
    latitude: Number(item.latitude),
    coordSystem: item.coordSystem,
    communityName: item.name
  });
  // A second click on the same result should recenter even if the user has panned away.
  if (alreadyPinned) void displayPosition();
}

function locateBrowserCurrent() {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    ElMessage.warning("当前浏览器不支持地理定位，请直接搜索小区或点击地图");
    return;
  }
  locating.value = true;
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      locating.value = false;
      const lng = Number(pos.coords.longitude.toFixed(6));
      const lat = Number(pos.coords.latitude.toFixed(6));
      await handlePickedCoordinate(lng, lat, "WGS84");
    },
    (err) => {
      locating.value = false;
      ElMessage.warning(`定位未授权或超时（${err.message}），请用小区搜索或地图点选`);
    },
    { enableHighAccuracy: true, timeout: 6000 }
  );
}

async function ensureMapInitialized() {
  const container = mapElRef.value;
  if (typeof window === "undefined" || !container) return;
  if (baidu.value) { await displayPosition(); return; }
  if (!mapInstance) {
    await import("leaflet/dist/leaflet.css");
    const L = await import("leaflet");
    if (mapElRef.value !== container || !container.isConnected || baidu.value || mapInstance) return;
    leafletMod = L;
    const center = cityCenter.value;
    mapInstance = L.map(container, { center: center ? [center.lat, center.lng] : [35,104], zoom: center ? DEFAULT_MAP_ZOOM : 4, minZoom:3, maxZoom:19, zoomAnimation: false });
    basemap = cityBasemap(L,mapInstance,new URL("/maps/",document.baseURI).href,status=>{baseStatus.value=status;});
    mapInstance.on("moveend zoomend resize",()=>basemap?.sync(searchCity.value));
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        if (container.clientWidth && container.clientHeight) mapInstance?.invalidateSize({ animate: false });
      });
      resizeObserver.observe(container);
    }
    mapInstance.on("click", (evt: import("leaflet").LeafletMouseEvent) => {
      void handlePickedCoordinate(
        Number(evt.latlng.lng.toFixed(6)),
        Number(evt.latlng.lat.toFixed(6)),
        displayCoordSystem()
      );
    });
    rebuildTileLayers();
    void displayPosition();
  } else {
    await nextTick();
    mapInstance?.invalidateSize();
    void displayPosition();
  }
}

function stopLeaflet() {
  resizeObserver?.disconnect();
  basemap?.dispose(); basemap=undefined;
  mapInstance?.remove();
  mapInstance = null; pinMarker = null;
}

watch(() => props.visible, async (open) => {
  if (open) {
    await nextTick();
    await ensureMapInitialized();
  }
});

watch(() => [props.config.mapProvider, props.config.mapApiKey, layerStyle.value], () => {
  if (baidu.value) { stopLeaflet(); return; }
  if (!mapInstance && props.visible !== false) void ensureMapInitialized();
  else rebuildTileLayers();
}, { flush:"post" });
watch(()=>[props.modelValue.longitude,props.modelValue.latitude,props.modelValue.coordSystem,props.config.mapProvider,searchCity.value],displayPosition,{flush:"post"});

onMounted(() => {
  if (props.visible !== false) {
    void ensureMapInitialized();
  }
});

onBeforeUnmount(() => {
  searchGeneration++;coordGeneration++;pickedGeneration++;
  stopLeaflet();
});
</script>

<template>
  <div class="re-loc-picker re-map-theme">
    <div class="re-loc-bar">
      <el-input
        v-model="searchKeyword"
        clearable
        aria-label="地点关键词"
        :placeholder="`在${searchCity}搜小区、街道或地标`"
        style="flex: 1; min-width: 220px"
        @keydown.enter="searchOnEnter"
      />
      <el-button type="primary" :loading="searching" @click="doSearchCommunities">搜索地点</el-button>
      <el-button :loading="locating" @click="locateBrowserCurrent">当前位置</el-button>
      <el-radio-group v-model="layerStyle" size="small">
        <el-radio-button value="VECTOR">路网</el-radio-button>
        <el-radio-button value="SATELLITE" :disabled="config.mapProvider==='OSM' || (config.mapProvider==='TIANDITU' && !config.mapApiKey)">影像</el-radio-button>
      </el-radio-group>
    </div>

    <div class="re-search-feedback" role="status" aria-live="polite">
      <span v-if="searching">正在查询{{ searchCity }}的地点…</span>
      <span v-else-if="searchIssue" class="re-search-issue">{{ searchIssue }}</span>
      <template v-else-if="result">
        <span v-if="selectedPlace && result.items.includes(selectedPlace)">已定位到{{ selectedPlace.name }}。</span>
        <span v-else-if="result.items.length">找到 {{ result.items.length }} 个地点，选择一项定位。</span>
        <span v-else-if="result.status === 'COMPLETE'">在{{ searchCity }}未找到「{{ searchKeyword.trim() }}」。可以换个名称，或在地图上点击位置。</span>
        <span v-if="result.status !== 'COMPLETE'" class="re-search-issue">{{ result.message || '部分地图数据暂时无法查询，请稍后重试。' }}</span>
      </template>
    </div>
    <div v-if="result?.items.length" class="re-candidate-list" role="group" aria-label="地点搜索结果">
      <button
        v-for="item in result.items"
        :key="item.sourceUrl || `${item.source}/${item.name}/${item.longitude}/${item.latitude}`"
        type="button"
        class="re-candidate-item"
        :aria-pressed="selectedPlace === item"
        @click="selectCommunity(item)"
      >
        <span class="re-cand-head">
          <strong>{{ item.name }}</strong>
          <span class="re-cand-source">{{ sourceNames[item.source] || item.source }}</span>
        </span>
        <span class="re-cand-sub">{{ [item.placeType, placeAddress(item)].filter(Boolean).join(' · ') }}</span>
      </button>
    </div>

    <ReBaiduBaseMap v-if="baidu" :api-key="config.mapApiKey" :city="searchCity" :points="bdPoints" :satellite="layerStyle==='SATELLITE'" picking @pick="handlePickedCoordinate($event.lng,$event.lat,'BD09')"/>
    <div v-show="!baidu" class="re-picker-map-wrap">
      <div ref="mapElRef" class="re-picker-map" />
      <ReMapLoadStatus :status="baseStatus" @retry="basemap?.sync(searchCity,true)" />
    </div>

    <div class="re-coord-footer">
      <span v-if="resolvingPoint" class="re-muted">正在识别选中位置的城市、区县与小区名称...</span>
      <span v-else-if="modelValue.longitude != null && modelValue.latitude != null" class="re-muted">
        <template v-if="modelValue.communityName">
          已选 <strong>{{ modelValue.communityName }}</strong>
          <el-button v-if="modelValue.projectName !== modelValue.communityName" size="small" link type="primary" @click="emit('adoptCommunityName', modelValue.communityName, true)">
            填入项目名称
          </el-button>
        </template>
        <span v-if="selectedPlace?.positionPrecision">{{ selectedPlace.positionPrecision }}，可拖动标记微调。</span>
        <a v-if="sourceLink" :href="sourceLink" target="_blank" rel="noopener">查看地点来源</a>
        <span v-if="selectedPlace && !selectedPlace.address && !modelValue.address" class="re-missing-address">该地点没有登记街道门牌，可在下方补填项目地址。</span>
        <small class="re-coordinates">{{ modelValue.longitude }}, {{ modelValue.latitude }}（{{ modelValue.coordSystem || "GCJ02" }}）</small>
      </span>
      <span v-else class="re-muted">可搜索地点，也可点击地图设置项目位置。</span>
      <a v-if="usesOsm" class="re-data-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">地点数据 © OpenStreetMap 贡献者</a>
    </div>
  </div>
</template>

<style scoped>
.re-loc-picker {
  width: 100%;
  border: 1px solid var(--sb-border-color);
  border-radius: var(--sb-radius-control);
  padding: 10px;
  background: var(--sb-tier1-bg);
}

.re-loc-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

.re-candidate-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px;
  max-height: 150px;
  overflow-y: auto;
  margin-bottom: 8px;
}

.re-search-feedback:not(:empty) {
  margin-bottom: 8px;
  color: var(--sb-text-muted);
  font-size: 13px;
  line-height: 1.6;
}
.re-search-issue { display: block; color: var(--sb-text-primary); border-inline-start: 2px solid var(--sb-warning-color); padding-inline-start: 7px; }

.re-candidate-item {
  background: var(--re-map-paper);
  color: var(--sb-text-primary);
  border: 1px solid var(--sb-border-color);
  border-radius: 6px;
  padding: 8px 10px;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: border-color 0.15s;
}

.re-candidate-item:hover, .re-candidate-item:focus-visible, .re-candidate-item[aria-pressed="true"] {
  border-color: var(--sb-primary-color);
  background: var(--re-map-hover);
}

.re-candidate-item:focus-visible, :deep(.re-picker-pin-wrap:focus-visible) { outline: 2px solid var(--sb-primary-color); outline-offset: 2px; }

.re-cand-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.re-cand-sub {
  display: block;
  font-size: 12px;
  color: var(--sb-text-muted);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.re-cand-source, .re-data-credit { font-size: 12px; color: var(--sb-text-muted); }
.re-data-credit { display: block; }
.re-coordinates, .re-missing-address { display: block; font-size: 12px; }
.re-coord-footer a { color: var(--sb-badge-primary-text); }

.re-picker-map-wrap { position: relative; isolation: isolate; }
.re-picker-map {
  width: 100%;
  height: 280px;
  border-radius: var(--sb-radius-control);
  border: 1px solid var(--sb-border-color);
  background: #f4f2eb;
}

.re-coord-footer {
  margin-top: 8px;
  font-size: 12px;
}

.re-muted {
  color: var(--sb-text-muted);
}

:deep(.re-picker-pin-wrap) {
  background: transparent;
  border: none;
}

:deep(.re-picker-pin) {
  background: var(--sb-primary-color);
  color: var(--sb-on-primary);
  font-size: 11px;
  font-weight: 600;
  padding: 4px 8px;
  border-radius: 999px;
  box-shadow: var(--sb-shadow-md);
  text-align: center;
}
</style>
