<script setup lang="ts">
import {ref,watch,onMounted} from "vue";
import {ElMessage} from "element-plus";
import {http} from "@/api/http";
import ReLedgerPolicies from "./ReLedgerPolicies.vue";
import ReVoucherSources from "./ReVoucherSources.vue";
import {readVoucherTotals, voucherAmount, voucherStates} from "@/utils/re-vouchers";
import {localWorkDate} from "../../../../shared/real-estate/calendar";
type Batch={id:number;batchNo:string;legalEntityName:string;settlementMonth:string;reconcileStatus:string;voucherKey?:string;latestAttemptKey?:string;externalPostingRef?:string;totalsByCurrencyJson?:string;appliedPoliciesJson?:string};
type Period={month:string;status:string;evidence?:string};
const names=ref<string[]>([]),legal=ref(""),period=ref(localWorkDate().slice(0,7)),periods=ref<Period[]>([]),batches=ref<Batch[]>([]);
const busy=ref(false),dialog=ref<"close"|"dispatch"|"receipt"|undefined>(),selected=ref<Batch>(),note=ref(""),reference=ref(""),accepted=ref(true);
const errorMessage=ref("");
let revision=0;
const more=ref(false);
async function refresh(){
  const current=++revision,entity=legal.value;
  batches.value=[];periods.value=[];more.value=false;errorMessage.value="";if(!entity){busy.value=false;return;}busy.value=true;
  try{const [a,b]=await Promise.all([http.get("/real-estate/accounting/periods",{params:{legal:entity}}),http.get("/real-estate/accounting/batches",{params:{legal:entity,month:period.value}})]);
    if(current===revision){periods.value=a.data.data;batches.value=b.data.data;more.value=batches.value.length===100;}
  }catch(error){if(current===revision)errorMessage.value=error instanceof Error?error.message:"法人账期未能加载";}
  finally{if(current===revision)busy.value=false;}
}
async function older(){
  if(!more.value || busy.value)return;
  const current=revision;busy.value=true;errorMessage.value="";
  try{const result=await http.get("/real-estate/accounting/batches",{params:{legal:legal.value,month:period.value,beforeId:batches.value[batches.value.length-1].id}});
    if(current===revision){batches.value.push(...result.data.data);more.value=result.data.data.length===100;}
  }catch(error){if(current===revision)errorMessage.value=error instanceof Error?error.message:"更早的凭证未能加载";}
  finally{if(current===revision)busy.value=false;}
}
async function reload(){
  const current=++revision;
  busy.value=true;errorMessage.value="";
  try{
    const response=await http.get("/real-estate/accounting/companies");
    if(current!==revision)return;
    names.value=response.data.data;
    const next=names.value.includes(legal.value)?legal.value:(names.value[0] || "");
    if(next!==legal.value)legal.value=next;
    else await refresh();
  }catch(error){if(current===revision)errorMessage.value=error instanceof Error?error.message:"可核算法人未能加载";}
  finally{if(current===revision)busy.value=false;}
}
async function showBatch(entity:string,month:string){
  if(entity===legal.value && month===period.value)await refresh();
  else {legal.value=entity;period.value=month;}
}
defineExpose({reload,showBatch});
onMounted(reload);
watch([legal,period],refresh);
function open(kind:"close"|"dispatch"|"receipt",row?:Batch){dialog.value=kind;selected.value=row;reference.value="";note.value="";accepted.value=true;}
async function submit(){const row=selected.value;if(!reference.value.trim()&&dialog.value!=="close"){ElMessage.warning("请填写交接编号或外部回执号");return;}
  busy.value=true;try{
    if(dialog.value==="close"){if(!note.value.trim()){ElMessage.warning("请填写核对依据");return;}await http.post("/real-estate/accounting/periods/close",{legal:legal.value,month:period.value,evidence:note.value.trim()});}
    if(dialog.value==="dispatch"&&row) await http.post(`/real-estate/accounting/batches/${row.id}/deliveries`,{legal:legal.value,attemptKey:reference.value.trim()});
    if(dialog.value==="receipt"&&row) await http.post(`/real-estate/accounting/batches/${row.id}/ack`,{legal:legal.value,voucherKey:row.voucherKey,attemptKey:row.latestAttemptKey,accepted:accepted.value,externalRef:reference.value.trim(),note:note.value.trim()});
    dialog.value=undefined;ElMessage.success("已登记");await refresh();
  }finally{busy.value=false;}}
