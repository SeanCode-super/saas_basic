<template>
  <view class="project-atlas" :class="{'atlas-visible':visible}">
    <ReMobileNav active="projects" title="在售项目"/>
    <view class="atlas-map-card">
      <view class="atlas-search">
        <button class="city-control" aria-label="切换项目城市" @click="openCities">
          <text>{{city || '选择城市'}}</text><AppIcon name="chevron-down" :size="14"/>
        </button>
        <view class="search-field">
          <input v-model="draftKeyword" :maxlength="120" aria-label="搜索在售楼盘" placeholder="楼盘名、区域或地址" confirm-type="search" @confirm="submitSearch"/>
          <button v-if="draftKeyword || keyword" class="atlas-clear" aria-label="清空楼盘搜索" @click="clearSearch"><AppIcon name="close" :size="15"/></button>
        </view>
        <button class="search-submit" @click="submitSearch">搜索</button>
      </view>
      <view class="atlas-canvas">
        <!-- #ifdef H5 || APP-PLUS -->
        <ReLocationMap :center="camera.center" :zoom="camera.zoom" :fit-bounds="camera.bounds" :camera-revision="camera.revision"
          :points="points" :nearby="poiPins" :active-poi="preview.poiId" @poi="markerPoi" :focus-id="selected?.projectId" :city="city" fill
          @select="selectProject($event,true)" @group="openGroup" @viewport="moveViewport"/>
        <!-- #endif -->
        <!-- #ifdef MP -->
        <map class="platform-map" :latitude="nativeView.lat" :longitude="nativeView.lng" :scale="camera.zoom"
          :markers="nativeMarkers" @markertap="selectProject(Number($event.detail.markerId),true)"/>
        <!-- #endif -->
        <button class="city-reset" aria-label="重新显示全市项目" @click="showWholeCity"><AppIcon name="locate" :size="16"/>全市视图</button>
        <text v-if="nationalView" class="viewport-note">该城市暂无楼盘位置，地图显示全国范围。</text>
      </view>
    </view>
    <view class="project-sheet" :class="{closed:!listOpen,viewing:!!selected}">
      <view class="sheet-heading">
        <button v-if="selected" class="back-list" aria-label="返回楼盘列表" @click="showList"><AppIcon name="chevron-left" :size="16"/>列表</button>
        <button class="sheet-toggle" :aria-expanded="listOpen" :aria-label="(listOpen?'收起':'展开')+(selected ? selected.projectName : '楼盘列表')" @click="listOpen=!listOpen">
          <text class="sheet-title">{{selected ? selected.projectName : groupIds.length ? '该位置的楼盘' : '在售楼盘'}}</text>
          <text class="sheet-count" v-if="!selected && status==='ready'">{{listed.length}}</text>
          <view class="sheet-chevron" :class="{expanded:listOpen}"><AppIcon name="chevron-down" :size="14"/></view>
        </button>
        <button v-if="selected" class="open-project-details" @click="openDetail(preview.tab)">进入详情<AppIcon name="chevron-right" :size="14"/></button>
        <template v-else>
          <button class="atlas-link archive-link" @click="openArchive">项目台账</button>
          <button v-if="canCreate" class="create-project" @click="$emit('create',currentState())"><AppIcon name="plus" :size="15"/>新建项目</button>
        </template>
      </view>
      <text v-if="linkIssue" class="atlas-note" role="status">{{linkIssue}}</text>
      <text v-if="inventoryIssue" class="atlas-note" role="status">{{inventoryIssue}}</text>
      <ReMapProjectPanel v-if="selected && listOpen && status==='ready'" :key="selected.projectId" :project="selected" :state="preview" :visible="visible" :stock-revision="stockRevision" @state="patchPreview" @pois="receivePois" @focus-poi="focusPoi"/>
      <view v-else-if="listOpen" class="sheet-scroll">
        <view v-if="status==='loading'" class="sheet-message" role="status">正在读取{{city}}的在售楼盘…</view>
        <view v-else-if="status==='error'" class="sheet-message" role="alert"><text>{{issue}}</text><button class="atlas-link" @click="load(false)">重新加载</button></view>
        <view v-else-if="!listed.length" class="sheet-message" role="status">
          <text>{{keyword?'本市没有符合“'+keyword+'”的在售楼盘。':city+'暂无已登记的在售楼盘。'}}</text>
          <button v-if="keyword" class="atlas-link" @click="clearSearch">查看全市楼盘</button>
        </view>
        <view v-else>
          <button v-if="groupIds.length" class="back-list" @click="showList">‹ 全部搜索结果</button>
          <text v-if="!points.length" class="atlas-note">本市这些楼盘的位置待补，可在下方打开资料。</text>
          <button v-for="row in listed.slice(0,listLimit)" :key="row.projectId" class="project-choice" @click="selectProject(row.projectId,true)">
            <view class="choice-icon"><AppIcon name="building" :size="21"/></view>
            <view class="choice-main"><text class="project-name">{{row.projectName}}</text><text class="project-location">{{locationText(row)}}</text><text v-if="projectMapPriceLabel(row)" class="choice-price">{{projectMapPriceLabel(row)}}</text></view>
            <view class="choice-side"><text>{{projectInventoryLabel(row)}}</text><text v-if="!projectHasMapPoint(row)" class="unmapped">待定位</text><text v-else class="choice-method">{{projectSaleModeLabel(row.saleMode)}}</text></view>
            <AppIcon class="row-chevron" name="chevron-right" :size="16"/>
          </button>
          <button v-if="listed.length>listLimit" class="atlas-link more" @click="listLimit+=30">显示更多楼盘</button>
        </view>
      </view>
    </view>
    <view v-if="choosingCity" class="city-overlay" @click.self="choosingCity=false">
      <view class="city-dialog" role="dialog" aria-modal="true" aria-label="切换项目城市">
        <view class="dialog-heading"><text>{{editingCities ? '管理在售城市' : '切换项目城市'}}</text><button class="atlas-link" @click="choosingCity=false">关闭</button></view>
        <template v-if="editingCities">
          <text class="atlas-note">每行一个城市。已有在售楼盘的城市会自动显示。</text>
          <textarea v-if="cityBaseline" v-model="cityDraft" class="city-editor" :maxlength="-1" :disabled="savingCities" placeholder="每行一个城市" aria-label="地图常用城市"/>
          <text v-else-if="!editorIssue" class="atlas-note">正在读取城市设置…</text>
          <text v-if="editorIssue" class="atlas-note" role="alert">{{editorIssue}}</text>
          <view class="city-edit-actions">
            <button class="atlas-link" :disabled="savingCities" @click="editCities">重新读取</button>
            <button class="create-project" :disabled="!cityBaseline || savingCities" @click="saveCities">保存在售城市</button>
          </view>
        </template>
        <template v-else>
        <input v-if="cities.length>5" v-model="cityKeyword" placeholder="搜索在售城市" aria-label="搜索在售城市"/>
        <text v-if="cityIssue" class="atlas-note">{{cityIssue}}<button class="atlas-link" @click="loadCities">重新读取城市</button></text>
        <scroll-view scroll-y class="city-options">
          <button v-for="row in availableCities" :key="row.city" class="city-option" :aria-current="cityKey(row.city)===cityKey(city)" @click="chooseCity(row.city)">
            <text>{{row.city}}</text><AppIcon v-if="cityKey(row.city)===cityKey(city)" name="check" :size="18"/><text v-else class="city-quantity">{{row.projectCount}} 个在售项目</text>
          </button>
          <text v-if="!availableCities.length && !cityIssue" class="atlas-note">{{!citiesReady?'正在读取城市…':cityKeyword?'没有匹配的城市。':'暂无在售城市。'}}</text>
        </scroll-view>
        <button v-if="hasReAction('governance')" class="atlas-link" @click="editCities">管理在售城市</button>
        </template>
      </view>
    </view>
  </view>
