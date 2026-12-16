<template>
  <ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess"/>
  <view v-else class="estate-page re-mobile-page">
    <ReMobileNav active="finance" title="业绩与财务"/>

    <view class="re-tabs"><button v-for="s in sections" :key="s.key" class="re-tab" :class="{active:tab===s.key}" @click="activate(s.key)">{{s.label}}</button></view>
    <text v-if="loading && !ready" class="estate-load-hint re-meta" role="status">正在读取台账…</text>
    <view v-if="loadError" class="re-empty">{{ loadError }}<button @click="loadAll">重新加载</button></view>
    <view v-if="!loadError && ready && tab==='ledgers'" class="re-kpi-card">
      <text class="re-meta">累计佣金净额 · 个人退佣欠款 {{ deficits.length }} 笔</text>
      <text class="re-kpi-val">{{commissionTotals}}</text>
    </view>

    <view v-if="!loadError && ready && tab === 'ledgers'">
      <view v-if="!ledgers.length" class="re-empty">本人的交易尚未生成佣金明细。</view>
      <view v-for="l in ledgers" :key="l.id" class="re-card">
        <view class="re-card-top">
          <text class="re-title">明细 #{{ l.id }} · 成交单 #{{ l.orderId }}</text>
          <text class="re-badge">{{ formatField(l.settlementStatus) }}</text>
        </view>
        <text class="re-meta">
          {{ formatField(l.contributionRole) }} · {{ Number(l.commissionAmount || 0).toLocaleString("zh-CN") }} {{l.currency}} · 账期 {{ l.settlementMonth }}
        </text>
        <button v-if="l.orderId && paths.includes('contracts/orders')" class="re-btn re-secondary" @click="openOrder(l.orderId)">查看来源成交单</button>
        <button v-if="hasReAction('commission_self')" class="re-btn re-secondary" @click="openDisputeSheet(l.id)">针对本笔明细提出异议</button>
      </view>
    </view>

    <view v-if="!loadError && ready && tab === 'disputes'">
      <button v-if="hasReAction('commission_self')" class="re-btn re-primary" @click="activate('ledgers')">从本人佣金明细发起异议</button>
      <view v-if="!disputes.length" class="re-empty">当前没有可查看的佣金异议。</view>
      <view v-for="d in disputes" :key="d.id" class="re-card">
        <view class="re-card-top">
          <text class="re-title">异议 #{{ d.id }} · 原明细 #{{ d.ledgerId }}</text>
          <text class="re-badge">{{ formatField(d.disputeStatus) }}</text>
        </view>
        <text class="re-meta">{{ d.detailText }}</text><text v-if="d.financeReply" class="re-meta">复核意见　{{d.financeReply}}</text>
        <view v-if="hasReAction('commission_review') && d.disputeStatus === 'OPEN' && d.appellantUserId!==currentReUser()?.userId" class="re-actions">
          <button class="re-btn re-primary" @click="resolveDispute(d.id, true)">核准支持</button>
          <button class="re-btn re-secondary" @click="resolveDispute(d.id, false)">驳回</button>
        </view>
      </view>
    </view>

    <view v-if="!loadError && ready && tab==='disputes' && deficits.length" class="re-card"><text class="re-title">待抵扣欠款</text><text v-for="d in deficits" :key="d.id" class="re-meta">{{d.settlementMonth}} · 成交 #{{d.orderId}} · 待抵扣 {{d.remainingDeficitAmount}} 元 · {{d.triggerReason}}</text></view>
    <view v-if="!loadError && ready && tab === 'expenses'"><ReMobileWorkForm page-key="funds/expenses" :directory-paths="paths" @saved="loadAll"/>
      <view v-if="budgets.length" class="re-card"><text class="re-title">项目费用预算</text><text v-for="b in budgets" :key="b.id" class="re-meta">{{b.project}} · {{b.period}}　预算 {{b.budget}} {{b.currency}}　余额 {{b.remaining}}</text></view>
      <view v-if="!expenses.length" class="re-empty">目前没有已登记的项目直接费用。</view>
      <view v-for="e in expenses" :key="e.id" class="re-card">
        <view class="re-card-top">
          <text class="re-title">{{ e.expenseCategory }} · ¥{{ Number(e.amount || 0).toLocaleString("zh-CN") }}</text>
          <text class="re-badge">{{ formatField(e.approvalStatus) }}</text>
        </view>
        <text class="re-meta">{{ e.description }}</text>
        <view v-if="hasReAction('cash_review') && e.approvalStatus === 'PENDING' && e.applicantUserId!==currentReUser()?.userId" class="re-actions">
          <button class="re-btn re-primary" @click="approveExpense(e.id, true)">核准</button>
          <button class="re-btn re-secondary" @click="approveExpense(e.id, false)">驳回</button>
        </view>
      </view>
    </view>

    <view v-if="disputeTargetLedgerId" class="re-sheet-mask" @click="disputeTargetLedgerId = 0">
      <view class="re-sheet-body" @click.stop>
        <text class="re-title" style="display: block; margin-bottom: 10px">提交明细 #{{ disputeTargetLedgerId }} 异议</text>
        <textarea v-model="disputeText" class="re-textarea" placeholder="请写明带看凭证或应分配比例" />
        <view class="re-actions">
          <button class="re-btn re-secondary" @click="disputeTargetLedgerId = 0">取消</button>
          <text v-if="formIssue" role="alert">{{formIssue}}</text><button class="re-btn re-primary" :disabled="submitting" @click="submitDispute">确认提交</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { estateReadState } from "../../utils/re-read-state";
