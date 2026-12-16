<template>
  <ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess"/>
  <view v-else class="estate-page re-mobile-page">
    <ReMobileNav active="opportunities" title="客户与购房需求"/>
    <view class="re-mobile-header">
      <text class="re-mobile-title">{{linkedRecord ? "客户档案" : "我的客户"}}</text>
      <view class="re-header-actions">
        <button v-if="!linkedRecord && hasReAction('lead_dispatch')" class="re-dispatch-btn" @click="go(mobileWorkUrl('customers','dispatch'))">客资管理</button>
        <button v-if="linkedRecord" class="re-add-btn" @click="go(mobileWorkUrl('customers','opportunities'))">客户列表</button>
        <button v-else-if="hasReAction('create')" class="re-add-btn" @click="showCreate = !showCreate">
          {{ showCreate ? "收起建档" : "+ 新建客户" }}
        </button>
      </view>
    </view>

    <template v-if="!linkedRecord">
    <view class="re-search-row">
      <input
        v-model="keyword"
        class="re-search-input"
        placeholder="搜索客户姓名 / 购房需求 / 手机号"
        @confirm="loadList"
      />
      <button class="re-search-btn" @click="loadList">查询</button>
    </view>
    <view class="re-source-pills">
      <button class="re-source-pill" :class="{ active: sourceFilter === 'ALL' }" @click="sourceFilter = 'ALL'">
        全部 ({{ list.length }})
      </button>
      <button class="re-source-pill" :class="{ active: sourceFilter === 'COMPANY' }" @click="sourceFilter = 'COMPANY'">
        公司资源 ({{ companyCount }})
      </button>
      <button class="re-source-pill" :class="{ active: sourceFilter === 'SELF' }" @click="sourceFilter = 'SELF'">
        自拓资源 ({{ selfCount }})
      </button>
    </view>

    <view v-if="showCreate" class="re-create-card">
      <view style="background:#eff6ff;border:1px dashed #93c5fd;border-radius:12px;padding:10px 12px;margin-bottom:10px;">
        <view style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
          <text style="font-size:13px;font-weight:700;color:#1d4ed8;">✨ AI 粘贴微信/抖音聊天 · 1秒自动填单</text>
          <button size="mini" style="margin:0;height:26px;line-height:26px;font-size:11px;background:#dbeafe;color:#1e40af;border-radius:999px;" @click="fillSampleAndExtract">填入示例</button>
        </view>
        <textarea v-model="aiChatRaw" class="re-input" style="height:64px;padding:8px;background:#fff;" placeholder="粘贴微信聊天或语音文字，如：张总 13810286688 预算1200万看海淀四居，母亲同住周六看房…" />
        <view style="display:flex;gap:8px;margin-top:6px;align-items:center;justify-content:space-between;">
          <button size="mini" style="margin:0;background:#2563eb;color:#fff;border-radius:8px;height:32px;line-height:32px;padding:0 12px;font-size:12px;font-weight:600;" :disabled="aiExtracting" @click="runMobileAiExtract">
            {{ aiExtracting ? "AI 解析中…" : "AI 一键提取回填" }}
          </button>
          <button v-if="aiIcebreaker" size="mini" style="margin:0;background:#fff;color:#1d4ed8;border:1px solid #93c5fd;border-radius:8px;height:32px;line-height:32px;padding:0 10px;font-size:12px;" @click="copyIcebreaker">
            复制AI破冰话术
          </button>
        </view>
      </view>
      <picker v-if="crmCustomer && familyOptions.length>1" :range="familyOptions" range-key="label" @change="familyChoice=Number($event.detail.value)"><view class="re-input">{{familyChoice==null?"根据已有需求选择家庭":familyOptions[familyChoice]?.label}}</view></picker>
      <text class="form-section-heading">极速建档（核心 4 项即可，细节可后补）</text>
      <label class="estate-field"><text>客户称呼</text><input v-model="form.customerSalutation" class="re-input" placeholder="如陈女士" /></label>
      <label class="estate-field"><text>联系电话</text><input v-model="form.customerMobile" class="re-input" placeholder="输入自动加密查重（可后补）" /></label>
      <picker :range="originChannels" range-key="label" @change="form.sourceType=originChannels[Number($event.detail.value)].value"><view class="re-input">获客渠道　{{originLabel(form.sourceType)}}　›</view></picker>
      <label class="estate-field"><text>预算上限（元）</text><input v-model="form.budget" class="re-input" type="digit" placeholder="选填，如 1200000" /></label>
      <label class="estate-consent"><text>客户已口头同意联系与选房</text><switch :checked="form.contactConsent" @change="form.contactConsent = Boolean($event.detail.value)" /></label>

      <button class="re-toggle-btn" style="margin: 8px 0" @click="showCreateMore = !showCreateMore">
        {{ showCreateMore ? "收起更多选填项 ▴" : "补充需求 / 家庭成员 / 意向楼盘（选填） ▾" }}
      </button>

      <template v-if="showCreateMore">
        <label class="estate-field"><text>来源说明</text><input v-model="form.originalSource" class="re-input" placeholder="选填"/></label>
        <text class="form-section-heading">购房意向</text>
        <label class="estate-field"><text>购房计划</text><input v-model="form.title" class="re-input" placeholder="如城南三房改善" /></label>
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
      </template>
      <button class="re-submit-btn" :disabled="submitting" @click="submitCreate">保存客户档案</button>
    </view>

    <view v-if="listBusy && !listReady" class="estate-load-hint re-empty" role="status">正在读取购房机会…</view>
    <view v-else-if="listIssue" class="re-empty" role="alert">{{listIssue}}<button size="mini" @click="readPage(attemptedPage)">重新读取</button></view>
    <view v-else-if="listReady && !filteredList.length && !showCreate" class="re-empty">
      <text>{{keyword.trim() || sourceFilter !== 'ALL' ? "当前筛选条件下暂无客户" : "暂无客户档案"}}</text>
    </view>

    <view v-for="item in filteredList" :key="item.id" class="re-card demand-list-item" @click="openDemand(item.id)">
      <view class="re-card-top">
        <view class="re-cust-head">
          <view class="re-cust-avatar">{{ (item.primaryCustomerName || item.title || "客").slice(0, 1) }}</view>
          <view class="re-cust-id">
            <text class="re-card-title">{{ item.primaryCustomerName || item.title }}</text>
            <text class="re-cust-phone">{{ item.primaryCustomerPhoneMasked || "未留手机号" }}</text>
          </view>
        </view>
        <view class="re-card-badges">
          <text class="re-badge" :class="isCompanyLead(item) ? 'is-company' : 'is-self'">
            {{ isCompanyLead(item) ? "公司资源" : "自拓资源" }}
          </text>
          <text v-if="String(item.sourceType || '').toUpperCase() === 'POOL_CLAIMED'" class="re-badge" style="background:#fff7ed;color:#c2410c;border:1px solid #fed7aa;">
            公海抢入
          </text>
          <text v-else-if="String(item.sourceType || '').toUpperCase() === 'COLLEAGUE_TRANSFER'" class="re-badge" style="background:#f1f5f9;color:#475569;">
            同事转交
          </text>
          <text class="re-badge is-stage">{{ opportunityStageLabel(item.stage) }}</text>
        </view>
      </view>
      <text class="re-meta re-plan-line">需求：{{ item.title }}</text>
      <text class="re-meta">
        责任人：{{ item.ownerUserName }}
        <text v-if="item.budgetMin || item.budgetMax"> · 预算：{{ fmtBudget(item.budgetMin, item.budgetMax) }}</text>
      </text>
      <text v-if="item.nextAction" class="re-next-line">下一步：{{ item.nextAction }}</text>
    </view>

    <button v-if="hasMore && !listIssue" class="more-demands" :disabled="listBusy" @click="readPage(listPage+1)">{{listBusy?"正在读取…":"加载更多购房机会"}}</button>
    </template>
    <view v-if="linkedRecord && !selectedDetail" class="re-empty"><text>{{detailIssue || "正在读取客户档案…"}}</text><button v-if="detailIssue" size="mini" @click="openDetail(linkedRecord)">重新读取</button></view>
    <view v-if="selectedDetail" class="re-detail-card">
      <view class="re-detail-head">
        <text class="re-detail-title">{{ selectedDetail.title }}</text>
        <text class="re-badge is-stage">{{ opportunityStageLabel(selectedDetail.stage) }}</text>
      </view>
      <text class="re-meta">
        家庭成员：{{ selectedDetail.summaryRestricted ? "已按仅摘要裁剪" : (selectedDetail.familyMembers || []).map((m: any) => m.salutation).join("、") }}
      </text>
      <view v-if="!selectedDetail.summaryRestricted" class="re-detail-tabs">
        <button class="re-dtab" :class="{ active: detailTab === 'profile' }" @click="detailTab = 'profile'">档案与需求</button>
        <button class="re-dtab" :class="{ active: detailTab === 'workphone' }" @click="detailTab = 'workphone'">微信与录音</button>
        <button class="re-dtab" :class="{ active: detailTab === 'timeline' }" @click="detailTab = 'timeline'">全流程链路 ({{ timelineEvents.length }})</button>
        <button class="re-dtab" :class="{ active: detailTab === 'followup' }" @click="detailTab = 'followup'">跟进与复盘</button>
      </view>

      <!-- Tab: 微信与通话录音留痕 -->
      <view v-if="!selectedDetail.summaryRestricted && detailTab === 'workphone'" class="re-detail-block">
        <ReMobileCustomerCommPanel
          :key="selectedDetail.id"
          :opportunity-id="selectedDetail.id"
          :customer-name="selectedDetail.title"
          @synced="loadTimeline(selectedDetail.id)"
        />
      </view>

      <!-- Tab: 全流程链路 -->
      <view v-else-if="!selectedDetail.summaryRestricted && detailTab === 'timeline'" class="re-timeline-box">
        <ReMobileFullJourneyAiCard :key="selectedDetail.id" :opportunity-id="selectedDetail.id" />
        <view v-if="timelineLoading" class="re-empty">正在加载全流程链路…</view>
        <view v-else-if="!timelineEvents.length" class="re-empty">暂无流程节点记录</view>
        <view v-else class="re-tl-list">
          <view v-for="ev in timelineEvents" :key="ev.id" class="re-tl-item">
            <view class="re-tl-dot" :class="'dot-' + (ev.badgeType || 'primary')" />
            <view class="re-tl-body">
              <view class="re-tl-top">
                <text class="re-tl-title">{{ ev.title }}</text>
                <text class="re-tl-tag" :class="'tag-' + (ev.badgeType || 'primary')">{{ ev.statusLabel }}</text>
              </view>
              <text v-if="ev.summary" class="re-tl-summary">{{ ev.summary }}</text>
              <text class="re-tl-foot">{{ ev.operatorName || "系统" }} · {{ ev.occurredAt || "-" }}</text>
            </view>
          </view>
        </view>
      </view>

      <!-- Tab: 跟进与复盘 -->
      <view v-else-if="!selectedDetail.summaryRestricted && detailTab === 'followup'" class="re-detail-block">
        <view v-if="hasReAction('followup')" class="re-member-form" style="background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 8px; padding: 10px">
          <text class="re-card-title" style="color: #0369a1; font-size: 13px">一句话速记跟进（自动识别渠道与提醒）</text>
          <input v-model="quickNote" class="re-input" placeholder="如：刚微信聊完，约周六复看" />
          <button class="re-submit-btn" style="margin-top: 6px" :disabled="quickNoteBusy" @click="submitQuickFollowUp">
            {{ quickNoteBusy ? "正在保存…" : "一键提交跟进" }}
          </button>
        </view>
        <ReMobileFollowUpHistory :key="selectedDetail.id + '-' + followUpRefreshKey" :opportunity-id="selectedDetail.id"/>
      </view>

      <!-- Tab: 档案与需求 -->
      <view v-else-if="!selectedDetail.summaryRestricted" class="re-detail-block">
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
      <view class="re-detail-origin-bar">
        <text class="re-origin-label">获客来源</text>
        <text class="re-origin-val">
          {{ originLabel(selectedDetail.originChannel) }}<text v-if="selectedDetail.originalSource && selectedDetail.originalSource!==selectedDetail.originChannel && selectedDetail.originalSource!=='UNKNOWN'"> · {{ selectedDetail.originalSource }}</text>
        </text>
      </view>
      <view class="re-detail-actions-grid">
        <button v-if="!selectedDetail.summaryRestricted && hasReAction('followup')" class="re-act-pill primary" @click="filingSheetVisible = true">一键报备楼盘</button>
        <button v-if="!selectedDetail.summaryRestricted" class="re-act-pill primary" @click="detailTab = 'workphone'">微信/通话录音</button>
        <button v-if="!selectedDetail.summaryRestricted && hasReAction('trade')" class="re-act-pill primary" @click="openQuote(selectedDetail.id)">为客户报价</button>
        <button v-if="!selectedDetail.summaryRestricted" class="re-act-pill soft" @click="runAiCopilot(selectedDetail.id)">AI 签单副驾驶</button>
        <button v-if="!selectedDetail.summaryRestricted" class="re-act-pill soft" @click="runAiProposal(selectedDetail.id)">AI 专属方案</button>
        <button v-if="hasReAction('followup') && !selectedDetail.summaryRestricted" class="re-act-pill soft" @click="openFollowup(selectedDetail.id)">记跟进</button>
        <button v-if="!selectedDetail.summaryRestricted" class="re-act-pill outline" @click="togglePrivacy">
          {{ selectedDetail.visibilityScope === "SUMMARY_ONLY" ? "改为公开详情" : "改为仅共享摘要" }}
        </button>
        <button v-if="hasReAction('pool') && !selectedDetail.summaryRestricted" class="re-act-pill danger" @click="openDrop">投入公海</button>
      </view>
      <ReMobileFilingSheet
        v-model:visible="filingSheetVisible"
        :opportunity-id="selectedDetail.id"
        :customer-name="selectedDetail.familyMembers?.[0]?.salutation || selectedDetail.title"
        :customer-phone-masked="selectedDetail.familyMembers?.[0]?.mobileMasked || ''"
        :advisor-name="selectedDetail.ownerUserName"
        @updated="selectedDetail && loadTimeline(selectedDetail.id)"
      />
      <AppModal v-model:visible="dropVisible" title="将客户投入公海" confirm-text="确认投入公海" :loading="dropping" @confirm="dropToPool">
        <text>{{ selectedDetail.title }} · {{ selectedDetail.opportunityCode }}</text>
        <text class="re-meta" style="display:block;margin:6rpx 0 10rpx;">投入公海后，团队成员将收到抢客提醒，先抢先得并完整保留来源链路。</text>
        <picker :range="poolChoices" range-key="poolName" @change="poolIndex=Number($event.detail.value)"><view class="re-input">目标公海 · {{ poolChoices[poolIndex]?.poolName || '请选择' }}</view></picker>
        <view style="display:flex;flex-wrap:wrap;gap:8rpx;margin:8rpx 0;">
          <button v-for="r in ['客户暂缓购置','预算区域不符','多次未接通','主动释放公海']" :key="r" class="re-chip" @click="dropReason = r">{{ r }}</button>
        </view>
        <input v-model="dropReason" class="re-input" placeholder="投入公海原因（必填）"/>
        <textarea v-model="dropNotes" class="re-input" placeholder="待办事项（每行一项）"/>
        <ReStaffPicker
          :model-value="delegateId ? Number(delegateId) : null"
          :options="teamChoices.map((u: any) => ({ userId: u.id, userName: u.label }))"
          title="选择预约接办人"
          placeholder="搜索或选择预约接办人（有未完预约时必填）"
          clearable
          @update:model-value="delegateId = $event ? String($event) : ''"
        />
        <text v-if="dropError">{{ dropError }}</text>
      </AppModal>
      <AppModal v-model:visible="aiModalVisible" :title="aiModalTitle" confirm-text="复制话术" cancel-text="关闭" @confirm="copyAiText">
        <text v-if="aiLoading" class="re-meta">AI 正在分析客户档案与成交策略…</text>
        <text v-else style="white-space: pre-wrap; font-size: 13px; line-height: 1.65; color: #1e293b">{{ aiModalContent }}</text>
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
import ReStaffPicker from "../../components/real-estate/ReStaffPicker.vue";
import ReMobileFilingSheet from "../../components/real-estate/ReMobileFilingSheet.vue";
import ReMobileCustomerCommPanel from "../../components/real-estate/ReMobileCustomerCommPanel.vue";
import ReMobileFullJourneyAiCard from "../../components/real-estate/ReMobileFullJourneyAiCard.vue";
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
  }
  if(params?.intent==="create" && hasReAction("create")) showCreate.value=true;
});
import {
  apiAddReFamilyMember,
  apiAddRePreference,
  apiExtractReLeadFromChat,
  apiCreateReFollowUp,
  apiCreateRealEstateOpportunity,
  apiDropReOpportunityToPool,
  apiGenerateReBuyerProposal,
  apiGenerateReDealCopilot,
  apiGetReOpportunityTimeline,
  apiListDemandPools,
  apiListReTeamUsers,
  apiGetRealEstateOpportunityDetail,
  apiListRealEstateOpportunities,
  apiListReRecommendations,
  apiListReProjects,
  apiRevealReMemberPhone,
  apiUpdateRealEstateOpportunity,
  apiUpdateRealEstateVisibility,
  type MobileReOpportunitySummary,
  type ReMobileTimelineEvent
} from "../../api/real-estate";

