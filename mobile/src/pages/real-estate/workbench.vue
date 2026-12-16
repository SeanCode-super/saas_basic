<template>
  <ReAccessNotice v-if="estateAccess !== 'allowed'" :state="estateAccess" @retry="retryAccess"/>
  <view v-else class="estate-page re-wb-page">
    <ReMobileNav active="workbench" title="销售日程"/>
    <view class="re-wb-header">
      <view style="min-width: 0; flex: 1">
        <view style="display: flex; align-items: center; gap: 8px">
          <text class="re-wb-title">{{agendaTitle}}</text>
          <text v-if="agendaFilter" style="font-size: 12px; color: #2563eb; font-weight: 600" @click="agendaFilter='';loadAll()">查看全部 ›</text>
        </view>
        <text class="re-wb-date">{{ activeDate }}{{ !agendaReady || loadError ? "" : " · 共 "+agendaItems.length+" 项日程" }}</text>
      </view>
      <view class="re-date-pills">
        <button class="re-pill-btn" :class="{ active: activeDate === todayStr }" @click="switchDate(todayStr)">今天</button>
        <button class="re-pill-btn" :class="{ active: activeDate === tomorrowStr }" @click="switchDate(tomorrowStr)">明天</button>
        <picker mode="date" :value="activeDate" @change="switchDate($event.detail.value)"><view class="re-pill-btn" :class="{ active: activeDate !== todayStr && activeDate !== tomorrowStr }">选日期</view></picker>
      </view>
    </view>

    <view class="re-quick-bar">
      <button v-if="hasReAction('visit')" class="re-btn re-btn-primary" @click="openSheet('visit')">+ 约带看</button>
      <button v-if="hasReAction('create')" class="re-btn re-btn-secondary" @click="openQuickCreate">+ 极速录客</button>
      <button v-if="hasReAction('followup')" class="re-btn re-btn-secondary" @click="openSheet('followup')">记跟进</button>
      <button v-if="hasReAction('query')" class="re-btn re-btn-secondary" @click="openProjectsCalc">查销控算价</button>
      <button v-if="hasReAction('query')" class="re-btn re-btn-secondary" @click="openWorkphoneHub">通话与微信</button>
      <button v-if="hasReAction('query')" class="re-btn re-btn-secondary" @click="openFeedAiHub">AI提转化</button>
      <button v-if="hasReAction('followup')" class="re-btn re-btn-secondary" @click="openSheet('plan')">加计划</button>
      <button v-if="hasReAction('manage') || hasReAction('analytics')" class="re-btn re-btn-secondary" @click="openTeamManage">团队指挥台</button>
    </view>

    <view class="re-wb-tabs">
      <button class="re-tab" :class="{ active: tab === 'today' }" @click="tab = 'today'">今日日程</button>
      <button v-if="hasReAction('pool')" class="re-tab" :class="{ active: tab === 'pool' }" @click="tab = 'pool'">待接需求</button>
      <button v-if="hasReAction('ai') || hasReAction('visit')" class="re-tab" :class="{ active: tab === 'ai' }" @click="tab = 'ai'">带看复盘</button>
      <button v-if="hasReAction('oa')" class="re-tab" :class="{ active: tab === 'leave' }" @click="tab = 'leave'">请假代班</button>
    </view>

    <view v-if="offlineNotice" class="re-banner re-banner-warn">
      <text class="re-meta">{{ offlineNotice }}</text>
      <button class="re-mini-btn" @click="loadAll">重新加载</button>
    </view>
    <view v-if="loadError" class="re-banner re-banner-err">
      <text class="re-meta">{{ loadError }}</text>
      <button class="re-mini-btn" @click="loadAll">重新加载</button>
    </view>

    <!-- 1. 今日日程 + AI 赚钱行动流 + 客户访客雷达 + 待处理提醒 -->
    <ReMobileDailyActionsCard v-if="tab === 'today' && hasReAction('query')" />
    <ReMobileVisitorRadar v-if="tab === 'today' && hasReAction('query')" />
    <view v-if="agendaBusy && !agendaReady" class="estate-load-hint re-card re-empty" role="status">正在读取日程…</view>
    <view v-if="tab === 'today' && agendaReady && !loadError">
      <view v-if="agendaItems.length === 0" class="re-card re-empty-box" style="text-align: center; padding: 28px 16px">
        <text class="re-card-title" style="font-size: 15px; color: #334155">{{activeDate===todayStr ? "今天" : activeDate}}暂无日程安排</text>
        <text class="re-meta" style="display: block; margin-top: 6px">可点击上方「+ 约带看」或「加计划」快速安排工作</text>
      </view>

      <view v-for="item in agendaItems" :key="item.key" class="re-card">
        <template v-if="item.kind === 'VISIT'">
          <view class="re-card-top">
            <text class="re-time-badge">{{ item.timeLabel }}</text>
            <text class="re-status-badge">{{ visitStatusLabel(item.visit.status) }}</text>
          </view>
          <text class="re-card-title">{{ item.visit.opportunityTitle }}</text>
          <text class="re-meta">{{ item.visit.projectCode || "待定楼盘" }} · {{ item.visit.visitMode === "ONLINE" ? "线上看房" : "现场带看" }}</text>
          <view class="re-row-actions">
            <template v-if="item.visit.status === 'SCHEDULED'">
              <button class="re-btn re-btn-secondary" @click="openReschedule(item.visit)">改时间</button>
              <button class="re-btn re-btn-primary" @click="openCompleteVisit(item.visit)">登记带看结果</button>
            </template>
            <button
              v-else-if="['NO_SHOW','CANCELLED','CLIENT_CANCELLED'].includes(item.visit.status)"
              class="re-btn re-btn-warn"
              @click="openVisitWithOpp(item.visit.opportunityId)"
            >
              再约一次
            </button>
            <button class="re-btn re-btn-secondary" @click="openFollowUpWithOpp(item.visit.opportunityId)">记跟进</button>
            <button v-if="hasReAction('phone') && item.visit.delegateUserId && item.visit.delegateUserId===resolveActiveReUserIdentity()?.userId && item.visit.status==='SCHEDULED'" class="re-btn re-btn-secondary" @click="showDelegateContact(item.visit.id)">查看本场联系电话</button>
            <button v-if="hasReAction('visit') && ['SCHEDULED','COMPLETED','IN_PROGRESS'].includes(item.visit.status)" class="re-btn re-btn-secondary" @click="openRecording(item.visit)">本场录音与复盘</button>
          </view>
        </template>

        <template v-else>
          <view class="re-card-top">
            <text class="re-time-badge">{{item.timeLabel}}</text>
            <text class="re-status-badge">{{ item.plan.status === "DONE" ? "已完成" : "待办" }}</text>
          </view>
          <text class="re-card-title">{{workPlanTitle(item.plan,agendaCustomers.get(item.plan.opportunityId))}}</text>
          <text class="re-meta">计划日期：{{ item.plan.planDate }}</text>
          <view v-if="item.plan.status === 'TODO'" class="re-row-actions">
            <button class="re-btn re-btn-primary" @click="completePlan(item.plan.id)">完成计划</button>
          </view>
          <view v-else-if="item.plan.status === 'DONE' && !item.plan.relatedAppointmentId" class="re-row-actions">
            <button class="re-btn re-btn-secondary" @click="reopenPlan(item.plan.id)">撤销完成</button>
          </view>
        </template>
      </view>

      <view id="inbound-assignment" v-if="displayedAssignments.length || requestedAssignment" class="re-card" style="border-left: 6rpx solid #f59e0b">
        <text class="re-card-title">{{requestedAssignment ? "派单交接 #"+requestedAssignment : "待接收客户（"+displayedAssignments.length+"）"}}</text>
        <text v-if="requestedAssignment && assignmentsReady && !displayedAssignments.length">此单已不在你的待接收列表。</text>
        <view v-for="pa in displayedAssignments" :key="pa.id" class="re-notif-row">
          <text class="re-meta">机会 #{{ pa.opportunityId }} · {{ pa.reason || "公司派单" }}</text>
          <view class="re-row-actions">
            <button class="re-btn re-btn-primary" @click="acceptAssign(pa.id)">接收客户</button>
            <button class="re-btn re-btn-secondary" @click="rejectAssign(pa.id)">婉拒退回</button>
          </view>
        </view>
      </view>

      <view v-if="offlineConflicts.length > 0" class="re-card" style="border-left: 6rpx solid #dc2626">
        <text class="re-card-title">离线草稿版本冲突（{{ offlineConflicts.length }}）</text>
        <view v-for="cf in offlineConflicts" :key="cf.id" class="re-notif-row">
          <text class="re-meta">{{ cf.conflictReason || "本地离线内容与服务端存在版本差" }}</text>
          <view class="re-row-actions">
            <button class="re-btn re-btn-primary" @click="resolveConflict(cf.id, true)">保留本地内容</button>
            <button class="re-btn re-btn-secondary" @click="resolveConflict(cf.id, false)">采纳服务端</button>
          </view>
        </view>
      </view>

    <ReBuyerDocuments v-if="hasReAction('cashier') || hasReAction('cash_review') || hasReAction('service')"/>
      <ReMobileInbox :revision="inboxRevision"/>

      <view v-if="poolCards.length > 0 && hasReAction('pool')" class="re-card" style="border-left: 6rpx solid #f59e0b; background: #fffbeb;">
        <view style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8rpx;">
          <text class="re-card-title" style="color:#92400e;">公海新客可抢（{{ poolCards.length }} 位）</text>
          <button class="re-btn re-btn-secondary" style="padding:4rpx 14rpx;font-size:22rpx;" @click="tab = 'pool'">查看全部</button>
        </view>
        <view v-for="c in poolCards.slice(0, 3)" :key="'rem-' + c.opportunityId" class="re-notif-row" style="margin-top:8rpx;">
          <view>
            <text class="re-card-title" style="font-size:26rpx;">
              {{ c.title || c.opportunityCode }}
              <text v-if="c.aiScore" style="color:#dc2626;font-size:22rpx;margin-left:8rpx;">🔥{{ c.aiTag || 'AI高潜' }} {{ c.aiScore }}分</text>
            </text>
            <text class="re-meta" style="display:block;">
              [{{ String(c.originChannel || '').toUpperCase().startsWith('COMPANY') || String(c.originalSource || '').includes('公司') ? '公司资源' : '自拓资源' }}]
              {{ c.budgetBand ? ' · ' + c.budgetBand : '' }} · {{ c.dropReason || '主动释放公海' }}
            </text>
            <text v-if="c.aiHook" class="re-meta" style="display:block;color:#1d4ed8;">💡 {{ c.aiHook }}</text>
          </view>
          <button class="re-btn re-btn-primary" style="margin-top:6rpx;" @click="claim(c.opportunityId)">立即抢入</button>
        </view>
      </view>

      <view v-if="alerts.length > 0" class="re-card" style="border-left: 6rpx solid #dc2626">
        <text class="re-card-title">逾期待处理提醒（{{ alerts.length }}）</text>
        <text v-for="(a, idx) in alerts" :key="idx" class="re-meta">[{{ a.severity }}] {{ a.title }}</text>
      </view>
    </view>

    <!-- 2. 公海待接客户 -->
    <view v-if="tab === 'pool' && agendaReady && !loadError">
      <view v-if="agendaReady && !loadError && poolCards.length === 0" class="re-empty">公海暂无待抢购房需求</view>
      <view v-for="c in poolCards" :key="c.opportunityId" class="re-card">
        <view style="display:flex;align-items:center;justify-content:space-between;gap:8rpx;flex-wrap:wrap;">
          <text class="re-card-title">{{ c.title || c.opportunityCode }}</text>
          <view style="display:flex;gap:8rpx;align-items:center;">
            <text v-if="c.aiScore" style="font-size:22rpx;padding:2rpx 10rpx;border-radius:999rpx;background:#fef2f2;color:#dc2626;font-weight:700;">
              🔥 {{ c.aiTag || 'AI潜力' }} {{ c.aiScore }}分
            </text>
            <text class="re-meta" style="color:#2563eb;font-weight:600;">
              {{ String(c.originChannel || '').toUpperCase().startsWith('COMPANY') || String(c.originalSource || '').includes('公司') ? '公司资源' : '自拓资源' }}
            </text>
          </view>
        </view>
        <text class="re-meta">阶段：{{ opportunityStageLabel(c.stage) }} · 预算：{{ c.budgetBand || '面议' }}</text>
        <text class="re-meta">原负责：{{ c.prevOwnerUserName || '-' }} · 原因：{{ c.dropReason || "主动释放至公海" }}</text>
        <text v-if="c.aiHook" class="re-meta" style="color:#1d4ed8;">💡 {{ c.aiHook }}</text>
        <button class="re-btn re-btn-primary" @click="claim(c.opportunityId)">立即抢入</button>
      </view>
    </view>

    <!-- 3. 口述复盘与购房情况 -->
    <view v-if="tab === 'ai' && agendaReady && !loadError">
      <view class="re-card">
        <picker mode="selector" :range="opportunityLabels" @change="onSelectOppPicker">
          <view class="re-picker-box">
            <text>当前客户：{{ selectedOpportunityLabel || "点击选择客户" }}</text>
          </view>
        </picker>
        <textarea v-if="hasReAction('ai')" v-model="aiTranscript" class="re-textarea" placeholder="语音转写或输入客户原话（如：母亲希望低楼层靠电梯）" />
        <ReVisitRecording ref="recordingPanel" v-if="selectedOppId && hasReAction('visit')" :key="selectedOppId+'-'+(recordingVisitId || 0)" :opportunity-id="selectedOppId" :visit-id="recordingVisitId" @confirmed="loadSituation" />
        <view class="re-row-actions">
          <button v-if="hasReAction('ai')" class="re-btn re-btn-primary" @click="generateDraft">生成复盘草稿</button>
          <button class="re-btn re-btn-secondary" @click="loadSituation">查看购房情况</button>
        </view>
        <view v-if="draft" class="re-draft-box">
          <text class="re-card-title">{{['rule-fallback','manual-review'].includes(draft.modelId)?'口述摘录':'模型整理'}} · {{draft.status==='CONFIRMED'?'已入档':'待核对'}}</text>
          <text class="re-meta">本次跟进内容</text>
          <textarea v-model="editedSummary" class="re-textarea" />
          <template v-if="draft.status!=='CONFIRMED'"><text v-if="recapFields.preferences.length">勾选已核实的客户需求</text><checkbox-group @change="reviewedNeeds=$event.detail.value"><label v-for="q in recapFields.preferences" :key="q" style="display:block;padding:6px 0"><checkbox :value="q"/>{{q}}</label></checkbox-group>
          <input v-model="recapNextAction" class="re-input" placeholder="已约定的下一步（选填）"/>
          <picker mode="date" :value="recapDay" @change="recapDay=$event.detail.value"><view class="re-picker-box">{{recapDay || '下次联系日期（选填）'}}</view></picker>
          <template v-if="recapDay">
            <picker mode="time" :value="recapTime" @change="recapTime=$event.detail.value"><view class="re-picker-box">{{recapTime || '选择联系时间'}}</view></picker>
            <button class="re-btn re-btn-secondary" @click="recapDay='';recapTime=''">暂不约时间</button>
          </template></template>
          <button v-if="draft.status!=='CONFIRMED'" class="re-btn re-btn-primary" @click="confirmDraft">核对写入跟进</button>
        </view>
        <view v-if="situation" class="re-draft-box">
          <text class="re-card-title">{{ situation.title }}</text>
          <text class="re-meta" v-if="situation.summaryRestricted">仅摘要权限：已隐藏成员与原话细节</text>
          <template v-else>
            <view v-for="e in situation.recordingEvidence" :key="e.recordingId+'-'+e.startSec+'-'+e.endSec">
              <text>{{e.speaker}} · {{e.unitLabel || '本次带看'}} · {{e.value || e.quote}}</text>
              <button class="re-btn re-btn-secondary" @click="recordingPanel?.listen(e.recordingId,e.startSec)">回听 {{e.startSec}}–{{e.endSec}} 秒</button>
            </view>
            <text class="re-meta">共同诉求：{{ (situation.jointGoals || []).join("；") || "无" }}</text>
            <text class="re-meta" style="color: #dc2626" v-if="(situation.statementConflicts || []).length > 0">
              说法冲突：{{ situation.statementConflicts.map((c: any) => `${c.priorStatement} -> ${c.latestStatement}`).join("；") }}
            </text>
          </template>
        </view>
      </view>
    </view>

    <!-- 4. 请假代班 -->
    <view v-if="tab === 'leave' && agendaReady && !loadError">
      <view class="re-card">
        <text class="re-card-title">临时请假与带看代班</text>
        <picker v-if="teamUsers.length > 0" mode="selector" :range="teamUserLabels" @change="onSelectDelegatePicker">
          <view class="re-picker-box">
            <text>接手同事：{{ selectedDelegateLabel || "点击选择代班同事" }}</text>
          </view>
        </picker>
        <view v-else class="re-row-actions">
          <text class="re-meta">暂未读取到可接手同事列表</text>
          <button class="re-btn re-btn-secondary" @click="loadAll">重新读取同事</button>
        </view>
        <view class="re-row-actions">
          <picker mode="date" :value="leaveRange.from" @change="leaveRange.from=$event.detail.value"><view class="re-picker-box">开始 {{leaveRange.from}}</view></picker>
          <picker mode="time" :value="leaveRange.start" @change="leaveRange.start=$event.detail.value"><view class="re-picker-box">{{leaveRange.start}}</view></picker>
        </view>
        <view class="re-row-actions">
          <picker mode="date" :value="leaveRange.to" @change="leaveRange.to=$event.detail.value"><view class="re-picker-box">结束 {{leaveRange.to}}</view></picker>
          <picker mode="time" :value="leaveRange.end" @change="leaveRange.end=$event.detail.value"><view class="re-picker-box">{{leaveRange.end}}</view></picker>
        </view>
        <input v-model="leaveReason" class="re-input" placeholder="请假交接说明（必填）" />
        <button class="re-btn re-btn-primary" @click="requestLeaveDelegate">提交请假申请</button>
        <view v-for="row in leaveRequests" :key="row.id" class="re-card">
          <text>{{row.reason}} · {{ ({PENDING:'待审批',APPROVED:'已批准',EXPIRED:'已结束',REJECTED:'已驳回'} as Record<string,string>)[row.status] || row.status }}</text>
          <view v-if="hasReAction('team') && row.status==='PENDING' && row.applicantUserId!==resolveActiveReUserIdentity()?.userId" class="re-row-actions">
            <button class="re-btn re-btn-primary" @click="reviewLeave(row,true)">指定代班并批准</button>
            <button class="re-btn re-btn-secondary" @click="reviewLeave(row,false)">驳回</button>
          </view>
        </view>
      </view>
    </view>

    <!-- 底部弹窗操作表（约带看 / 改时间 / 登记结果 / 记跟进 / 加计划） -->
    <view v-if="activeSheet" class="re-sheet-mask" @click="activeSheet = ''">
      <view class="re-sheet-body" @click.stop>
        <template v-if="activeSheet === 'visit'">
          <text class="re-card-title">约带看</text>
          <picker mode="selector" :range="opportunityLabels" @change="onSelectOppPicker">
            <view class="re-picker-box"><text>客户：{{ selectedOpportunityLabel || "点击选择客户" }}</text></view>
          </picker>
          <picker mode="selector" :range="projectLabels" @change="onSelectProjectPicker">
            <view class="re-picker-box"><text>楼盘：{{ selectedProjectLabel || "可选：选择在售楼盘" }}</text></view>
          </picker>
          <view class="re-row-actions">
            <picker mode="date" :value="visitForm.date" @change="visitForm.date = $event.detail.value">
              <view class="re-picker-box">日期 {{ visitForm.date || "请选择" }} ⌄</view>
            </picker>
            <picker mode="time" :value="visitForm.time || '10:00'" @change="visitForm.time = $event.detail.value">
              <view class="re-picker-box">时间 {{ visitForm.time || "10:00" }} ⌄</view>
            </picker>
          </view>
          <view class="re-row-actions">
            <button class="re-btn re-btn-secondary" @click="activeSheet = ''">取消</button>
            <button class="re-btn re-btn-primary" @click="submitVisit">保存带看</button>
          </view>
        </template>

        <template v-else-if="activeSheet === 'reschedule'">
          <text class="re-card-title">修改带看时间</text>
          <text class="re-meta">{{ rescheduleForm.opportunityTitle }} · 原定 {{ rescheduleForm.originalTime }}</text>
          <view class="re-row-actions">
            <picker mode="date" :value="rescheduleForm.newDate" @change="rescheduleForm.newDate = $event.detail.value">
              <view class="re-picker-box">新日期 {{ rescheduleForm.newDate || "请选择" }} ⌄</view>
            </picker>
            <picker mode="time" :value="rescheduleForm.newTime || '14:00'" @change="rescheduleForm.newTime = $event.detail.value">
              <view class="re-picker-box">新时间 {{ rescheduleForm.newTime || "14:00" }} ⌄</view>
            </picker>
          </view>
          <input v-model="rescheduleForm.reason" class="re-input" placeholder="改期原因（必填）" />
          <view class="re-row-actions">
            <button class="re-btn re-btn-secondary" @click="activeSheet = ''">取消</button>
            <button class="re-btn re-btn-primary" @click="submitReschedule">确认改时间</button>
          </view>
        </template>

        <template v-else-if="activeSheet === 'complete'">
          <text class="re-card-title">登记带看结果</text>
          <text class="re-meta">{{ completeForm.opportunityTitle }}</text>
          <view class="re-row-actions" style="margin-bottom: 10px">
            <button class="re-pill-btn" :class="{ active: completeForm.outcome === 'COMPLETED' }" @click="completeForm.outcome = 'COMPLETED'">实际到场</button>
            <button class="re-pill-btn" :class="{ active: completeForm.outcome === 'NO_SHOW' }" @click="completeForm.outcome = 'NO_SHOW'">未到</button>
            <button class="re-pill-btn" :class="{ active: completeForm.outcome === 'CANCELLED' }" @click="completeForm.outcome = 'CANCELLED'">双方同意取消</button>
            <button class="re-pill-btn" :class="{ active: completeForm.outcome === 'CLIENT_CANCELLED' }" @click="completeForm.outcome = 'CLIENT_CANCELLED'">客户单方取消</button>
          </view>
          <input v-model="completeForm.feedbackText" class="re-input" placeholder="客户与成员意见（或取消原因）" />
          <input v-model="completeForm.nextPromise" class="re-input" placeholder="下一步跟进安排" />
          <view class="re-row-actions">
            <button class="re-btn re-btn-secondary" @click="activeSheet = ''">取消</button>
            <button class="re-btn re-btn-primary" @click="submitCompleteVisit">保存结果</button>
          </view>
        </template>

        <template v-else-if="activeSheet === 'followup'">
          <text class="re-card-title">记跟进</text>
          <picker mode="selector" :range="opportunityLabels" @change="onSelectOppPicker">
            <view class="re-picker-box"><text>客户：{{ selectedOpportunityLabel || "点击选择客户" }}</text></view>
          </picker>
          <textarea v-model="followUpForm.quoteOrSummary" class="re-textarea" placeholder="记录本次沟通实际结果" />
          <input v-model="followUpForm.nextAction" class="re-input" placeholder="下次联系事项（选填）" />
          <view class="re-row-actions">
            <button class="re-btn re-btn-secondary" @click="activeSheet = ''">取消</button>
            <button class="re-btn re-btn-primary" @click="submitFollowUp">保存跟进</button>
          </view>
        </template>

        <template v-else-if="activeSheet === 'plan'">
          <text class="re-card-title">加个人计划</text>
          <input v-model="planForm.title" aria-label="计划内容" class="re-input" placeholder="计划内容（如：下午回访陈女士）" />
          <picker mode="date" :value="planForm.planDate" @change="planForm.planDate = $event.detail.value">
            <view class="re-picker-box">计划日期　{{ planForm.planDate }}　⌄</view>
          </picker>
          <radio-group class="plan-time-modes" aria-label="计划时间" @change="changePlanTiming($event.detail.value)">
            <label><radio value="date" :checked="!planForm.timed"/>不指定时间</label>
            <label><radio value="timed" :checked="planForm.timed"/>指定时间</label>
          </radio-group>
          <template v-if="planForm.timed">
            <picker mode="time" :value="planForm.startTime || '09:00'" @change="planForm.startTime=$event.detail.value; planTimingIssue=''">
              <view class="re-picker-box plan-start">开始时间（必填）　{{planForm.startTime || '请选择'}}　⌄</view>
            </picker>
            <view class="plan-end-row"><picker mode="time" :value="planForm.endTime || planForm.startTime || '09:00'" @change="planForm.endTime=$event.detail.value; planTimingIssue=''">
              <view class="re-picker-box plan-end">结束时间　{{planForm.endTime || '选填'}}　⌄</view>
            </picker><button v-if="planForm.endTime" class="clear-plan-end" @click="planForm.endTime='';planTimingIssue=''">清除</button></view>
          </template>
          <text v-if="planTimingIssue" role="alert" class="plan-time-error">{{planTimingIssue}}</text>
          <view class="re-row-actions">
            <button class="re-btn re-btn-secondary" @click="activeSheet = ''">取消</button>
            <button class="re-btn re-btn-primary" :disabled="planSaving" :loading="planSaving" @click="submitPlan">添加计划</button>
          </view>
        </template>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { estateReadState } from "../../utils/re-read-state";