import { useEstatePageAccess } from "../../utils/re-page-access";
import ReAccessNotice from "../../components/real-estate/ReAccessNotice.vue";
import { onLoad } from "@dcloudio/uni-app";
import {formatField,reGet} from "../../utils/re-queues";
import {hasReAction, currentReUser,loadReDirectory,mobileWorkUrl} from "../../utils/re-navigation";
import ReMobileWorkForm from "../../components/real-estate/ReMobileWorkForm.vue";
import ReMobileNav from "../../components/real-estate/ReMobileNav.vue";
import { computed, ref } from "vue";
import {
  apiApproveReDirectExpense,
  apiCreateReCommissionDispute,
  apiListReCommissionDisputes,
  apiListReCommissionLedgers,
  apiListReDirectExpenses,
  apiListRePersonalDeficits,
  apiResolveReCommissionDispute
} from "../../api/real-estate";

const tab = ref<"ledgers" | "disputes" | "expenses">("ledgers");
type FinanceTab="ledgers"|"expenses"|"disputes";
const paths=ref<string[]>([]),budgets=ref<any[]>([]),loading=ref(false),submitting=ref(false),formIssue=ref("");
const record=ref<number>(),requested=ref<FinanceTab>("ledgers");
const sections=computed(()=>([{key:"ledgers",label:"我的佣金",path:"commissions/mine"},{key:"disputes",label:"异议与欠款",path:"commissions/disputes"},{key:"expenses",label:"项目费用",path:"funds/expenses"}] as const)
  .filter(x=>paths.value.includes(x.path) || x.key==="disputes" && paths.value.includes("commissions/mine")));
onLoad(params=>{const key=String(params?.tab || "");if(["ledgers","expenses","disputes"].includes(key))requested.value=key as FinanceTab;record.value=Number(params?.recordId)||undefined;});
function activate(key:FinanceTab){requested.value=key;record.value=undefined;disputeTargetLedgerId.value=0;void loadAll();}
function openOrder(id:number){uni.navigateTo({url:mobileWorkUrl("contracts","orders",id)});}
const ledgers = ref<any[]>([]);
const disputes = ref<any[]>([]);
const expenses = ref<any[]>([]);
const deficits = ref<any[]>([]);
const disputeTargetLedgerId = ref(0);
const disputeText = ref("");
const loadError = ref("");

const commissionTotals=computed(()=>{const amounts=new Map<string,number>();for(const r of ledgers.value)amounts.set(r.currency||"CNY",(amounts.get(r.currency||"CNY")||0)+Number(r.commissionAmount));return [...amounts].map(([c,n])=>n.toLocaleString("zh-CN")+" "+c).join(" · ")||"0 元";});

const ledgerState=estateReadState(), ready=ledgerState.ready;
let revision=0;
async function loadAll() {
  const v=++revision;const read=ledgerState.begin(requested.value,record.value);loading.value=true;loadError.value="";
  try {
    const groups=await loadReDirectory();if(!read.current())return;paths.value=groups.flatMap(d=>d.pages.map(p=>d.key+"/"+p.key));
    if(!sections.value.some(s=>s.key===requested.value))throw new Error("当前岗位没有这个台账的查看权限。");
    tab.value=requested.value;
    const me=Number(currentReUser()?.userId);
    if(tab.value==="ledgers"){
      const [ledger,deficit]=await Promise.all([apiListReCommissionLedgers(),apiListRePersonalDeficits()]);if(!read.current())return;
      ledgers.value=ledger.filter((r:any)=>Number(r.beneficiaryUserId)===me && (!record.value || r.id===record.value));deficits.value=deficit.filter((r:any)=>Number(r.beneficiaryUserId)===me);
    }else if(tab.value==="disputes"){
      const [rows,debt]=await Promise.all([apiListReCommissionDisputes(),apiListRePersonalDeficits()]);if(!read.current())return;
      disputes.value=rows.filter((r:any)=>!record.value || record.value===r.id);deficits.value=debt;
    }else{
      const [expense,budget]=await Promise.all([apiListReDirectExpenses(),reGet<{rows:any[]}>("work-pages/funds/expenses",{pageNo:1,size:100})]);if(!read.current())return;
      expenses.value=expense.filter((r:any)=>!record.value || record.value===r.id);budgets.value=budget.rows;
    }
    read.confirm();
  }catch(e:any){if(read.current()){ready.value=false;loadError.value=e.message || "未能读取台账，请重试";}}
  finally{if(v===revision)loading.value=false;}
}
function openDisputeSheet(ledgerId: number) {
  formIssue.value="";disputeTargetLedgerId.value = ledgerId;
  disputeText.value = "";
}