const keyword = ref("");
const list = ref<MobileReOpportunitySummary[]>([]);
const sourceFilter = ref<"ALL" | "COMPANY" | "SELF">("ALL");
const detailTab = ref<"profile" | "workphone" | "timeline" | "followup">("profile");
const timelineEvents = ref<ReMobileTimelineEvent[]>([]);
const timelineLoading = ref(false);

function fmtBudget(min?: number, max?: number) {
  const toWan = (v?: number) => {
    if (!v) return "0";
    const w = v >= 10000 ? v / 10000 : v;
    return Number(w.toFixed(2)).toString();
  };
  return `${toWan(min)}-${max ? toWan(max) : "不限"}万`;
}

function isCompanyLead(item: MobileReOpportunitySummary) {
  const ch = (item.originChannel || "").toUpperCase();
  const st = (item.sourceType || "").toUpperCase();
  const orig = item.originalSource || "";
  if (ch) return ch.startsWith("COMPANY");
  return st === "COMPANY_ASSIGNED" || st.startsWith("COMPANY") || st === "MARKETING_LEAD" || orig.includes("公司") || orig.includes("派单");
}
const companyCount = computed(() => list.value.filter(isCompanyLead).length);
const selfCount = computed(() => list.value.filter((x) => !isCompanyLead(x)).length);
const filteredList = computed(() => {
  if (sourceFilter.value === "COMPANY") return list.value.filter(isCompanyLead);
  if (sourceFilter.value === "SELF") return list.value.filter((x) => !isCompanyLead(x));
  return list.value;
});

