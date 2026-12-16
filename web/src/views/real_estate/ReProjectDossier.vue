<script setup lang="ts">
import { ref } from "vue";
import ReRoomFields from "./ReRoomFields.vue";
import { projectFieldGroups, type BuildingProfile, type OpeningRoom, type ProjectDossier } from "../../../../shared/real-estate/project";
const props=defineProps<{modelValue:ProjectDossier; mode:"facts"|"buildings"; editable?:boolean; creating?:boolean; rooms?:OpeningRoom[]; singleBuilding?:boolean}>();
const emit=defineEmits<{(e:"update:modelValue",v:ProjectDossier):void; (e:"update:rooms",v:OpeningRoom[]):void}>();
const selected=ref(0);
const numberFields: {key:keyof BuildingProfile; label:string; min:number; max:number; step:number}[]=[
  {key:"floors",label:"地上层数",min:1,max:200,step:1},{key:"undergroundFloors",label:"地下层数",min:0,max:30,step:1},
  {key:"unitCount",label:"单元数",min:1,max:100,step:1},{key:"elevators",label:"每单元电梯数",min:0,max:90,step:1},
  {key:"homesPerFloor",label:"每单元标准层户数",min:1,max:200,step:1},{key:"floorHeight",label:"标准层高（米）",min:0.1,max:30,step:0.1}
];
function factVal(key:string):string{const facts=props.modelValue?.facts;if(!facts||!Object.prototype.hasOwnProperty.call(facts,key))return "";const v=facts[key];return v===undefined||v===null||typeof v==="function"?"":String(v);}
function fact(key:string,value:string){emit("update:modelValue",{...props.modelValue,facts:{...props.modelValue.facts,[key]:value}});}
function row(patch:Partial<BuildingProfile>){emit("update:modelValue",{...props.modelValue,buildings:props.modelValue.buildings.map((b,i)=>i===selected.value?{...b,...patch}:b)});}
function add(){selected.value=props.modelValue.buildings.length;emit("update:modelValue",{...props.modelValue,buildings:[...props.modelValue.buildings,{code:""}]});}
function remove(){const i=selected.value;selected.value=Math.max(0,i-1);emit("update:modelValue",{...props.modelValue,buildings:props.modelValue.buildings.filter((_,index)=>i!==index)});}
function updateRoom(i:number,patch:Partial<OpeningRoom>){emit("update:rooms",(props.rooms || []).map((r,index)=>index===i?{...r,...patch}:r));}
const groupOpen=ref(["物业、水电与日常费用"]);
</script>
<template>
  <div v-if="mode==='facts'" class="dossier-body">
    <el-collapse v-model="groupOpen">
      <el-collapse-item v-for="group in projectFieldGroups" :key="group.label" :name="group.label" :title="group.label">
        <div class="dossier-grid">
          <template v-for="f in group.fields" :key="f.key">
            <label v-if="editable || factVal(f.key)"><span>{{ f.label }}{{ f.unit ? '（'+f.unit+'）' : '' }}</span>
              <template v-if="editable">
                <el-select v-if="f.type==='select'" :model-value="factVal(f.key)" clearable placeholder="待补充" @update:model-value="fact(f.key,$event)"><el-option v-for="v in f.options" :key="v" :value="v" :label="v"/></el-select>
                <el-date-picker v-else-if="f.type==='date'" :model-value="factVal(f.key)" type="date" value-format="YYYY-MM-DD" @update:model-value="fact(f.key,$event || '')"/>
                <el-input v-else :model-value="factVal(f.key)" :type="['integer','number','percent'].includes(f.type)?'number':'text'" :min="0" :maxlength="1000" @update:model-value="fact(f.key,$event)"/>
              </template>
              <strong v-else>{{ factVal(f.key) }}</strong>
            </label>
          </template>
        </div>
        <span v-if="!editable && !group.fields.some(f=>factVal(f.key))">该组资料待补充</span>
      </el-collapse-item>
    </el-collapse>
  </div>
  <div v-else class="dossier-body">
    <div v-if="!singleBuilding" class="dossier-actions">
      <el-select v-if="modelValue.buildings.length" v-model="selected" aria-label="选择要查看的楼栋" style="width:170px"><el-option v-for="(b,i) in modelValue.buildings" :key="i" :value="i" :label="b.code || '新增楼栋'"/></el-select>
      <el-button v-if="editable" @click="add">添加楼栋</el-button>
      <el-button v-if="editable && modelValue.buildings.length" text @click="remove">移除当前楼栋资料</el-button>
    </div>
    <template v-if="modelValue.buildings[selected]">
      <div v-if="editable" class="dossier-grid">
        <label>楼栋编号<el-input :model-value="modelValue.buildings[selected].code" placeholder="与房表一致，如 3栋" @update:model-value="row({code:$event})"/></label>
        <label>所属分期<el-input :model-value="modelValue.buildings[selected].phase" @update:model-value="row({phase:$event})"/></label>
        <label>楼栋销售状态<el-select :model-value="modelValue.buildings[selected].status" @update:model-value="row({status:$event})"><el-option v-for="s in ['待售','在售','停售','售罄']" :key="s" :value="s" :label="s"/></el-select></label>
        <label>物业类型<el-input :model-value="modelValue.buildings[selected].useType" @update:model-value="row({useType:$event})"/></label>
        <label v-for="n in numberFields" :key="n.key">{{ n.label }}<el-input-number :model-value="Number(modelValue.buildings[selected][n.key] ?? NaN)" :min="n.min" :max="n.max" :step="n.step" @update:model-value="row({[n.key]:$event})"/></label>
        <label>建筑结构<el-input :model-value="modelValue.buildings[selected].structure" @update:model-value="row({structure:$event})"/></label>
        <label>本栋预售许可证<el-input :model-value="modelValue.buildings[selected].permit" @update:model-value="row({permit:$event})"/></label>
        <label>本栋交付日期<el-date-picker :model-value="modelValue.buildings[selected].deliveryDate" value-format="YYYY-MM-DD" @update:model-value="row({deliveryDate:$event})"/></label>
        <label>梯户或楼层差异说明<el-input :model-value="modelValue.buildings[selected].notes" @update:model-value="row({notes:$event})"/></label>
      </div>
      <div v-else class="dossier-grid">
        <p>销售状态 <strong>{{ modelValue.buildings[selected].status || '待核' }}</strong></p>
        <p>标准层梯户 <strong>{{ modelValue.buildings[selected].elevators ?? '待核' }} 梯 {{ modelValue.buildings[selected].homesPerFloor ?? '待核' }} 户</strong></p>
        <p v-for="n in numberFields" :key="n.key">{{ n.label }} <strong>{{ modelValue.buildings[selected][n.key] ?? '待核' }}</strong></p>
        <p>分期／用途 {{ [modelValue.buildings[selected].phase, modelValue.buildings[selected].useType].filter(Boolean).join(' · ') || '待核' }}</p>
        <p>交付日 {{ modelValue.buildings[selected].deliveryDate || '待核' }}</p><p>许可证 {{ modelValue.buildings[selected].permit || '待核' }}</p>
        <p v-if="modelValue.buildings[selected].notes">{{ modelValue.buildings[selected].notes }}</p>
      </div>
    </template>
    <p v-else>尚未登记楼栋档案。已有房号可在销控表查询。</p>
    <template v-if="editable && creating">
      <h4>首批在售房号</h4>
      <p>填写已确认可售的房号和总价，保存项目后直接进入销控表。</p>
      <div v-for="(r,i) in rooms" :key="i" class="opening-row">
        <ReRoomFields :model-value="r" :buildings="modelValue.buildings.map(b=>b.code).filter(Boolean)" @update:model-value="updateRoom(i,$event)" />
        <el-button text @click="emit('update:rooms',(rooms || []).filter((_,j)=>j!==i))">移除此房号</el-button>
      </div>
      <el-button @click="emit('update:rooms',[...(rooms || []),{buildingCode:modelValue.buildings[selected]?.code || '',unitNo:'1',roomNo:''}])">添加首批房号</el-button>
    </template>
  </div>
</template>
<style scoped>
.dossier-body { display: grid; gap: 12px; }
.dossier-grid { display: grid; gap: 12px 18px; grid-template-columns: repeat(auto-fit,minmax(170px,1fr)); }
.dossier-body label { display: grid; gap: 5px; }
.dossier-body p, .dossier-body h4 { margin: 0; }
.dossier-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.opening-row { display: grid; gap: 8px; justify-items: stretch; padding: 12px 0; border-top: 1px solid var(--el-border-color-light); }
</style>
