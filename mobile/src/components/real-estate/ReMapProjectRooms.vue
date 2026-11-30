<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { roomAreaLabel, roomAvailabilityLabel, roomNumberLabel, roomPriceLabel, type ProjectInventoryPage, type ProjectInventoryRoom } from "../../../../shared/real-estate/project-inventory";
import { roomTypes } from "../../../../shared/real-estate/project";
import { apiMapInventory } from "../../api/real-estate";
import type { MapProjectPreview } from "../../utils/re-city-map";

const props = defineProps<{projectId:number; state:MapProjectPreview; stockRevision:string; visible:boolean}>();
const emit = defineEmits<{(e:"state",patch:Partial<MapProjectPreview>):void}>();
const summary = ref<ProjectInventoryPage>();
const rooms = ref<ProjectInventoryRoom[]>([]);
const pinned = ref<ProjectInventoryRoom>();
const draft = ref(props.state.roomKeyword);
const loading = ref(false), loadingMore = ref(false), issue = ref("");
let generation = 0;
const options = computed(() => [{buildingCode:"",availableUnits:summary.value?.availableUnits||0},...(summary.value?.buildings||[])]);
const labels = computed(() => options.value.map(row => (row.buildingCode || "全部楼栋")+" · "+row.availableUnits+"套可售"));
const buildingIndex = computed(() => Math.max(0,options.value.findIndex(row => row.buildingCode===props.state.building)));
const displayed = computed(() => {
  const extra=pinned.value;
  return extra && extra.id===props.state.roomId && !rooms.value.some(row=>row.id===extra.id) ? [extra,...rooms.value] : rooms.value;
});
const checkedRoom = computed(() => displayed.value.find(row => row.id===props.state.roomId));
function chooseBuilding(event:{detail:{value:number|string}}) {
  const row=options.value[Number(event.detail.value)];
  if(row)emit("state",{building:row.buildingCode,roomId:undefined});
}
function search() {emit("state",{roomKeyword:draft.value.trim(),roomId:undefined});}
function clearRoomSearch() {draft.value="";search();}
function roomDescription(room:ProjectInventoryRoom) {
  return [roomTypes[room.productType || ""] || room.productType,room.layoutText,room.orientation,room.areaSqm!=null?roomAreaLabel(room):null].filter(Boolean).join(" · ");
}
function selectedFacts(room:ProjectInventoryRoom) {
  return [
    ["楼栋",room.buildingCode],["单元",room.unitNo],["楼层",room.floorNo==null?"":room.floorNo+" 层"],
    ["房号",room.roomNo],["分期 / 批次",[room.phaseCode,room.batchCode].filter(Boolean).join(" / ")],
    ["房态核验",room.lastVerifiedAt?.replace("T"," ").slice(0,16)]
  ].filter(([,value])=>value!=null && value!=="");
}
async function load(mode:"first"|"more"|"refresh"="first") {
  if(!props.visible || (mode==="more" && (loading.value || loadingMore.value || !summary.value?.hasMore)))return;
  const id=props.projectId, sequence=++generation;
  const keepCount=mode==="refresh"?Math.max(rooms.value.length,20):20;
  let cursor=mode==="more"?summary.value?.nextBeforeId || undefined:undefined;
  if(mode==="first"){rooms.value=[];pinned.value=undefined;summary.value=undefined;}
  if(mode==="more")loadingMore.value=true;
  else loading.value=mode==="first" || !rooms.value.length;
  issue.value="";
  try {
    const results=new Map<number,ProjectInventoryRoom>(mode==="more" ? rooms.value.map(room=>[room.id,room]) : []);
    let page:ProjectInventoryPage;
    do {
      const before=cursor;
      page=await apiMapInventory(id,{buildingCode:props.state.building||undefined,keyword:props.state.roomKeyword||undefined,saleableOnly:props.state.saleableOnly,beforeId:before,size:20});
      if(sequence!==generation || !props.visible)return;
      if(page.projectId!==id)throw new Error("房源所属楼盘发生变化，请重试。");
      for(const room of page.items)results.set(room.id,room);
      cursor=page.nextBeforeId || undefined;
      if(page.hasMore && (!cursor || (before!=null && cursor>=before)))throw new Error("房源页未能继续，请重新读取。");
    }while(mode==="refresh" && page.hasMore && results.size<keepCount);
    const target=props.state.roomId;
    if(target && !results.has(target) && Number.isSafeInteger(target+1)){
      // The cursor is descending by id. Check the exact room under the active server filters.
      const lookup=await apiMapInventory(id,{buildingCode:props.state.building||undefined,keyword:props.state.roomKeyword||undefined,
        saleableOnly:props.state.saleableOnly,beforeId:target+1,size:1});
      if(sequence!==generation || !props.visible)return;
      pinned.value=lookup.projectId===id?lookup.items.find(room=>room.id===target):undefined;
      if(!pinned.value && props.state.roomId===target)emit("state",{roomId:undefined});
    }else pinned.value=undefined;
    summary.value=page;rooms.value=[...results.values()];
  }catch(error:any){
    if(sequence!==generation || !props.visible)return;
    if(error?.statusCode===401 || error?.statusCode===403){rooms.value=[];pinned.value=undefined;summary.value=undefined;}
    issue.value=rooms.value.length?"房态更新中断，当前为上次读取的房源。":(error?.statusCode===404?"当前服务尚未提供项目房源页，请联系管理员更新。":"房源暂未读取，请重试。");
  }finally{if(sequence===generation){loading.value=false;loadingMore.value=false;}}
}
watch([()=>props.projectId,()=>props.state.building,()=>props.state.roomKeyword,()=>props.state.saleableOnly,()=>props.visible],()=>{
  generation++;draft.value=props.state.roomKeyword;
  if(props.visible)void load();
},{immediate:true});
watch(()=>props.stockRevision,(value,old)=>{if(value && value!==old && !loading.value && props.visible)void load("refresh");});
onBeforeUnmount(()=>{generation++;});
</script>
<template>
  <view class="map-room-panel">
    <view class="room-filters">
      <picker mode="selector" :range="labels" :value="buildingIndex" @change="chooseBuilding"><view class="building-filter">{{state.building || '全部楼栋'}} <text>⌄</text></view></picker>
      <button class="stock-filter" :class="{active:state.saleableOnly}" :aria-pressed="state.saleableOnly" @click="emit('state',{saleableOnly:!state.saleableOnly,roomId:undefined})">{{state.saleableOnly?'✓ 仅看可售':'全部房态'}}</button>
    </view>
    <view class="room-keyword"><input v-model="draft" aria-label="按房号或户型查找" placeholder="输入房号、户型或单元" confirm-type="search" @confirm="search"/><button v-if="draft || state.roomKeyword" @click="clearRoomSearch">清空</button><button @click="search">查找</button></view>
    <view v-if="issue" class="room-message" role="alert">{{issue}}<button @click="load('refresh')">重新读取</button></view>
    <text v-if="loading" class="room-message" role="status">正在读取房源…</text>
    <template v-else-if="summary">
      <text v-if="!rooms.length" class="room-message" role="status">{{summary.totalUnits===0?'本项目尚未登记房号。':state.building || state.roomKeyword?'当前条件下没有匹配房号。':state.saleableOnly?'本项目当前没有已核实可售的房号。':'暂无房号。'}}</text>
      <view v-for="room in displayed" :key="room.id" class="map-room-row" :class="{selected:room.id===state.roomId}">
        <button class="room-choice" :aria-expanded="room.id===state.roomId" @click="emit('state',{roomId:room.id===state.roomId?undefined:room.id})">
          <view class="room-caption"><text class="room-number">{{roomNumberLabel(room)}}</text><text class="room-state" :class="{saleable:room.availability==='SALEABLE',conflict:room.availability==='CONFLICT',stale:room.availability==='STALE'}">{{roomAvailabilityLabel(room)}}</text></view>
          <view class="room-caption secondary"><text>{{roomDescription(room)}}</text><text class="room-price">{{roomPriceLabel(room)}}</text></view>
        </button>
        <view v-if="checkedRoom?.id===room.id" class="room-facts"><view v-for="pair in selectedFacts(room)" :key="pair[0]" class="room-fact"><text>{{pair[0]}}</text><text>{{pair[1]}}</text></view></view>
      </view>
      <button v-if="summary.hasMore" class="more-rooms" :disabled="loadingMore" @click="load('more')">{{loadingMore?'读取中…':'更多房号'}}</button>
    </template>
  </view>
