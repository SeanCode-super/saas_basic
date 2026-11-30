<template>
  <view class="visit-audio">
    <text class="heading">现场录音</text>
    <text v-if="error" class="problem">{{ error }}</text>
    <text v-if="cap && !cap.enabled">{{ cap.reason }}</text>
    <template v-if="cap?.enabled">
      <picker :disabled="phase !== 'idle'" :range="visitNames" @change="selectVisit">
        <view class="field">{{ chosenVisit ? visitNames[visitIndex] : '选择本次带看' }}</view>
      </picker>
      <text v-if="!cap.visits.length">请先登记这位客户的带看。</text>
      <input v-model="names" :disabled="phase !== 'idle'" class="field" placeholder="在场人员称谓，用顿号隔开" />
      <label class="consent"><switch :checked="consent" :disabled="phase !== 'idle'" @change="consent = $event.detail.value" /> 已逐一取得在场所有人同意</label>
      <button v-if="phase === 'idle'" :disabled="busy || !canStart" @click="start">开始本段录音</button>
      <template v-if="phase === 'recording' || phase === 'paused'">
        <text>{{ phase === 'paused' ? '已暂停' : '录音中' }} · {{ seconds }} 秒</text>
        <button @click="pause">{{ phase === 'paused' ? '继续录音' : '暂停录音' }}</button>
        <button @click="stop">结束本段</button>
        <text>新成员加入后请结束本段，重新取得同意。</text>
      </template>
      <button v-if="phase !== 'idle'" @click="discardConsent">撤回同意，舍弃本段</button>
      <template v-if="phase === 'ready'"><button :disabled="busy" @click="upload">上传并转写 · {{ seconds }} 秒</button></template>
    </template>
    <view v-for="r in rows" :key="r.id" class="record">
      <text class="heading">{{ labels[r.transcriptionStatus] || r.transcriptionStatus }} · {{ r.durationSeconds }} 秒</text>
      <text v-if="r.failureNote">{{ r.failureNote }}</text>
      <button v-if="r.audioFileRef" @click="listen(r.id, 0)">回听本段</button>
      <button v-if="playing === r.id" @click="clearPlayer">停止回听</button>
      <button v-if="r.transcriptionStatus === 'FAILED'" @click="action(r.id, 'retry')">重试转写</button>
      <button v-if="!r.consentWithdrawn" @click="withdraw(r.id)">撤回录音同意</button>
      <button v-if="r.transcriptionStatus === 'AWAITING_REVIEW' && reviewing !== r.id" @click="review(r)">核对语句</button>
      <view v-for="(s,i) in r.segments" :key="i" class="segment">
        <button v-if="r.audioFileRef" size="mini" @click="listen(r.id,s.startSec)">{{ s.startSec }}–{{ s.endSec }} 秒</button>
        <text>{{ s.speakerLabel }} · {{ s.content }}</text>
        <template v-if="reviewing === r.id">
          <label><switch :checked="edits[i].checked" @change="edits[i].checked = $event.detail.value" /> 归档本句</label>
          <template v-if="edits[i].checked">
            <picker :range="speakers" @change="edits[i].person = Number($event.detail.value); edits[i].action = 0"><view class="field">说话人 · {{ speakers[edits[i].person] }}</view></picker>
            <picker :range="roomNames(r)" @change="edits[i].room = Number($event.detail.value)"><view class="field">房号 · {{ roomNames(r)[edits[i].room] }}</view></picker>
            <picker :range="edits[i].person > 1 ? actionNames : ['仅保存原句']" @change="edits[i].action = Number($event.detail.value)"><view class="field">处理 · {{ actionNames[edits[i].action] }}</view></picker>
            <input v-if="edits[i].action > 0 && edits[i].action < 7" v-model="edits[i].value" class="field" placeholder="输入与客户核实过的值" />
          </template>
        </template>
      </view>
      <textarea v-if="reviewing === r.id" v-model="sharedSummary" :maxlength="800" placeholder="允许同步到客户动态的摘要（选填）"/>
      <button v-if="reviewing === r.id" :disabled="busy" @click="confirm(r)">确认所选语句</button>
    </view>
  </view>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { onHide } from "@dcloudio/uni-app";
import { apiGetRealEstateOpportunityDetail, apiUploadReVisitAudio } from "../../api/real-estate";
import { request, resolveMobileFileUrl } from "../../utils/request";

