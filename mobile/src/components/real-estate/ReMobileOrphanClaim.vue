<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, ref} from "vue";
import {apiClaimReOrphanDeal, apiGetRealEstateOpportunityDetail, apiListRealEstateOpportunities,
  apiReviewReOrphanDeal, type MobileOrphanDeal} from "../../api/real-estate";
import {hasReAction} from "../../utils/re-navigation";
import ReTradeChoice from "./ReTradeChoice.vue";
import type {Choice} from "./ReTradeChoice.vue";

const props=defineProps<{deal:MobileOrphanDeal;initialOpportunityId?:number}>();
const emit=defineEmits<{saved:[]}>();
const canClaim=computed(()=>["UNCLAIMED","REJECTED"].includes(props.deal.claimStatus) && hasReAction("trade"));
const canReview=computed(()=>props.deal.claimStatus==="CLAIM_PENDING" && props.deal.canReview===true && hasReAction("team"));
const previous=computed(()=>props.deal.claimStatus==="REJECTED");
const choices=ref<Choice[]>([]), selected=ref<Choice>(), disclosedName=ref("");
const evidence=ref(""),issue=ref(""),loading=ref(false),saving=ref(false);
let searchVersion=0,active=true;
onBeforeUnmount(()=>{active=false;searchVersion++;});

async function findCustomers(keyword="") {
  const version=++searchVersion;
  loading.value=true;issue.value="";
  try {
    const rows=await apiListRealEstateOpportunities({keyword});
    if(version!==searchVersion)return;
    choices.value=rows.filter(row=>!row.summaryRestricted).map(row=>({id:row.id,label:row.title,note:row.opportunityCode}));
  } catch(e:any) {
    if(version===searchVersion)issue.value=e.message || "未能读取可认领的客户。";
  } finally {
    if(version===searchVersion)loading.value=false;
  }
}
const options=computed(()=>selected.value && !choices.value.some(c=>c.id===selected.value!.id)?[selected.value,...choices.value]:choices.value);
function choose(id:number){selected.value=options.value.find(c=>c.id===id);}
onMounted(async()=>{
  if(canClaim.value)void findCustomers();
  const disclosed=props.deal.claimOpportunityId;
  const id=disclosed || (canClaim.value && props.initialOpportunityId);
  if(!id)return;
  try {
    const row=await apiGetRealEstateOpportunityDetail(id);
    if(!active || row.summaryRestricted)return;
    if(disclosed)disclosedName.value=row.title;
    if(canClaim.value && !selected.value)selected.value={id:row.id,label:row.title,note:row.opportunityCode};
  } catch {
    // The receipt may disclose an opportunity number even when its full customer file is outside this role.
  }
});
async function submit(){
  if(!canClaim.value || saving.value || !selected.value || !evidence.value.trim())return;
  saving.value=true;issue.value="";
  try {
    await apiClaimReOrphanDeal(props.deal.id,selected.value.id,evidence.value.trim());
    if(active){uni.showToast({title:"已提交成交认领",icon:"none"});emit("saved");}
  } catch(e:any) {if(active)issue.value=e.message || "提交失败，请核对单据后重试。";}
  finally {if(active)saving.value=false;}
}
async function review(approved:boolean){
  if(!canReview.value || saving.value)return;
  saving.value=true;issue.value="";
  try {
    const verb=approved?"核准":"退回";
    const reply=await uni.showModal({title:verb+"成交认领",content:props.deal.externalDealRef+" · "+props.deal.unitLabel,
      confirmText:"确认"+verb,cancelText:"取消"});
    if(!active || !reply.confirm || !canReview.value)return;
    await apiReviewReOrphanDeal(props.deal.id,approved);
    if(active){uni.showToast({title:approved?"已核准成交归属":"已退回，可补证重领",icon:"none"});emit("saved");}
  } catch(e:any) {if(active)issue.value=e.message || "复核失败，请重新读取单据。";}
  finally {if(active)saving.value=false;}
}
</script>

<template><view class="orphan-claim">
  <text v-if="deal.buyerMaskedName">买方称谓　{{deal.buyerMaskedName}}</text>
  <text v-if="deal.claimOpportunityId">归属机会　{{disclosedName || '机会 #'+deal.claimOpportunityId}}</text>
  <text v-if="deal.claimEvidence" class="claim-evidence">{{previous?'上次认领佐证':'认领佐证'}}　{{deal.claimEvidence}}</text>
  <text v-if="deal.claimStatus!=='UNCLAIMED' && !deal.claimOpportunityId && !deal.claimEvidence" class="claim-hint">当前岗位仅可查看成交摘要。</text>
  <template v-if="canClaim">
    <ReTradeChoice label="实际成交客户" :options="options" :model-value="selected?.id" :loading="loading" remote @search="findCustomers" @update:model-value="choose"/>
    <label class="claim-input">{{previous?'补充认领佐证':'认领佐证'}}
      <textarea v-model="evidence" maxlength="256" :aria-label="previous?'补充认领佐证':'认领佐证'" placeholder="填写报备号、带看签收单或签约凭据"/>
    </label>
    <button type="primary" :disabled="saving || !selected || !evidence.trim()" @click="submit">{{previous?'重新提交认领':'提交成交认领'}}</button>
  </template>
  <view v-if="canReview" class="review-choices">
    <button type="primary" :disabled="saving" @click="review(true)">核准归属</button>
    <button :disabled="saving" @click="review(false)">退回补证</button>
  </view>
  <text v-if="issue" class="claim-error" role="alert">{{issue}}</text>
</view></template>

<style scoped>
.orphan-claim,.claim-input{display:grid;gap:8px}.claim-evidence{white-space:pre-wrap;overflow-wrap:anywhere}
.claim-hint{color:var(--ios-text-secondary,#566575)}.claim-error{color:var(--ios-danger,#a32728)}
.review-choices{display:flex;gap:8px;flex-wrap:wrap}.orphan-claim button{margin:0;min-height:44px;font-size:15px}
.claim-input textarea{box-sizing:border-box;width:100%;min-height:78px;height:78px;padding:9px;border:1px solid var(--ios-border,#b9c6d2);border-radius:6px}
</style>
