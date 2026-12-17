<script setup lang="ts">
import "./real-estate-map.scss";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type * as Leaflet from "leaflet";
import type { ReTenantMapConfig, ReProjectPoiRow } from "@/api/modules/real-estate";
import { cityKey, type ProjectDirectoryItem } from "../../../../shared/real-estate/project-directory";
import { DEFAULT_PROJECT_CITY } from "../../../../shared/real-estate/map-location";
import { CITY_CENTER_LICENSE, CITY_OVERVIEW_ZOOM, cityOverviewBounds, cityViewportCenter } from "../../../../shared/real-estate/city-viewports";
import { mapPosition, type MapPick, type MapSystem } from "../../../../shared/real-estate/project-nearby";
import ReNearbyMapPoints from "./ReNearbyMapPoints.vue";
import ReCityProjectLabels, {type ProjectPixel} from "./ReCityProjectLabels.vue";
import ReBaiduBaseMap, {type BaiduMapPoint} from "./ReBaiduBaseMap.vue";
import { cityBaseProvider, configureProjectBasemap } from "./project-map-tiles";
import { cityBasemap, initialBasemapStatus, type BasemapStatus } from "../../../../shared/real-estate/city-basemap";
import ReMapLoadStatus from "./ReMapLoadStatus.vue";
import "../../../../shared/real-estate/reference-labels.css";

const props=defineProps<{items:ProjectDirectoryItem[];city:string;config:ReTenantMapConfig;selectedId?:number|null;nearby?:boolean;pois?:ReProjectPoiRow[];poiId?:number;picking?:boolean}>();
const emit=defineEmits<{select:[id:number];selectPoi:[id:number];pickNearby:[value:MapPick]}>();
const root=ref<HTMLElement>(), canvas=ref<HTMLElement>(), baidu=ref<InstanceType<typeof ReBaiduBaseMap>>();
const positions=shallowRef<ProjectPixel[]>([]), width=ref(0), height=ref(0);
const useOpenMap=ref(false), satellite=ref(false), baiduIssue=ref("");
const baseStatus=shallowRef<BasemapStatus>(initialBasemapStatus);
const config=computed(() => useOpenMap.value ? {mapProvider:"OSM"} : props.config);
const provider=computed(() => cityBaseProvider(config.value));
const system=computed<MapSystem>(() => provider.value==="AMAP"?"GCJ02":provider.value==="BAIDU"?"BD09":"WGS84");
const city=computed(() => cityKey(props.city || ""));
const cityCenter=computed(() => cityViewportCenter(props.city || DEFAULT_PROJECT_CITY,system.value));
const local = computed(() => props.items.filter(p => !city.value || city.value==="全部" || cityKey(p.city||"")===city.value));

const points=computed(() => local.value.flatMap(item => {
  const p=mapPosition(item,system.value); return p?[{id:String(item.projectId),projectId:item.projectId,label:item.projectName,...p}]:[];
}));
const nearbyRows=computed(() => props.nearby ? (props.pois || []).filter(p=>p.projectId===props.selectedId) : []);
const poiPoints=computed(()=>nearbyRows.value.flatMap(row=>{
  const position=mapPosition(row,system.value); return position ? [{id:"poi-"+row.id,poiId:row.id,label:row.poiName,...position}] : [];
}));
const poiPixels=shallowRef<{id:number;x:number;y:number}[]>([]);
const visibleProjects=computed(()=>props.nearby ? positions.value.filter(point=>point.projectId===props.selectedId) : positions.value);
const originPixel=computed(()=>positions.value.find(point=>point.projectId===props.selectedId));
const bdPoints=computed<BaiduMapPoint[]>(() => [...points.value,...poiPoints.value]);

let L:typeof Leaflet|undefined, map:Leaflet.Map|undefined;
let observer:ResizeObserver|undefined, repaint=0, alive=true, expectInitialFit=true, touched=false;
let basemap:ReturnType<typeof cityBasemap>|undefined;
let credit = "";
const zoomLevel=ref(CITY_OVERVIEW_ZOOM), baiduReady=ref(false);
const progress=computed(()=>provider.value==="BAIDU" ? (!baiduReady.value && !baiduIssue.value ? initialBasemapStatus.progress : undefined) : baseStatus.value.progress);
const warning=computed(()=>provider.value==="BAIDU" ? baiduIssue.value : baseStatus.value.warning);
const maxZoom=computed(()=>provider.value==="OSM" || provider.value==="BAIDU" ? 19 : 18);
const controlsReady=computed(()=>provider.value!=="BAIDU" || baiduReady.value);
const canZoomIn=computed(()=>controlsReady.value && zoomLevel.value<maxZoom.value);
const canZoomOut=computed(()=>controlsReady.value && zoomLevel.value>3);