async function submitDispute() {
  if (!disputeTargetLedgerId.value || !disputeText.value.trim()) {
    uni.showToast({ title: "请填写异议依据", icon: "none" });
    return;
  }
  if(submitting.value)return;submitting.value=true;formIssue.value="";
  try{await apiCreateReCommissionDispute(disputeTargetLedgerId.value, "SPLIT_PCT_MISMATCH", disputeText.value.trim());
  disputeTargetLedgerId.value = 0;
  uni.showToast({ title: "佣金异议已提交", icon: "success" });
  requested.value="disputes";await loadAll();
  }catch(e:any){formIssue.value=e.message || "佣金异议未提交";}finally{submitting.value=false;}
}

async function resolveDispute(disputeId: number, upheld: boolean) {
  const reason=await uni.showModal({title:upheld?"核准佣金异议":"驳回佣金异议",editable:true,placeholderText:"填写核查依据"});
  if(!reason.confirm || !reason.content?.trim())return;
  let delta=0;
  if(upheld && hasReAction("commission_adjust")){
    const entry=await uni.showModal({title:"调账金额（元）",editable:true,placeholderText:"增加为正，扣回为负"});
    if(!entry.confirm)return;
    if(!entry.content?.trim() || !/^-?\d+(\.\d{1,2})?$/.test(entry.content.trim())){uni.showToast({title:"请输入有效金额",icon:"none"});return;}
    delta=Number(entry.content);
  }
  try{await apiResolveReCommissionDispute(disputeId, upheld, reason.content.trim(), delta);
  uni.showToast({ title: "异议处理完成", icon: "success" });
  await loadAll();}catch(e:any){uni.showToast({title:e.message || "异议处理失败",icon:"none"});}
}

async function approveExpense(expenseId: number, approved: boolean) {
  try{await apiApproveReDirectExpense(expenseId, approved);
  uni.showToast({ title: approved ? "已核准费用" : "已驳回费用", icon: "success" });
  await loadAll();}catch(e:any){uni.showToast({title:e.message || "费用处理失败",icon:"none"});}
}

const {state: estateAccess, check: retryAccess} = useEstatePageAccess("finance", loadAll);
</script>

<style scoped>
.re-tabs { display: flex; gap: 6px; padding: 4px; border-radius: 12px; background: #eaf0f7; margin-bottom: 12px; }
.re-tab { flex: 1; font-size: 13px; height: 36px; min-height: 36px; border-radius: 9px; background: transparent; color: #475569; font-weight: 600; display: flex; align-items: center; justify-content: center; line-height: 1; margin: 0; }
.re-tab.active { background: #fff; color: #1d4ed8; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06); }
.re-tab::after, .re-btn::after { border: none; }
.re-kpi-card { background: linear-gradient(135deg, #eff6ff 0%, #f8fbff 100%); border: 1px solid #bfdbfe; border-radius: 16px; padding: 14px 16px; margin-bottom: 12px; color: var(--ios-text-primary); }
.re-kpi-card .re-meta { color: #475569; margin-bottom: 4px; }
.re-kpi-val { font-size: 24px; font-weight: 800; color: #1d4ed8; display: block; margin-top: 2px; font-variant-numeric: tabular-nums; }
.re-card { background: #fff; border: 1px solid #e7edf5; border-radius: 16px; padding: 14px; margin-bottom: 10px; box-shadow: 0 4px 12px rgba(15, 23, 42, 0.03); }
.re-card-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.re-title { font-size: 15px; font-weight: 700; color: #0f172a; }
.re-badge { font-size: 11.5px; font-weight: 600; background: #eff6ff; color: #1d4ed8; padding: 2px 8px; border-radius: 999px; }
.re-meta { display: block; font-size: 13px; color: #64748b; margin-bottom: 8px; }
.re-actions { display: flex; gap: 8px; margin-top: 6px; }
.re-btn { flex: 1; font-size: 13px; font-weight: 600; height: 38px; min-height: 38px; border-radius: 10px; display: flex; align-items: center; justify-content: center; line-height: 1; margin: 6px 0 0; }
.re-primary { background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff; }
.re-secondary { background: #eff6ff; color: #1d4ed8; border: 1px solid #dbeafe; }
.re-empty { text-align: center; color: #64748b; font-size: 13.5px; background: rgba(255, 255, 255, 0.92); border: 1px solid #e7edf5; border-radius: 16px; padding: 28px 16px; margin-top: 10px; }
.re-sheet-mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: flex-end; z-index: 999; }
.re-sheet-body { width: 100%; background: #fff; border-radius: 20px 20px 0 0; padding: 18px 16px calc(24px + env(safe-area-inset-bottom)); }
.re-textarea { width: 100%; border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px; margin-bottom: 12px; box-sizing: border-box; font-size: 14px; background: #f8fafc; }
</style>