</template>
<script setup lang="ts">
import AppIcon from "../ui/AppIcon.vue";
import ReMobileNav from "./ReMobileNav.vue";
import {computed,onBeforeUnmount,onMounted,ref,watch} from "vue";
import {cityKey,displayProjectCity,parseSalesCityNames,projectHasMapPoint,projectInventoryLabel,projectMapPriceLabel,projectSaleModeLabel,readCityDirectory,type ProjectCity,type ProjectDirectoryItem} from "../../../../shared/real-estate/project-directory";
import {CITY_OVERVIEW_ZOOM,cityOverviewBounds,cityViewportCenter} from "../../../../shared/real-estate/city-viewports";
import { inventoryStamp, type ProjectInventory } from "../../../../shared/real-estate/project";
import type {ProjectPoi} from "../../utils/re-nearby";
import {apiGetReProject,apiDisplayCoordinate,apiReCityProjectPage,apiReProjectCities} from "../../api/real-estate";
import {request} from "../../utils/request";
import {hasReAction} from "../../utils/re-navigation";
import {isOfflineNetworkError} from "../../utils/re-offline-cache";
import {mapPoint,type MapPoint} from "../../utils/re-project-location";
import {freshProjectPreview,type MapProjectPreview,type MapReturnState} from "../../utils/re-city-map";
import ReMapProjectPanel from "./ReMapProjectPanel.vue";
// #ifdef H5 || APP-PLUS
import ReLocationMap from "./ReLocationMap.vue";
// #endif