async function download(row:Batch){const {data}=await http.get(`/real-estate/accounting/batches/${row.id}/export`,{params:{legal:row.legalEntityName},responseType:"blob"});const a=document.createElement("a");a.href=URL.createObjectURL(data);a.download=row.batchNo+"-"+row.legalEntityName+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
</script>
<template>
  <div class="re-legal" v-loading="busy">
    <div class="re-toolbar"><h3>法人账期与凭证</h3><el-select v-model="legal" placeholder="选择法人" style="width:190px"><el-option v-for="n in names" :key="n" :label="n" :value="n"/></el-select><el-date-picker v-model="period" type="month" value-format="YYYY-MM" :clearable="false" style="width:140px"/>
      <span v-if="legal">{{periods.find(p=>p.month===period)?.status==="CLOSED"?"已关账":"开放记账"}}</span>
      <el-button v-if="legal && !errorMessage && periods.find(p=>p.month===period)?.status!=='CLOSED'" @click="open('close')">办理关账</el-button><el-button @click="reload">刷新</el-button></div>
    <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false"/>
    <el-table :data="batches" :empty-text="errorMessage ? '凭证未能显示，请点击刷新' : legal ? '该法人当月尚无凭证批次' : '当前范围没有具备完整核算权限的收款法人'">
      <el-table-column prop="batchNo" label="批次"/><el-table-column prop="settlementMonth" width="95" label="会计期间"/>
      <el-table-column label="实收净额 / 佣金"><template #default="{row}"><div v-for="t in readVoucherTotals(row.totalsByCurrencyJson)" :key="t.currency">{{voucherAmount(t.receipts,t.currency)}} / {{voucherAmount(t.commissions,t.currency)}}</div><span v-if="!readVoucherTotals(row.totalsByCurrencyJson).length">该批次未登记币种明细</span></template></el-table-column>
      <el-table-column label="入账状态"><template #default="{row}">{{voucherStates[row.reconcileStatus]||row.reconcileStatus}}<div v-if="row.externalPostingRef">{{row.externalPostingRef}}</div></template></el-table-column>
      <el-table-column label="来源"><template #default="{row}"><ReVoucherSources v-if="row.voucherKey" :batch="row"/><span v-else>历史汇总</span></template></el-table-column>
      <el-table-column label="适用政策"><template #default="{row}"><ReLedgerPolicies :snapshot="row.appliedPoliciesJson"/></template></el-table-column>
      <el-table-column label="办理" min-width="170"><template #default="{row}"><template v-if="row.voucherKey"><el-button link @click="download(row)">导出凭证</el-button><el-button link v-if="['READY','FAILED'].includes(row.reconcileStatus)" @click="open('dispatch',row)">{{row.reconcileStatus==='FAILED'?'登记重送':'登记投递'}}</el-button><el-button link v-if="row.reconcileStatus==='AWAITING_ACK'" @click="open('receipt',row)">登记回执</el-button></template></template></el-table-column>
    </el-table>
    <el-button v-if="more" :disabled="busy" @click="older">查看更早的凭证</el-button>
    <el-dialog :model-value="!!dialog" :title="dialog==='close'?'确认法人关账':dialog==='dispatch'?'登记凭证交接':'登记外部账簿回执'" width="450px" @close="dialog=undefined">
      <el-form label-position="top"><p>{{legal}} · {{selected?.settlementMonth || period}}</p>
        <el-form-item v-if="dialog==='receipt'" label="外部接收结果"><el-radio-group v-model="accepted"><el-radio :value="true">确认入账</el-radio><el-radio :value="false">退回</el-radio></el-radio-group></el-form-item>
        <el-form-item v-if="dialog!=='close'" :label="dialog==='receipt'?'外部回执号':'本次交接编号'"><el-input v-model="reference" maxlength="80"/></el-form-item>
        <el-form-item v-if="dialog!=='dispatch'" :label="dialog==='close'?'关账核对依据':'回执说明'"><el-input v-model="note" type="textarea" maxlength="250"/></el-form-item>
      </el-form><template #footer><el-button @click="dialog=undefined">取消</el-button><el-button type="primary" :loading="busy" @click="submit">确认登记</el-button></template>
    </el-dialog>
  </div>
</template>
<style scoped>.re-legal{margin-top:1rem}.re-toolbar{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.re-toolbar h3{margin:0 auto 0 0}</style>