function project() {
  if (!alive || !map || provider.value==="BAIDU" || repaint) return;
  repaint=requestAnimationFrame(() => {
    repaint=0;
    if (!map) return;
    zoomLevel.value=map.getZoom();
    const visible: ProjectPixel[] = [];
    const viewport = map.getBounds();
    for (const p of points.value) {
      if (!viewport.contains([p.lat,p.lng])) continue;
      const q=map.latLngToContainerPoint([p.lat,p.lng]);
      visible.push({projectId:p.projectId,x:q.x,y:q.y});
    }
    positions.value=visible;
    poiPixels.value=poiPoints.value.flatMap(p=>{
      if (!viewport.contains([p.lat,p.lng])) return [];
      const pixel=map!.latLngToContainerPoint([p.lat,p.lng]);return [{id:p.poiId,x:pixel.x,y:pixel.y}];
    });
  });
}
function baiduPositions(values:{id:string;x:number;y:number}[]) {
  positions.value=values.filter(p=>!p.id.startsWith("poi-")).map(p=>({projectId:Number(p.id),x:p.x,y:p.y}));
  poiPixels.value=values.filter(p=>p.id.startsWith("poi-")).map(p=>({id:Number(p.id.slice(4)),x:p.x,y:p.y}));
}
function interaction() { touched=true; }
function view(lng:number,lat:number,zoom:number) {
  if (provider.value==="BAIDU") baidu.value?.move({type:"view",center:{lng,lat},zoom});
  else map?.setView([lat,lng],zoom,{animate:false});
}
function resetView() {
  syncViewportSize();
  touched=false;
  expectInitialFit=points.value.length===0;
  const center = cityCenter.value;
  const bounds = cityOverviewBounds(center,points.value);
  if (!bounds) {
    const anchor = center ?? points.value[0];
    if (anchor) view(anchor.lng,anchor.lat,CITY_OVERVIEW_ZOOM);
    else view(104,35,4);
  } else if (provider.value==="BAIDU") {
    baidu.value?.move({type:"bounds",points:bounds,maxZoom:CITY_OVERVIEW_ZOOM});
  } else if (map && width.value && height.value) {
    const paddingX=Math.min(84,Math.round(width.value/5));
    const paddingY=Math.min(78,Math.round(height.value/5));
    const topLeftX = width.value > 760 ? Math.min(370, Math.round(width.value * 0.34)) : paddingX;
    const topLeftY = Math.max(paddingY, 136);
    map.fitBounds(bounds.map(p => [p.lat,p.lng] as [number,number]),
      {paddingTopLeft:[topLeftX,topLeftY],paddingBottomRight:[paddingX,paddingY],maxZoom:CITY_OVERVIEW_ZOOM,animate:false});
  }
  project();
}
function updateCityCredit() {
  if (!map) return;
  if (credit) map.attributionControl.removeAttribution(credit);
  credit = cityCenter.value ? '<a href="'+cityCenter.value.sourceUrl+'" target="_blank" rel="noopener" title="市区视野参考点">GeoNames</a> '+
    '<a href="'+CITY_CENTER_LICENSE+'" target="_blank" rel="noopener">CC BY 4.0</a>' : "";
  if (credit) map.attributionControl.addAttribution(credit);
}
function focusProject(id:number) {
  const point=points.value.find(p=>p.projectId===id);
  if (!point) return false;
  touched=true; expectInitialFit=false;
  view(point.lng,point.lat,15); project();
  return true;
}
async function chooseProject(id:number) {
  emit("select",id);
  // Opening the property panel can change the actual map column before ResizeObserver fires.
  await nextTick();
  if (alive && (props.selectedId == null || props.selectedId === id)) {
    sizeChanged();
    focusProject(id);
  }
}
function zoom(amount:number) {
  interaction();
  if (provider.value==="BAIDU") baidu.value?.move({type:"zoom",amount});
  else if (map) map.setZoom(map.getZoom()+amount,{animate:false});
}
function focusNearby() {
  if(!props.nearby || !width.value || !height.value || (provider.value!=="BAIDU" && !map)) return false;
  const origin=points.value.find(p=>p.projectId===props.selectedId);
  const locations=origin ? [origin,...poiPoints.value] : poiPoints.value;
  if(!locations.length) return false;
  if(locations.length===1) view(locations[0].lng,locations[0].lat,15);
  else if(provider.value==="BAIDU") baidu.value?.move({type:"bounds",points:locations,maxZoom:16});
  else if(map && width.value && height.value) {
    const px=Math.min(95,Math.floor(width.value/5)),py=Math.min(95,Math.floor(height.value/5));
    map.fitBounds(locations.map(p=>[p.lat,p.lng] as [number,number]),{padding:[px,py],maxZoom:16,animate:false});
  }
  touched=true;expectInitialFit=false;project();return true;
}
function restoreModeView(){if(!focusNearby())resetView();}
function focusPoi(id:number) {
  const p=poiPoints.value.find(p=>p.poiId===id);
  if(p){touched=true;expectInitialFit=false;view(p.lng,p.lat,Math.max(15,zoomLevel.value)); project();}
}
function pickNearby(point:{lng:number;lat:number}) {
  if(props.picking && props.nearby && props.selectedId)
    emit("pickNearby",{projectId:props.selectedId,lng:Number(point.lng.toFixed(7)),lat:Number(point.lat.toFixed(7)),coordSystem:system.value});
}
watch(poiPoints,project,{flush:"post"});
defineExpose({focusProject,resetView,focusNearby,focusPoi});