</template>
<style scoped>
.map-room-panel{padding:2px 0 10px;color:var(--ios-text-primary)}.room-filters,.room-keyword,.room-caption,.room-fact{display:flex;align-items:center;gap:8px}.room-filters{justify-content:space-between;flex-wrap:wrap}.room-filters picker{flex:1;min-width:90px}.building-filter,.stock-filter,.room-keyword button,.more-rooms,.room-message button{box-sizing:border-box;min-height:44px;display:flex;align-items:center;justify-content:center;border:1px solid var(--ios-glass-border-subtle);border-radius:var(--ios-radius-sm);background:var(--ios-glass-bg-elevated);color:var(--ios-text-secondary);font-size:14px;line-height:1.35;margin:0;padding:5px 10px}.building-filter{justify-content:space-between}.stock-filter.active{color:var(--ios-primary-dark);background:#edf4ff;border-color:#ccdefa}.map-room-panel button::after{border:0}.room-keyword{margin:8px 0;border:1px solid var(--ios-glass-border-subtle);border-radius:var(--ios-radius-sm);background:#f8fafc;gap:0}.room-keyword input{flex:1;min-width:0;height:44px;padding:0 8px;font-size:14px}.room-keyword button{border:0;background:transparent}.map-room-row{border-bottom:1px solid var(--ios-glass-border-subtle)}.map-room-row.selected{border-radius:var(--ios-radius-sm);background:#edf4ff}.room-choice{width:100%;text-align:left;border:0;border-radius:0;background:transparent;margin:0;padding:10px 6px;min-height:46px;line-height:1.45}.room-caption{justify-content:space-between}.room-number{font-size:16px;font-weight:650}.room-state{font-size:12px;color:var(--ios-text-secondary)}.room-state.saleable{color:#166534}.secondary{color:var(--ios-text-secondary);font-size:12px;margin-top:4px}.room-price{flex:none;color:var(--ios-text-primary);font-size:13px;font-weight:600}.room-facts{padding:4px 8px 8px}.room-fact{font-size:13px;justify-content:space-between;margin-top:5px}.room-fact text:first-child{color:var(--ios-text-secondary)}.room-message{display:block;padding:12px 1px;line-height:1.5;font-size:14px}.room-message button,.more-rooms{margin-top:7px}.more-rooms{width:100%}
.room-state.conflict{color:#b91c1c}.room-state.stale{color:#92400e}
.room-keyword:focus-within{border-color:var(--ios-primary)}
.room-keyword button,.more-rooms,.room-message button{color:var(--ios-primary-dark)}
</style>
