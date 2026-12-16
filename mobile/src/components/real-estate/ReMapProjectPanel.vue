<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { projectFieldGroups, type ProjectContact, type ProjectDossier, type Sandtable } from "../../../../shared/real-estate/project";
import { projectHasMapPoint, projectInventoryLabel, projectMapPriceLabel, projectSaleModeLabel, projectSaleStatusLabel, type ProjectDirectoryItem } from "../../../../shared/real-estate/project-directory";
import { apiGetReProject } from "../../api/real-estate";
import { hasReAction } from "../../utils/re-navigation";
import type { MapProjectPreview, MapProjectTab } from "../../utils/re-city-map";
import ReMapProjectRooms from "./ReMapProjectRooms.vue";
import type {ProjectPoi} from "../../utils/re-nearby";
import ReMobileProjectNearby from "./ReMobileProjectNearby.vue";
import ReMobileModel from "./ReMobileModel.vue";

interface ProjectDetails {
  panoramaUrl?:string;id:number;projectCode:string;registeredName?:string;developerName?:string;agencyName?:string;propertyCompany?:string;
  salesOfficeAddress?:string;businessHours?:string;contacts?:ProjectContact[];dossier?:ProjectDossier;sandtable?:Sandtable;
}
const props=defineProps<{project:ProjectDirectoryItem;state:MapProjectPreview;visible:boolean;stockRevision:string}>();
const emit=defineEmits<{(e:"state",patch:Partial<MapProjectPreview>):void;(e:"pois",v:ProjectPoi[]):void;(e:"focusPoi",v:ProjectPoi):void}>();
const tabs:{key:MapProjectTab;label:string}[]=[{key:"list",label:"项目资料"},{key:"inventory",label:"楼栋房号"},{key:"materials",label:"3D 沙盘"},{key:"nearby",label:"周边配套"}];
const details=ref<ProjectDetails>(),loading=ref(false),issue=ref("");
const detailsExpanded=ref(false);
let detailRequest=0;
const saleMode=computed(()=>projectSaleModeLabel(props.project.saleMode));
const profileFacts=computed(()=>{
  const d=details.value;
  if(!d)return [];
  const fixed=[["开发商",d.developerName],["物业公司",d.propertyCompany],["售楼处",d.salesOfficeAddress||props.project.salesOfficeAddress],["接待时间",d.businessHours],["备案名称",d.registeredName],["代理公司",d.agencyName]];
  const rawFacts=d.dossier?.facts;
  const dossier=projectFieldGroups.flatMap(group=>group.fields.map(f=>{
    const value=rawFacts && Object.prototype.hasOwnProperty.call(rawFacts,f.key) && typeof rawFacts[f.key]!=="function" ? rawFacts[f.key] : undefined;
    return [f.label,value!=null && String(value).trim()!==""?String(value)+(f.unit?" "+f.unit:""):""];
  }));
  return [...fixed,...dossier].filter(([,value])=>value!=null && String(value).trim()!=="");
});
const shownFacts=computed(()=>detailsExpanded.value?profileFacts.value:profileFacts.value.slice(0,5));
function updateTab(tab:MapProjectTab){emit("state",{tab});}
function seeBuilding(code:string){emit("state",{tab:"inventory",building:code,roomKeyword:"",roomId:undefined,saleableOnly:true});}
async function load(){
  const sequence=++detailRequest,id=props.project.projectId;
  loading.value=!details.value;issue.value="";
  try{
    const next=await apiGetReProject(id,hasReAction("unit"),true) as ProjectDetails;
    if(sequence!==detailRequest || !props.visible)return;
    if(next?.id!==id)throw new Error("楼盘资料已更新，请重新读取。");
    details.value=next;
  }catch(e:any){
    if(sequence!==detailRequest || !props.visible)return;
    if(e?.statusCode===401 || e?.statusCode===403)details.value=undefined;
    issue.value=e?.statusCode===403?"当前岗位已无权查看此楼盘资料。":"楼盘档案暂未读取，请重试。";
  }finally{if(sequence===detailRequest)loading.value=false;}
}
watch([()=>props.project.projectId,()=>props.visible],()=>{
  detailRequest++;
  if(details.value?.id!==props.project.projectId){details.value=undefined;detailsExpanded.value=false;}
  issue.value="";
  if(props.visible)void load();
},{immediate:true});
watch(()=>props.stockRevision,(next,old)=>{if(next && old && next!==old && props.visible)void load();});
onBeforeUnmount(()=>{detailRequest++;});
</script>
<template>
  <view class="inline-project">
    <view class="map-project-summary">
      <view class="summary-status" :class="{'on-sale':project.saleStatus==='ON_SALE'}"><text class="status-dot"/><text>{{projectSaleStatusLabel(project.saleStatus)}}</text><text v-if="saleMode" class="sale-method">{{saleMode}}</text><text v-if="!projectHasMapPoint(project)" class="unmapped">位置待补</text></view>
      <text class="map-address">{{[project.district,project.address].filter(Boolean).join(' · ') || project.city}}</text>
      <view class="summary-numbers"><text>{{projectInventoryLabel(project)}}</text><text v-if="projectMapPriceLabel(project)">{{projectMapPriceLabel(project)}}</text></view>
    </view>
    <view class="preview-tabs" role="tablist" aria-label="地图内楼盘资料">
      <button v-for="t in tabs" :key="t.key" role="tab" :aria-selected="state.tab===t.key" :class="{current:state.tab===t.key}" @click="updateTab(t.key)">{{t.label}}</button>
    </view>
    <view :key="state.tab" class="tab-content" role="tabpanel" :aria-label="tabs.find(t=>t.key===state.tab)?.label">
      <ReMapProjectRooms v-if="state.tab==='inventory'" :project-id="project.projectId" :state="state" :visible="visible" :stock-revision="stockRevision" @state="emit('state',$event)"/>
      <ReMobileProjectNearby v-else-if="state.tab==='nearby'" :key="project.projectId" :project="project" :panorama="details?.panoramaUrl" :selected="state.poiId" @points="emit('pois',$event)" @focus="emit('focusPoi',$event)"/>
      <template v-else>
        <view v-if="issue" class="preview-message" role="alert">{{issue}}<button @click="load">重新读取档案</button></view>
        <text v-else-if="loading" class="preview-message" role="status">正在读取楼盘档案…</text>
        <template v-if="details && state.tab==='list'">
          <view v-for="[key,value] in shownFacts" :key="key" class="profile-row"><text>{{key}}</text><text>{{value}}</text></view>
          <button v-if="profileFacts.length>5" class="reveal-fields" @click="detailsExpanded=!detailsExpanded">{{detailsExpanded?'收起补充资料':'显示其余 '+(profileFacts.length-5)+' 项资料'}}</button>
          <view v-for="(c,i) in details.contacts||[]" :key="i" class="profile-row"><text>{{c.role || '项目联系人'}}</text><text selectable>{{[c.name,c.phone].filter(Boolean).join('　')}}</text></view>
          <text v-if="!profileFacts.length && !details.contacts?.length" class="preview-message">暂未补充物业、交付或联系人资料。</text>
          <view v-if="details.dossier?.buildings?.length" class="registered-buildings">
            <text class="field-name">已登记楼栋</text>
            <button v-for="(b,i) in details.dossier.buildings" :key="b.code+i" @click="seeBuilding(b.code)">{{b.code}}<text v-if="b.floors"> · {{b.floors}} 层</text><text v-if="b.elevators && b.homesPerFloor"> · {{b.elevators}}梯{{b.homesPerFloor}}户</text><text aria-hidden="true"> ›</text></button>
          </view>
        </template>
        <template v-if="state.tab==='materials' && !loading && !issue">
          <ReMobileModel v-if="project.hasModel && details?.sandtable" :key="project.projectId" :model="details.sandtable" :buildings="details.dossier?.buildings" compact @building="seeBuilding"/>
          <text v-else class="preview-message">本项目尚未发布 3D 沙盘。</text>
        </template>
      </template>
    </view>
  </view>