const props=defineProps<{initial:MapReturnState;visible:boolean}>();
const emit=defineEmits<{(e:"detail",leaf:string,id:number,state:MapReturnState):void;
  (e:"archive"|"create",state:MapReturnState):void}>();
const city=ref(displayProjectCity(props.initial.city)),keyword=ref(props.initial.keyword),draftKeyword=ref(keyword.value);
const rows=ref<ProjectDirectoryItem[]>([]),cities=ref<ProjectCity[]>([]);
const citiesReady=ref(false);
const selectedId=ref(props.initial.focusId),groupIds=ref<number[]>([]),listOpen=ref(props.initial.listOpen),listLimit=ref(30);
const preview=ref<MapProjectPreview>(props.initial.preview || freshProjectPreview()),stockRevision=ref("");
function patchPreview(patch:Partial<MapProjectPreview>){preview.value={...preview.value,...patch};}
const choosingCity=ref(false),cityKeyword=ref(""),cityIssue=ref(""),issue=ref(""),inventoryIssue=ref("");
const editingCities=ref(false), savingCities=ref(false), cityDraft=ref(""), editorIssue=ref("");
const cityBaseline=ref<string[]>();
let editorRequest=0;
const status=ref<"loading"|"ready"|"error">("loading");
const linkedProject=ref<ProjectDirectoryItem>(),linkIssue=ref("");
const selected=computed(()=>rows.value.find(p=>p.projectId===selectedId.value) || (linkedProject.value?.projectId===selectedId.value?linkedProject.value:undefined));
const poiRows=ref<ProjectPoi[]>([]);
const poiPins=computed(()=>preview.value.tab==="nearby" && selected.value?poiRows.value.filter(p=>p.projectId===selectedId.value).flatMap(p=>{
  const pos=mapPoint(p.wgs84Lng,p.wgs84Lat);return pos?[{id:p.id,...pos,label:p.poiName,adverse:p.adverseFlag}]:[];
}):[]);
function receivePois(rows:ProjectPoi[]){poiRows.value=rows.filter(p=>p.projectId===selectedId.value);}
function focusPoi(row:ProjectPoi){if(row.projectId!==selectedId.value)return;const point=mapPoint(row.wgs84Lng,row.wgs84Lat);patchPreview({poiId:row.id});if(point)setCamera(point,16);}
function markerPoi(id:number){const p=poiRows.value.find(p=>p.id===id);if(p){listOpen.value=true;focusPoi(p);}}
async function loadLinkedProject(id:number):Promise<ProjectDirectoryItem>{
  const detail=await apiGetReProject(id,false,true),raw=mapPoint(detail.longitude,detail.latitude);
  const [w,g,b]=raw?await Promise.all(["WGS84","GCJ02","BD09"].map(t=>apiDisplayCoordinate(raw,detail.coordSystem || "GCJ02",t))):[];
  return {...detail,projectId:detail.id,wgs84Lng:w?.lng,wgs84Lat:w?.lat,gcj02Lng:g?.lng,gcj02Lat:g?.lat,bd09Lng:b?.lng,bd09Lat:b?.lat,
    hasModel:!!detail.sandtable,availableUnitCount:detail.inventory?.availableUnits??0,totalUnitCount:detail.inventory?.totalUnits??0,minTotalPrice:detail.inventory?.minPrice,maxTotalPrice:detail.inventory?.maxPrice};
}
const listed=computed(()=>groupIds.value.length?rows.value.filter(p=>groupIds.value.includes(p.projectId)):rows.value);
const canCreate=computed(()=>status.value==="ready" && hasReAction("unit"));
const countryView={lng:104,lat:35};
type Bounds=[MapPoint,MapPoint];
const cityCenter=computed(()=>cityViewportCenter(city.value));
const cityCameras=new Map<string,{center:MapPoint;zoom:number;bounds:Bounds|null}>();
const plotted=computed(()=>selected.value && !rows.value.some(r=>r.projectId===selectedId.value)?[...rows.value,selected.value]:rows.value);
const points=computed(()=>plotted.value.filter(projectHasMapPoint).map(p=>({id:p.projectId,lng:p.wgs84Lng!,lat:p.wgs84Lat!,label:p.projectName,available:p.availableUnitCount,total:p.totalUnitCount,price:projectMapPriceLabel(p)})));
const nativeMarkers=computed(()=>plotted.value.flatMap(p=>{const c=mapPoint(p.gcj02Lng,p.gcj02Lat);
  return c?[{id:p.projectId,longitude:c.lng,latitude:c.lat,title:p.projectName,callout:{content:p.projectName,display:"ALWAYS"}}]:[];}));
