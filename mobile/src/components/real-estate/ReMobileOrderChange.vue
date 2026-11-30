<script setup lang="ts">
import {computed,ref} from "vue";
import ReTradeChoice from "./ReTradeChoice.vue";
import {reGet,rePost} from "../../utils/re-queues";
import {hasReAction} from "../../utils/re-navigation";
import {apiTradeRoomOptions} from "../../api/real-estate";
const props=defineProps<{order:Record<string,any>}>();
const emit=defineEmits<{saved:[]}>();
const mode=ref(""),reason=ref(""),agreement=ref(""),deadline=ref(""),method=ref(""),room=ref<number>(),target=ref<any[]>([]),busy=ref(false),error=ref(""),amendment=ref<any>(),readBusy=ref(false);
const payment:Record<string,string>={FULL:"一次性付款",COMMERCIAL_LOAN:"商业贷款",PROVIDENT_FUND:"公积金贷款",COMBINED_LOAN:"组合贷款"};
const actions=computed(()=>props.order.pendingAmendmentId?[["review","查看变更申请"]]:props.order.orderStatus==="SWAP_PENDING"?(hasReAction("team")?[["decide","复核换房"]]:[]):["SUBSCRIBED","SIGNED"].includes(props.order.orderStatus)?
[...(props.order.orderStatus==="SUBSCRIBED"?[["swap","申请换房"]]:[]),["payment","变更付款方式"],["EXTEND","申请延期"],["MUTUAL_CANCEL","申请退订"],["FORFEIT_DEPOSIT","办理违约定金"]]:[]);
let seq=0;
async function searchRooms(q:string){const v=++seq;readBusy.value=true;try{const rows=await apiTradeRoomOptions(props.order.projectId,{keyword:q,size:100});if(v===seq)target.value=rows.filter(r=>r.id!==props.order.unitId && r.unitStatus==="AVAILABLE" && !r.externalConflictFlag && !r.stale).map(r=>({id:r.id,label:r.unitLabel,note:r.totalPrice+" "+r.currency}));}catch(e:any){if(v===seq)error.value=e.message;}finally{if(v===seq)readBusy.value=false;}}
async function open(action:string){mode.value=action;error.value="";reason.value="";agreement.value="";method.value="";deadline.value="";room.value=undefined;amendment.value=undefined;
  if(action==="swap")await searchRooms("");
  if(action==="review"){try{amendment.value=await reGet("orders/"+props.order.id+"/amendment");}catch(e:any){error.value=e.message;}}
}
async function save(yes=true){
  if(busy.value)return;const action=mode.value;
  if(action==="swap" && !room.value || action==="payment" && !method.value || action==="EXTEND" && !deadline.value){error.value="请补全本次申请的必要信息。";return;}
  if(action!=="swap" && !reason.value.trim()){error.value="请填写申请或复核依据。";return;}
  if(!["swap","review","decide"].includes(action) && props.order.orderStatus==="SIGNED" && !agreement.value.trim()){error.value="请关联已签署的补充或解除协议。";return;}
  const path="orders/"+props.order.id+"/";busy.value=true;error.value="";
  try{
    if(action==="review")await rePost(path+"amendments/"+amendment.value.id+"/review",{approved:yes,evidence:reason.value.trim()});
    else if(action==="decide")await rePost(path+"swap/decide",{approved:yes,reason:reason.value.trim()});
    else if(action==="swap")await rePost(path+"swap/initiate",{targetUnitId:room.value});
    else if(action==="payment")await rePost(path+"modify",{paymentMethod:method.value,reason:reason.value.trim(),signedAgreement:agreement.value||undefined});
    else await rePost(path+"breach",{action,reason:reason.value.trim(),signedAgreement:agreement.value||undefined,newDeadline:action==="EXTEND"?deadline.value:undefined});
    mode.value="";uni.showToast({title:action==="review" || action==="decide"?"复核已保存":"申请已提交",icon:"success"});emit("saved");
  }catch(e:any){error.value=e.message || "申请未保存";}finally{busy.value=false;}
}
</script>
<template><view class="order-changes"><view class="buttons"><button v-for="a in actions" :key="a[0]" @click="open(a[0])">{{a[1]}}</button></view>
<view v-if="mode" class="entry"><text>{{actions.find(a=>a[0]===mode)?.[1]}} · {{order.orderNo}}</text>
  <ReTradeChoice v-if="mode==='swap'" v-model="room" label="同项目可售目标房号" :options="target" remote :loading="readBusy" @search="searchRooms"/>
  <picker v-if="mode==='payment'" :range="Object.values(payment)" @change="method=Object.keys(payment)[Number($event.detail.value)]"><view class="pick">{{payment[method]||'选择新付款方式'}}　›</view></picker>
  <picker v-if="mode==='EXTEND'" mode="date" :value="deadline" @change="deadline=$event.detail.value"><view class="pick">{{deadline||'选择新的签约截止日'}}　›</view></picker>
  <text v-if="amendment">申请依据　{{amendment.reason}}</text>
  <label v-if="mode!=='swap'">办理依据<input v-model="reason" aria-label="办理依据" maxlength="300"/></label>
  <label v-if="order.orderStatus==='SIGNED' && !['review','decide'].includes(mode)">补充或解除协议编号<input v-model="agreement" aria-label="协议编号" maxlength="200"/></label>
  <text v-if="error" role="alert">{{error}}</text><view class="buttons"><button :disabled="busy" @click="mode=''">收起</button>
    <template v-if="mode==='review' || mode==='decide'"><template v-if="hasReAction('team') && (mode==='decide' || amendment)"><button :disabled="busy" @click="save(true)">批准</button><button :disabled="busy" @click="save(false)">驳回</button></template></template>
    <button v-else :disabled="busy" @click="save()">提交申请</button>
  </view>
</view></view></template><style scoped>.entry{display:grid;gap:8px;border-left:2px solid var(--ios-primary);padding:8px}.buttons{display:flex;flex-wrap:wrap;gap:6px}.buttons button,.pick{margin:0;min-height:44px;font-size:14px;line-height:44px;padding:0 8px;color:var(--ios-primary-dark)}.entry input{box-sizing:border-box;width:100%;height:44px;padding:0 6px;border:1px solid var(--ios-glass-border-subtle)}</style>