import { estateAccessDenied } from "../../utils/re-navigation";
import { opportunityStageLabel } from "../../../../shared/real-estate/follow-up-history";
import { useEstatePageAccess } from "../../utils/re-page-access";
import ReAccessNotice from "../../components/real-estate/ReAccessNotice.vue";
import {readRecapFields} from "../../../../shared/real-estate/recap";
import {localWorkDate,personalPlanTiming,workPlanSlot,workPlanTitle} from "../../../../shared/real-estate/calendar";
import { onLoad, onShow } from "@dcloudio/uni-app";
import ReMobileInbox from "../../components/real-estate/ReMobileInbox.vue";
import ReVisitRecording from "../../components/real-estate/ReVisitRecording.vue";
import {hasReAction} from "../../utils/re-navigation";
import ReBuyerDocuments from "../../components/real-estate/ReBuyerDocuments.vue";
import ReMobileDailyActionsCard from "../../components/real-estate/ReMobileDailyActionsCard.vue";
import ReMobileVisitorRadar from "../../components/real-estate/ReMobileVisitorRadar.vue";
import ReMobileNav from "../../components/real-estate/ReMobileNav.vue";
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
function openTeamManage() { uni.navigateTo({ url: "/pages/real-estate/team" }); }
function openQuickCreate() { uni.navigateTo({ url: "/pages/real-estate/opportunities?intent=create" }); }
function openProjectsCalc() { uni.navigateTo({ url: "/pages/real-estate/projects" }); }
function openWorkphoneHub() { uni.navigateTo({ url: "/pages/real-estate/queue?domain=visits&page=recordings" }); }
function openFeedAiHub() { uni.navigateTo({ url: "/pages/real-estate/queue?domain=analytics&page=conversion" }); }
import {
  apiAcceptReAssignment,
  apiSyncFieldDraft,
  apiClaimRePoolOpportunity,
  apiCompleteReWorkPlan,
  apiConfirmReAiDraft,
  apiCreateReWorkPlan,
  apiGenerateReAiDraft,
  apiGetRePurchaseSituation,
  apiListRealEstateOpportunities,
  apiListReAlerts,
  apiListReDailyVisits, apiListMyReVisits,
  apiListReOfflineConflicts,
  apiListRePendingAssignments,
  apiListRePoolOpportunities,
  apiListReProjects,
  apiListReTeamUsers,
  apiListReWorkPlans,
  apiRejectReAssignment,
  apiRevealReDelegateContact,
  apiReopenReWorkPlan,
  apiRescheduleReVisit,
  apiResolveReOfflineConflict,
  apiScheduleReVisit,
  apiSubmitReLeave, apiListReLeave, apiDecideReLeave
} from "../../api/real-estate";
import {
  loadReOfflineSnapshot, isOfflineNetworkError, saveFieldDraft, removeFieldDraft, type FieldDraft,
  resolveActiveReUserIdentity,
  saveReOfflineSnapshot,
  wipeReOfflineSnapshotsOnRevoke
} from "../../utils/re-offline-cache";