const props = defineProps<{ opportunityId: number; visitId?: number }>();
const emit = defineEmits<{ confirmed: [] }>();
const root = "/api/real-estate";
const cap = ref<any>();
const rows = ref<any[]>([]);
const members = ref<any[]>([]);
const version = ref<number>();
const visitIndex = ref(-1);
const chosenVisit = computed(() => cap.value?.visits[visitIndex.value]);
const visitNames = computed(() => (cap.value?.visits || []).map((v: any) => v.scheduledStartAt.replace("T"," ")+" · "+(v.projectCode || "带看")));
const names = ref("");
const consent = ref(false);
const busy = ref(false);
const error = ref("");
const canStart = computed(() => cap.value?.enabled && chosenVisit.value && consent.value && names.value.trim());
const phase = ref<"idle"|"recording"|"paused"|"ready">("idle");
const seconds = ref(0);
const playing = ref<number>();
const reviewing = ref<number>();
const sharedSummary = ref("");
const speakers = computed(() => ["待辨认","顾问",...members.value.map(m=>m.salutation)]);
const actions = ["NOTE","PREFERRED","LAYOUT","PRODUCT_TYPE","AREA_MIN","AREA_MAX","BUDGET_MAX","EXCLUDED_UNIT_ID"];
const actionNames = ["仅保存原句","记录偏好","必要户型","产品类型","最小面积（㎡）","最大面积（㎡）","预算上限（元）","排除本房号"];
const labels: Record<string,string> = { AWAITING_AUDIO:"待上传原声", QUEUED:"待转写", TRANSCRIBING:"正在转写", AWAITING_REVIEW:"待核对",
  CONFIRMED:"已入档", CONSENT_WITHDRAWN:"已撤回", FAILED:"转写失败", LEGACY_REVIEW:"旧记录，来源待核" };
const edits = ref<{checked:boolean;person:number;room:number;action:number;value:string}[]>([]);
let disposed=false;
let recordingId: number|undefined;
let captureKey="";
let filePath="";
let blob: Blob|undefined;
let recorder: any;
let browserRecorder: MediaRecorder|undefined;
let player:any;
let playerPath="";
let playGeneration=0;
let accumulated=0;
let started=0;
let pulse:ReturnType<typeof setInterval>|undefined;
let poll:ReturnType<typeof setInterval>|undefined;