async function loadTimeline(opportunityId: number) {
  timelineLoading.value = true;
  try {
    const rows = await apiGetReOpportunityTimeline(opportunityId);
    timelineEvents.value = Array.isArray(rows) ? rows : [];
  } catch {
    timelineEvents.value = [];
  } finally {
    timelineLoading.value = false;
  }
}
const showCreate = ref(false);
const showCreateMore = ref(false);
const quickNote = ref("");
const quickNoteBusy = ref(false);
const followUpRefreshKey = ref(0);
const aiModalVisible = ref(false);
const aiModalTitle = ref("AI 签单副驾驶");
const aiModalContent = ref("");
const aiLoading = ref(false);
const filingSheetVisible = ref(false);

async function submitQuickFollowUp() {
  if (!selectedDetail.value || !quickNote.value.trim()) {
    uni.showToast({ title: "请输入一句跟进内容", icon: "none" });
    return;
  }
  const raw = quickNote.value.trim();
  const channel = /微信|发了|语音/.test(raw) ? "WECHAT" : /案场|到访|面谈|现场|看房/.test(raw) ? "IN_PERSON" : "PHONE";
  const effectiveComm = !/未接|挂断|关机|空号|拒接/.test(raw);
  const nextAction = /复看|带看|看房/.test(raw)
    ? "安排客户复看并准备对比报价单"
    : /报价|价格|总价|首付|贷款/.test(raw)
      ? "发送置业报价单与月供测算"
      : "按约定回访跟进决策进度";
  quickNoteBusy.value = true;
  try {
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const nextDueAt = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T${pad(tomorrow.getHours())}:${pad(tomorrow.getMinutes())}:00`;
    await apiCreateReFollowUp({
      opportunityId: selectedDetail.value.id,
      channel,
      effectiveComm,
      quoteOrSummary: raw,
      nextAction,
      nextDueAt
    });
    quickNote.value = "";
    followUpRefreshKey.value += 1;
    void loadTimeline(selectedDetail.value.id);
    uni.showToast({ title: "跟进已极速保存", icon: "success" });
  } catch (err: any) {
    uni.showToast({ title: err?.message || "保存跟进失败", icon: "none" });
  } finally {
    quickNoteBusy.value = false;
  }
}

async function runAiCopilot(oppId: number) {
  aiModalTitle.value = "AI 签单副驾驶";
  aiModalContent.value = "";
  aiModalVisible.value = true;
  aiLoading.value = true;
  try {
    const res = await apiGenerateReDealCopilot(oppId);
    const lines = [
      `【成交胜率】${res?.winProbability ?? 0}% ｜ 温度：${res?.temperature || "-"}`,
      res?.diagnosis ? `\n【核心诊断】\n${res.diagnosis}` : "",
      Array.isArray(res?.nextActions) && res.nextActions.length ? `\n【下一步建议】\n- ${res.nextActions.join("\n- ")}` : "",
      res?.wechatScript ? `\n【可直接发送微信话术】\n${res.wechatScript}` : ""
    ];
    aiModalContent.value = lines.filter(Boolean).join("\n");
  } catch (err: any) {
    aiModalContent.value = err?.message || "AI 诊断暂不可用";
  } finally {
    aiLoading.value = false;
  }
}

async function runAiProposal(oppId: number) {
  aiModalTitle.value = "AI 专属置业方案";
  aiModalContent.value = "";
  aiModalVisible.value = true;
  aiLoading.value = true;
  try {
    const res = await apiGenerateReBuyerProposal(oppId, { downPaymentPct: 20, loanYears: 30, annualRatePct: 3.1 });
    aiModalContent.value = res?.wechatCopy || res?.summary || "已生成专属置业方案";
  } catch (err: any) {
    aiModalContent.value = err?.message || "生成专属方案失败";
  } finally {
    aiLoading.value = false;
  }
}

function copyAiText() {
  if (!aiModalContent.value) return;
  uni.setClipboardData({
    data: aiModalContent.value,
    success: () => uni.showToast({ title: "已复制到剪贴板", icon: "success" })
  });
}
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
    if (poolChoices.value.length >= 1) poolIndex.value = 0;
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

const aiChatRaw = ref("");
const aiExtracting = ref(false);
const aiIcebreaker = ref("");

function fillSampleAndExtract() {
  aiChatRaw.value = "微信客户陈总 13810286688，预算1100-1300万想看海淀四居（145平左右），母亲同住看重采光和安静，周六上午约看寰宇未来。";
  void runMobileAiExtract();
}

async function runMobileAiExtract() {
  if (!aiChatRaw.value.trim()) {
    uni.showToast({ title: "请先粘贴聊天内容", icon: "none" });
    return;
  }
  aiExtracting.value = true;
  try {
    const ext = await apiExtractReLeadFromChat(aiChatRaw.value.trim());
    form.customerSalutation = ext.customerSalutation || form.customerSalutation;
    form.customerMobile = ext.customerMobile || form.customerMobile;
    form.title = ext.suggestedTitle || form.title;
    form.sourceType = "SELF_DEVELOPED";
    form.originalSource = ext.originalSource || "微信私域自拓";
    if (ext.budgetMax) form.budget = String(ext.budgetMax);
    form.bedrooms = ext.bedrooms || form.bedrooms;
    if (ext.minArea) form.minArea = String(ext.minArea);
    if (ext.maxArea) form.maxArea = String(ext.maxArea);
    if (ext.customerMobile) form.contactConsent = true;
    if (ext.familyMembers?.length) {
      form.extraMembers = ext.familyMembers.map((m: any) => ({
        salutation: m.salutation,
        preference: m.preference
      }));
    }
    if (ext.matchedProjects?.length) {
      chosenProjects.value = ext.matchedProjects.map((p: any) => ({
        id: p.projectId,
        projectCode: p.projectCode,
        projectName: p.projectName
      }));
    }
    aiIcebreaker.value = ext.icebreakerScript || "";
    showCreateMore.value = true;
    uni.showToast({ title: "AI 已自动回填全部字段", icon: "success" });
  } catch (e: any) {
    uni.showToast({ title: e?.message || "AI 解析失败", icon: "none" });
  } finally {
    aiExtracting.value = false;
  }
}

function copyIcebreaker() {
  if (!aiIcebreaker.value) return;
  uni.setClipboardData({
    data: aiIcebreaker.value,
    success: () => uni.showToast({ title: "AI破冰话术已复制", icon: "success" })
  });
}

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
    if (!detail.summaryRestricted) {
      void loadTimeline(id);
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
.demand-list-item{display:block;width:100%;text-align:left;box-sizing:border-box}
.re-cust-id .re-card-title{font-size:15px;font-weight:700;color:#0f172a;word-break:break-all}
.re-header-actions{display:flex;align-items:center;gap:8px}
.re-mobile-page button{display:inline-flex;align-items:center;justify-content:center;line-height:1.25}
.re-mobile-page button::after{border:none}
.re-mobile-page{padding-bottom:calc(92px + env(safe-area-inset-bottom))}
.re-dispatch-btn{margin:0;padding:0 12px;height:34px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:13px;font-weight:600}
.re-source-pills{display:flex;gap:8px;margin:0 0 12px}
.re-source-pill{margin:0;padding:0 12px;height:30px;line-height:30px;border-radius:999px;background:#eef2f7;color:#475569;font-size:12px;font-weight:500}
.re-source-pill.active{background:#2563eb;color:#fff;font-weight:600}
.re-cust-head{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.re-cust-avatar{width:34px;height:34px;border-radius:999px;background:linear-gradient(135deg,#2563eb,#38bdf8);color:#fff;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.re-cust-id{display:flex;flex-direction:column;min-width:0}
.re-cust-phone{font-size:12px;color:#64748b;margin-top:1px}
.re-card-badges{display:flex;gap:5px;flex-shrink:0;align-items:center}
.is-company{background:#eff6ff;color:#1d4ed8}
.is-self{background:#ecfdf5;color:#047857}
.is-stage{background:#f1f5f9;color:#334155}
.re-plan-line{color:#1e293b;font-weight:500}
.re-next-line{display:block;margin-top:6px;padding:5px 8px;border-radius:8px;background:#f8fafc;font-size:12px;color:#0f172a}
.re-detail-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.re-detail-tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:12px 0;padding:4px;border-radius:10px;background:#f1f5f9}
.re-dtab{margin:0;height:32px;line-height:32px;border-radius:8px;background:transparent;color:#475569;font-size:12px;font-weight:600}
.re-dtab.active{background:#fff;color:#1d4ed8;box-shadow:0 1px 3px rgba(15,23,42,.08)}
.re-timeline-box{padding:4px 0}
.re-tl-list{display:flex;flex-direction:column;gap:12px;padding-left:6px}
.re-tl-item{position:relative;display:flex;gap:10px;padding-left:8px;border-left:2px solid #e2e8f0}
.re-tl-dot{position:absolute;left:-6px;top:4px;width:10px;height:10px;border-radius:999px;background:#2563eb;border:2px solid #fff}
.re-tl-dot.dot-success{background:#16a34a}
.re-tl-dot.dot-warning{background:#d97706}
.re-tl-dot.dot-danger{background:#dc2626}
.re-tl-dot.dot-info{background:#64748b}
.re-tl-body{flex:1;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px}
.re-tl-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.re-tl-title{font-size:13px;font-weight:700;color:#0f172a}
.re-tl-tag{padding:2px 7px;border-radius:999px;font-size:11px;font-weight:600;background:#eff6ff;color:#1d4ed8}
.re-tl-tag.tag-success{background:#dcfce7;color:#15803d}
.re-tl-tag.tag-warning{background:#fef3c7;color:#b45309}
.re-tl-tag.tag-danger{background:#fee2e2;color:#b91c1c}
.re-tl-tag.tag-info{background:#e2e8f0;color:#475569}
.re-tl-summary{display:block;font-size:12px;color:#334155;margin-top:4px;line-height:1.5}
.re-tl-foot{display:block;font-size:11px;color:#94a3b8;margin-top:5px}
.re-detail-origin-bar{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;margin-top:12px;border-radius:10px;background:#f8fafc;border:1px solid #eef2f7;font-size:12.5px}
.re-origin-label{color:#64748b}
.re-origin-val{color:#0f172a;font-weight:600}
.re-detail-actions-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:10px}
.re-act-pill{margin:0;height:36px;border-radius:10px;font-size:12.5px;font-weight:600;display:flex;align-items:center;justify-content:center;line-height:1}
.re-act-pill.soft{background:#eff6ff;color:#1d4ed8}
.re-act-pill.primary{background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff}
.re-act-pill.outline{background:#f8fafc;border:1px solid #cbd5e1;color:#334155}
.re-act-pill.danger{background:#fef2f2;color:#dc2626}
</style>
