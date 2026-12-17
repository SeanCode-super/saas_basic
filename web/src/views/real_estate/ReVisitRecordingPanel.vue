<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { ElMessage } from "element-plus";
import { getReOpportunityDetail, listReVisitRecordings } from "@/api/modules/real-estate";
import { captureCapability, playVisitClip, recordingStatus, reviewClip, startCapture, uploadVisitClip,
  type CaptureVisit, type VisitRecording } from "@/utils/re-audio";

const props = defineProps<{ opportunityId: number }>();
const emit = defineEmits<{ confirmed: [] }>();
const route = useRoute();
const capability = ref<{ enabled: boolean; reason?: string; visits: CaptureVisit[] }>();
const records = ref<VisitRecording[]>([]);
const members = ref<{ id: number; salutation: string }[]>([]);
const version = ref<number>();
const visitId = ref<number>();
const visit = computed(() => capability.value?.visits.find(item => item.id === visitId.value));
const names = ref("");
const approved = ref(false);
const busy = ref(false);
const error = ref("");
const phase = ref<"idle" | "recording" | "paused" | "ready">("idle");
const seconds = ref(0);
const pendingFile = ref<Blob>();
let captureKey = "";
let captureId: number | undefined;
let recorder: MediaRecorder | undefined;
let meter: ReturnType<typeof setInterval> | undefined;
let poll: ReturnType<typeof setInterval> | undefined;
let captureGeneration = 0;
let playbackGeneration = 0;
let elapsed = 0;
let activeSince = 0;
let disposed = false;
let initialEvidenceOpened = false;
let playingUrl = "";
const player = ref<HTMLAudioElement>();
const playingId = ref<number>();
const reviewingId = ref<number>();
const sharedSummary = ref("");
type Choice = { selected: boolean; sourceIndex: number; role: string; unitLabel: string; useAs: string; confirmedValue: string };
const selections = ref<Choice[]>([]);
const actions = [["NOTE","仅保留原句"],["PREFERRED","记录偏好"],["LAYOUT","必要户型"],["PRODUCT_TYPE","必要产品类型"],
  ["AREA_MIN","最小面积（㎡）"],["AREA_MAX","最大面积（㎡）"],["BUDGET_MAX","预算上限（元）"],["EXCLUDED_UNIT_ID","排除本房号"]];