</template>
<style scoped>
.inline-project {
  display: flex; flex-direction: column; flex: 0 1 auto; min-height: 0;
  min-width: 0; color: var(--ios-text-primary);
}
.map-project-summary { flex: none; padding: 10px 0; }
.summary-status, .summary-numbers, .preview-tabs, .profile-row { display: flex; align-items: center; gap: 7px; }
.summary-status { flex-wrap: wrap; font-size: 12px; font-weight: 600; color: var(--ios-text-secondary); }
.summary-status.on-sale { color: #23724f; }
.status-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.sale-method { padding-left: 7px; border-left: 1px solid var(--ios-glass-border-subtle); color: var(--ios-text-secondary); font-weight: 450; }
.unmapped { color: #865d17; }
.map-address { display: block; margin: 4px 0; font-size: 13px; color: var(--ios-text-secondary); overflow-wrap: anywhere; }
.summary-numbers { flex-wrap: wrap; font-size: 14px; font-weight: 650; }
.summary-numbers text + text { padding-left: 8px; border-left: 1px solid var(--ios-glass-border-subtle); }
.preview-tabs { flex: none; gap: 2px; padding: 3px; border-radius: var(--ios-radius-md); background: #edf1f7; }
.preview-tabs button {
  flex: 1; min-width: 0; min-height: 38px; padding: 4px 1px; margin: 0;
  border: 0; border-radius: var(--ios-radius-sm); background: transparent;
  color: var(--ios-text-secondary); font-size: 13px; font-weight: 550; line-height: 1.35;
}
.preview-tabs button.current { color: var(--ios-primary-dark); background: var(--ios-glass-bg-elevated); box-shadow: var(--ios-glass-shadow-sm); }
.tab-content { flex: 0 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior-y: contain; padding: 6px 0; }
.profile-row { justify-content: space-between; align-items: baseline; padding: 10px 2px; border-bottom: 1px solid var(--ios-glass-border-subtle); font-size: 14px; line-height: 1.45; }
.profile-row > text:first-child, .field-name { flex: none; color: var(--ios-text-secondary); }
.profile-row > text:last-child { min-width: 0; text-align: right; overflow-wrap: anywhere; }
.preview-message { display: block; padding: 14px 2px; color: var(--ios-text-secondary); font-size: 14px; line-height: 1.5; }
.reveal-fields, .registered-buildings button, .preview-message button {
  display: inline-flex; align-items: center; gap: 4px; min-height: 42px; padding: 4px 10px; margin: 4px 4px 0 0;
  border: 0; border-radius: var(--ios-radius-sm); background: #edf4ff;
  color: var(--ios-primary-dark); font-size: 13px; line-height: 1.4;
}
.registered-buildings { padding: 8px 0; }
.field-name { display: block; font-size: 13px; }
@media (min-width: 760px) and (min-height: 450px) {
  .inline-project, .tab-content { flex: 1; }
}
@media (max-height: 560px) {
  .map-project-summary { padding: 5px 0; }
  .summary-status, .summary-numbers { display: inline-flex; margin-right: 8px; }
  .map-address { display: inline; margin-right: 8px; }
}
</style>
