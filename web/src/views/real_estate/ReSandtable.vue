<script setup lang="ts">
import "./real-estate-map.scss";
import { useId, computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { prepareProjectImage, projectReferenceImage } from "@/api/modules/real-estate";
import { addModelNode, dossierFloorCounts, modelWithDossierFloors, type BuildingProfile, type Sandtable, type ModelNode } from "../../../../shared/real-estate/project";
import { createSandtableViewer } from "../../../../shared/real-estate/sandtable-viewer";

const props=defineProps<{modelValue?: Sandtable | null; editable?:boolean; buildings?:BuildingProfile[]}>();
const emit=defineEmits<{(e:"update:modelValue", value:Sandtable):void; (e:"building", code:string):void}>();
const stage=ref<HTMLCanvasElement>(), chooser=ref<HTMLInputElement>(), photo=ref(""), tab=ref("model"), selected=ref(""), busy=ref(false), issue=ref("");
const selectedNode=computed(()=>props.modelValue?.nodes.find(n=>n.key===selected.value));
const floorCounts=computed(()=>dossierFloorCounts(props.buildings));
const selectedDossierFloors=computed(()=>selectedNode.value?.verified && selectedNode.value.buildingCode ? floorCounts.value.get(selectedNode.value.buildingCode.trim()) : undefined);
const viewModel=computed(()=>props.modelValue && modelWithDossierFloors(props.modelValue,floorCounts.value));
const buildingListId=useId();
const actions=["复位","俯视","左转","右转","放大","缩小"];
let viewer: ReturnType<typeof createSandtableViewer> | undefined;
let readVersion=0;
function pick(node:ModelNode) {selected.value=node.key;}
function display() {
  viewer?.destroy();viewer=undefined;
  if(!stage.value || !viewModel.value || tab.value!=="model") return;
  try {viewer=createSandtableViewer(stage.value,pick);viewer.update(viewModel.value,selected.value);}
  catch(e){issue.value=(e as Error).message;}
}
watch([stage,tab,()=>props.modelValue?.assetId],()=>{void nextTick(display);},{flush:"post"});
watch([viewModel,selected],()=>{if(viewModel.value)viewer?.update(viewModel.value,selected.value);},{deep:true});
watch(()=>props.modelValue?.assetId, async(id)=>{
  const generation=++readVersion;photo.value="";selected.value="";issue.value="";
  if(!id)return;
  try {const value=await projectReferenceImage(id);if(generation===readVersion)photo.value=value;}
  catch(e){if(generation===readVersion)issue.value=(e as Error).message || "原图读取失败";}
},{immediate:true});
async function upload(e:Event){
  const input=e.target as HTMLInputElement, file=input.files?.[0];input.value="";
  if(!file)return;
  if(file.size>12*1024*1024){ElMessage.warning("图片最大 12 MB");return;}
  busy.value=true;issue.value="";
  try {const value=await prepareProjectImage(file);emit("update:modelValue",value);tab.value=value.nodes.length?"model":"reference";
    ElMessage.success(value.nodes.length ? "已生成沙盘草稿，请对照原图核对楼栋" : "图片已保存，请在参考图上点选楼栋位置");}
  catch(e){issue.value=(e as Error).message || "图片上传失败";}finally{busy.value=false;}
}
function updateNodes(nodes: ModelNode[]){if(props.modelValue)emit("update:modelValue",{...props.modelValue,nodes});}
function change(field:keyof ModelNode, value: unknown){
  if(!props.editable || !selectedNode.value || !props.modelValue)return;
  updateNodes(props.modelValue.nodes.map(n=>n.key===selected.value?{...n,[field]:value,...(field==="buildingCode"?{verified:false}:{})}:n));
}
function addAt(e:MouseEvent){if(!props.editable || !props.modelValue)return;
  const box=(e.currentTarget as HTMLElement).getBoundingClientRect();
  const node=addModelNode(props.modelValue.nodes,(e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height);
  updateNodes([...props.modelValue.nodes,node]);selected.value=node.key;
}
function removeNode(){if(!props.modelValue)return;updateNodes(props.modelValue.nodes.filter(n=>n.key!==selected.value));selected.value="";}
onBeforeUnmount(()=>{readVersion++;viewer?.destroy();});
</script>
<template>
  <section class="re-sandtable re-map-theme" aria-label="项目三维沙盘">
    <div class="sand-actions">
      <template v-if="modelValue">
        <el-radio-group v-model="tab" size="small"><el-radio-button value="model">三维沙盘</el-radio-button><el-radio-button value="reference">参考图</el-radio-button></el-radio-group>
      </template>
      <template v-if="editable">
        <input ref="chooser" type="file" accept="image/jpeg,image/png" hidden @change="upload" />
        <el-button :loading="busy" @click="chooser?.click()">{{ modelValue ? '更换参考图' : '上传楼盘图片' }}</el-button>
      </template>
    </div>
    <p v-if="issue" role="alert">{{ issue }}</p>
    <p v-if="!modelValue">{{ editable ? "上传总平面图或有楼栋标记的鸟瞰图，可生成可旋转的楼栋草模。支持 JPG、PNG。" : "本项目尚未上传沙盘，可从楼栋销控表查看在售房号。" }}</p>
    <template v-else>
      <p v-if="editable">先核对楼栋位置、楼号和层数。照片中不可见的立面与未经测量的尺寸按示意展示。</p>
      <div v-if="tab==='model'">
        <div class="sand-stage"><canvas ref="stage" class="sand-canvas" aria-label="可拖动旋转、双指缩放的三维楼栋模型"></canvas></div>
        <div class="sand-actions"><el-button v-for="action in actions" :key="action" size="small" @click="viewer?.camera(action)">{{ action }}</el-button></div>
      </div>
      <div v-else>
        <p v-if="editable">点击已有标记可修改楼栋，点击图片空白处可添加楼栋。</p>
        <div v-if="photo" class="sand-photo" @click="addAt">
          <img :src="photo" alt="此项目上传的楼盘参考图" />
          <button v-for="node in modelValue.nodes" :key="node.key" type="button" class="sand-pin" :aria-pressed="selected===node.key" :style="{left:node.x*100+'%',top:node.z*100+'%'}" @click.stop="pick(node)">{{ node.buildingCode || '待核' }}</button>
        </div>
      </div>
      <p v-if="!modelValue.nodes.length">尚无楼栋标注。</p>
      <div v-else class="sand-actions">
        <select v-model="selected" class="building-code" aria-label="选择沙盘楼栋">
          <option disabled value="">选择楼栋</option>
          <option v-for="(n,i) in modelValue.nodes" :key="n.key" :value="n.key">{{ n.buildingCode || '待核位置 '+(i+1) }}</option>
        </select>
        <el-button v-if="selectedNode?.verified && !editable" @click="emit('building',selectedNode!.buildingCode!)">查看该栋在售房号</el-button>
        <span v-if="selectedNode && !editable">{{ selectedNode.verified ? '楼栋已核对' : '楼号待核' }} · {{ selectedDossierFloors ? '地上 '+selectedDossierFloors+' 层（楼栋档案）' : selectedNode.floors ? '地上 '+selectedNode.floors+' 层（沙盘标注）' : '楼高示意' }}</span>
      </div>
      <div v-if="editable && selectedNode" class="sand-fields">
        <label>楼栋编号<input class="building-code" :list="buildingListId" :value="selectedNode.buildingCode || ''" placeholder="填写或选择楼号，如 17栋" maxlength="64" @input="change('buildingCode',($event.target as HTMLInputElement).value)"/></label>
        <datalist :id="buildingListId"><option v-for="code in floorCounts.keys()" :key="code" :value="code"/></datalist>
        <label v-if="selectedDossierFloors">地上层数<span>{{ selectedDossierFloors }} 层，随楼栋档案更新</span></label>
        <label v-else>地上层数<el-input-number :model-value="selectedNode.floors" :min="1" :max="200" @update:model-value="change('floors',$event)" /></label>
        <label>方向（度）<el-input-number :model-value="selectedNode.angle" :min="-180" :max="180" :step="5" @update:model-value="change('angle',$event)"/></label>
        <label v-for="axis in (['x','z','width','depth'] as const)" :key="axis">{{ { x:'水平位置',z:'纵向位置',width:'楼宽',depth:'进深' }[axis] }}（图幅百分比）
          <el-input-number :model-value="Math.round(selectedNode[axis]*1000)/10" :min="axis==='x'||axis==='z'?0:0.2" :max="100" :step="0.5" @update:model-value="change(axis,Number($event)/100)" /></label>
        <el-checkbox :model-value="selectedNode.verified" :disabled="!selectedNode.buildingCode" @update:model-value="change('verified',$event)">楼号和位置已核对</el-checkbox>
        <el-button text type="danger" @click="removeNode">移除此标记</el-button>
      </div>
    </template>
  </section>
</template>
<style scoped>
.re-sandtable {
  --estate-model-label-border: var(--sb-border-strong);
  --estate-model-label-text: var(--sb-text-primary);
  --estate-model-label-bg: var(--sb-stage-bg);
  --estate-model-label-active: var(--sb-primary-color);
  --estate-model-label-on-active: var(--sb-on-primary);
  display: grid; gap: 12px;
}
.re-sandtable p { margin: 0; color: var(--el-text-color-secondary); }
.sand-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sand-stage { position: relative; }
.sand-canvas { display: block; width: 100%; height: clamp(270px, 42vh, 520px); margin-bottom: 10px; border-radius: 6px; background: var(--sb-surface-soft); touch-action: none; cursor: grab; }
.sand-photo { position: relative; max-width: 960px; line-height: 0; }
.sand-photo img { width: 100%; }
.sand-pin { position: absolute; transform: translate(-50%, -50%); border: 1px solid var(--estate-model-label-border); border-radius: 4px; background: var(--estate-model-label-bg); color: var(--estate-model-label-text); padding: 3px 5px; cursor: pointer; }
.sand-pin[aria-pressed="true"] { background: var(--estate-model-label-active); border-color: var(--estate-model-label-active); color: var(--estate-model-label-on-active); }
.sand-pin:focus-visible, .building-code:focus-visible { outline: 2px solid var(--sb-primary-color); outline-offset: 2px; }
.sand-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 12px; }
.building-code { min-height: 32px; padding: 0 10px; border: 1px solid var(--el-border-color); border-radius: 4px; color: var(--el-text-color-primary); background: var(--el-fill-color-blank); }
.sand-fields label { display: grid; gap: 5px; }
</style>
