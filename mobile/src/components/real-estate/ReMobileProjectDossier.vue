<script setup lang="ts">
import { ref } from "vue";
import { roomTypes, measurementFields, projectFieldGroups, type ProjectDossier, type OpeningRoom, type BuildingProfile } from "../../../../shared/real-estate/project";
const props=defineProps<{modelValue:ProjectDossier;editable?:boolean;rooms?:OpeningRoom[]}>();
const emit=defineEmits<{(e:"update:modelValue",v:ProjectDossier):void;(e:"update:rooms",v:OpeningRoom[]):void}>();
const open=ref("");
const buildingFields: {key:keyof BuildingProfile;label:string;numeric?:boolean}[]=[
 {key:"code",label:"楼栋编号"},{key:"phase",label:"分期"},{key:"permit",label:"本栋预售证"},{key:"useType",label:"物业类型"},
 {key:"floors",label:"地上层数",numeric:true},{key:"undergroundFloors",label:"地下层数",numeric:true},
 {key:"unitCount",label:"单元数",numeric:true},{key:"elevators",label:"每单元几梯",numeric:true},
 {key:"homesPerFloor",label:"每单元每层几户",numeric:true},{key:"floorHeight",label:"标准层高（米）",numeric:true},{key:"structure",label:"建筑结构"},{key:"notes",label:"梯户差异说明"}
];
function setFact(key:string,value:string){emit("update:modelValue",{...props.modelValue,facts:{...props.modelValue.facts,[key]:value}});}
function setBuilding(i:number,key:string,value:any){emit("update:modelValue",{...props.modelValue,buildings:props.modelValue.buildings.map((b,n)=>n===i?{...b,[key]:value}:b)});}
function setRoom(i:number,key:string,value:any){emit("update:rooms",(props.rooms||[]).map((r,n)=>n===i?{...r,[key]:value}:r));}
const states=["待售","在售","停售","售罄"];
</script>
<template><view class="project-dossier">
  <view v-for="g in projectFieldGroups" :key="g.label"><button :aria-expanded="open===g.label" @click="open=open===g.label?'':g.label">{{g.label}}　{{open===g.label?'−':'+'}}</button>
    <view v-if="open===g.label">
      <template v-for="f in g.fields" :key="f.key"><view v-if="editable || modelValue.facts[f.key]" class="field">
        <text>{{f.label}}{{f.unit?'（'+f.unit+'）':''}}</text>
        <text v-if="!editable">{{modelValue.facts[f.key]}}</text>
        <picker v-else-if="f.type==='select'" :range="f.options" @change="setFact(f.key,f.options![Number($event.detail.value)])"><view>{{modelValue.facts[f.key] || '请选择'}}</view></picker>
        <picker v-else-if="f.type==='date'" mode="date" @change="setFact(f.key,String($event.detail.value))"><view>{{modelValue.facts[f.key] || '选择日期'}}</view></picker>
        <input v-else :value="modelValue.facts[f.key]" :type="['integer','number','percent'].includes(f.type)?'digit':'text'" placeholder="待补充" @input="setFact(f.key,$event.detail.value)" />
      </view></template><text v-if="!editable && !g.fields.some(f=>modelValue.facts[f.key])">待补充</text>
    </view>
  </view>
  <button :aria-expanded="open==='buildings'" @click="open=open==='buildings'?'':'buildings'">楼栋与梯户　{{modelValue.buildings.length}} 栋</button>
  <view v-if="open==='buildings'">
    <view v-for="(b,i) in modelValue.buildings" :key="i" class="building">
      <strong>{{b.code || '新楼栋'}}</strong>
      <view v-for="f in buildingFields" :key="f.key" class="field"><text>{{f.label}}</text>
        <input v-if="editable" :value="b[f.key]" :type="f.numeric?'digit':'text'" @input="setBuilding(i,f.key,f.numeric?($event.detail.value?Number($event.detail.value):undefined):$event.detail.value)"/><text v-else>{{b[f.key] ?? '待核'}}</text>
      </view>
      <picker v-if="editable" :range="states" @change="setBuilding(i,'status',states[Number($event.detail.value)])"><view>销售状态　{{b.status || '选择状态'}}</view></picker><text v-else>{{b.status || '销售状态待核'}}</text>
      <picker v-if="editable" mode="date" @change="setBuilding(i,'deliveryDate',$event.detail.value)"><view>交付日　{{b.deliveryDate || '选择日期'}}</view></picker>
      <button v-if="editable" size="mini" @click="emit('update:modelValue',{...modelValue,buildings:modelValue.buildings.filter((_,n)=>n!==i)})">移除楼栋资料</button>
    </view>
    <button v-if="editable" @click="emit('update:modelValue',{...modelValue,buildings:[...modelValue.buildings,{code:''}]})">添加楼栋</button>
  </view>
  <template v-if="editable && rooms">
    <button :aria-expanded="open==='rooms'" @click="open=open==='rooms'?'':'rooms'">首批在售房号　{{rooms.length}} 套</button>
    <view v-if="open==='rooms'"><view v-for="(r,i) in rooms" :key="i" class="building">
      <label v-for="f in [{key:'buildingCode',label:'楼栋'},{key:'unitNo',label:'单元'},{key:'roomNo',label:'房号'},{key:'floorNo',label:'楼层'},{key:'layoutText',label:'户型'},{key:'batchCode',label:'放盘批次'},{key:'phaseCode',label:'分期'},{key:'orientation',label:'朝向'},{key:'areaSqm',label:'建筑面积（㎡）'},{key:'totalPrice',label:'总价（元）'}]" :key="f.key" class="field"><text>{{f.label}}</text><input :value="r[f.key as keyof OpeningRoom]" @input="setRoom(i,f.key,['totalPrice','floorNo','areaSqm'].includes(f.key)?Number($event.detail.value):$event.detail.value)"/></label>
      <picker :range="Object.values(roomTypes)" @change="setRoom(i,'productType',Object.keys(roomTypes)[Number($event.detail.value)])"><view class="field">用途 {{roomTypes[r.productType || 'RESIDENTIAL']}}　›</view></picker>
      <label v-for="f in measurementFields" :key="f.key" class="field"><text>{{f.label}}</text><input :value="r.measurements?.[f.key]" :type="f.numeric?'digit':'text'" @input="setRoom(i,'measurements',{...r.measurements,[f.key]:f.numeric?($event.detail.value===''?undefined:Number($event.detail.value)):$event.detail.value})"/></label>
      <button size="mini" @click="emit('update:rooms',rooms.filter((_,n)=>n!==i))">移除此房号</button>
    </view><button @click="emit('update:rooms',[...rooms,{buildingCode:modelValue.buildings[0]?.code||'',roomNo:'',unitNo:'1'}])">添加在售房号</button></view>
  </template>
</view></template>
<style scoped>
.project-dossier{display:grid;gap:6px}.project-dossier button{text-align:left;min-height:44px;font-size:15px;color:var(--ios-primary-dark)}.project-dossier button[aria-expanded="true"]{border-left:3px solid var(--ios-primary);color:var(--ios-primary-dark)}.field{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:7px 0}.field input,.field picker{flex:1;max-width:58%;min-height:36px;border-bottom:1px solid var(--ios-text-tertiary)}.building{padding:10px 0;border-bottom:1px solid var(--ios-glass-border-subtle)}
</style>
