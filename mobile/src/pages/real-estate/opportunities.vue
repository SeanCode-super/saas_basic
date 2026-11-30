<template>
  <ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess"/>
  <view v-else class="estate-page re-mobile-page">
    <ReMobileNav active="opportunities" title="客户与购房需求"/>
    <view class="re-mobile-header">
      <text class="re-mobile-title">{{linkedRecord ? "客户档案" : "购房家庭机会"}}</text>
      <button v-if="linkedRecord" class="re-add-btn" @click="go(mobileWorkUrl('customers','opportunities'))">客户列表</button>
      <button v-else-if="hasReAction('create')" class="re-add-btn" @click="showCreate = !showCreate">
        {{ showCreate ? "收起建档" : "+ 新建机会" }}
      </button>
    </view>

    <template v-if="!linkedRecord">
    <view class="re-search-row">
      <input
        v-model="keyword"
        class="re-search-input"
        placeholder="搜索机会编号 / 标题 / 电话"
        @confirm="loadList"
      />
      <button class="re-search-btn" @click="loadList">查询</button>
    </view>

    <view v-if="showCreate" class="re-create-card">
      <picker v-if="crmCustomer && familyOptions.length>1" :range="familyOptions" range-key="label" @change="familyChoice=Number($event.detail.value)"><view class="re-input">{{familyChoice==null?"根据已有需求选择家庭":familyOptions[familyChoice]?.label}}</view></picker>
      <text class="form-section-heading">客户资料</text>
      <label class="estate-field"><text>客户称呼</text><input v-model="form.customerSalutation" class="re-input" placeholder="如陈女士" /></label>
      <label class="estate-field"><text>联系电话</text><input v-model="form.customerMobile" class="re-input" placeholder="可后补" /></label>
      <label class="estate-consent"><text>客户已口头同意联系与选房</text><switch :checked="form.contactConsent" @change="form.contactConsent = Boolean($event.detail.value)" /></label>
      <picker :range="originChannels" range-key="label" @change="form.sourceType=originChannels[Number($event.detail.value)].value"><view class="re-input">获客渠道　{{originLabel(form.sourceType)}}　›</view></picker>
      <label class="estate-field"><text>来源说明</text><input v-model="form.originalSource" class="re-input" placeholder="选填"/></label>
      <text class="form-section-heading">购房意向</text>
      <label class="estate-field"><text>购房计划</text><input v-model="form.title" class="re-input" placeholder="如城南三房改善" /></label>
      <label class="estate-field"><text>预算上限（元）</text><input v-model="form.budget" class="re-input" type="digit" placeholder="选填" /></label>
      <label class="estate-field"><text>户型要求</text><input v-model="form.bedrooms" class="re-input" placeholder="如三室" /></label>
      <picker :range="productTypes" @change="form.product = productTypes[Number($event.detail.value)]"><view class="re-input">产品类型　{{ form.product || '不限' }}　›</view></picker>
      <view class="area-range">
        <label class="estate-field"><text>最小面积（㎡）</text><input v-model="form.minArea" class="re-input" type="digit" placeholder="不限" /></label>
        <label class="estate-field"><text>最大面积（㎡）</text><input v-model="form.maxArea" class="re-input" type="digit" placeholder="不限" /></label>
      </view>
      <text class="form-section-heading">家庭成员</text>
      <view v-for="(m, idx) in form.extraMembers" :key="idx" class="re-member-block">
        <input v-model="m.salutation" class="re-input" placeholder="同住成员称谓（无须电话，如：母亲）" />
        <input v-model="m.preference" class="re-input" placeholder="成员要求（如：电梯直达车库）" />
      </view>
      <button class="re-add-member-btn" @click="addMember">+ 添加家庭成员</button>
      <text class="form-section-heading">意向项目</text>
      <input v-model="projectKeyword" class="re-input" placeholder="搜索意向楼盘案名或编码（选填）" @confirm="findProjects"/><button class="re-chip" @click="findProjects">查找楼盘</button>
      <picker v-if="projectChoices.length" :range="projectChoices" range-key="projectName" @change="pickProject"><view class="re-input">添加意向楼盘　›</view></picker><text v-if="projectMessage">{{projectMessage}}</text>
      <button v-for="p in chosenProjects" :key="p.projectCode" class="re-chip" @click="chosenProjects=chosenProjects.filter(v=>v.projectCode!==p.projectCode)">{{p.projectName}}　移除</button>
      <view class="re-switch-row">
        <text>向直属经理仅共享摘要</text>
        <switch :checked="form.summaryOnly" @change="onSummarySwitch" />
      </view>
      <button class="re-submit-btn" :disabled="submitting" @click="submitCreate">保存客户档案</button>
    </view>

    <view v-if="listBusy && !listReady" class="estate-load-hint re-empty" role="status">正在读取购房机会…</view>
    <view v-else-if="listIssue" class="re-empty" role="alert">{{listIssue}}<button size="mini" @click="readPage(attemptedPage)">重新读取</button></view>
    <view v-else-if="listReady && !list.length && !showCreate" class="re-empty">
      <text>{{keyword.trim() ? "没有匹配的购房机会" : "暂无购房机会"}}</text>
    </view>

    <button v-for="item in list" :key="item.id" class="re-card demand-list-item" @click="openDemand(item.id)">
      <view class="re-card-top">
        <text class="re-card-title">{{ item.title }}</text>
        <text class="re-badge" :class="item.summaryRestricted ? 'is-private' : 'is-public'">
          {{ item.visibilityScope === "SUMMARY_ONLY" ? "仅摘要" : "公开" }}
        </text>
      </view>
      <text class="re-meta">编号：{{ item.opportunityCode }} · 阶段：{{ opportunityStageLabel(item.stage) }}</text>
      <text class="re-meta">责任人：{{ item.ownerUserName }}</text>
    </button>

    <button v-if="hasMore && !listIssue" class="more-demands" :disabled="listBusy" @click="readPage(listPage+1)">{{listBusy?"正在读取…":"加载更多购房机会"}}</button>
    </template>
    <view v-if="linkedRecord && !selectedDetail" class="re-empty"><text>{{detailIssue || "正在读取客户档案…"}}</text><button v-if="detailIssue" size="mini" @click="openDetail(linkedRecord)">重新读取</button></view>
    <view v-if="selectedDetail" class="re-detail-card">
      <text class="re-detail-title">{{ selectedDetail.title }}</text>
      <text class="re-meta">
        家庭成员：{{ selectedDetail.summaryRestricted ? "已按仅摘要裁剪" : (selectedDetail.familyMembers || []).map((m: any) => m.salutation).join("、") }}
      </text>
      <view v-if="!selectedDetail.summaryRestricted" class="re-detail-block">
        <view v-if="matchIssue" class="re-meta" role="alert">{{matchIssue}}<button size="mini" @click="openDetail(selectedDetail.id)">重新读取房源推荐</button></view>
        <view v-if="latestMatch" class="re-member-form">
          <text class="re-card-title">符合家庭需求的房源</text>
          <text v-if="latestMatch.status !== 'ACTIVE'" class="re-meta">{{ latestMatch.invalidReason || '房态或需求已更新' }}</text>
          <template v-else>
            <text v-for="m in latestMatch.topRecommendations" :key="m.unit.id" class="re-meta">{{ m.projectName }} · {{ m.unit.unitLabel }} · {{ m.unit.totalPrice }} 元</text>
            <text v-if="!latestMatch.topRecommendations.length" class="re-meta">目前没有符合条件的房源。</text>
          </template>
          <text v-for="q in latestMatch.followUpQuestions" :key="q" class="re-meta">{{ q }}</text>
        </view>
        <ReMobileFollowUpHistory :key="selectedDetail.id" :opportunity-id="selectedDetail.id"/>
        <view v-for="m in selectedDetail.familyMembers || []" :key="m.id" class="re-member-row">
          <text class="re-meta">{{ m.salutation }} · {{ revealedPhones[m.id] || m.mobileMasked || "未留电话" }}</text>
          <button v-if="m.hasMobile && !revealedPhones[m.id]" class="re-mini-btn" @click="revealPhone(m.id)">查看明文</button>
        </view>
        <view class="re-member-form">
          <input v-model="editOppTitle" class="re-input" placeholder="修改购房计划标题" />
          <input v-model="editOppNextAction" class="re-input" placeholder="下一步跟进计划" />
          <button class="re-toggle-btn" @click="submitEditOpportunity">保存需求修改</button>
        </view>
        <view class="re-member-form">
          <input v-model="newMemberName" class="re-input" placeholder="补充成员称谓（如：女儿）" />
          <input v-model="newMemberMobile" class="re-input" placeholder="成员手机号（可选）" />
        <label v-if="newMemberMobile.trim()"><switch :checked="memberConsent" @change="memberConsent=Boolean($event.detail.value)"/>该成员本人已同意留存电话并联系</label>
          <button class="re-toggle-btn" @click="submitAddMember">+ 添加成员</button>
        </view>
        <view class="re-member-form">
          <input v-model="newPrefContent" class="re-input" placeholder="补充家庭购房要求（如：南北通透低公摊）" />
          <button class="re-toggle-btn" @click="submitAddPreference">+ 记录购房诉求</button>
        </view>
      </view>
      <view style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px">
        <button v-if="!selectedDetail.summaryRestricted" class="re-toggle-btn" @click="togglePrivacy">
          {{ selectedDetail.visibilityScope === "SUMMARY_ONLY" ? "改为公开详情" : "改为仅共享摘要" }}
        </button>
        <text>最初获客渠道 · {{originLabel(selectedDetail.originChannel)}}</text><text v-if="selectedDetail.originalSource && selectedDetail.originalSource!==selectedDetail.originChannel && selectedDetail.originalSource!=='UNKNOWN'">{{selectedDetail.originalSource}}</text>
        <button v-if="!selectedDetail.summaryRestricted && hasReAction('trade')" @click="openQuote(selectedDetail.id)">为客户报价</button>
        <button v-if="selectedDetail.primaryCustomerId && !selectedDetail.summaryRestricted" @click="openCrm({tab:'all',customerId:selectedDetail.primaryCustomerId})">查看 CRM 客户</button>
        <button v-if="hasReAction('followup') && !selectedDetail.summaryRestricted" @click="openFollowup(selectedDetail.id)">记跟进</button>
        <button v-if="hasReAction('pool') && !selectedDetail.summaryRestricted" class="re-drop-btn" @click="openDrop">交出这条购房需求</button>
      </view>
      <AppModal v-model:visible="dropVisible" title="交出这条购房需求" confirm-text="确认交接" :loading="dropping" @confirm="dropToPool">
        <text>{{ selectedDetail.title }} · {{ selectedDetail.opportunityCode }}</text>
        <picker :range="poolChoices" range-key="poolName" @change="poolIndex=Number($event.detail.value)"><view class="re-input">目标公海 · {{ poolChoices[poolIndex]?.poolName || '请选择' }}</view></picker>
        <input v-model="dropReason" class="re-input" placeholder="交接原因（必填）"/>
        <textarea v-model="dropNotes" class="re-input" placeholder="待办事项（每行一项）"/>
        <picker :range="teamChoices" range-key="label" @change="delegateId=String(teamChoices[Number($event.detail.value)].id)">
          <view class="re-input">预约接办人 · {{teamChoices.find(u=>u.id===Number(delegateId))?.label || '有未完预约时请选择'}}</view>
        </picker>
        <text v-if="dropError">{{ dropError }}</text>
      </AppModal>
    </view>
  </view>