function configureBasemap() {
  if (!map || !L || !basemap) return;
  if (provider.value==="BAIDU") {
    basemap.configure(undefined,"provider-only",city.value);
    retryTiles();
    return;
  }
  map.setMaxZoom(maxZoom.value);
  configureProjectBasemap(basemap,L,config.value,satellite.value,city.value);
}
function retryTiles() {
  if (provider.value==="BAIDU") {baiduReady.value=false; baiduIssue.value=""; baidu.value?.retry();}
  else basemap?.sync(city.value,true);
}
function zoomEnded() {
  project();
  basemap?.sync(city.value);
}
function syncViewportSize() {
  if (!root.value) return;
  width.value=root.value.clientWidth; height.value=root.value.clientHeight;
  if (!width.value || !height.value) return;
  if (provider.value==="BAIDU") baidu.value?.sync();
  else map?.invalidateSize({pan:true,animate:false});
}
function sizeChanged() {
  const wasHidden=!width.value || !height.value;
  syncViewportSize();
  if (wasHidden && width.value && height.value && !touched) restoreModeView();
  project();
}
function baiduState(state:"ready"|"error") {
  baiduReady.value=state==="ready";
  if(baiduReady.value)restoreModeView();
  baiduIssue.value=state==="error"?(props.config.mapApiKey?"百度底图未加载":"百度地图缺少浏览器密钥"):"";
}
watch(() => [props.config.mapProvider,props.config.mapApiKey],()=>{useOpenMap.value=false;});
watch(provider,async () => {
  satellite.value=false; positions.value=[]; await nextTick();
  if (!alive) return;
  configureBasemap(); sizeChanged(); restoreModeView();
});
watch(() => [satellite.value,props.config.mapApiKey],() => {
  if (provider.value!=="BAIDU") configureBasemap();
});
watch(city,async () => {
  touched=false; expectInitialFit=true;
  await nextTick(); if(alive){restoreModeView();basemap?.sync(city.value);}
});
watch(cityCenter,updateCityCredit);
watch(points,() => {
  if (!map) return;
  if (expectInitialFit && !touched && points.value.length>0) restoreModeView();
  project();
},{flush:"post"});
onMounted(async () => {
  await import("leaflet/dist/leaflet.css");
  L=await import("leaflet");
  if (!alive || !canvas.value || !root.value) return;
  map=L.map(canvas.value,{zoomControl:false,attributionControl:true,minZoom:3,maxZoom:19,zoomAnimation:false,preferCanvas:true});
  map.attributionControl.setPrefix(false);
  basemap=cityBasemap(L,map,new URL("/maps/",document.baseURI).href,state=>{baseStatus.value=state;});
  map.on("click",(event:Leaflet.LeafletMouseEvent)=>pickNearby(event.latlng));
  map.on("move zoom resize",project); map.on("moveend zoomend",zoomEnded);
  const initial = cityCenter.value ?? points.value[0];
  map.setView(initial?[initial.lat,initial.lng]:[35,104],initial?CITY_OVERVIEW_ZOOM:4);
  updateCityCredit();
  sizeChanged(); configureBasemap(); restoreModeView();
  observer=new ResizeObserver(sizeChanged); observer.observe(root.value);
});
onBeforeUnmount(() => {
  alive=false; if (repaint) cancelAnimationFrame(repaint);
  basemap?.dispose(); observer?.disconnect(); if (map) {map.off();map.remove();map=undefined;}
});
</script>