const todayStr = localWorkDate();
const tomorrowStr = localWorkDate(1);
const activeDate = ref(todayStr);

const agendaFilter=ref<""|"visits"|"plans">("");
const agendaTitle=computed(()=>agendaFilter.value==="visits"?"我的带看":agendaFilter.value==="plans"?"我的计划":"我的工作");
const requestedAssignment=ref<number>();
const completeVisitId=ref<number>();
const tab = ref<"today" | "pool" | "ai" | "leave">("today");
onLoad((params)=>{const value=String(params?.tab || "");if(['today', 'pool', 'ai', 'leave'].includes(value))tab.value=value as typeof tab.value;
  if(params?.agenda==="visits" || params?.agenda==="plans")agendaFilter.value=params.agenda;
  if(Number(params?.assignmentId)>0)requestedAssignment.value=Number(params?.assignmentId);
  if(Number(params?.completeVisit)>0)completeVisitId.value=Number(params?.completeVisit);
  if(Number(params?.opportunityId)>0) selectedOppId.value=Number(params?.opportunityId);
  if(Number(params?.visitId)>0) recordingVisitId.value=Number(params?.visitId);});
const activeSheet = ref<"" | "visit" | "reschedule" | "complete" | "followup" | "plan">("");

const plans = ref<any[]>([]);
const visits = ref<any[]>([]);
const poolCards = ref<any[]>([]);
const alerts = ref<any[]>([]);
const inboxRevision=ref(0);
onShow(()=>{inboxRevision.value++;});
const opportunities = ref<any[]>([]);
const agendaCustomers=computed(()=>new Map(opportunities.value.map(o=>[o.id,o])));
const projects = ref<any[]>([]);
const teamUsers = ref<any[]>([]);
const leaveRequests = ref<any[]>([]);
const leaveRange = reactive({from:localWorkDate(),to:localWorkDate(),start:"09:00",end:"18:00"});
const assignmentsReady=ref(false);
const pendingAssignments = ref<any[]>([]);
const displayedAssignments=computed(()=>requestedAssignment.value ? pendingAssignments.value.filter(a=>a.id===requestedAssignment.value) : pendingAssignments.value);
const offlineConflicts = ref<any[]>([]);


