<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { DEFAULT_MAP_ZOOM, defaultMapCenter } from "../../../../shared/real-estate/map-location";
import { cityViewportCenter } from "../../../../shared/real-estate/city-viewports";

export interface BaiduMapPoint { id: string; lng:number; lat:number; label:string; focus?:boolean; poi?:boolean; adverse?:boolean }
export interface BaiduCamera {
  type:"view" | "bounds" | "zoom"; center?: {lng:number;lat:number}; zoom?:number; maxZoom?:number; amount?:number;
  points?: {lng:number;lat:number}[];
}
const props = defineProps<{apiKey?:string; points:BaiduMapPoint[]; satellite:boolean; picking?:boolean; cityMode?:boolean; city?:string}>();
const emit = defineEmits<{
  (e:"select",id:string):void; (e:"pick",p:{lng:number;lat:number}):void;
  (e:"positions",p:{id:string;x:number;y:number}[]):void;
  (e:"state",value:"ready"|"error"):void; (e:"gesture"):void; (e:"zoomLevel",value:number):void;
}>();
const frame = ref<HTMLIFrameElement>();
const loadKey = ref(0);
let latestCamera: BaiduCamera | undefined;
let cameraNumber = 0;
let themeObserver: MutationObserver | undefined;
const themeTokens = {
  paper: "--sb-stage-bg", text: "--sb-text-primary", edge: "--sb-border-strong",
  primary: "--sb-primary-color", ink: "--sb-on-primary", adverse: "--sb-danger-color"
};
function syncTheme() {
  if (!frame.value) return;
  const style = getComputedStyle(frame.value);
  const colors: Record<string, string> = {};
  for (const [name, token] of Object.entries(themeTokens)) {
    const value = style.getPropertyValue(token).trim();
    if (value && CSS.supports("color", value)) colors[name] = value;
  }
  frame.value.contentWindow?.postMessage({app:"re-baidu-theme", colors}, "*");
}
function sync() {
  const points = props.points.filter(p=>Number.isFinite(p.lat) && Number.isFinite(p.lng)).map(p=>({...p}));
  const camera = latestCamera ? JSON.parse(JSON.stringify(latestCamera)) as BaiduCamera : undefined;
  const center = props.city ? cityViewportCenter(props.city, "BD09") : defaultMapCenter("BD09");
  frame.value?.contentWindow?.postMessage({app:"re-baidu-model",model:{key:props.apiKey,points,satellite:props.satellite,
    picking:props.picking,cityMode:props.cityMode,center:center ?? {lng:104,lat:35},zoom:center ? DEFAULT_MAP_ZOOM : 4,camera,cameraNumber}}, "*");
}
function frameReady() { syncTheme(); sync(); }
function move(camera: BaiduCamera) {latestCamera=camera; cameraNumber++; sync();}
function retry() {loadKey.value++;}
defineExpose({move, retry, sync});
function receive(event:MessageEvent) {
  if (!frame.value || event.source!==frame.value.contentWindow || event.origin!=="null" || event.data?.app!=="re-baidu") return;
  const {type,value}=event.data;
  if (type==="ready") frameReady();
  else if (type==="selected" && props.points.some(p=>p.id===value)) emit("select",value);
  else if (type==="picked" && props.picking && Number.isFinite(value?.lat) && Number.isFinite(value?.lng)) emit("pick",value);
  else if (type==="positions" && props.cityMode && Array.isArray(value)) emit("positions",
    value.filter(p=>typeof p?.id==="string" && Number.isFinite(p.x) && Number.isFinite(p.y)));
  else if (type==="map-state" && (value==="ready" || value==="error")) emit("state",value);
  else if (type==="zoom-level" && Number.isFinite(value)) emit("zoomLevel",value);
  else if (type==="gesture") emit("gesture");
}
watch(()=>[props.points,props.satellite,props.picking,props.city],sync,{deep:true});
onMounted(()=>{
  window.addEventListener("message",receive);
  themeObserver = new MutationObserver(syncTheme);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class","data-preset","data-surface","style"] });
});
onBeforeUnmount(()=>{ themeObserver?.disconnect(); window.removeEventListener("message",receive); });
</script>
<template><iframe :key="(apiKey??'') + '/' + loadKey" ref="frame" title="百度楼盘位置图" class="baidu-frame" src="/maps/baidu.html" sandbox="allow-scripts" referrerpolicy="origin" @load="frameReady" /></template>
<style scoped>.baidu-frame { display:block; width:100%; height:100%; min-height:280px; border:0; border-radius:var(--sb-radius-control); }</style>