</template>

<script setup lang="ts">
import { estateReadState } from "../../utils/re-read-state";
import { estateAccessDenied } from "../../utils/re-navigation";
import { opportunityStageLabel } from "../../../../shared/real-estate/follow-up-history";
import { useEstatePageAccess } from "../../utils/re-page-access";
import ReAccessNotice from "../../components/real-estate/ReAccessNotice.vue";
import AppModal from "../../components/ui/AppModal.vue";
import { openCrm } from "../../utils/crm-navigation";
import { demandHandover, type PoolChoice } from "../../../../shared/real-estate/crm";
function openFollowup(id:number) { uni.navigateTo({url:mobileWorkUrl("visits","followups")+"&opportunityId="+id}); }
function openQuote(id:number){uni.navigateTo({url:mobileWorkUrl("contracts","quotes")+"&intent=quote&opportunityId="+id});}

import {hasReAction,mobileWorkUrl} from "../../utils/re-navigation";
import {entrySubmissionKey,originChannels,originLabel,type CandidateProject} from "../../../../shared/real-estate/opportunity-entry";
import ReMobileFollowUpHistory from "../../components/real-estate/ReMobileFollowUpHistory.vue";
import ReMobileNav from "../../components/real-estate/ReMobileNav.vue";
import { computed, onMounted, reactive, ref,watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
const linkedRecord=ref<number>(),detailIssue=ref("");
const crmCustomer = ref<number>();
onLoad(params=>{
  const id=Number(params?.recordId);
  if(Number.isSafeInteger(id) && id>0) linkedRecord.value=id;
  if(Number(params?.customerId)>0) {
    crmCustomer.value=Number(params?.customerId);
    form.customerSalutation=String(params?.salutation || "");
    showCreate.value=params?.intent==="create" && hasReAction("create");
  }
});
import {
  apiAddReFamilyMember,
  apiAddRePreference,
  apiCreateRealEstateOpportunity,
  apiDropReOpportunityToPool,
  apiListDemandPools,
  apiListReTeamUsers,
  apiGetRealEstateOpportunityDetail,
  apiListRealEstateOpportunities,
  apiListReRecommendations,
  apiListReProjects,
  apiRevealReMemberPhone,
  apiUpdateRealEstateOpportunity,
  apiUpdateRealEstateVisibility,
  type MobileReOpportunitySummary
} from "../../api/real-estate";

const keyword = ref("");
const list = ref<MobileReOpportunitySummary[]>([]);
const showCreate = ref(false);
const familyOptions=computed(()=>Array.from(new Map(list.value.filter(row=>row.familyId).map(row=>[row.familyId,{id:row.familyId,label:row.title+" · 家庭 "+row.familyId}])).values()));
const familyChoice=ref<number>();
const projectKeyword=ref(""),projectChoices=ref<CandidateProject[]>([]),chosenProjects=ref<CandidateProject[]>([]),projectMessage=ref("");
let searchNumber=0,nextEntryKey=entrySubmissionKey();
async function findProjects(){const n=++searchNumber;try{const data=await apiListReProjects({keyword:projectKeyword.value.trim(),size:50});if(n===searchNumber){projectChoices.value=data;projectMessage.value=data.length?"":"没有找到该楼盘";}}catch{if(n===searchNumber){projectChoices.value=[];projectMessage.value="暂时无法读取楼盘，可稍后补录";}}}
function pickProject(e:any){const p=projectChoices.value[Number(e.detail.value)];if(p && !chosenProjects.value.some(x=>x.projectCode===p.projectCode))chosenProjects.value.push(p);}
watch(showCreate,v=>{if(v)void findProjects();});
const submitting = ref(false);
const selectedDetail = ref<any>(null);
const latestMatch = ref<any>();
const matchIssue=ref("");
const revealedPhones = reactive<Record<number, string>>({});
const editOppTitle = ref("");
const editOppNextAction = ref("");
const newMemberName = ref("");
const newMemberMobile = ref("");
const memberConsent=ref(false);
const newPrefContent = ref("");

function go(url: string) {
  uni.redirectTo({ url });
}

async function submitEditOpportunity() {
  if (!selectedDetail.value || !editOppTitle.value.trim()) return;
  const current = detailRequest;
  const updated = await apiUpdateRealEstateOpportunity(selectedDetail.value.id, {
    title: editOppTitle.value.trim(),
    nextAction: editOppNextAction.value.trim() || undefined,
    expectedVersion: selectedDetail.value.version
  });
  if (current !== detailRequest) return;
  selectedDetail.value = updated;
  uni.showToast({ title: "需求已保存", icon: "success" });
  await loadList();
}

async function revealPhone(memberId: number) {
  try {
    revealedPhones[memberId]=(await apiRevealReMemberPhone(memberId)).mobile || "";
  } catch(error:any) {
    if (!String(error?.message).includes("身份验证器核验")) return;
    const input=await uni.showModal({title:"核验本次查号",editable:true,placeholderText:"身份验证器的六位动态码"});
    if (input.confirm && /^\d{6}$/.test(input.content || "")) revealedPhones[memberId]=(await apiRevealReMemberPhone(memberId,input.content)).mobile || "";
  }
}

async function submitAddMember() {
  if (!selectedDetail.value || !newMemberName.value.trim()) return;
  const current = detailRequest;
  const updated = await apiAddReFamilyMember(selectedDetail.value.id, {
    salutation: newMemberName.value.trim(),
    mobile: newMemberMobile.value.trim() || undefined, contactConsentMethod:memberConsent.value?"ORAL_CONFIRMED":undefined
  });
  if (current !== detailRequest) return;
  selectedDetail.value = updated;
  newMemberName.value = "";
  newMemberMobile.value = "";memberConsent.value=false;
  uni.showToast({ title: "成员已添加", icon: "success" });
}

async function submitAddPreference() {
  if (!selectedDetail.value || !newPrefContent.value.trim()) return;
  const current = detailRequest;
  const updated = await apiAddRePreference(selectedDetail.value.id, {
    category: "CUSTOM",
    requirementLevel: "PREFERRED",
    content: newPrefContent.value.trim(),
    isJointRequirement: true
  });
  if (current !== detailRequest) return;
  selectedDetail.value = updated;
  newPrefContent.value = "";
  uni.showToast({ title: "家庭诉求已记录", icon: "success" });
}

const dropVisible = ref(false), dropping = ref(false), poolChoices = ref<PoolChoice[]>([]), poolIndex = ref(-1);
const dropReason = ref(""), dropNotes = ref(""), delegateId = ref(""), dropError = ref("");
const teamChoices=ref<{id:number;label:string}[]>([]);
async function openDrop() {
  dropReason.value = dropNotes.value = delegateId.value = dropError.value = "";
  poolChoices.value = []; poolIndex.value = -1; dropVisible.value = true;
  teamChoices.value=[];
  void apiListReTeamUsers().then(rows=>{teamChoices.value=rows;}).catch(()=>{});
  try {
    poolChoices.value = await apiListDemandPools();
    if (poolChoices.value.length === 1) poolIndex.value = 0;
    if (!poolChoices.value.length) dropError.value = "当前岗位没有可投送的公海，请联系门店管理员";
  } catch (error: any) { dropError.value = error.message || "无法读取目标公海"; }
}
async function dropToPool() {
  if (!selectedDetail.value || dropping.value) return;
  const current = detailRequest;
  dropping.value = true;
  try {
    await apiDropReOpportunityToPool(selectedDetail.value.id, demandHandover(poolChoices.value[poolIndex.value]?.id,
      dropReason.value, dropNotes.value, delegateId.value ? Number(delegateId.value) : undefined));
    dropVisible.value = false;
  } catch (error: any) { dropError.value = error.message || "交接失败"; return; }
  finally { dropping.value = false; }
  if (current !== detailRequest) return;
  detailRequest++;
  selectedDetail.value = null;
  if(linkedRecord.value)go(mobileWorkUrl("customers","opportunities"));else await loadList();
  uni.showToast({ title: "已退回公海", icon: "success" });
}

const productTypes = ["不限","住宅","公寓","商铺","别墅","写字楼","车位","储藏室"];
const form = reactive({
  bedrooms: "", product: "", minArea: "", maxArea: "", budget: "",
  customerSalutation: "",
  customerMobile: "", contactConsent:false,
  title: "",
  extraMembers: [{ salutation: "", preference: "" }],
  sourceType:"UNKNOWN",originalSource:"",
  summaryOnly: false
});

function addMember() {
  form.extraMembers.push({ salutation: "", preference: "" });
}

function onSummarySwitch(e: any) {
  form.summaryOnly = Boolean(e?.detail?.value);
}

const listBusy=ref(false), listIssue=ref(""), hasMore=ref(false), listPage=ref(0);
const demandState=estateReadState(), listReady=demandState.ready;
let listRequest=0, attemptedPage=1, listKeyword="";
async function readPage(page:number) {
  if(linkedRecord.value)return;
  const current=++listRequest;
  attemptedPage=page;
  listBusy.value=true;listIssue.value="";
  if(page===1)listKeyword=keyword.value.trim();
  const view=demandState.begin(crmCustomer.value,listKeyword);
  if(view.changed){list.value=[];hasMore.value=false;listPage.value=0;}
  try {
    const rows=await apiListRealEstateOpportunities({customerId:crmCustomer.value,keyword:listKeyword || undefined,page});
    if(current!==listRequest || !view.current())return;
    view.confirm();
    list.value=page===1 ? rows : [...list.value,...rows.filter(row=>!list.value.some(existing=>existing.id===row.id))];
    hasMore.value=rows.length===50;
    listPage.value=page;
  } catch (error:any) {
    if(current===listRequest && view.current()){if(estateAccessDenied(error)){list.value=[];listReady.value=false;}listIssue.value=error?.message || "购房机会读取失败";}
  } finally {
    if(current===listRequest)listBusy.value=false;
  }
}
function loadList(){return readPage(1);}
function openDemand(id:number) {
  uni.navigateTo({url:mobileWorkUrl("customers","opportunities",id)});
}

const detailState=estateReadState();
let detailRequest = 0;
async function openDetail(id: number) {
  const current = ++detailRequest;
  detailIssue.value="";
  const view=detailState.begin(id);
  if (view.changed || selectedDetail.value?.id !== id) { selectedDetail.value = null; for(const key of Object.keys(revealedPhones)) delete revealedPhones[Number(key)]; }
  try {
    if(view.changed)latestMatch.value = undefined;matchIssue.value="";
    const detail = await apiGetRealEstateOpportunityDetail(id);
    if(current !== detailRequest || !view.current()) return;
    if(detail.summaryRestricted){latestMatch.value=undefined;for(const key of Object.keys(revealedPhones)) delete revealedPhones[Number(key)];}
    selectedDetail.value = detail;
    editOppTitle.value = detail.title || "";
    editOppNextAction.value = detail.nextAction || "";
    if(!detail.summaryRestricted) {
      try {
        const [match] = await apiListReRecommendations(id);
        if(current===detailRequest)latestMatch.value=match;
      } catch {
        if(current===detailRequest)matchIssue.value="房源推荐读取失败";
      }
    }
  } catch (err: any) {
    if(current===detailRequest && view.current()){if(estateAccessDenied(err)){selectedDetail.value=null;latestMatch.value=undefined;for(const key of Object.keys(revealedPhones)) delete revealedPhones[Number(key)];}detailIssue.value=err?.message || "当前账号无法读取该客户档案";uni.showToast({title:detailIssue.value,icon:"none"});}
  }
}

async function togglePrivacy() {
  if (!selectedDetail.value) return;
  const current = detailRequest;
  const nextScope = selectedDetail.value.visibilityScope === "SUMMARY_ONLY" ? "PUBLIC" : "SUMMARY_ONLY";
  try {
    const updated = await apiUpdateRealEstateVisibility(
      selectedDetail.value.id,
      nextScope,
      selectedDetail.value.version
    );
    if (current !== detailRequest) return;
    selectedDetail.value = updated;
    await loadList();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "切换失败", icon: "none" });
  }
}