function go(url: string) {
  uni.redirectTo({ url });
}

const offlineNotice = ref("");
const loadError = ref("");
const agendaBusy=ref(true);
const agendaState=estateReadState(), agendaReady=agendaState.ready;
let agendaRequest=0;

const recordingVisitId = ref<number>();
const recordingPanel = ref<InstanceType<typeof ReVisitRecording>>();
const selectedOppId = ref<number | undefined>(undefined);
const selectedProjectCode = ref("");
const aiTranscript = ref("");
const editedSummary = ref("");
const draft = ref<any>(null);
const reviewedNeeds=ref<string[]>([]),recapNextAction=ref("");
const recapDay = ref(""), recapTime = ref("");
const recapFields=computed(()=>readRecapFields(draft.value?.extractedJson));
const situation = ref<any>(null);

const delegateUserId = ref<number | undefined>(undefined);
const delegateUserIdText = ref("");
const leaveReason = ref("");

const visitForm = reactive({ date: todayStr, time: "10:00", projectCode: "" });
const rescheduleForm = reactive({ visitId: 0, opportunityTitle: "", originalTime: "", newDate: todayStr, newTime: "14:00", reason: "" });
const completeForm = reactive({ visitId: 0, opportunityTitle: "", outcome: "COMPLETED" as "COMPLETED" | "NO_SHOW" | "CANCELLED" | "CLIENT_CANCELLED", feedbackText: "", nextPromise: "" });
const followUpForm = reactive({ quoteOrSummary: "", nextAction: "" });
const planForm = reactive({ title:"",planDate:todayStr,timed:false,startTime:"",endTime:"" });
const planSaving=ref(false),planTimingIssue=ref("");
function changePlanTiming(value:string){planForm.timed=value==="timed";planTimingIssue.value="";}