function fail(e:any) { error.value=e?.message || e?.errMsg || "处理失败，请重试"; }
function selectVisit(e:any) { visitIndex.value=Number(e.detail.value); names.value=(chosenVisit.value?.participants || []).join("、"); consent.value=false; captureKey=""; }
watch(names,()=>{ consent.value=false; captureKey=""; });
async function refresh() {
  const list=await request<any[]>({url:root+"/opportunities/"+props.opportunityId+"/visit-recordings",silent:true});
  if (disposed) return;
  rows.value=list;
  if(recordingId && list.some(r=>r.id===recordingId && r.consentWithdrawn)) discardLocal();
  if (playing.value && !list.some(r=>r.id===playing.value && !r.consentWithdrawn)) clearPlayer();
}
async function init() {
  try {
    const [options,detail]=await Promise.all([request<any>({url:root+"/opportunities/"+props.opportunityId+"/recording-capability"}),apiGetRealEstateOpportunityDetail(props.opportunityId)]);
    if (disposed) return;
    cap.value=options; members.value=detail.familyMembers; version.value=detail.version;
    if(visitIndex.value<0) {
      const index=options.visits.findIndex((v:any)=>v.id===props.visitId);
      if(index>=0) selectVisit({detail:{value:index}});
      else if(options.visits.length===1) selectVisit({detail:{value:0}});
    }
    await refresh();
  } catch(e) { fail(e); }
}
function nativeStopped(result:any) {
  if (disposed || phase.value==="idle") { removeTemp(result.tempFilePath); return; }
  clearInterval(pulse); seconds.value=Math.max(1,Math.ceil((accumulated+(phase.value==="recording"?Date.now()-started:0))/1000));
  filePath=result.tempFilePath; phase.value="ready"; 
}
function nativeError(e:any) { if (!disposed) { clearInterval(pulse); phase.value="idle"; fail(e); } }
async function start() {
  if (!canStart.value || busy.value) return;
  busy.value=true; error.value="";
  try {
    captureKey ||= "visit-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
    const rec=await request<any>({url:root+"/visit-recordings",method:"POST",data:{opportunityId:props.opportunityId,
      visitAppointmentId:chosenVisit.value.id,captureKey,consentConfirmed:true,consentParticipants:names.value.split(/[,，、\n]/).map(s=>s.trim()).filter(Boolean)}});
    if (disposed) return;
    recordingId=rec.id; await refresh();
    // #ifdef H5
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==="undefined") throw new Error("当前浏览器无法使用麦克风，请记带看手记");
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if (disposed) { stream.getTracks().forEach(t=>t.stop()); return; }
    const mic=new MediaRecorder(stream); browserRecorder=mic; const parts:Blob[]=[];
    mic.ondataavailable=e=>{if(e.data.size) parts.push(e.data);};
    mic.onstop=()=>{stream.getTracks().forEach(t=>t.stop()); if(!disposed && phase.value!=="idle"){blob=new Blob(parts,{type:mic.mimeType}); phase.value="ready";}};
    mic.start();
    // #endif
    // #ifndef H5
    if (!uni.getRecorderManager) throw new Error("当前设备无法录音，可填写带看手记");
    if (!recorder) { recorder=uni.getRecorderManager(); recorder.onStop(nativeStopped); recorder.onError(nativeError); }
    recorder.start({format:"mp3", duration:600000});
    // #endif
    phase.value="recording"; started=Date.now(); accumulated=0; seconds.value=0;
    pulse=setInterval(()=>{seconds.value=Math.ceil((accumulated+(phase.value==="recording"?Date.now()-started:0))/1000);},250);
  } catch(e) { fail(e); } finally { busy.value=false; }
}
function pause() {
  try {
    const engine=browserRecorder || recorder;
    if (!engine) return;
    if (phase.value==="recording") { engine.pause(); accumulated+=Date.now()-started; phase.value="paused"; }
    else { engine.resume(); started=Date.now(); phase.value="recording"; }
  } catch(e) { fail(e); }
}
function stop() {
  if (!["recording","paused"].includes(phase.value)) return;
  if(phase.value==="recording") accumulated+=Date.now()-started;
  seconds.value=Math.max(1,Math.ceil(accumulated/1000)); phase.value="paused";
  clearInterval(pulse); (browserRecorder || recorder)?.stop();
}
function removeTemp(path:string) {
  if(!path)return;
  // #ifdef APP-PLUS
  const io=(globalThis as any).plus?.io;
  io?.resolveLocalFileSystemURL(path,(file:any)=>file.remove(()=>{},()=>{}),()=>{});
  // #endif
  // #ifdef MP-WEIXIN
  (uni as any).getFileSystemManager?.().unlink({filePath:path});
  // #endif
}
function headers(): Record<string,string> {
  return {Authorization:"Bearer "+uni.getStorageSync("sb_access_token"),"X-Tenant-Id":String(uni.getStorageSync("sb_tenant_id")||"1")};
}
async function upload() {
  if (!recordingId || busy.value || phase.value!=="ready") return;
  busy.value=true; error.value="";
  try {
    // #ifdef H5
    if (!blob) throw new Error("本段没有音频，请重新录制");
    const form=new FormData(); form.append("file",blob,"visit-audio"); form.append("durationSeconds",String(seconds.value));
    const response=await fetch(root+"/visit-recordings/"+recordingId+"/audio",{method:"POST",headers:headers(),body:form});
    const data=await response.json(); if (!response.ok || !data.success) throw new Error(data.message || "上传失败");
    // #endif
    // #ifndef H5
    await apiUploadReVisitAudio(recordingId,filePath,seconds.value); removeTemp(filePath);
    // #endif
    blob=undefined; filePath=""; phase.value="idle"; captureKey=""; recordingId=undefined; consent.value=false; await refresh();
  } catch(e) { fail(e); } finally { busy.value=false; }
}
function clearPlayer() {
  playGeneration++; player?.destroy(); player=undefined; playing.value=undefined;
  // #ifdef H5
  if(playerPath) URL.revokeObjectURL(playerPath);
  // #endif
  removeTemp(playerPath); playerPath="";
}
async function listen(id:number, second:number) {
  clearPlayer(); const generation=playGeneration;
  try {
    const url=resolveMobileFileUrl(root+"/visit-recordings/"+id+"/audio");
    let path="";
    // #ifdef H5
    const reply=await fetch(url,{headers:headers(),cache:"no-store"});
    if(!reply.ok) throw new Error("暂时无法回听，请刷新录音状态");
    if(disposed || generation!==playGeneration)return;
    path=URL.createObjectURL(await reply.blob());
    // #endif
    // #ifndef H5
    path=await new Promise<string>((resolve,reject)=>uni.downloadFile({url,header:headers(),success:r=>r.statusCode===200?resolve(r.tempFilePath):reject(new Error("回放授权已结束")),fail:reject}));
    // #endif
    if(disposed || generation!==playGeneration) {
      // #ifdef H5
      URL.revokeObjectURL(path);
      // #endif
      removeTemp(path); return;
    }
    playerPath=path; playing.value=id; player=uni.createInnerAudioContext();
    player.startTime=second; player.onError(fail); player.onEnded(clearPlayer); player.src=path; player.play();
  } catch(e) {fail(e);}
}
function roomNames(r:any):string[] {return ["未确定",...(cap.value?.visits.find((v:any)=>v.id===r.visitAppointmentId)?.unitLabels || [])]; }
function review(r:any) {sharedSummary.value="";reviewing.value=r.id; edits.value=r.segments.map(()=>({checked:false,person:0,room:0,action:0,value:""}));}
async function confirm(r:any) {
  const selections=edits.value.flatMap((s,i)=>s.checked?[{sourceIndex:i,speakerRole:s.person>1?"CUSTOMER":s.person===1?"ADVISOR":"UNKNOWN",
    linkedMemberId:s.person>1?members.value[s.person-2]?.id:undefined,unitLabel:s.room?roomNames(r)[s.room]:undefined,useAs:actions[s.action],confirmedValue:s.value}]:[]);
  if(!selections.length) {error.value="请先选择已核对的语句";return;}
  busy.value=true; try {
    await request({url:root+"/visit-recordings/"+r.id+"/confirm",method:"POST",data:{selections,expectedNeedVersion:version.value,sharedSummary:sharedSummary.value.trim() || undefined}});
    reviewing.value=undefined; await init(); emit("confirmed");
  } catch(e){fail(e);} finally{busy.value=false;}
}
async function action(id:number, path:string) {
  try {
    await request({url:root+"/visit-recordings/"+id+"/"+path,method:"POST"});
    if(path==="withdraw-consent") {if(playing.value===id) clearPlayer(); if(recordingId===id) {stop();phase.value="idle";blob=undefined;removeTemp(filePath);filePath="";recordingId=undefined;captureKey="";consent.value=false;}}
    await refresh();
  }catch(e){fail(e);}
}
function discardLocal() {
  stop(); phase.value="idle"; blob=undefined; removeTemp(filePath); filePath="";
  recordingId=undefined; captureKey=""; consent.value=false;
}
function discardConsent() {
  const id=recordingId; discardLocal();
  if(id) void action(id,"withdraw-consent");
}
function withdraw(id:number){uni.showModal({title:"撤回本段录音同意",content:"撤回后将停止转写并关闭回听。",success:r=>{if(r.confirm) void action(id,"withdraw-consent");}});}
defineExpose({listen});
onMounted(()=>{void init();poll=setInterval(()=>{if(recordingId || playing.value || rows.value.some(r=>["QUEUED","TRANSCRIBING"].includes(r.transcriptionStatus))) void refresh().catch(fail);},4000);});
onHide(()=>{if(phase.value==="recording")pause();clearPlayer();});
onBeforeUnmount(()=>{disposed=true;stop();clearInterval(pulse);clearInterval(poll);browserRecorder?.stream.getTracks().forEach(t=>t.stop());recorder?.offStop?.(nativeStopped);recorder?.offError?.(nativeError);removeTemp(filePath);clearPlayer();});
</script>
<style scoped>
.visit-audio,.record,.segment {display:flex;flex-direction:column;gap:10px;}
.visit-audio {margin:14px 0;font-size:15px;}
.heading {font-weight:600;}
.record,.segment {border-top:1px solid #d6dce3;padding-top:12px;}
.field {border:1px solid #a9b3c0;border-radius:6px;min-height:42px;padding:5px 9px;}
.consent {display:flex;align-items:center;gap:6px;}
.problem {color:#9f3426;}
.visit-audio button {margin:0;min-height:42px;}
</style>
