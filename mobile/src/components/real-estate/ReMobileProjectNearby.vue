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
<template>
  <view class="nb-root">
    <view class="nb-top-bar">
      <button v-for="l in projectLinks" :key="l.label" class="nb-nav-btn" @click="openMapLink(l.url)">{{ l.label }}</button>
      <button v-if="panorama" class="nb-nav-btn" @click="openMapLink(panorama)">项目全景</button>
      <button v-if="hasReAction('unit') && !editor" class="nb-nav-btn primary" @click="edit()">+ 新增点位</button>
    </view>

    <view v-if="editor" class="nb-editor">
      <view class="nb-editor-head">
        <text class="nb-editor-title">{{ draft.id ? "修改周边点位" : "新增周边点位" }}</text>
        <button class="nb-close" @click="editor = false">收起</button>
      </view>
      <view class="nb-field">
        <text class="nb-label">地点名称 *</text>
        <input v-model="draft.name" class="nb-input" maxlength="128" placeholder="填写设施或不利因素名称" />
      </view>
      <picker :range="kinds.map(k => poiKinds[k])" :value="kinds.indexOf(draft.kind)" @change="draft.kind = kinds[Number($event.detail.value)]">
        <view class="nb-picker">
          <text>配套类别：{{ poiKinds[draft.kind] || draft.kind }}</text>
          <text class="nb-arrow">›</text>
        </view>
      </picker>
      <view class="nb-field">
        <text class="nb-label">核验备注</text>
        <input v-model="draft.note" class="nb-input" maxlength="256" placeholder="选填，例如信息来源或勘查日期" />
      </view>
      <view class="nb-switch-row">
        <text class="nb-label">标记为不利因素</text>
        <switch :checked="draft.kind === 'ADVERSE' || draft.adverse" :disabled="draft.kind === 'ADVERSE'" @change="draft.adverse = $event.detail.value" />
      </view>
      <text class="nb-hint">{{ picked ? `已选坐标：${picked.lng.toFixed(6)}, ${picked.lat.toFixed(6)}` : "请点选地图确认实际位置" }}</text>
      <ReLocationMap :center="mapCenter" :city="project.city" :zoom="mapCenter.lng === 104 ? 4 : 15" :selected-point="picked" picking @pick="picked = $event" />
      <text v-if="formIssue" class="nb-err" role="alert">{{ formIssue }}</text>
      <view class="nb-footer">
        <button class="nb-btn cancel" :disabled="working" @click="editor = false">取消</button>
        <button class="nb-btn primary" :disabled="working" @click="save">保存点位</button>
      </view>
    </view>

    <view v-if="loading" class="nb-empty">正在读取项目周边配套…</view>
    <view v-else-if="issue" class="nb-empty" role="alert">
      <text>{{ issue }}</text>
      <button class="nb-nav-btn" style="margin-top: 8px" @click="reload">重新读取</button>
    </view>
    <view v-else-if="!ordered.length" class="nb-empty">本项目尚未登记周边配套或不利因素</view>

    <template v-else>
      <text class="nb-tip">直线距离仅供参考，实际通勤路线请点击导航查看</text>
      <view v-for="p in ordered" :key="p.id" class="nb-card" :class="{ active: p.id === selected }">
        <view class="nb-card-top">
          <view class="nb-title-wrap">
            <text class="nb-kind-pill" :class="{ adverse: p.adverseFlag || p.poiType === 'ADVERSE' }">
              {{ poiKinds[p.poiType] || p.poiType }}
            </text>
            <text class="nb-name">{{ p.poiName }}</text>
          </view>
          <text class="nb-dist">{{ distanceLabel(p.distanceMeters) }}</text>
        </view>
        <text v-if="p.note" class="nb-note">{{ p.note }}</text>
        <view class="nb-card-actions">
          <button v-if="mapPoint(p.wgs84Lng, p.wgs84Lat)" class="nb-act soft" @click="emit('focus', p)">地图定位</button>
          <button v-for="l in links(p.poiName, p)" :key="l.label" class="nb-act" @click="openMapLink(l.url)">{{ l.label }}</button>
          <template v-if="hasReAction('unit')">
            <button class="nb-act" @click="edit(p)">修改</button>
            <button class="nb-act danger" :disabled="working" @click="remove(p)">删除</button>
          </template>
        </view>
      </view>
    </template>
  </view>