const opportunityLabels = computed(() => opportunities.value.map((o) => `${o.opportunityCode} · ${o.title}`));
const projectLabels = computed(() => projects.value.map((p) => p.projectName));
const teamUserLabels = computed(() => teamUsers.value.map((u) => u.nickname || u.username));

const selectedOpportunityLabel = computed(() => {
  const o = opportunities.value.find((x) => x.id === selectedOppId.value);
  return o ? `${o.opportunityCode} · ${o.title}` : "";
});
const selectedProjectLabel = computed(() => {
  const p = projects.value.find((x) => x.projectCode === selectedProjectCode.value);
  return p ? p.projectName : selectedProjectCode.value;
});
const selectedDelegateLabel = computed(() => {
  const u = teamUsers.value.find((x) => x.id === delegateUserId.value);
  return u ? u.nickname || u.username : "";
});

const agendaItems = computed(() => {
  const items: Array<{ key: string; kind: "VISIT" | "PLAN"; sortKey: string; timeLabel: string; visit?: any; plan?: any }> = [];
  for (const v of agendaFilter.value==="plans" ? [] : visits.value) {
    const t = String(v.scheduledStartAt || "").slice(11, 16) || "00:00";
    items.push({ key: `V-${v.id}`, kind: "VISIT", sortKey: `${v.scheduledStartAt || ""}-V-${v.id}`, timeLabel: t, visit: v });
  }
  for (const p of agendaFilter.value==="visits" ? [] : plans.value) {
    const slot=workPlanSlot(p,p.planDate || activeDate.value);
    items.push({ key: `P-${p.id}`, kind: "PLAN", sortKey: `${slot.sortAt}-P-${p.id}`, timeLabel:slot.label, plan:p });
  }
  return items.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
});

