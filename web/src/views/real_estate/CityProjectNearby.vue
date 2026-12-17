<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { addReProjectPoi, listReProjectPois, removeReProjectPoi, updateReProjectPoi, type RePoiInput, type ReProjectPoiRow } from "@/api/modules/real-estate";
import type { ProjectDirectoryItem } from "../../../../shared/real-estate/project-directory";
import { mapPosition, nearbyDistance, nearbyTypes, type MapPick } from "../../../../shared/real-estate/project-nearby";

const props=defineProps<{project:ProjectDirectoryItem;canEdit:boolean;panorama?:string;selectedId?:number;picking:boolean}>();
const emit=defineEmits<{rows:[projectId:number,rows:ReProjectPoiRow[],fit:boolean];select:[id:number];pick:[enabled:boolean];fit:[]}>();
const rows=ref<ReProjectPoiRow[]>([]),loading=ref(true),error=ref(""),message=ref(""),managing=ref(false),busy=ref(false);
const editing=ref<{projectId:number;row?:ReProjectPoiRow}>(),removing=ref<ReProjectPoiRow>();
const list=ref<HTMLElement>();
const form=ref({name:"",type:"SUBWAY",longitude:"",latitude:"",system:"WGS84",adverse:false,note:""});
let read:AbortController|undefined,alive=true;
const projectPoint=computed(()=>mapPosition(props.project,"WGS84"));
const directions=computed(()=>{
  const p=props.project,g=mapPosition(p,"GCJ02"),b=mapPosition(p,"BD09"),n=encodeURIComponent(p.projectName);
  return {amap:g?`https://uri.amap.com/marker?position=${g.lng},${g.lat}&name=${n}`:"",
    baidu:b?`https://api.map.baidu.com/marker?location=${b.lat},${b.lng}&title=${n}&content=${n}&output=html`:"",
    panorama:props.panorama && /^https?:\/\//i.test(props.panorama)?props.panorama:""};
});
function problem(e:unknown,fallback:string) {
  const err=e as {response?:{data?:{message?:string}};message?:string};return err?.response?.data?.message || err?.message || fallback;
}
async function load(fit=false) {
  read?.abort();
  const controller=new AbortController();read=controller;const id=props.project.projectId;loading.value=true;error.value="";
  try {
    const result=await listReProjectPois(id,controller.signal);
    if(alive && !controller.signal.aborted && props.project.projectId===id){
      rows.value=result.filter(p=>p.projectId===id);emit("rows",id,rows.value,fit);
    }
  } catch(e){if(alive&&!controller.signal.aborted)error.value=problem(e,"暂时无法读取周边地点");}
  finally {if(alive&&!controller.signal.aborted)loading.value=false;}
}
function edit(row?:ReProjectPoiRow) {
  if(!props.canEdit||busy.value)return;
  message.value="";removing.value=undefined;emit("pick",false);
  editing.value={projectId:props.project.projectId,row};
  form.value={name:row?.poiName || "",type:row?.poiType || "SUBWAY",longitude:row?String(row.longitude):"",latitude:row?String(row.latitude):"",
    system:row?.coordSystem || "WGS84",adverse:!!row?.adverseFlag,note:row?.note || ""};
}
function acceptPoint(point:MapPick){
  if(!props.canEdit||!editing.value||point.projectId!==editing.value.projectId||!props.picking)return;
  form.value.longitude=String(point.lng);form.value.latitude=String(point.lat);form.value.system=point.coordSystem;emit("pick",false);
  message.value="地图位置已填入，核对后保存。";
}
function cancel(){editing.value=undefined;removing.value=undefined;message.value="";emit("pick",false);}
function toggle(){
  if(busy.value||!props.canEdit)return;
  cancel();managing.value=!managing.value;
}
async function save(){
  const target=editing.value,f=form.value;
  if(!target||target.projectId!==props.project.projectId||!props.canEdit||busy.value)return;
  const lng=f.longitude.trim()?Number(f.longitude):NaN,lat=f.latitude.trim()?Number(f.latitude):NaN;
  if(!f.name.trim()||!Number.isFinite(lng)||!Number.isFinite(lat)||Math.abs(lng)>180||Math.abs(lat)>90||(!lng&&!lat)){
    message.value="请填写地点名称并核对经纬度，也可以直接在地图上选点。";return;
  }
  const payload:RePoiInput={poiName:f.name.trim(),poiType:f.type,longitude:lng,latitude:lat,coordSystem:f.system,adverseFlag:f.type==="ADVERSE"||f.adverse,note:f.note.trim()};
  busy.value=true;message.value="";
  try {
    const saved=target.row?await updateReProjectPoi(target.projectId,target.row,payload):await addReProjectPoi(target.projectId,payload);
    if(!alive||target.projectId!==props.project.projectId)return;
    cancel();await load();
    if(alive){message.value="地点已保存。";emit("select",saved.id);}
  } catch(e){if(alive)message.value=problem(e,"保存失败，请重试");}
  finally {if(alive)busy.value=false;}
}
async function remove(){
  const row=removing.value;if(!row||row.projectId!==props.project.projectId||!props.canEdit||busy.value)return;
  busy.value=true;
  try {await removeReProjectPoi(row.projectId,row);if(alive){cancel();await load();message.value="地点已移除。";}}
  catch(e){if(alive)message.value=problem(e,"移除失败，请重试");}
  finally {if(alive)busy.value=false;}
}
async function reloadLatest(){cancel();await load();}
function reveal(id:number){void nextTick(()=>list.value?.querySelector<HTMLElement>('[data-poi="'+id+'"]')?.scrollIntoView({block:"nearest"}));}
watch(()=>props.project.projectId,()=>{cancel();managing.value=false;rows.value=[];void load(true);},{immediate:true});
watch(()=>props.canEdit,v=>{if(!v){cancel();managing.value=false;}});
onBeforeUnmount(()=>{alive=false;read?.abort();});
defineExpose({acceptPoint,reveal,reload:load});
</script>
<template>
  <section class="nearby-panel" aria-label="所选楼盘周边地点">
    <div class="nearby-head"><h3>周边地点</h3><button v-if="canEdit" type="button" class="nearby-link" :aria-pressed="managing" :disabled="busy" @click="toggle">{{ managing?'结束维护':'维护周边地点' }}</button></div>
    <p v-if="!projectPoint" class="nearby-note">楼盘位置待标注，暂时无法核对直线距离。</p>
    <nav v-if="directions.amap || directions.baidu || directions.panorama" aria-label="楼盘导航与全景">
      <a v-if="directions.amap" :href="directions.amap" target="_blank" rel="noopener noreferrer">高德导航</a>
      <a v-if="directions.baidu" :href="directions.baidu" target="_blank" rel="noopener noreferrer">百度地图</a>
      <a v-if="directions.panorama" :href="directions.panorama" target="_blank" rel="noopener noreferrer">720° 全景</a>
    </nav>
    <div v-if="managing && canEdit" class="nearby-maintain">
      <button v-if="!editing" type="button" class="nearby-button" @click="edit()">新增周边地点</button>
      <form v-else @submit.prevent="save">
        <h4>{{ editing.row?'编辑周边地点':'新增周边地点' }}</h4>
        <label>地点名称<input v-model="form.name" required maxlength="128" placeholder="如街道、车站或学校的全名"></label>
        <label>地点类型<el-select v-model="form.type" size="small" style="width: 100%"><el-option v-for="(name,key) in nearbyTypes" :key="key" :label="name" :value="key"/></el-select></label>
        <button type="button" class="nearby-button" :aria-pressed="picking" @click="emit('pick',!picking)">{{picking?'取消地图取点':'从地图选点'}}</button>
        <p v-if="picking" role="status" class="nearby-note">在左侧地图点击地点位置，经纬度会自动填入。</p>
        <div class="nearby-coordinates"><label>经度<input v-model="form.longitude" inputmode="decimal" required></label><label>纬度<input v-model="form.latitude" inputmode="decimal" required></label></div>
        <label>坐标系<el-select v-model="form.system" size="small" style="width: 100%"><el-option v-for="s in ['WGS84','CGCS2000','GCJ02','BD09']" :key="s" :label="s" :value="s"/></el-select></label>
        <label v-if="form.type!=='ADVERSE'" class="nearby-check"><input v-model="form.adverse" type="checkbox">标为不利因素</label>
        <label>核验备注<textarea v-model="form.note" rows="2" maxlength="256"/></label>
        <div class="nearby-actions"><button type="submit" class="nearby-button primary" :disabled="busy">保存地点</button><button type="button" class="nearby-button" :disabled="busy" @click="cancel">取消</button></div>
      </form>
    </div>
    <div v-if="message" class="nearby-note" role="status">{{message}} <button v-if="editing?.row || removing" type="button" class="nearby-link" :disabled="busy" @click="reloadLatest">重新读取地点</button></div>
    <div v-if="error" class="nearby-note" role="alert">{{error}} <button type="button" class="nearby-link" @click="load(true)">重新读取</button></div>
    <div v-else-if="loading" class="nearby-note" role="status">正在读取周边地点…</div>
    <div v-else-if="!rows.length" class="nearby-note">这个楼盘尚未登记周边地点。</div>
    <template v-if="rows.length">
      <div class="nearby-head"><span class="nearby-note">{{rows.filter(r=>!r.adverseFlag).length}} 个配套 · {{rows.filter(r=>r.adverseFlag).length}} 个不利因素</span><button type="button" class="nearby-link" @click="emit('fit')">查看全部点位</button></div>
      <ul ref="list"><li v-for="(row,i) in rows" :key="row.id" :data-poi="row.id">
        <button type="button" class="nearby-row" :aria-pressed="selectedId===row.id" @click="emit('select',row.id)">
          <span class="nearby-number" :class="{adverse:row.adverseFlag}">{{row.adverseFlag?'!':i+1}}</span>
          <span><strong>{{row.poiName}}</strong><small>{{nearbyTypes[row.poiType] || row.poiType}}{{row.adverseFlag && row.poiType!=='ADVERSE'?' · 不利因素':''}} · {{nearbyDistance(row.distanceMeters)}}{{ row.verifyStatus && row.verifyStatus!=='VERIFIED'?' · 待核验':'' }}</small></span>
        </button><p v-if="row.note" class="nearby-row-note">{{row.note}}</p>
        <div v-if="managing && canEdit && !editing" class="nearby-row-actions">
          <template v-if="removing?.id===row.id"><span>移除这个地点？</span><button type="button" :disabled="busy" @click="remove">确认移除</button><button type="button" :disabled="busy" @click="removing=undefined">取消</button></template>
          <template v-else><button type="button" :disabled="busy" @click="edit(row)">编辑</button><button type="button" :disabled="busy" @click="removing=row">移除</button></template>
        </div>
      </li></ul>
    </template>
  </section>
</template>
<style scoped>
.nearby-panel { color:var(--sb-text-primary); font-size:14px; }
.nearby-head,.nearby-actions,nav,.nearby-row-actions { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }
.nearby-head { justify-content:space-between; }
h3,h4,p,ul { margin:0; } h3 { font-size:16px; } h4 { font-size:14px; }
.nearby-note,.nearby-row-note,.nearby-row small { color:var(--sb-text-muted); font-size:13px; line-height:1.6; }
.nearby-note,nav,.nearby-maintain { margin:10px 0; }
a,.nearby-link,.nearby-row-actions button { color:var(--sb-badge-primary-text); }
button { font:inherit; cursor:pointer; }
.nearby-link,.nearby-row-actions button { border:0; padding:4px 0; background:transparent; }
.nearby-link:hover,.nearby-row-actions button:hover { text-decoration:underline; }
.nearby-button { min-height:32px; padding:3px 10px; border:1px solid var(--sb-border-color); border-radius:var(--sb-radius-control); background:var(--sb-stage-bg); color:var(--sb-text-secondary); }
.nearby-button.primary,.nearby-button[aria-pressed="true"] { background:var(--sb-primary-color); border-color:var(--sb-primary-color); color:var(--sb-on-primary); }
.nearby-maintain form { display:grid; gap:9px; padding:12px; border:1px solid var(--sb-border-color); border-radius:var(--sb-radius-control); }
.nearby-maintain label { display:grid; gap:4px; color:var(--sb-text-secondary); font-size:13px; }
.nearby-maintain input,.nearby-maintain select,.nearby-maintain textarea { width:100%; min-width:0; min-height:32px; padding:4px 6px; color:var(--sb-text-primary); background:var(--sb-stage-bg); border:1px solid var(--sb-border-color); border-radius:var(--sb-radius-sm); font:inherit; }
.nearby-coordinates { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.nearby-maintain .nearby-check { display:flex; align-items:center; gap:7px; }
.nearby-check input { width:auto; min-height:0; }
ul { padding:0; list-style:none; } li { border-top:1px solid var(--sb-border-subtle); padding:6px 0; }
.nearby-row { display:flex; align-items:center; gap:9px; width:100%; padding:6px; border:0; background:transparent; color:inherit; text-align:start; border-radius:var(--sb-radius-sm); }
.nearby-row:hover,.nearby-row[aria-pressed="true"] { background:var(--sb-badge-primary-bg); }
.nearby-row strong,.nearby-row small { display:block; }
.nearby-number { flex:none; display:grid; place-items:center; width:24px; height:24px; border:1px solid var(--sb-primary-color); border-radius:50%; color:var(--sb-badge-primary-text); font-size:12px; font-weight:700; }
.nearby-number.adverse { border-radius:5px; border-color:var(--sb-danger-color); color:var(--sb-text-primary); }
.nearby-row-note,.nearby-row-actions { margin-inline-start:39px; }
.nearby-row-actions { font-size:12px; } .nearby-panel :focus-visible { outline:2px solid var(--sb-primary-color); outline-offset:1px; }
</style>