</template>
<style scoped>
.nb-root { display: flex; flex-direction: column; gap: 10px; font-size: 13.5px; color: #0f172a; }
.nb-top-bar { display: flex; flex-wrap: wrap; gap: 8px; }
.nb-nav-btn { margin: 0; height: 34px; padding: 0 12px; border-radius: 999px; background: #eff6ff; color: #1d4ed8; font-size: 12.5px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; line-height: 1; }
.nb-nav-btn.primary { background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff; }
.nb-nav-btn::after, .nb-close::after, .nb-btn::after, .nb-act::after { border: none; }
.nb-editor { background: #f8fbff; border: 1px solid #bfdbfe; border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.nb-editor-head { display: flex; align-items: center; justify-content: space-between; }
.nb-editor-title { font-size: 15px; font-weight: 700; color: #0f172a; }
.nb-close { margin: 0; padding: 0 10px; height: 26px; border-radius: 999px; background: #e2e8f0; color: #475569; font-size: 11.5px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; }
.nb-field { display: flex; flex-direction: column; gap: 4px; }
.nb-label { font-size: 12px; color: #64748b; font-weight: 500; }
.nb-input { width: 100%; height: 38px; min-height: 38px; line-height: 38px; padding: 0 10px; border-radius: 9px; background: #fff; border: 1px solid #cbd5e1; font-size: 13.5px; box-sizing: border-box; }
.nb-picker { height: 38px; padding: 0 12px; border-radius: 9px; background: #fff; border: 1px solid #cbd5e1; display: flex; align-items: center; justify-content: space-between; font-size: 13px; color: #1d4ed8; font-weight: 500; }
.nb-arrow { font-size: 16px; color: #94a3b8; }
.nb-switch-row { display: flex; align-items: center; justify-content: space-between; }
.nb-hint { font-size: 12px; color: #475569; }
.nb-err { font-size: 12px; color: #dc2626; }
.nb-footer { display: grid; grid-template-columns: 1fr 1.6fr; gap: 8px; }
.nb-btn { margin: 0; height: 38px; border-radius: 10px; font-size: 13.5px; font-weight: 600; display: flex; align-items: center; justify-content: center; line-height: 1; }
.nb-btn.cancel { background: #e2e8f0; color: #334155; }
.nb-btn.primary { background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff; }
.nb-empty { text-align: center; padding: 24px 12px; color: #94a3b8; font-size: 13px; }
.nb-tip { font-size: 11.5px; color: #64748b; }
.nb-card { background: #fff; border: 1px solid #e7edf5; border-radius: 14px; padding: 13px; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03); }
.nb-card.active { border-color: #2563eb; background: #f8fbff; }
.nb-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.nb-title-wrap { display: flex; align-items: center; gap: 7px; min-width: 0; flex: 1; }
.nb-kind-pill { padding: 2px 8px; border-radius: 6px; background: #eff6ff; color: #1d4ed8; font-size: 11px; font-weight: 600; flex-shrink: 0; }
.nb-kind-pill.adverse { background: #fee2e2; color: #b91c1c; }
.nb-name { font-size: 14.5px; font-weight: 700; color: #0f172a; }
.nb-dist { font-size: 12.5px; font-weight: 700; color: #2563eb; flex-shrink: 0; }
.nb-note { display: block; margin-top: 6px; font-size: 12px; color: #64748b; line-height: 1.5; }
.nb-card-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; padding-top: 8px; border-top: 1px solid #f1f5f9; }
.nb-act { margin: 0; height: 28px; padding: 0 10px; border-radius: 8px; background: #f1f5f9; color: #334155; font-size: 11.5px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; line-height: 1; }
.nb-act.soft { background: #eff6ff; color: #1d4ed8; }
.nb-act.danger { background: #fef2f2; color: #dc2626; }
</style>