function message(e: any) { return e?.response?.data?.message || e?.message || "处理失败，请重试"; }
async function refresh() {
  const rows = await listReVisitRecordings(props.opportunityId);
  if (disposed) return;
  records.value = rows;
  if (captureId && rows.some(r => r.id===captureId && r.consentWithdrawn)) discardLocal();
  if (playingId.value && !rows.some(r => r.id === playingId.value && !r.consentWithdrawn)) resetPlayer();
}
async function init() {
  try {
    const [config, detail] = await Promise.all([captureCapability(props.opportunityId), getReOpportunityDetail(props.opportunityId)]);
    if (disposed) return;
    capability.value = config;
    members.value = detail.familyMembers || [];
    version.value = detail.version;
    const fromRoute = Number(route?.query?.visitId);
    visitId.value = config.visits.some(v => v.id === fromRoute) ? fromRoute : config.visits.length === 1 ? config.visits[0].id : undefined;
    await refresh();
    const requestedRecording = Number(route.query.recordingId);
    if (!initialEvidenceOpened && records.value.some(r => r.id === requestedRecording && r.audioFileRef)) {
      initialEvidenceOpened = true;
      await listen(requestedRecording, Math.max(0, Number(route.query.second) || 0));
    }
  } catch (e) { error.value = message(e); }
}
watch(visitId, () => { names.value = visit.value?.participants.join("、") || ""; approved.value = false; captureKey = ""; });
watch(names, () => { approved.value = false; captureKey = ""; });
const canStart = computed(() => capability.value?.enabled && !!visitId.value && approved.value && !!names.value.trim());
async function register() {
  if (!visitId.value || !canStart.value) throw new Error("请选定带看、登记在场人并确认同意");
  if (!captureKey) captureKey = crypto.randomUUID();
  const participants = names.value.split(/[,，、\n]/).map(n => n.trim()).filter(Boolean);
  captureId = (await startCapture(props.opportunityId, visitId.value, participants, captureKey)).id;
  await refresh();
}
async function start() {
  busy.value = true; error.value = "";
  let stream: MediaStream | undefined;
  try {
    await register();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("此设备无法录音，请导入已有音频或记手记");
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (disposed) { stream.getTracks().forEach(t => t.stop()); return; }
    const generation = ++captureGeneration;
    const mic = new MediaRecorder(stream);
    recorder = mic;
    const parts: Blob[] = [];
    mic.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
    mic.onstop = () => {
      mic.stream.getTracks().forEach(t => t.stop());
      if (!disposed && generation===captureGeneration) { pendingFile.value = new Blob(parts, { type: mic.mimeType }); phase.value = "ready"; }
    };
    mic.start(); phase.value = "recording"; elapsed = 0; activeSince = Date.now(); seconds.value = 0;
    meter = setInterval(() => { seconds.value = Math.max(1, Math.ceil((elapsed + (phase.value === "recording" ? Date.now() - activeSince : 0)) / 1000)); }, 250);
  } catch (e) { stream?.getTracks().forEach(t => t.stop()); error.value = message(e); }
  finally { busy.value = false; }
}
function pause() {
  if (!recorder) return;
  if (phase.value === "recording") { recorder.pause(); elapsed += Date.now()-activeSince; phase.value="paused"; }
  else { recorder.resume(); activeSince=Date.now(); phase.value="recording"; }
}
function stop() {
  if (!recorder || recorder.state === "inactive") return;
  if (phase.value === "recording") elapsed += Date.now() - activeSince;
  seconds.value = Math.max(1, Math.ceil(elapsed/1000)); clearInterval(meter); recorder.stop();
}
async function chooseFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0]; if (!file) return;
  input.value = ""; error.value = ""; busy.value = true;
  try {
    if (file.size > 24*1024*1024) throw new Error("每段音频最大 24 MB");
    await register(); pendingFile.value=file; phase.value="ready"; seconds.value=0;
    const audio = new Audio(); const url = URL.createObjectURL(file);
    audio.onloadedmetadata = () => { if (pendingFile.value === file && Number.isFinite(audio.duration)) seconds.value=Math.ceil(audio.duration); URL.revokeObjectURL(url); };
    audio.onerror = () => URL.revokeObjectURL(url); audio.src=url;
  } catch (e) { error.value=message(e); } finally { busy.value=false; }
}
async function upload() {
  if (!captureId || !pendingFile.value || !seconds.value) return;
  busy.value=true; error.value="";
  try {
    await uploadVisitClip(captureId,pendingFile.value,seconds.value);
    captureId=undefined; captureKey=""; pendingFile.value=undefined; phase.value="idle"; approved.value=false;
    await refresh(); ElMessage.success("音频已进入转写队列");
  } catch(e) { error.value=message(e); } finally { busy.value=false; }
}
function discardLocal() {
  captureGeneration++;
  if (recorder?.state && recorder.state!=="inactive") recorder.stop();
  recorder?.stream.getTracks().forEach(t=>t.stop()); clearInterval(meter);
  captureId=undefined; captureKey=""; approved.value=false; pendingFile.value=undefined; phase.value="idle";
}
async function discardConsent() {
  const id=captureId; discardLocal();
  if(id) {try {await reviewClip(id,"withdraw-consent"); await refresh();} catch(e){error.value=message(e);}}
}
function resetPlayer() {
  playbackGeneration++;
  player.value?.pause(); player.value?.removeAttribute("src");
  if (playingUrl) URL.revokeObjectURL(playingUrl); playingUrl=""; playingId.value=undefined;
}
async function listen(id: number, second = 0) {
  try {
    resetPlayer(); const generation=playbackGeneration; const blob=await playVisitClip(id); if(disposed || generation!==playbackGeneration) return;
    playingUrl=URL.createObjectURL(blob); playingId.value=id;
    const audio=player.value!;
    audio.onloadedmetadata=() => { audio.currentTime=second; void audio.play().catch(e => { error.value=message(e); }); };
    audio.src=playingUrl;
  } catch(e) { error.value=message(e); }
}
function startReview(r: VisitRecording) {
  sharedSummary.value="";
  reviewingId.value=r.id;
  selections.value=r.segments.map((s,index) => ({selected:false,sourceIndex:index,role:"UNKNOWN",unitLabel:s.unitLabel || "",useAs:"NOTE",confirmedValue:""}));
}
async function submitReview(r: VisitRecording) {
  const selected=selections.value.filter(s=>s.selected).map(s=>({...s, speakerRole:s.role.startsWith("MEMBER-")?"CUSTOMER":s.role,
    linkedMemberId:s.role.startsWith("MEMBER-")?Number(s.role.slice(7)):undefined}));
  if (!selected.length) { error.value="请勾选已核对的语句"; return; }
  busy.value=true;
  try { await reviewClip(r.id,"confirm",{expectedNeedVersion:version.value,selections:selected,sharedSummary:sharedSummary.value.trim() || undefined}); reviewingId.value=undefined;
    await init(); emit("confirmed"); ElMessage.success("已归档到本次带看"); } catch(e) { error.value=message(e); } finally { busy.value=false; }
}
async function act(r: VisitRecording, action: "retry"|"withdraw-consent") {
  try {
    await reviewClip(r.id,action); if (playingId.value === r.id) resetPlayer();
    if (r.id===captureId && action==="withdraw-consent") discardLocal();
    await refresh();
  } catch(e) { error.value=message(e); }
}
onMounted(()=>{ void init(); poll=setInterval(()=>{ if (!document.hidden && (captureId || playingId.value || records.value.some(r=>["QUEUED","TRANSCRIBING"].includes(r.transcriptionStatus)))) void refresh().catch(e=>{error.value=message(e);}); },4000); });
onBeforeUnmount(()=>{ disposed=true; clearInterval(meter); clearInterval(poll); if (recorder?.state && recorder.state!=="inactive") recorder.stop(); recorder?.stream.getTracks().forEach(t=>t.stop()); resetPlayer(); });
</script>
<template>
  <section class="record-review">
    <h3>现场录音与复盘</h3>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="capability && !capability.enabled">{{ capability.reason }}</p>
    <template v-if="capability?.enabled">
      <label>本次带看 <el-select v-model="visitId" size="small" :disabled="phase!=='idle'" placeholder="请选择带看" clearable style="width: 240px"><el-option v-for="v in capability.visits" :key="v.id" :label="`${v.scheduledStartAt.replace('T',' ')} · ${v.projectCode}`" :value="v.id" /></el-select></label>
      <p v-if="!capability.visits.length">先在工作台登记这位客户的带看，再开始录音。</p>
      <label>在场人员 <input v-model="names" :disabled="phase!=='idle'" placeholder="各人称谓用顿号隔开" /></label>
      <label><input v-model="approved" type="checkbox" :disabled="phase!=='idle'" /> 已逐一告知并取得在场所有人同意</label>
      <div v-if="phase==='idle'">
        <el-button size="small" :disabled="!canStart || busy" @click="start">开始录音</el-button>
        <label class="el-button el-button--small is-plain" :class="{ 'is-disabled': !canStart || busy }" style="cursor: pointer">
          导入现有音频
          <input type="file" accept="audio/*,.m4a,.webm" :disabled="!canStart || busy" style="display: none" @change="chooseFile" />
        </label>
      </div>
      <div v-if="phase==='recording'||phase==='paused'">
        <strong>{{ phase==='paused'?'已暂停':'录音中' }} · {{ seconds }} 秒</strong>
        <el-button size="small" @click="pause">{{ phase==='paused'?'继续':'暂停' }}</el-button>
        <el-button size="small" @click="stop">结束本段</el-button>
        <small>有新成员加入时结束本段，重新登记同意。</small>
      </div>
      <el-button v-if="phase!=='idle'" size="small" link @click="discardConsent">撤回同意，舍弃本段</el-button>
      <div v-if="phase==='ready'">
        <label>本段秒数 <input v-model.number="seconds" type="number" min="1" max="7200" /></label>
        <el-button :loading="busy" :disabled="seconds<=0" @click="upload">上传并转写</el-button>
      </div>
    </template>
    <audio v-show="playingId" ref="player" controls controlslist="nodownload" />
    <article v-for="r in records" :key="r.id">
      <strong>带看录音 · {{ recordingStatus[r.transcriptionStatus] || r.transcriptionStatus }} · {{ r.durationSeconds }} 秒</strong>
      <p v-if="r.failureNote">{{ r.failureNote }}</p>
      <el-button v-if="r.audioFileRef" size="small" @click="listen(r.id)">回听</el-button>
      <el-button v-if="r.transcriptionStatus==='FAILED'" size="small" @click="act(r,'retry')">重试转写</el-button>
      <el-button v-if="r.transcriptionStatus==='AWAITING_REVIEW'" size="small" @click="startReview(r)">核对语句</el-button>
      <el-popconfirm v-if="!r.consentWithdrawn" title="撤回后停止转写并关闭回放，确认撤回？" @confirm="act(r,'withdraw-consent')"><template #reference><el-button size="small" link>撤回录音同意</el-button></template></el-popconfirm>
      <div v-for="(s,index) in r.segments" :key="index" class="record-segment">
        <el-button v-if="r.audioFileRef" size="small" link @click="listen(r.id,s.startSec)">{{ s.startSec }}–{{ s.endSec }} 秒</el-button>
        <span>{{ s.speakerLabel }} · {{ s.content }}</span>
        <template v-if="reviewingId===r.id">
          <label><input v-model="selections[index].selected" type="checkbox" /> 归档此句</label>
          <template v-if="selections[index].selected">
            <label>说话人 <el-select v-model="selections[index].role" size="small" style="width: 110px"><el-option label="待辨认" value="UNKNOWN" /><el-option label="顾问" value="ADVISOR" /><el-option v-for="m in members" :key="m.id" :label="m.salutation" :value="'MEMBER-'+m.id" /></el-select></label>
            <label>所指房号 <el-select v-model="selections[index].unitLabel" size="small" style="width: 120px" clearable placeholder="未确定"><el-option v-for="u in capability?.visits.find(v=>v.id===r.visitAppointmentId)?.unitLabels" :key="u" :label="u" :value="u" /></el-select></label>
            <label>处理 <el-select v-model="selections[index].useAs" size="small" style="width: 130px"><el-option v-for="op in actions" :key="op[0]" :label="op[1]" :value="op[0]" :disabled="op[0]!=='NOTE' && !selections[index].role.startsWith('MEMBER-')" /></el-select></label>
            <input v-if="!['NOTE','EXCLUDED_UNIT_ID'].includes(selections[index].useAs)" v-model="selections[index].confirmedValue" aria-label="确认后的需求值" placeholder="输入客户已确认的内容或数值" />
          </template>
        </template>
      </div>
      <el-input v-if="reviewingId===r.id" v-model="sharedSummary" type="textarea" :maxlength="800" show-word-limit placeholder="允许同步到客户动态的摘要（选填）" aria-label="允许同步到客户动态的摘要"/>
      <el-button v-if="reviewingId===r.id" :loading="busy" @click="submitReview(r)">确认所选语句</el-button>
    </article>
  </section>
</template>
<style scoped>
.record-review { display: grid; gap: 10px; }
.record-review h3, .record-review p { margin: 0; }
.record-review label { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.record-review article { border-block-start: 1px solid var(--el-border-color); padding-block: 10px; }
.record-segment { padding-block: 6px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
</style>