const nativeView=computed(()=>{const p=nativeMarkers.value.find(m=>m.id===selectedId.value);
  if(p)return {lng:p.longitude,lat:p.latitude};
  const marker=nativeMarkers.value[0];
  return cityViewportCenter(city.value,"GCJ02") || (marker?{lng:marker.longitude,lat:marker.latitude}:countryView);});
const camera=ref<{center:MapPoint;zoom:number;bounds:Bounds|null;revision:number}>({
  center:props.initial.view || cityCenter.value || countryView,zoom:props.initial.view?.zoom || (cityCenter.value?CITY_OVERVIEW_ZOOM:4),bounds:null,revision:0
});
const nationalView=computed(()=>!cityCenter.value && status.value==="ready" && !points.value.length &&
  camera.value.zoom===4 && camera.value.center.lng===countryView.lng && camera.value.center.lat===countryView.lat);
type Viewport=MapPoint & {zoom:number;west:number;east:number;north:number;south:number};
let viewport:Viewport|undefined,requestId=0,cityRequest=0,inventoryTimer:ReturnType<typeof setTimeout>|undefined,rotation=0,opened=false,lastDirectoryRead=0;
const availableCities=computed(()=>{
  return cities.value.filter(row=>row.city.includes(cityKeyword.value.trim()));
});
function locationText(p:ProjectDirectoryItem){return [p.district,p.address].filter(Boolean).join(" · ") || displayProjectCity(p.city);}
function setCamera(center:MapPoint,zoom:number,bounds:Bounds|null=null){
  viewport=undefined;camera.value={center,zoom,bounds,revision:camera.value.revision+1};
}
function fitProjects(){
  const pts=points.value;
  if(!pts.length){
    const previous=keyword.value?cityCameras.get(cityKey(city.value)):undefined;
    if(previous)setCamera(previous.center,previous.zoom,previous.bounds);
    else setCamera(cityCenter.value || countryView,cityCenter.value?CITY_OVERVIEW_ZOOM:4);
    return;
  }
  const bounds=cityOverviewBounds(cityCenter.value,pts);
  const center=cityCenter.value || (bounds?{lng:(bounds[0].lng+bounds[1].lng)/2,lat:(bounds[0].lat+bounds[1].lat)/2}:pts[0]);
  setCamera(center,CITY_OVERVIEW_ZOOM,bounds);
  if(!keyword.value)cityCameras.set(cityKey(city.value),{...camera.value});
}
function showWholeCity(){showList();if(keyword.value)clearSearch();else fitProjects();}
function moveViewport(view:Viewport){viewport=view;}
function currentState():MapReturnState {
  return {city:city.value,keyword:keyword.value,focusId:selectedId.value,listOpen:listOpen.value,preview:selectedId.value?{...preview.value}:undefined,
    view:viewport?{lng:viewport.lng,lat:viewport.lat,zoom:viewport.zoom}:{...camera.value.center,zoom:camera.value.zoom}};
}
function openDetail(leaf:string){if(selected.value)emit("detail",leaf,selected.value.projectId,currentState());}
function openArchive(){emit("archive",currentState());}
function selectProject(id:number,focus:boolean){
  const p=plotted.value.find(row=>row.projectId===id);if(!p)return;
  if(selectedId.value!==id){preview.value=freshProjectPreview();stockRevision.value="";}
  selectedId.value=id;listOpen.value=true;groupIds.value=[];
  if(focus && projectHasMapPoint(p))setCamera({lng:p.wgs84Lng!,lat:p.wgs84Lat!},Math.max(15,viewport?.zoom || 0));
  else if(focus)fitProjects();
}
function openGroup(ids:number[]){selectedId.value=undefined;groupIds.value=ids;listOpen.value=true;listLimit.value=30;}
function showList(){linkIssue.value="";linkedProject.value=undefined;poiRows.value=[];preview.value=freshProjectPreview();stockRevision.value="";selectedId.value=undefined;groupIds.value=[];listLimit.value=30;}
function resetScope(){showList();listOpen.value=true;rows.value=[];viewport=undefined;void load(false);}
function submitSearch(){keyword.value=draftKeyword.value.trim();resetScope();}
function clearSearch(){draftKeyword.value="";submitSearch();}
function chooseCity(value:string){
  choosingCity.value=false;
  if(cityKey(value)===cityKey(city.value))return;
  city.value=displayProjectCity(value);
  const known=cityCameras.get(cityKey(city.value));
  if(known)setCamera(known.center,known.zoom,known.bounds);
  else setCamera(cityCenter.value || countryView,cityCenter.value?CITY_OVERVIEW_ZOOM:4);
  resetScope();
}
function openCities(){cityKeyword.value="";editingCities.value=false;choosingCity.value=true;void loadCities();}
async function editCities(){
  const ticket=++editorRequest;
  editingCities.value=true;
  editorIssue.value=""; cityBaseline.value=undefined;
  try {
    const names=await request<string[]>({url:"/api/real-estate/map/sales-cities",silent:true});
    if(ticket===editorRequest){ cityDraft.value=names.join("\n"); cityBaseline.value=names; }
  } catch(error:any){if(ticket===editorRequest)editorIssue.value=error?.message || "城市设置读取失败";}
}
async function saveCities(){
  if(!cityBaseline.value || savingCities.value)return;
  savingCities.value=true; editorIssue.value="";
  try {
    await request({url:"/api/real-estate/map/sales-cities",method:"PUT",silent:true,
      data:{previous:cityBaseline.value,cities:parseSalesCityNames(cityDraft.value)}});
    editingCities.value=false;
    await loadCities();
    uni.showToast({title:"已保存在售城市",icon:"success"});
  } catch(error:any){editorIssue.value=error?.message || "城市设置保存失败";}
  finally{savingCities.value=false;}
}
async function loadCities(){
  const generation=++cityRequest;
  try{
    const result=await apiReProjectCities();
    if(generation!==cityRequest)return;
    cities.value=result; citiesReady.value=true; cityIssue.value="";
    if(!selectedId.value && !result.some(row=>cityKey(row.city)===cityKey(city.value))){
      const pickerOpen=choosingCity.value;
      chooseCity(result[0]?.city || "");
      choosingCity.value=pickerOpen;
    }
  } catch{if(generation===cityRequest)cityIssue.value="城市目录暂未读取。";}
}
async function load(keepView:boolean){
  const generation=++requestId,scope=city.value,q=keyword.value;
  clearTimeout(inventoryTimer);issue.value="";inventoryIssue.value="";if(!keepView || status.value!=="ready")status.value="loading";
  if(!scope){rows.value=[];status.value="ready";return;}
  try{
    const result=await readCityDirectory(async before=>{
      if(generation!==requestId || !props.visible)throw new Error("旧查询");
      return apiReCityProjectPage(scope,q,before);
    });
    if(generation!==requestId || !props.visible)return;
    rows.value=result;status.value="ready";lastDirectoryRead=Date.now();
    const id=selectedId.value;
    if(id && !result.some(p=>p.projectId===id)){
      try{
        const record=await loadLinkedProject(id);
        if(generation!==requestId || selectedId.value!==id)return;
        linkedProject.value=record;
        if(cityKey(record.city)!==cityKey(city.value)){city.value=displayProjectCity(record.city);void load(false);return;}
      }catch(e:any){
        if(generation!==requestId)return;
        linkedProject.value=undefined;selectedId.value=undefined;linkIssue.value=e?.statusCode===403 || e?.statusCode===404?"该楼盘已移除或当前岗位无法查看。":"关联楼盘暂未能读取，请重试。";
      }
    }else linkedProject.value=undefined;
    if(!keepView){if(selected.value && projectHasMapPoint(selected.value))selectProject(selected.value.projectId,true);else fitProjects();}
    scheduleInventory();
  }catch(error:any){
    if(generation!==requestId || !props.visible)return;
    if(keepView && status.value==="ready" && (isOfflineNetworkError(error) || error?.statusCode>=500)){
      inventoryIssue.value="楼盘和房态暂未更新，当前为上次读取的数据。";scheduleInventory();return;
    }
    rows.value=[];selectedId.value=undefined;status.value="error";
    issue.value=error?.statusCode===404?"当前房产服务尚未提供城市项目地图，请联系管理员更新。":(error?.message || "楼盘目录读取失败。");
  }
}
function scheduleInventory(){clearTimeout(inventoryTimer);if(props.visible && status.value==="ready")inventoryTimer=setTimeout(syncInventory,rows.value.length?6000:30000);}
async function syncInventory(){
  if(Date.now()-lastDirectoryRead>=30000){void load(true);return;}
  const generation=requestId;
  try{
    const visible=points.value.filter(p=>!viewport || (p.lng>=viewport.west && p.lng<=viewport.east && p.lat>=viewport.south && p.lat<=viewport.north));
    const ids=new Set<number>();if(selectedId.value)ids.add(selectedId.value);
    if(listOpen.value)for(const row of listed.value.slice(0,Math.min(listLimit.value,80)))ids.add(row.projectId);
    for(let i=0;i<visible.length && ids.size<200;i++)ids.add(visible[(rotation+i)%visible.length].id);
    if(visible.length)rotation=(rotation+120)%visible.length;
    if(!ids.size)return;
    const data=await request<ProjectInventory[]>({url:"/api/real-estate/inventory-summaries",params:{projectIds:[...ids].join(",")},silent:true});
    if(generation!==requestId || !props.visible)return;
    const byId=new Map(data.map(r=>[r.projectId,r]));
    const current=selectedId.value && byId.get(selectedId.value);if(current)stockRevision.value=inventoryStamp(current);
    for(const p of rows.value){const count=byId.get(p.projectId);if(count){p.availableUnitCount=count.availableUnits;p.totalUnitCount=count.totalUnits;p.minTotalPrice=count.minPrice;p.maxTotalPrice=count.maxPrice;}}
    inventoryIssue.value="";
  }catch(error:any){
    if(generation!==requestId || !props.visible)return;
    if(error?.statusCode===401 || error?.statusCode===403){rows.value=[];selectedId.value=undefined;status.value="error";issue.value="当前账号已无法查看项目，请重新加载。";}
    else inventoryIssue.value="房态同步中断，当前显示上次读取的套数。";
  }finally{if(generation===requestId)scheduleInventory();}
}
watch(()=>props.visible,show=>{
  if(!show){++requestId;++cityRequest;clearTimeout(inventoryTimer);return;}
  const keep=opened || !!props.initial.view;opened=true;
  void loadCities();void load(keep);
},{immediate:true});
function projectSaved(state:MapReturnState){
  preview.value=freshProjectPreview();stockRevision.value="";city.value=state.city;keyword.value="";draftKeyword.value="";rows.value=[];selectedId.value=state.focusId;groupIds.value=[];
  listOpen.value=true;opened=false;viewport=undefined;
}
function networkChanged(event:{isConnected:boolean}){if(event.isConnected && props.visible){void loadCities();void load(true);}}
onMounted(()=>{uni.$on("re-city-project-saved",projectSaved);uni.onNetworkStatusChange(networkChanged);});
onBeforeUnmount(()=>{++requestId;++cityRequest;clearTimeout(inventoryTimer);uni.$off("re-city-project-saved",projectSaved);uni.offNetworkStatusChange(networkChanged);});
</script>
<style scoped>
.city-editor { box-sizing:border-box;width:100%;height:128px;margin:12px 0;padding:10px;border:1px solid var(--ios-glass-border);border-radius:var(--ios-radius-sm);background:var(--ios-bg-secondary,#f5f7fa);font-size:15px; }
.city-edit-actions { display:flex;align-items:center;justify-content:flex-end;gap:12px; }
.project-atlas {
  --atlas-gap: 12px;
  height: 100vh;
  height: 100dvh;
  position: relative;
  min-height: 320px;
  display: flex;
  flex-direction: column;
  gap: var(--atlas-gap);
  padding: calc(8px + max(env(safe-area-inset-top), var(--status-bar-height, 0px))) 14px calc(12px + env(safe-area-inset-bottom));
  color: var(--ios-text-primary);
}
.project-atlas .estate-navbar { flex: none; margin: 0; }
.atlas-map-card, .project-sheet {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--ios-glass-border);
  border-radius: var(--ios-radius-lg);
  background: var(--ios-glass-bg);
  box-shadow: var(--ios-glass-shadow);
}
.atlas-map-card { flex: 1 1 auto; min-height: 120px; }
.atlas-canvas { position: relative; isolation: isolate; flex: 1; min-height: 0; background: #e7eef3; }
.platform-map { width: 100%; height: 100%; }
.atlas-search { display: flex; align-items: center; gap: 6px; padding: 8px; }
.atlas-map-card button, .project-sheet button, .city-dialog button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex: none;
  margin: 0;
  padding: 0 10px;
  min-height: 42px;
  border: 0;
  border-radius: var(--ios-radius-sm);
  background: transparent;
  color: var(--ios-text-primary);
  font: inherit;
  font-size: 14px;
  line-height: 1.35;
}
.atlas-search .city-control {
  max-width: 34%;
  padding: 0 9px;
  background: #edf4ff;
  color: var(--ios-primary-dark);
  font-weight: 600;
}
.city-control text, .sheet-title, .project-location {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.search-field { display: flex; align-items: center; flex: 1; min-width: 0; }
.search-field input, .city-dialog input { flex: 1; min-width: 0; height: 42px; font-size: 14px; }
.atlas-search .atlas-clear { min-width: 32px; padding: 0; color: var(--ios-text-secondary); }
.atlas-search .search-submit, .sheet-heading .create-project, .city-edit-actions .create-project {
  background: var(--ios-primary);
  color: #fff;
  font-weight: 600;
  padding-inline: 13px;
}
.atlas-canvas .city-reset {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 1;
  gap: 6px;
  min-height: 40px;
  border-radius: var(--ios-radius-full);
  background: var(--ios-glass-bg-elevated);
  box-shadow: 0 2px 10px #17253d22;
  font-size: 13px;
  font-weight: 600;
}
.viewport-note {
  position: absolute; z-index: 1; left: 10px; right: 10px; bottom: 32px;
  width: fit-content; padding: 5px 9px; border-radius: var(--ios-radius-sm);
  background: var(--ios-glass-bg-elevated); color: var(--ios-text-secondary); font-size: 12px;
}
.project-sheet { flex: 0 1 auto; min-height: 0; max-height: 48%; padding: 4px 12px; }
.project-sheet.viewing { max-height: 56%; }
.sheet-heading, .dialog-heading { display: flex; align-items: center; gap: 6px; min-width: 0; flex: none; }
.sheet-heading { min-height: 54px; }
.sheet-heading .sheet-toggle {
  flex: 1; min-width: 0; justify-content: flex-start;
  gap: 5px; padding: 0; font-size: 17px; font-weight: 650;
}
.sheet-count { font-size: 12px; font-weight: 550; padding: 1px 6px; background: #eff3f9; color: var(--ios-text-secondary); border-radius: var(--ios-radius-full); }
.sheet-chevron, .row-chevron { flex: none; display: flex; color: var(--ios-text-secondary); }
.sheet-chevron.expanded { transform: rotate(180deg); }
.sheet-heading .archive-link, .project-sheet .back-list, .sheet-heading .open-project-details, .project-sheet .atlas-link { color: var(--ios-primary-dark); font-weight: 550; }
.sheet-heading .back-list { padding: 0 4px 0 0; }
.sheet-heading .open-project-details { background: #edf4ff; }
.sheet-scroll { min-height: 0; overflow-y: auto; overscroll-behavior-y: contain; }
.sheet-scroll { border-top: 1px solid var(--ios-glass-border-subtle); }
.project-sheet.viewing:not(.closed) .sheet-heading { border-bottom: 1px solid var(--ios-glass-border-subtle); }
.project-sheet .project-choice {
  width: 100%; gap: 10px; min-height: 72px; padding: 10px 0;
  text-align: left; border-radius: 0;
}
.project-choice + .project-choice { border-top: 1px solid var(--ios-glass-border-subtle); }
.choice-icon {
  display: grid; place-items: center; flex: none; width: 39px; height: 42px;
  border-radius: var(--ios-radius-sm); color: var(--ios-primary-dark); background: #edf4ff;
}
.choice-main { flex: 1; min-width: 0; }
.project-name, .project-location, .choice-price, .choice-method, .unmapped { display: block; }
.project-name { font-size: 16px; font-weight: 650; overflow-wrap: anywhere; }
.project-location, .choice-price, .choice-method, .unmapped, .city-quantity { margin-top: 3px; font-size: 12px; color: var(--ios-text-secondary); }
.choice-side { min-width: 0; max-width: 35%; overflow-wrap: anywhere; text-align: right; font-size: 13px; }
.sheet-message, .atlas-note { display: block; margin: 0; padding: 12px 2px; font-size: 14px; line-height: 1.5; color: var(--ios-text-secondary); }
.atlas-note { padding: 5px 2px; font-size: 13px; }
.project-sheet .more { width: 100%; }
.city-overlay { position: absolute; inset: 0; z-index: 10; display: grid; align-items: end; background: #101c354d; }
.city-dialog {
  display: flex; flex-direction: column; gap: 6px; max-height: 75%;
  padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
  border-radius: var(--ios-radius-lg) var(--ios-radius-lg) 0 0;
  background: var(--ios-glass-bg-elevated); box-shadow: var(--ios-glass-shadow);
}
.dialog-heading { justify-content: space-between; font-size: 18px; font-weight: 650; }
.dialog-heading .atlas-link { color: var(--ios-primary-dark); }
.city-dialog input { flex: none; padding: 0 10px; background: #f1f5f9; border-radius: var(--ios-radius-sm); }
.city-options { min-height: 0; max-height: 48vh; overflow-y: auto; }
.city-dialog .city-option { width: 100%; min-height: 46px; justify-content: space-between; }
.city-option[aria-current="true"] { color: var(--ios-primary-dark); background: #edf4ff; font-weight: 600; }
.project-atlas button:focus-visible, .search-field:focus-within, .city-dialog input:focus-within {
  outline: 2px solid var(--ios-primary); outline-offset: -2px; border-radius: var(--ios-radius-sm);
}
@media (max-width: 359px) {
  .project-atlas { padding-inline: 10px; --atlas-gap: 8px; }
  .sheet-heading { gap: 4px; }
  .sheet-heading .archive-link, .sheet-heading .create-project { padding-inline: 7px; font-size: 13px; }
  .project-sheet .project-choice { gap: 7px; }
}
@media (max-height: 540px) {
  .project-atlas { --atlas-gap: 6px; padding-block: 4px; }
  .sheet-heading { min-height: 44px; }
}
@media (min-width: 760px) and (min-height: 450px) {
  .project-atlas {
    display: grid; grid-template-columns: minmax(0,1fr) clamp(320px,34%,440px);
    grid-template-rows: auto minmax(0,1fr);
  }
  .project-atlas .estate-navbar { grid-column: 1 / -1; }
  .project-sheet, .project-sheet.viewing { max-height: none; }
  .city-overlay { justify-items: center; align-items: center; }
  .city-dialog { width: min(400px,90%); border-radius: var(--ios-radius-lg); }
}
</style>
