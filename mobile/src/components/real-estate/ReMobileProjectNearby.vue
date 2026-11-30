<script setup lang="ts">
import {computed,ref,watch,onBeforeUnmount} from "vue";
import {mapPoint,type MapPoint} from "../../utils/re-project-location";
import {hasReAction} from "../../utils/re-navigation";
import {distanceLabel,navigationAddress,openMapLink,panoramaAddress,poiKinds,readPois,removePoi,savePoi,type ProjectPoi} from "../../utils/re-nearby";
import type {ProjectDirectoryItem} from "../../../../shared/real-estate/project-directory";
import {cityViewportCenter} from "../../../../shared/real-estate/city-viewports";
import ReLocationMap from "./ReLocationMap.vue";
const props=defineProps<{project:ProjectDirectoryItem;panorama?:string;selected?:number}>();
const emit=defineEmits<{(e:"points",v:ProjectPoi[]):void;(e:"focus",v:ProjectPoi):void}>();
const items=ref<ProjectPoi[]>([]),loading=ref(false),issue=ref(""),editor=ref(false),working=ref(false),formIssue=ref("");
const draft=ref({revision:"",id:0,name:"",kind:"SUBWAY",note:"",adverse:false}),picked=ref<MapPoint|null>(null);
const kinds=Object.keys(poiKinds);
let generation=0;
const mapCenter=computed(()=>picked.value || mapPoint(props.project.wgs84Lng,props.project.wgs84Lat) || cityViewportCenter(props.project.city) || {lng:104,lat:35});
const panorama=computed(()=>panoramaAddress(props.panorama));
const projectLinks=computed(()=>links(props.project.projectName,props.project));
function links(name:string,p:{gcj02Lng?:number|null;gcj02Lat?:number|null;bd09Lng?:number|null;bd09Lat?:number|null}){
  return [{label:"高德导航",url:navigationAddress("amap",name,mapPoint(p.gcj02Lng,p.gcj02Lat))},{label:"百度地图",url:navigationAddress("baidu",name,mapPoint(p.bd09Lng,p.bd09Lat))}].filter(x=>x.url);
}
const ordered=computed(()=>[...items.value].sort((a,b)=>Number(b.id===props.selected)-Number(a.id===props.selected) || (a.distanceMeters??Infinity)-(b.distanceMeters??Infinity) || a.id-b.id));
async function reload(){
  const current=++generation,id=props.project.projectId;loading.value=true;issue.value="";
  try{const rows=await readPois(id);if(current===generation){items.value=rows;emit("points",rows);}}
  catch(e:any){if(current===generation){items.value=[];emit("points",[]);issue.value=e?.message || "周边点位读取失败";}}
  finally{if(current===generation)loading.value=false;}
}
watch(()=>props.project.projectId,()=>{items.value=[];emit("points",[]);editor.value=false;working.value=false;void reload();},{immediate:true});
onBeforeUnmount(()=>{generation++;});
function edit(p?:ProjectPoi){draft.value={revision:p?.revision||"",id:p?.id||0,name:p?.poiName||"",kind:p?.poiType||"SUBWAY",note:p?.note||"",adverse:!!p?.adverseFlag};picked.value=p?mapPoint(p.wgs84Lng,p.wgs84Lat):null;formIssue.value="";editor.value=true;}
async function save(){
  if(!picked.value || !draft.value.name.trim()){formIssue.value="请填写地点名称，并在地图上点选位置。";return;}
  if(working.value || !hasReAction("unit"))return;
  const id=props.project.projectId,current=draft.value,point=picked.value;working.value=true;formIssue.value="";
  const previous=items.value.find(row=>row.id===current.id);
  const samePoint=previous && previous.wgs84Lng===point.lng && previous.wgs84Lat===point.lat;
  const location=samePoint?{longitude:previous.longitude,latitude:previous.latitude,coordSystem:previous.coordSystem}
    :{longitude:point.lng,latitude:point.lat,coordSystem:"WGS84"};
  try{const row=await savePoi(id,{poiType:current.kind,poiName:current.name.trim(),...location,adverseFlag:current.kind==="ADVERSE" || current.adverse,note:current.note.trim()},current.id,current.revision);
    if(id!==props.project.projectId)return;
    editor.value=false;await reload();if(items.value.some(p=>p.id===row.id))emit("focus",row);uni.showToast({title:"周边点位已保存",icon:"success"});
  }catch(e:any){if(id===props.project.projectId)formIssue.value=e?.message || "保存失败，请重试";}
  finally{if(id===props.project.projectId)working.value=false;}
}
async function remove(p:ProjectPoi){
  if(working.value || !hasReAction("unit"))return;
  const id=props.project.projectId;
  const confirm=await uni.showModal({title:"删除周边点位",content:"确认删除「"+p.poiName+"」？其他楼盘资料将保留。"});
  if(!confirm.confirm || props.project.projectId!==id)return;
  working.value=true;
  try{await removePoi(id,p.id,p.revision);if(props.project.projectId===id)await reload();}catch(e:any){issue.value=e?.message || "删除失败";}finally{working.value=false;}
}
</script>
<template><view class="nearby">
  <view class="actions"><button v-for="l in projectLinks" :key="l.label" @click="openMapLink(l.url)">{{l.label}}</button><button v-if="panorama" @click="openMapLink(panorama)">项目全景</button><button v-if="hasReAction('unit') && !editor" class="primary" @click="edit()">新增周边点位</button></view>
  <view v-if="editor" class="poi-editor"><text class="title">{{draft.id?'修改周边点位':'新增周边点位'}}</text>
    <label>地点名称<input v-model="draft.name" maxlength="128" aria-label="地点名称" placeholder="填写设施或不利因素名称"/></label>
    <picker :range="kinds.map(k=>poiKinds[k])" :value="kinds.indexOf(draft.kind)" @change="draft.kind=kinds[Number($event.detail.value)]"><view class="choice">类别　{{poiKinds[draft.kind] || draft.kind}}　›</view></picker>
    <label>核验备注<input v-model="draft.note" aria-label="核验备注" maxlength="256" placeholder="选填，例如信息来源或勘查日期"/></label>
    <label><switch :checked="draft.kind==='ADVERSE'||draft.adverse" :disabled="draft.kind==='ADVERSE'" @change="draft.adverse=$event.detail.value"/> 标记为不利因素</label>
    <text>{{picked?'已选位置，可点地图调整':'请点地图选择实际位置'}}</text>
    <ReLocationMap :center="mapCenter" :city="project.city" :zoom="mapCenter.lng===104?4:15" :selected-point="picked" picking @pick="picked=$event"/>
    <text v-if="picked">{{picked.lng.toFixed(6)}}，{{picked.lat.toFixed(6)}}</text>
    <text v-if="formIssue" role="alert">{{formIssue}}</text><view class="actions"><button :disabled="working" @click="editor=false">取消</button><button class="primary" :disabled="working" @click="save">保存点位</button></view>
  </view>
  <text v-if="loading" class="note">正在读取项目周边…</text>
  <view v-else-if="issue" class="note" role="alert">{{issue}}<button @click="reload">重新读取</button></view>
  <text v-else-if="!ordered.length" class="note">本项目尚未登记周边配套或不利因素。</text>
  <template v-else><text class="note">距离从项目位置直线测量，实际路线请查看导航。</text>
  <view v-for="p in ordered" :key="p.id" class="poi" :class="{active:p.id===selected}">
    <view class="poi-head"><text>{{p.poiName}}</text><text class="distance">{{distanceLabel(p.distanceMeters)}}</text></view>
    <text class="note">{{poiKinds[p.poiType] || p.poiType}}<text v-if="p.adverseFlag && p.poiType!=='ADVERSE'"> · 不利因素</text></text>
    <text v-if="p.note" class="note">{{p.note}}</text><view class="actions"><button v-if="mapPoint(p.wgs84Lng,p.wgs84Lat)" @click="emit('focus',p)">在地图上查看</button>
    <button v-for="l in links(p.poiName,p)" :key="l.label" @click="openMapLink(l.url)">{{l.label}}</button>
    <template v-if="hasReAction('unit')"><button @click="edit(p)">修改</button><button :disabled="working" @click="remove(p)">删除</button></template></view>
  </view></template>