function visitStatusLabel(status?: string) {
  const map: Record<string, string> = { SCHEDULED: "已约好", COMPLETED: "已完成", RESCHEDULED: "已改时间", NO_SHOW: "未到", CANCELLED: "双方取消", CLIENT_CANCELLED: "客户单方取消" };
  return (status && map[status]) || status || "已安排";
}

function onSelectOppPicker(e: any) {
  recordingVisitId.value = undefined;
  const idx = Number(e?.detail?.value);
  if (opportunities.value[idx]) selectedOppId.value = opportunities.value[idx].id;
}

function onSelectProjectPicker(e: any) {
  const idx = Number(e?.detail?.value);
  if (projects.value[idx]) {
    selectedProjectCode.value = projects.value[idx].projectCode;
    visitForm.projectCode = projects.value[idx].projectCode;
  }
}

function onSelectDelegatePicker(e: any) {
  const idx = Number(e?.detail?.value);
  if (teamUsers.value[idx]) delegateUserId.value = teamUsers.value[idx].id;
}

function switchDate(date: string) {
  activeDate.value = date;
  void loadAll();
}

function openSheet(name: "visit" | "followup" | "plan") {
  if(name==="plan"){
    planTimingIssue.value="";
    if(!planForm.title.trim()) Object.assign(planForm,{planDate:activeDate.value,timed:false,startTime:"",endTime:""});
  }
  if (name === "visit") visitForm.date = activeDate.value;
  activeSheet.value = name;
}

async function showDelegateContact(visitId:number) {
  try {
    const {mobile}=await apiRevealReDelegateContact(visitId);
    await uni.showModal({title:"本场代班联系电话",content:mobile,showCancel:false});
  } catch (error:any) { uni.showToast({title:error?.message || "联系方式暂不可查",icon:"none"}); }
}
function openRecording(visit: any) {
  selectedOppId.value=visit.opportunityId; recordingVisitId.value=visit.id; draft.value=null; situation.value=null;
  aiTranscript.value=""; editedSummary.value=""; tab.value="ai";
}
function openVisitWithOpp(oppId: number) {
  selectedOppId.value = oppId;
  visitForm.date = activeDate.value;
  activeSheet.value = "visit";
}

function openFollowUpWithOpp(oppId: number) {
  selectedOppId.value = oppId;
  followUpForm.quoteOrSummary = "";
  followUpForm.nextAction = "";
  activeSheet.value = "followup";
}

function openReschedule(v: any) {
  rescheduleForm.visitId = v.id;
  rescheduleForm.opportunityTitle = v.opportunityTitle;
  rescheduleForm.originalTime = String(v.scheduledStartAt || "").slice(0, 16).replace("T", " ");
  rescheduleForm.newDate = String(v.scheduledStartAt || activeDate.value).slice(0, 10);
  rescheduleForm.newTime = String(v.scheduledStartAt || "14:00").slice(11, 16) || "14:00";
  rescheduleForm.reason = "";
  activeSheet.value = "reschedule";
}

function openCompleteVisit(v: any) {
  completeForm.visitId = v.id;
  completeForm.opportunityTitle = v.opportunityTitle;
  completeForm.outcome = "COMPLETED";
  completeForm.feedbackText = "";
  completeForm.nextPromise = "";
  activeSheet.value = "complete";
}

async function loadAll() {
  const revision=++agendaRequest;
  const view=agendaState.begin(activeDate.value,agendaFilter.value);
  agendaBusy.value=true;
  offlineNotice.value = "";
  loadError.value = "";
  const identity = resolveActiveReUserIdentity();
  try {
    const [p, v, pool, a, opps, projs, users, assigns, conflicts, leaves] = await Promise.all([
      apiListReWorkPlans(activeDate.value),
      agendaFilter.value==="visits" ? apiListMyReVisits(activeDate.value) : apiListReDailyVisits(activeDate.value),
      hasReAction("pool") ? apiListRePoolOpportunities() : [],
      apiListReAlerts(),
      apiListRealEstateOpportunities(),
      apiListReProjects(),
      hasReAction("visit") || hasReAction("oa") ? apiListReTeamUsers() : [],
      apiListRePendingAssignments().catch(() => []),
      apiListReOfflineConflicts().catch(() => []),
      hasReAction("query") ? apiListReLeave() : []
    ]);
    if(revision!==agendaRequest || !view.current())return;
    let refreshedConflicts = conflicts || [];
    if(identity) {
      const queue=loadReOfflineSnapshot(identity.tenantId,identity.userId)?.drafts || [];
      for(const draft of queue) {
        const signedIn=resolveActiveReUserIdentity();
        if (!signedIn || signedIn.tenantId!==identity.tenantId || signedIn.userId!==identity.userId) return;
        await apiSyncFieldDraft(draft);
        await removeFieldDraft(identity.tenantId,identity.userId,draft.draftKey);
      }
      if (queue.length) {refreshedConflicts=await apiListReOfflineConflicts();uni.showToast({title:"离线草稿已同步",icon:"none"});}
    }
    if(revision!==agendaRequest || !view.current())return;
    view.confirm();
    leaveRequests.value=leaves || [];
    plans.value = p || [];
    visits.value = v || [];
    if(completeVisitId.value) {
      const visit=visits.value.find(row=>row.id===completeVisitId.value);
      completeVisitId.value=undefined;
      if(visit && visit.status==='SCHEDULED')openCompleteVisit(visit);
      else uni.showToast({title:"预约状态已变更，请核对日程",icon:"none"});
    }
    poolCards.value = pool || [];
    alerts.value = a || [];
    opportunities.value = opps || [];
    projects.value = projs || [];
    teamUsers.value = users || [];
    pendingAssignments.value = assigns || [];assignmentsReady.value=true;
    if(requestedAssignment.value)uni.pageScrollTo({selector:"#inbound-assignment",duration:0});
    offlineConflicts.value = refreshedConflicts.filter((c: any) => c.resolutionStatus === "CONFLICT_PENDING");
    if (!selectedOppId.value && opportunities.value.length > 0) {
      selectedOppId.value = opportunities.value[0].id;
    }
    if (identity) {
      await saveReOfflineSnapshot({
        opportunities:opportunities.value.map(o=>({id:o.id,title:o.title,version:o.version})),
        tenantId: identity.tenantId,
        userId: identity.userId,
        savedAt: new Date().toISOString(),
        plans: plans.value,
        visits: visits.value
      });
    }
  } catch (err: any) {
    if(revision!==agendaRequest || !view.current())return;
    if (estateAccessDenied(err)) {
      agendaReady.value=false;
      wipeReOfflineSnapshotsOnRevoke();
      plans.value = [];
      visits.value = [];
      loadError.value = "登录已过期或权限已变更，已清理离线缓存，请重新登录";
      return;
    }
    if (identity && isOfflineNetworkError(err)) {
      const snap = loadReOfflineSnapshot(identity.tenantId, identity.userId);
      if (snap) {
        plans.value = (snap.plans || []).filter(plan=>plan.planDate===activeDate.value);
        visits.value = (snap.visits || []).filter(visit=>String(visit.scheduledStartAt).startsWith(activeDate.value)
          && (agendaFilter.value!=="visits" || [visit.ownerUserId,visit.hostUserId,visit.delegateUserId].includes(identity.userId)));
        opportunities.value=snap.opportunities || [];
        if (!selectedOppId.value && opportunities.value.length) selectedOppId.value=opportunities.value[0].id;
        view.confirm();
        offlineNotice.value = `网络异常，当前为加密只读离线快照（${snap.savedAt.slice(0, 16).replace("T", " ")}）`;
        return;
      }
    }
    loadError.value = err?.message || "日程读取失败，点击可重试";
  } finally {
    if(revision===agendaRequest)agendaBusy.value=false;
  }
}