<template>
  <section ref="root" class="city-map re-map-theme" :class="{'picking-point':picking}" :aria-label="(city || '城市')+'在售楼盘地图'">
    <div v-show="provider!=='BAIDU'" ref="canvas" class="city-map-surface" @pointerdown="interaction" @wheel.passive="interaction" @keydown="interaction" />
    <ReBaiduBaseMap v-if="provider==='BAIDU'" ref="baidu" class="city-baidu" :api-key="config.mapApiKey"
                    :points="bdPoints" :satellite="satellite" city-mode :picking="picking && nearby" @pick="pickNearby" @positions="baiduPositions" @state="baiduState"
                    @zoom-level="zoomLevel=$event" @gesture="interaction"/>
    <ReCityProjectLabels :items="local" :class="{'picking-layer':picking}" :positions="visibleProjects" :width="width" :height="height" :selected-id="selectedId" @select="chooseProject"/>
    <ReNearbyMapPoints v-if="nearby" :rows="nearbyRows" :positions="poiPixels" :selected-id="poiId" :origin="originPixel" :picking="!!picking" @select="emit('selectPoi',$event)" />
    <div class="map-tools" role="group" aria-label="地图显示">
      <div v-if="provider!=='OSM'" class="map-tool-group">
        <button type="button" :aria-pressed="satellite" :disabled="!controlsReady" :title="satellite?'切换为标准路网':'切换为卫星影像'" @click="satellite=!satellite">{{ satellite?'标准':'卫星' }}</button>
      </div>
      <div class="map-tool-group">
        <button type="button" :disabled="!canZoomIn" aria-label="放大地图" title="放大地图" @click="zoom(1)">+</button>
        <button type="button" :disabled="!canZoomOut" aria-label="缩小地图" title="缩小地图" @click="zoom(-1)">−</button>
      </div>
    </div>
    <ReMapLoadStatus :status="{progress,warning}" @retry="retryTiles">
      <button v-if="provider!=='OSM'" type="button" @click="useOpenMap=true">使用开放地图</button>
    </ReMapLoadStatus>
    <span v-if="!cityCenter && !points.length" class="no-city-coordinates">暂无市区参考点或已定位楼盘，当前显示全国视图</span>
    <span v-if="provider==='BAIDU' && cityCenter" class="baidu-city-credit">
      <a :href="cityCenter.sourceUrl" title="市区视野参考点" target="_blank" rel="noopener">GeoNames</a>
      <a :href="CITY_CENTER_LICENSE" target="_blank" rel="noopener">CC BY 4.0</a>
    </span>
  </section>
</template>

<style scoped>
.city-map { position:relative; isolation:isolate; width:100%; height:100%; min-height:0; overflow:hidden; background:#f5f3ec; }
.city-map-surface,.city-baidu { position:absolute; inset:0; width:100%; height:100%; }
.city-map .city-baidu { min-height:0; border-radius:0; }
.picking-point .city-map-surface { cursor:crosshair; }
.picking-layer :deep(button) { pointer-events:none; }
.city-map-surface { z-index:1; background:#f4f2eb; }
.map-tools,.no-city-coordinates { position:absolute; z-index:430; }
.map-tools { right:14px; top:56%; display:grid; gap:8px; }
.map-tool-group,.no-city-coordinates { background:var(--re-map-paper); border:1px solid var(--sb-border-strong); border-radius:var(--sb-radius-control); box-shadow:var(--sb-shadow-md); color:var(--sb-text-secondary); }
.map-tool-group { display:grid; overflow:hidden; }
.map-tools button { border:0; background:var(--re-map-paper); color:var(--sb-text-secondary); font:inherit; cursor:pointer; }
.map-tool-group button { min-width:36px; min-height:36px; padding:0 5px; font-size:13px; font-weight:600; }
.map-tool-group:last-child button { font-size:23px; font-weight:400; }
.map-tool-group button+button { border-top:1px solid var(--sb-border-color); }
.map-tools button:disabled { color:var(--sb-text-disabled); cursor:default; }
.map-tools button:hover:not(:disabled) { background:var(--re-map-hover); color:var(--sb-badge-primary-text); }
.map-tools button[aria-pressed="true"] { background:var(--sb-primary-color); color:var(--sb-on-primary, var(--sb-stage-bg)); }
.map-tools button[aria-pressed="true"]:hover { background:color-mix(in srgb,var(--sb-primary-color) 88%,var(--sb-text-primary)); color:var(--sb-on-primary, var(--sb-stage-bg)); }
.map-tools button:focus-visible { outline:2px solid var(--sb-primary-color); outline-offset:-3px; }
.no-city-coordinates { bottom:23px; right:9px; padding:3px 7px; font-size:11px; line-height:18px; }
.no-city-coordinates { bottom:50px; }
.baidu-city-credit { position:absolute; bottom:0; right:0; z-index:430; color:var(--sb-badge-primary-text); background:var(--re-map-paper); padding:1px 5px; font-size:10px; }
.baidu-city-credit a { color:inherit; margin-left:3px; }


@media(max-width:640px) { .map-tools { right:8px; top:51%; } }
</style>