</view></template>
<style scoped>
.nearby{font-size:14px;color:var(--ios-text-primary)}.actions,.poi-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.poi-head{justify-content:space-between;font-weight:650}.distance,.note{font-size:13px;font-weight:400;color:var(--ios-text-secondary)}.note{display:block;margin:5px 0;line-height:1.5}.nearby button,.choice{display:inline-flex;align-items:center;justify-content:center;min-height:42px;margin:0;padding:4px 10px;border-radius:var(--ios-radius-sm);line-height:1.4;font-size:14px;color:var(--ios-primary-dark);background:#edf4ff}.nearby button::after{border:0}.nearby .primary{background:var(--ios-primary);color:white}.poi,.poi-editor{padding:8px 4px;border-bottom:1px solid var(--ios-glass-border-subtle)}.poi.active{border-left:3px solid var(--ios-primary);padding-left:8px}.poi-editor label,.title{display:block;margin:5px 0}.title{font-weight:650}.poi-editor input{box-sizing:border-box;width:100%;height:44px;border:1px solid var(--ios-glass-border-subtle);padding:0 10px;border-radius:var(--ios-radius-sm);background:var(--ios-glass-bg-elevated)}.poi-editor switch{vertical-align:middle}.poi-editor .choice{padding:4px 10px}
</style>