async function submitVisit() {
  if (!selectedOppId.value) {
    uni.showToast({ title: "请选择客户", icon: "none" });
    return;
  }
  try {
    await apiScheduleReVisit({
      opportunityId: selectedOppId.value,
      projectCode: visitForm.projectCode || undefined,
      visitKind: "ONSITE",
      channel: "WECHAT",
      candidateTime: `${visitForm.date}T${visitForm.time}:00`,
      durationMinutes: 60,
      confirmedByCustomer: true
    });
    activeSheet.value = "";
    activeDate.value = visitForm.date;
    uni.showToast({ title: "带看已约好", icon: "success" });
    await loadAll();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "时段冲突或保存失败", icon: "none" });
  }
}

async function submitReschedule() {
  if (!rescheduleForm.reason.trim()) {
    uni.showToast({ title: "请填写改时间原因", icon: "none" });
    return;
  }
  try {
    await apiRescheduleReVisit(
      rescheduleForm.visitId,
      `${rescheduleForm.newDate}T${rescheduleForm.newTime}:00`,
      rescheduleForm.reason.trim()
    );
    activeSheet.value = "";
    activeDate.value = rescheduleForm.newDate;
    uni.showToast({ title: "改时间已保存", icon: "success" });
    await loadAll();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "改期冲突或失败", icon: "none" });
  }
}

async function submitFieldDraft(kind:FieldDraft["draftType"],targetId:number,version:number,form:object) {
  const identity=resolveActiveReUserIdentity();
  if (!identity) throw new Error("请重新登录以保存草稿");
  const draft=await saveFieldDraft(identity.tenantId,identity.userId,{draftType:kind,targetId,clientVersion:version,localPayloadJson:JSON.stringify(form)});
  try {
    const result=await apiSyncFieldDraft(draft);
    await removeFieldDraft(identity.tenantId,identity.userId,draft.draftKey);
    return result.resolutionStatus==="CONFLICT_PENDING" ? "草稿已送入冲突箱，请核对" : "已保存";
  } catch(error:any) {
    if (isOfflineNetworkError(error)) return "草稿已加密保存在本机，联网后自动提交";
    await removeFieldDraft(identity.tenantId,identity.userId,draft.draftKey);
    throw error;
  }
}
async function submitCompleteVisit() {
  try {
    const row=visits.value.find(v=>v.id===completeForm.visitId);
    const msg=await submitFieldDraft("VISIT_FEEDBACK",completeForm.visitId,row?.version,{
      outcome:completeForm.outcome,actualAttendeeCount:completeForm.outcome==="COMPLETED"?1:0,
      unitFeedbacks:completeForm.feedbackText.trim()?[completeForm.feedbackText.trim()]:[],
      nextPromise:completeForm.nextPromise.trim() || undefined,
      cancelOrNoShowReason:completeForm.outcome==="COMPLETED"?undefined:completeForm.feedbackText.trim()
    });
    activeSheet.value="";uni.showToast({title:msg,icon:"none"});await loadAll();
  } catch(error:any) {uni.showToast({title:error?.message || "登记失败",icon:"none"});}
}
async function submitFollowUp() {
  if (!selectedOppId.value || !followUpForm.quoteOrSummary.trim()) {uni.showToast({title:"请选择客户并填写沟通结果",icon:"none"});return;}
  try {
    const row=opportunities.value.find(o=>o.id===selectedOppId.value);
    const msg=await submitFieldDraft("FOLLOW_UP",selectedOppId.value,row?.version,{
      opportunityId:selectedOppId.value,channel:"PHONE",quoteOrSummary:followUpForm.quoteOrSummary.trim(),nextAction:followUpForm.nextAction.trim()||undefined
    });
    activeSheet.value="";uni.showToast({title:msg,icon:"none"});await loadAll();
  } catch(error:any) {uni.showToast({title:error?.message || "保存失败",icon:"none"});}
}

async function submitPlan() {
  if(planSaving.value)return;
  if (!planForm.title.trim()) {
    uni.showToast({ title: "请输入计划内容", icon: "none" });
    return;
  }
  const timing=personalPlanTiming(planForm);
  if(!timing.ok){planTimingIssue.value=timing.issue;return;}
  planTimingIssue.value="";planSaving.value=true;
  try {
    await apiCreateReWorkPlan({
      ...timing.fields,
      title: planForm.title.trim(),
      planDate: planForm.planDate,
      taskType: "PERSONAL"
    });
    activeSheet.value = "";
    planForm.title = "";
    activeDate.value = planForm.planDate;
    uni.showToast({ title: "个人计划已添加", icon: "success" });
    await loadAll();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "保存失败", icon: "none" });
  } finally {planSaving.value=false;}
}

async function completePlan(planId: number) {
  await apiCompleteReWorkPlan(planId, "移动端完成");
  uni.showToast({ title: "计划已完成", icon: "success" });
  await loadAll();
}

async function reopenPlan(planId: number) {
  await apiReopenReWorkPlan(planId);
  uni.showToast({ title: "已撤销完成", icon: "success" });
  await loadAll();
}

async function acceptAssign(id: number) {
  await apiAcceptReAssignment(id);
  uni.showToast({ title: "已接收客户", icon: "success" });
  await loadAll();
}

async function rejectAssign(id: number) {
  await apiRejectReAssignment(id);
  uni.showToast({ title: "已退回派单", icon: "none" });
  await loadAll();
}

async function resolveConflict(conflictId: number, acceptLocal: boolean) {
  await apiResolveReOfflineConflict(conflictId, acceptLocal);
  uni.showToast({ title: "离线冲突已处理", icon: "success" });
  await loadAll();
}

