<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from "vue";
import { request, uploadFile } from "../../utils/request";
import { addModelNode, dossierFloorCounts, type BuildingProfile, type Sandtable, type ModelNode } from "../../../../shared/real-estate/project";
import ReMobileModel from "./ReMobileModel.vue";
const props=defineProps<{modelValue:Sandtable|null;buildings?:BuildingProfile[]}>();
const emit=defineEmits<{(e:"update:modelValue",v:Sandtable):void}>();
const instance=getCurrentInstance(), busy=ref(false),photo=ref(""),selected=ref(""),issue=ref(""),referenceMode=ref(false);
const current=computed(()=>props.modelValue?.nodes.find(n=>n.key===selected.value));
const registeredFloors=computed(()=>current.value?.verified && current.value.buildingCode ? dossierFloorCounts(props.buildings).get(current.value.buildingCode.trim()) : undefined);
let requestNo=0;
watch(()=>props.modelValue?.assetId,async(id)=>{const seq=++requestNo;photo.value="";if(!id)return;
  try{const value=await request<string>({url:"/api/real-estate/project-images/"+id+"/reference"});if(seq===requestNo)photo.value=value;}
  catch(e:any){if(seq===requestNo)issue.value=e.message;}
},{immediate:true});
function choose(){uni.chooseImage({count:1,sizeType:["original"],success:async(result)=>{
  busy.value=true;issue.value="";try{const draft=await uploadFile<Sandtable>({url:"/api/real-estate/project-images",filePath:result.tempFilePaths[0],name:"file"});
  emit("update:modelValue",draft);referenceMode.value=!draft.nodes.length;selected.value="";}
  catch(e:any){issue.value=e.message || "图片上传失败";}finally{busy.value=false;}
}});}
function nodes(value:ModelNode[]){if(props.modelValue)emit("update:modelValue",{...props.modelValue,nodes:value});}
function change(patch:Partial<ModelNode>){if(props.modelValue)nodes(props.modelValue.nodes.map(n=>n.key===selected.value?{...n,...patch}:n));}
function mark(event:any){
  const model=props.modelValue;if(!model || !instance?.proxy)return;
  uni.createSelectorQuery().in(instance.proxy).select(".plan-reference").boundingClientRect((rect:any)=>{
    if(!rect || !rect.width)return;
    const point=event.changedTouches?.[0] || event.detail;
    const x=(Number(point.clientX ?? point.x)-rect.left)/rect.width,z=(Number(point.clientY ?? point.y)-rect.top)/rect.height;
    if(!(x>=0 && x<=1 && z>=0 && z<=1))return;
    const n=addModelNode(model.nodes,x,z);nodes([...model.nodes,n]);selected.value=n.key;
  }).exec();
}
</script>
<template><view class="model-editor">
  <button :loading="busy" :disabled="busy" @click="choose">{{modelValue?'更换楼盘参考图':'上传图片创建三维沙盘'}}</button><text v-if="issue">{{issue}}</text>
  <template v-if="modelValue"><button size="mini" @click="referenceMode=!referenceMode">{{referenceMode?'查看三维沙盘':'对照原图、补标楼栋'}}</button>
    <view v-if="referenceMode && photo" class="plan-reference" @tap="mark"><image :src="photo" mode="widthFix" style="width:100%;display:block"/><button v-for="n in modelValue.nodes" :key="n.key" class="plan-dot" :class="{selected:selected===n.key}" :aria-pressed="selected===n.key" :style="{left:n.x*100+'%',top:n.z*100+'%'}" @tap.stop="selected=n.key">{{n.buildingCode || '待核'}}</button></view>
    <ReMobileModel v-else-if="!referenceMode" :model="modelValue" :buildings="buildings" @select="selected=$event"/>
    <text>已标 {{modelValue.nodes.length}} 处。照片中不可见的立面和未经测量的尺寸为示意。</text>
    <template v-if="current">
      <label>楼栋编号<input :value="current.buildingCode" @input="change({buildingCode:$event.detail.value,verified:false})"/></label>
      <text v-if="registeredFloors">地上 {{registeredFloors}} 层，随楼栋档案更新</text>
      <label v-else>地上层数<input type="number" :value="current.floors" @input="change({floors:$event.detail.value?Number($event.detail.value):undefined})"/></label>
      <label v-for="key in (['x','z','width','depth','angle'] as const)" :key="key">{{{x:'水平位置（%）',z:'纵向位置（%）',width:'楼宽（%）',depth:'进深（%）',angle:'方向（度）'}[key]}}<input type="digit" :value="key==='angle'?current[key]:Number((100*current[key]).toFixed(1))" @blur="change({[key]:Number($event.detail.value)/(key==='angle'?1:100)})"/></label>
      <button size="mini" :disabled="!current.buildingCode" @click="change({verified:!current.verified})">{{current.verified?'已核对楼号和位置':'确认楼号和位置'}}</button><button size="mini" @click="nodes(modelValue.nodes.filter(n=>n.key!==selected));selected=''">移除标记</button>
    </template>
  </template>
</view></template>
<style scoped>
.model-editor{display:grid;gap:8px;color:var(--ios-text-primary)}
.model-editor label{display:flex;justify-content:space-between;align-items:center}
.model-editor input{max-width:56%;min-height:40px;border-bottom:1px solid var(--ios-text-tertiary)}
.model-editor button{color:var(--ios-primary-dark)}
.plan-reference{position:relative}
.model-editor .plan-dot{position:absolute;transform:translate(-50%,-50%);margin:0;padding:3px 6px;min-height:28px;line-height:1.35;font-size:12px;border:1px solid var(--ios-primary);background:var(--ios-glass-bg-elevated);color:var(--ios-text-primary);border-radius:var(--ios-radius-sm)}
.model-editor .plan-dot.selected{background:var(--ios-primary);color:white}
.model-editor .plan-dot:active{transform:translate(-50%,-50%) !important}
</style>
