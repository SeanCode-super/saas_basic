<script setup lang="ts">
import {computed,onMounted,ref} from "vue";
import {reGet,rePost} from "../../utils/re-queues";
import {resolveMobileFileUrl} from "../../utils/request";
import {sessionGeneration} from "../../utils/warm-cache";
import {localWorkDate} from "../../../../shared/real-estate/calendar";

type Batch = {id:number;batchNo:string;settlementMonth:string;legalEntityName:string;reconcileStatus:string;voucherKey?:string;latestAttemptKey?:string;externalPostingRef?:string};
type Action = "generate"|"close"|"send"|"ack";
const names=ref<string[]>([]), legal=ref(""), month=ref(localWorkDate().slice(0,7));
const batches=ref<Batch[]>([]), periods=ref<{month:string;status:string}[]>([]),busy=ref(false),error=ref("");
const action=ref<Action>(),selected=ref<Batch>(),reference=ref(""),note=ref(""),accepted=ref(true);
const titles={generate:"生成各法人凭证",close:"办理法人关账",send:"登记凭证投递",ack:"登记外部回执"};
const states:Record<string,string>={READY:"待投递",AWAITING_ACK:"等外部回执",FAILED:"已退回",POSTED:"已入账",BALANCED:"历史对账摘要"};
const closed=computed(()=>periods.value.some(p=>p.month===month.value && p.status==="CLOSED"));
let generation=0;
const more=ref(false);
let ledgerScope="";
async function loadCompanies(){
  busy.value=true;error.value="";
  try{names.value=await reGet<string[]>("accounting/companies");legal.value=names.value.includes(legal.value)?legal.value:names.value[0] || "";await loadLedger();}
  catch(e:any){error.value=e.message || "无法读取法人";}finally{busy.value=false;}
}
async function loadLedger(){
  const sequence=++generation,entity=legal.value;const scope=JSON.stringify([sessionGeneration(),entity,month.value]);
  if(scope!==ledgerScope){ledgerScope=scope;periods.value=[];batches.value=[];more.value=false;}
  action.value=undefined;
  if(!entity)return;
  busy.value=true;error.value="";
  try{const [dates,rows]=await Promise.all([reGet<{month:string;status:string}[]>("accounting/periods",{legal:entity}),reGet<Batch[]>("accounting/batches",{legal:entity,month:month.value})]);
    if(sequence===generation){periods.value=dates;batches.value=rows;more.value=rows.length===100;}
  }catch(e:any){if(sequence===generation){if(e.statusCode===403 || e.statusCode===401){periods.value=[];batches.value=[];more.value=false;}error.value=e.message || "读取凭证失败";}}finally{if(sequence===generation)busy.value=false;}
}
async function older(){
  if(!more.value || busy.value)return;
  const sequence=generation;busy.value=true;
  try{const rows=await reGet<Batch[]>("accounting/batches",{legal:legal.value,month:month.value,beforeId:batches.value[batches.value.length-1].id});if(sequence===generation){batches.value.push(...rows);more.value=rows.length===100;}}
  catch(e:any){error.value=e.message || "读取历史凭证失败";}finally{if(sequence===generation)busy.value=false;}
}
function open(kind:Action,row?:Batch){action.value=kind;selected.value=row;reference.value="";note.value="";accepted.value=true;error.value="";}
async function submit(){
  const kind=action.value,row=selected.value;if(!kind || busy.value)return;
  if(kind==="close"?!note.value.trim():!reference.value.trim()){error.value=kind==="close"?"请填写关账核对依据":"请填写本次业务编号";return;}
  if(kind==="close" && !(await uni.showModal({title:"确认关账",content:legal.value+" · "+month.value+"。关账后的调整将进入可记账的期间。"})).confirm)return;
  busy.value=true;error.value="";
  try{
    if(kind==="generate")await rePost("group/legal-entity-batches",{batchNo:reference.value.trim(),settlementMonth:month.value});
    if(kind==="close")await rePost("accounting/periods/close",{legal:legal.value,month:month.value,evidence:note.value.trim()});
    if(kind==="send" && row)await rePost(`accounting/batches/${row.id}/deliveries`,{legal:legal.value,attemptKey:reference.value.trim()});
    if(kind==="ack" && row)await rePost(`accounting/batches/${row.id}/ack`,{legal:legal.value,voucherKey:row.voucherKey,attemptKey:row.latestAttemptKey,accepted:accepted.value,externalRef:reference.value.trim(),note:note.value.trim()});
    await loadLedger();uni.showToast({title:"已登记"});
  }catch(e:any){error.value=e.message || "单据未保存，请重试";}finally{busy.value=false;}
}
async function download(row:Batch){
  const session=sessionGeneration();const url=resolveMobileFileUrl(`/api/real-estate/accounting/batches/${row.id}/export?legal=${encodeURIComponent(legal.value)}`);
  const header={Authorization:"Bearer "+String(uni.getStorageSync("sb_access_token") || ""),"X-Tenant-Id":String(uni.getStorageSync("sb_tenant_id") || "")};
  try{
    // #ifdef H5
    const result=await fetch(url,{headers:header});if(!result.ok || !result.headers.get("Content-Type")?.includes("csv"))throw new Error("凭证下载未获授权，请重新进入法人账簿");
    const blob=await result.blob();if(session!==sessionGeneration())return;
    const objectUrl=URL.createObjectURL(blob),link=document.createElement("a");link.href=objectUrl;link.download=row.batchNo+"-"+legal.value+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
    // #endif
    // #ifdef APP-PLUS
    const file=await uni.downloadFile({url,header});if(file.statusCode!==200 || session!==sessionGeneration())throw new Error("凭证下载未获授权");
    const namedFile=await new Promise<string>((resolve,reject)=>plus.io.resolveLocalFileSystemURL(file.tempFilePath,(entry:any)=>plus.io.requestFileSystem(plus.io.PRIVATE_DOC,fs=>entry.copyTo(fs.root,`房产凭证-${row.id}-${Date.now()}.csv`,(copy:any)=>resolve(copy.toLocalURL()),reject),reject),reject));
    if(session!==sessionGeneration())return;
    plus.runtime.openFile(namedFile,{},()=>{error.value="文件已导出，设备上没有可打开 CSV 的应用。";});
    // #endif
  }catch(e:any){error.value=e.message || "下载失败，请重试";}
}
onMounted(loadCompanies);
</script>
<template><view class="book">
  <text v-if="error" class="notice" role="alert">{{error}}</text><button v-if="error && !action" @click="loadCompanies">重新读取</button>
  <text v-if="busy && !legal">正在读取法人账簿…</text><text v-else-if="!legal && !error">当前岗位没有可对账的法人单据。</text>
  <template v-if="legal"><picker :disabled="busy" :range="names" :value="names.indexOf(legal)" @change="(e:any)=>{legal=names[Number(e.detail.value)];loadLedger();}"><view class="pick">法人　{{legal}}　›</view></picker>
    <picker mode="date" fields="month" :value="month" @change="(e:any)=>{month=e.detail.value;loadLedger();}"><view class="pick">账期　{{month}}　{{closed?'已关账':'开放记账'}}　›</view></picker>
    <view class="actions"><button :disabled="busy" @click="open('generate')">生成各法人凭证</button><button v-if="!closed" :disabled="busy" @click="open('close')">办理关账</button></view>
    <view v-if="action" class="edit"><text class="title">{{titles[action]}}</text><text>{{action==='generate'?'所有已授权法人':legal}} · {{selected?.settlementMonth || month}}</text>
      <input v-if="action!=='close'" v-model="reference" :maxlength="action==='generate'?64:80" :placeholder="action==='generate'?'凭证批次号':action==='send'?'本次交接编号':'外部回执号'"/>
      <picker v-if="action==='ack'" :range="['确认入账','退回']" :value="accepted?0:1" @change="(e:any)=>accepted=Number(e.detail.value)===0"><view class="pick">接收结果　{{accepted?'确认入账':'退回'}}　›</view></picker>
      <textarea v-if="action==='close' || action==='ack'" v-model="note" maxlength="250" :placeholder="action==='close'?'关账核对依据':'回执说明（可选）'"/>
      <view class="actions"><button :disabled="busy" @click="submit">确认登记</button><button @click="action=undefined">取消</button></view>
    </view>
    <text v-if="!busy && !batches.length">该法人在所选月份暂无凭证。</text>
    <view v-for="row in batches" :key="row.id" class="entry"><text class="title">{{row.batchNo}}</text><text>{{states[row.reconcileStatus] || row.reconcileStatus}}</text><text v-if="row.externalPostingRef">外部凭证 {{row.externalPostingRef}}</text>
      <view v-if="row.voucherKey" class="actions"><button :disabled="busy" @click="download(row)">导出凭证</button><button v-if="['READY','FAILED'].includes(row.reconcileStatus)" :disabled="busy" @click="open('send',row)">{{row.reconcileStatus==='FAILED'?'登记重送':'登记投递'}}</button><button v-if="row.reconcileStatus==='AWAITING_ACK'" :disabled="busy" @click="open('ack',row)">登记回执</button></view>
    </view><button v-if="more" :disabled="busy" @click="older">查看更早的凭证</button>
  </template>
</view></template>
<style scoped>.book,.edit,.entry{display:grid;gap:12px}.pick,.edit,.entry,.book input,.book textarea{box-sizing:border-box;border:1px solid #ccd6df;border-radius:6px;padding:12px}.book input{height:48px}.book textarea{width:100%;height:90px}.title{font-size:17px;font-weight:600}.actions{display:flex;flex-wrap:wrap;gap:8px}.book button{min-height:44px;font-size:15px;margin:0}.notice{color:#963b26}</style>