async function reviewLeave(row:any,approve:boolean) {
  try {
    let delegate=row.delegateUserId;
    if (approve) {
      const options=teamUsers.value.filter((u)=>u.id!==row.applicantUserId);
      if (!options.length) { uni.showToast({title:"暂无可指派同事",icon:"none"});return; }
      const choice=await uni.showActionSheet({itemList:options.map((u)=>u.nickname || u.username)});
      delegate=options[choice.tapIndex].id;
    }
    await apiDecideReLeave(row.id,approve,delegate); leaveRequests.value=await apiListReLeave();
  } catch(error:any) { if (!/cancel/i.test(error?.errMsg || "")) uni.showToast({title:error?.message || "办理失败",icon:"none"}); }
}

async function requestLeaveDelegate() {
  const targetUserId = delegateUserId.value || Number(delegateUserIdText.value);
  if (!targetUserId || !leaveReason.value.trim()) {
    uni.showToast({ title: "请选择代班同事并填写请假原因", icon: "none" });
    return;
  }
  try {
    await apiSubmitReLeave(targetUserId,leaveReason.value.trim(),leaveRange.from+"T"+leaveRange.start+":00",leaveRange.to+"T"+leaveRange.end+":00");
    leaveReason.value = "";
    uni.showToast({ title: "申请已提交，等待审批", icon: "success" });
    await loadAll();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "代班提交失败", icon: "none" });
  }
}

async function claim(opportunityId: number) {
  try {
    await apiClaimRePoolOpportunity(opportunityId);
    uni.showToast({ title: "已领取客户", icon: "success" });
    await loadAll();
  } catch (err: any) {
    uni.showToast({ title: err?.message || "领取失败", icon: "none" });
  }
}

async function generateDraft() {
  if (!selectedOppId.value || !aiTranscript.value.trim()) {
    uni.showToast({ title: "请选择客户并输入口述内容", icon: "none" });
    return;
  }
  draft.value = await apiGenerateReAiDraft(selectedOppId.value, aiTranscript.value.trim());
  editedSummary.value = draft.value.rawTranscript;
  reviewedNeeds.value = [];
  recapNextAction.value = recapFields.value.nextAction;
  recapDay.value = "";
  recapTime.value = "";
}

async function confirmDraft() {
  if (!draft.value) return;
  if (recapDay.value && !recapTime.value) {
    uni.showToast({ title: "请选择联系时间", icon: "none" });
    return;
  }
  const dueAt = recapDay.value ? `${recapDay.value}T${recapTime.value}:00` : undefined;
  draft.value = await apiConfirmReAiDraft(draft.value.id, editedSummary.value.trim(), `app-ai-${draft.value.id}`, reviewedNeeds.value, recapNextAction.value.trim(), dueAt);
  uni.showToast({ title: "已核对入档", icon: "success" });
}

async function loadSituation() {
  if (!selectedOppId.value) {
    uni.showToast({ title: "请先选择客户", icon: "none" });
    return;
  }
  situation.value = await apiGetRePurchaseSituation(selectedOppId.value);
}

const networkChanged = (state: { isConnected: boolean }) => { if (state.isConnected && estateAccess.value === "allowed") void loadAll(); };
onUnmounted(() => uni.offNetworkStatusChange(networkChanged));
onMounted(() => uni.onNetworkStatusChange(networkChanged));
const {state: estateAccess, check: retryAccess} = useEstatePageAccess("workbench", loadAll, true);
</script>

<style scoped>

.re-wb-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; gap: 8px; }
.re-wb-title { font-size: 20px; font-weight: 700; display: block; color: #0f172a; }
.re-wb-date { font-size: 13px; color: #64748b; }
.re-date-pills { display: flex; gap: 6px; }
.re-pill-btn { font-size: 14px; min-height: 44px; padding: 0 14px; border-radius: 8px; background: #e2e8f0; color: #334155; }
.re-pill-btn.active { background: #1d4ed8; color: #fff; }
.re-quick-bar { display: flex; gap: 8px; margin-bottom: 10px; }
.re-wb-tabs { display: flex; gap: 6px; margin-bottom: 12px; }
.re-tab { flex: 1; font-size: 14px; min-height: 44px; border-radius: 8px; background: #e2e8f0; color: #334155; }
.re-tab.active { background: #2563eb; color: #ffffff; }
.re-banner { border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.re-banner-warn { background: #fffbeb; border-left: 4px solid #f59e0b; }
.re-banner-err { background: #fef2f2; border-left: 4px solid #dc2626; }
.re-mini-btn { min-height: 36px; font-size: 13px; padding: 0 12px; background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; }
.re-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; margin-bottom: 10px; }
.re-card-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.re-time-badge { font-size: 14px; font-weight: 700; color: #1d4ed8; }
.re-status-badge { font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #eff6ff; color: #1d4ed8; }
.re-card-title { font-size: 16px; font-weight: 600; display: block; color: #0f172a; }
.re-meta { font-size: 13px; color: #64748b; display: block; margin: 4px 0 10px; }
.re-row-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.re-btn { flex: 1; font-size: 15px; min-height: 44px; padding: 0 12px; border-radius: 8px; display: flex; align-items: center; justify-content: center; }
.re-btn-primary { background: #2563eb; color: #ffffff; }
.re-btn-secondary { background: #f1f5f9; color: #0f172a; border: 1px solid #cbd5e1; }
.re-btn-warn { background: #f59e0b; color: #ffffff; }
.re-picker-box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 10px; font-size: 15px; background: #fff; }
.re-input, .re-textarea { width: 100%; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; margin-bottom: 10px; font-size: 16px; box-sizing: border-box; background: #fff; }
.re-input { height: 44px; padding: 0 12px; }
.re-draft-box { margin-top: 12px; border-top: 1px solid #e2e8f0; padding-top: 10px; }
.re-empty-box { text-align: center; padding: 24px 14px; }
.re-empty { text-align: center; color: #94a3b8; padding: 28px 0; font-size: 15px; }
.re-notif-row { border-top: 1px dashed #e2e8f0; padding-top: 6px; margin-top: 6px; }
.re-sheet-mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: flex-end; z-index: 999; }
.re-sheet-body { width: 100%; background: #fff; border-radius: 16px 16px 0 0; padding: 18px 16px 24px; max-height: 85vh; overflow-y: auto; }
.plan-time-modes,.plan-time-modes label,.plan-end-row{display:flex;align-items:center;gap:8px}.plan-time-modes{margin-bottom:8px;gap:18px;flex-wrap:wrap}.plan-time-modes label,.clear-plan-end{min-height:44px;font-size:15px}.plan-end-row picker{flex:1}.clear-plan-end{margin:0 0 10px;padding:0 12px;line-height:44px;color:#355885;background:#f1f5f9}.plan-time-error{display:block;margin:0 0 10px;color:#a02a23}
</style>