async function submitCreate() {
  if (!form.customerSalutation.trim()) {
    uni.showToast({ title: "请填写客户称呼", icon: "none" });
    return;
  }
  submitting.value = true;
  try {
    const members: any[] = [
      { salutation: form.customerSalutation.trim(), mobile: form.customerMobile.trim() || undefined, isPrimaryContact: true,contactConsentMethod:form.contactConsent ? "ORAL_CONFIRMED" : undefined }
    ];
    const preferences: any[] = Object.entries({ BEDROOMS: form.bedrooms, PRODUCT_TYPE: form.product === "不限" ? "" : form.product,
      AREA_MIN: form.minArea, AREA_MAX: form.maxArea }).filter(([,v])=>String(v).trim()).map(([category,value])=>({
        category, content: String(value).trim(), sourceKind:"CONFIRMED", requirementLevel:"REQUIRED", proposerLabel:"家庭",
        confirmedJoint:true, isJointRequirement:true
      }));
    for (const m of form.extraMembers) {
      if (!m.salutation.trim()) continue;
      const memberIdx = members.length;
      members.push({ salutation: m.salutation.trim(), isPrimaryContact: false });
      if (m.preference.trim()) {
        preferences.push({
          proposerMemberIndex: memberIdx,
          proposerLabel: m.salutation.trim(),
          category: "CUSTOM",
          requirementLevel: "PREFERRED",
          content: m.preference.trim()
        });
      }
    }
    const payload={
        existingCustomerId: crmCustomer.value,
        existingFamilyId: crmCustomer.value && familyChoice.value!=null ? familyOptions.value[familyChoice.value]?.id : undefined,
        sourceType:form.sourceType,originalSource:form.originalSource.trim() || undefined,
        customerSalutation: form.customerSalutation.trim(),
        customerMobile: form.customerMobile.trim() || undefined,
        title: form.title.trim() || form.customerSalutation.trim() + "购房计划",
        budgetMax: form.budget ? Number(form.budget) : undefined,
        visibilityScope: form.summaryOnly ? "SUMMARY_ONLY" : "PUBLIC",
        familyMembers: members,
        candidateProjects:chosenProjects.value.map(({projectCode,projectName})=>({projectCode,projectName})),
        preferences
      };
    const created=await apiCreateRealEstateOpportunity(payload,nextEntryKey(payload));
    nextEntryKey=entrySubmissionKey();chosenProjects.value=[];projectKeyword.value="";
    showCreate.value = false;
    Object.assign(form, { customerSalutation:"", customerMobile:"", contactConsent:false, title:"", budget:"", bedrooms:"", product:"", minArea:"", maxArea:"",
      sourceType:"UNKNOWN",originalSource:"",extraMembers:[{salutation:"", preference:""}], summaryOnly:false });
    if (crmCustomer.value) {
      if (getCurrentPages().length > 1) uni.navigateBack();
      else openCrm({tab:"all",customerId:crmCustomer.value});
      return;
    }
    await loadList();
    openDemand(created.id);
    uni.showToast({ title: "建档成功", icon: "success" });
  } catch (err: any) {
    uni.showToast({ title: err?.message || "提交失败", icon: "none" });
  } finally {
    submitting.value = false;
  }
}

