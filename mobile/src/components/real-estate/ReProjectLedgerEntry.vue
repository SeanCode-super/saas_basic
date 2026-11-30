<script setup lang="ts">
import {computed,ref,watch} from "vue";
import {request} from "../../utils/request";
import {hasReAction} from "../../utils/re-navigation";
import {apiGetReProject,apiCreateOrUpdateReProject} from "../../api/real-estate";
import {roomTypes,type Sandtable,type BuildingProfile} from "../../../../shared/real-estate/project";
import ReMobileModelEditor from "./ReMobileModelEditor.vue";
const props=defineProps<{project:any}>();
const emit=defineEmits<{saved:[string,number?]}>();
const active=ref<"building"|"room"|"model">(),busy=ref(false),problem=ref(""),model=ref<Sandtable|null>(null),source=ref<any>();
const names=computed(()=>((props.project.dossier?.buildings||[]) as BuildingProfile[]).map(b=>b.code));
const products=Object.keys(roomTypes);
const newRoom=()=>({buildingCode:"",unitNo:"1",roomNo:"",floorNo:"",layoutText:"",areaSqm:"",totalPrice:"",productType:"RESIDENTIAL"});
const room=ref(newRoom()),building=ref({code:"",floors:"",elevators:"",homesPerFloor:""});
let revision=0;
watch(()=>props.project.id,()=>{revision++;active.value=undefined;busy.value=false;problem.value="";});
async function open(mode:"building"|"room"|"model"){
  if(!hasReAction("unit") || busy.value)return;
  const generation=++revision;
  active.value=mode;problem.value="";source.value=undefined;model.value=null;
  building.value={code:"",floors:"",elevators:"",homesPerFloor:""};room.value={...newRoom(),buildingCode:names.value.length===1?names.value[0]:""};
  if(mode==="model"){
    busy.value=true;try{const p=await apiGetReProject(props.project.id,true,true);if(generation===revision){source.value=p;model.value=p.sandtable||null;}}
    catch(e:any){if(generation===revision)problem.value=e?.message || "无法读取项目沙盘";}finally{if(generation===revision)busy.value=false;}
  }
}
function number(v:string,positive:boolean,integer=false){if(!v.trim())return undefined;const n=Number(v);if(!Number.isFinite(n) || (positive && n<=0) || (integer && !Number.isInteger(n)))throw new Error("请核对填写的数字");return n;}
async function save(){
  if(busy.value || !hasReAction("unit"))return;
  const action=active.value,id=props.project.id,generation=revision;try{
    let roomId:number|undefined;busy.value=true;problem.value="";
    if(action==="building"){
      const b=building.value;if(!b.code.trim())throw new Error("请填写楼栋编号");
      await request({url:"/api/real-estate/projects/"+id+"/buildings",method:"POST",silent:true,data:{code:b.code.trim(),floors:number(b.floors,true,true),elevators:number(b.elevators,true,true),homesPerFloor:number(b.homesPerFloor,true,true)}});
    }else if(action==="room"){
      const r=room.value;if(!r.buildingCode.trim() || !r.roomNo.trim() || !/^\d+(\.\d{1,2})?$/.test(r.totalPrice) || Number(r.totalPrice)<=0)throw new Error("请填写楼栋、房号和大于零的总价（最多两位小数）");
      const row=await request<{id:number}>({url:"/api/real-estate/projects/"+id+"/units",method:"POST",silent:true,data:{...r,buildingCode:r.buildingCode.trim(),unitNo:r.unitNo.trim()||"1",roomNo:r.roomNo.trim(),totalPrice:Number(r.totalPrice),currency:"CNY",floorNo:number(r.floorNo,false,true),areaSqm:number(r.areaSqm,true)}});
      roomId=row.id;
    }else if(action==="model"){
      const original=source.value;if(!original || !model.value)throw new Error("请先上传楼盘图片并核对楼栋");
      await apiCreateOrUpdateReProject({...original,registration:{expectedVersion:original.version,dossier:original.dossier,model:model.value}});
    }else return;
    if(generation!==revision)return;
    active.value=undefined;emit("saved",action,roomId);uni.showToast({title:action==="room"?"房号已录入":action==="building"?"楼栋已新增":"沙盘已保存",icon:"success"});
  }catch(e:any){if(generation===revision)problem.value=e.message || "保存失败，填写内容已保留";}finally{if(generation===revision)busy.value=false;}
}
</script>
<template><view v-if="hasReAction('unit')" class="ledger-entry"><view class="choices"><button @click="open('building')">新增楼栋</button><button @click="open('room')">录入房号</button><button @click="open('model')">{{project.sandtable?'维护沙盘':'上传沙盘'}}</button></view>
<view v-if="active" class="editor"><text class="section">{{active==='building'?'新增楼栋':active==='room'?'录入单个房号':'项目沙盘'}} · {{project.projectName}}</text>
  <template v-if="active==='building'"><label>楼栋编号<input v-model="building.code" maxlength="60" aria-label="楼栋编号" placeholder="例如 17栋"/></label><label>地上层数（选填）<input v-model="building.floors" type="number" aria-label="地上层数"/></label><label>每单元电梯数（选填）<input v-model="building.elevators" type="number"/></label><label>每层户数（选填）<input v-model="building.homesPerFloor" type="number"/></label></template>
  <template v-else-if="active==='room'"><label>楼栋编号<input v-model="room.buildingCode" maxlength="60" aria-label="房号所属楼栋"/></label><picker v-if="names.length" :range="names" @change="room.buildingCode=names[Number($event.detail.value)]"><view class="picker">从已登记楼栋选择　›</view></picker>
    <label>单元<input v-model="room.unitNo" maxlength="32" aria-label="单元"/></label><label>房号<input v-model="room.roomNo" maxlength="32" aria-label="新房号" placeholder="例如 1602"/></label><label>总价（元）<input v-model="room.totalPrice" type="digit" aria-label="房源总价"/></label>
    <picker :range="products.map(p=>roomTypes[p])" @change="room.productType=products[Number($event.detail.value)]"><view class="picker">物业类型　{{roomTypes[room.productType]}}　›</view></picker><label>所在楼层（选填）<input v-model="room.floorNo" aria-label="所在楼层"/></label><label>面积（㎡，选填）<input v-model="room.areaSqm" type="digit"/></label><label>户型（选填）<input v-model="room.layoutText" maxlength="60"/></label></template>
  <template v-else><text v-if="busy && !source">正在读取项目…</text><ReMobileModelEditor v-if="source" v-model="model" :buildings="source.dossier?.buildings"/></template>
  <text v-if="problem" class="issue" role="alert">{{problem}}</text><view class="choices"><button :disabled="busy" @click="active=undefined">取消</button><button class="primary" :disabled="busy || (active==='model' && !model)" @click="save">{{active==='building'?'保存楼栋':active==='room'?'保存房号':'保存沙盘'}}</button></view>
</view></view></template>
<style scoped>
.choices{display:flex;gap:6px;flex-wrap:wrap}.ledger-entry button,.picker{min-height:44px;line-height:44px;margin:0;padding:0 8px;font-size:14px;color:var(--ios-primary-dark)}.ledger-entry .primary{background:var(--ios-primary);color:white}.editor{padding:10px 0;border-top:1px solid var(--ios-glass-border-subtle);margin:6px 0}.section{font-size:16px;font-weight:650}.editor label,.issue{display:block;margin:6px 0;font-size:14px}.editor input{box-sizing:border-box;border:1px solid var(--ios-glass-border-subtle);height:44px;padding:0 9px;font-size:16px;border-radius:var(--ios-radius-sm)}.issue{color:var(--ios-error,#b42318)}
</style>