const {state: estateAccess, check: retryAccess} = useEstatePageAccess("opportunities", firstOpen => {
  if (linkedRecord.value) void openDetail(linkedRecord.value);
  else if(firstOpen || listPage.value<=1) void loadList();
});
</script>

<style scoped>

.re-detail-block { margin-top: 8px; border-top: 1px dashed #e2e8f0; padding-top: 8px; }
.re-member-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.re-member-form { margin-top: 8px; }
.re-mini-btn { min-height: 32px; font-size: 12px; padding: 0 10px; background: #eff6ff; color: #1d4ed8; border-radius: 6px; }
.re-drop-btn { background: #fee2e2; color: #b91c1c; font-size: 14px; min-height: 40px; padding: 0 14px; border-radius: 8px; }
.re-mobile-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.re-mobile-title {
  font-size: 18px;
  font-weight: 600;
}
.re-add-btn,
.re-search-btn,
.re-submit-btn,
.re-toggle-btn {
  font-size: 15px;
  min-height: 44px;
  padding: 8px 14px;
  border-radius: 8px;
  background: #2563eb;
  color: #ffffff;
}
.re-add-member-btn {
  font-size: 14px;
  min-height: 44px;
  padding: 8px 12px;
  margin-bottom: 8px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #0f172a;
  border: 1px dashed #94a3b8;
}
.re-search-row {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}
.re-search-input,
.re-input {
  flex: 1;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 8px;
  font-size: 16px;
}
.re-create-card,
.re-card,
.re-detail-card {
  background: #ffffff;
  border-radius: 10px;
  padding: 12px;
  margin-bottom: 10px;
  border: 1px solid #e2e8f0;
}
.re-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.re-card-title,
.re-detail-title {
  font-size: 15px;
  font-weight: 600;
}
.re-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
}
.is-private {
  background: #fef3c7;
  color: #b45309;
}
.is-public {
  background: #dcfce7;
  color: #15803d;
}
.re-meta {
  display: block;
  font-size: 12px;
  color: #64748b;
  margin-top: 4px;
}
.re-switch-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  font-size: 14px;
}
.re-empty {
  text-align: center;
  color: #94a3b8;
  padding: 24px 0;
}
.re-create-card .form-section-heading{display:block;font-size:16px;font-weight:650;margin:14px 0 10px;color:var(--ios-text-primary)}.re-create-card .form-section-heading:first-child{margin-top:0}
.estate-field{display:block;min-width:0}.estate-field>text{display:block;margin:2px 0 5px;font-size:13px;color:var(--ios-text-secondary)}
.re-create-card .re-input{width:100%}.estate-consent{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;margin-bottom:8px;font-size:14px}
.area-range{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.more-demands{margin:12px 0;width:100%;min-height:44px;color:var(--ios-primary-dark);background:var(--ios-glass-bg);font-size:14px}
.demand-list-item{display:block;width:100%;text-align:left}
</style>
