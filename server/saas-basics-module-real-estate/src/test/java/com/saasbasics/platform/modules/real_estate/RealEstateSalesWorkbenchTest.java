package com.saasbasics.platform.modules.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.crm.mapper.CrmFollowUpRecordMapper;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;

class RealEstateSalesWorkbenchTest {

    private RePoolConfigMapper poolConfigMapper;
    private ReOpportunityMapper opportunityMapper;
    private ReOpportunityAssignmentMapper assignmentMapper;
    private ReContributionEventMapper contributionMapper;
    private ReVisitAppointmentMapper visitMapper;
    private ReTenantConfigMapper tenantConfigMapper;
    private ReFamilyMemberMapper memberMapper;
    private ReFollowUpMapper followUpMapper;
    private ReInvitationMapper invitationMapper;
    private ReAppointmentChainMapper chainMapper;
    private ReWorkPlanMapper workPlanMapper;
    private ReLeaveDelegationMapper leaveDelegationMapper;
    private ReIdempotencyRecordMapper idempotencyMapper;
    private ReAuditLogMapper auditLogMapper;
    private CrmFollowUpRecordMapper crmFollowUpRecordMapper;
    private ReAiRecapDraftMapper aiDraftMapper;
    private RePreferenceMapper preferenceMapper;

    private RealEstatePoolAndTransferService poolService;
    private RealEstateFollowUpAndVisitService visitService;
    private RealEstateAiRecapService aiService;

    @BeforeAll
    static void initLambdas() {
        MapperBuilderAssistant assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "");
        TableInfoHelper.initTableInfo(assistant, RePoolConfigEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOpportunityEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOpportunityAssignmentEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReContributionEventEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReVisitAppointmentEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReTenantConfigEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReFamilyMemberEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReFollowUpEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReInvitationEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAppointmentChainEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReWorkPlanEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReLeaveDelegationEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReIdempotencyRecordEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAuditLogEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAiRecapDraftEntity.class);
        TableInfoHelper.initTableInfo(assistant, RePreferenceEntity.class);
    }

    @BeforeEach
    void setUp() {
        poolConfigMapper = mock(RePoolConfigMapper.class);
        opportunityMapper = mock(ReOpportunityMapper.class);
        assignmentMapper = mock(ReOpportunityAssignmentMapper.class);
        contributionMapper = mock(ReContributionEventMapper.class);
        visitMapper = mock(ReVisitAppointmentMapper.class);
        tenantConfigMapper = mock(ReTenantConfigMapper.class);
        memberMapper = mock(ReFamilyMemberMapper.class);
        followUpMapper = mock(ReFollowUpMapper.class);
        invitationMapper = mock(ReInvitationMapper.class);
        chainMapper = mock(ReAppointmentChainMapper.class);
        workPlanMapper = mock(ReWorkPlanMapper.class);
        leaveDelegationMapper = mock(ReLeaveDelegationMapper.class);
        idempotencyMapper = mock(ReIdempotencyRecordMapper.class);
        auditLogMapper = mock(ReAuditLogMapper.class);
        crmFollowUpRecordMapper = mock(CrmFollowUpRecordMapper.class);
        aiDraftMapper = mock(ReAiRecapDraftMapper.class);
        preferenceMapper = mock(RePreferenceMapper.class);

        ObjectMapper objectMapper = new ObjectMapper();
        RealEstateSecurityService securityService = new RealEstateSecurityService(
                null, opportunityMapper, auditLogMapper, tenantConfigMapper);
        poolService = new RealEstatePoolAndTransferService(
                poolConfigMapper, opportunityMapper, assignmentMapper, contributionMapper,
                visitMapper, tenantConfigMapper, securityService, null, null, objectMapper);
        visitService = new RealEstateFollowUpAndVisitService(
                opportunityMapper, memberMapper, poolConfigMapper, tenantConfigMapper,
                followUpMapper, invitationMapper, chainMapper, visitMapper, workPlanMapper,
                leaveDelegationMapper, idempotencyMapper, crmFollowUpRecordMapper,
                securityService, poolService, objectMapper, mock(RealEstateTradeAndMatchService.class));
        aiService = new RealEstateAiRecapService(
                aiDraftMapper, opportunityMapper, tenantConfigMapper, preferenceMapper,
                visitService, securityService, null, objectMapper);

        AuthContext.set(new AuthPrincipal(
                10L, 10L, "alpha", 101L, "sales_a", "顾问A",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:query", "biz_real_estate:pool", "biz_real_estate:followup",
                        "biz_real_estate:visit", "biz_real_estate:ai"),
                List.of(), List.of(), List.of()
        ));
    }

    @AfterEach
    void tearDown() {
        AuthContext.clear();
    }

    @Test
    void enforcesAtomicPoolClaimAndBlocksNoteOnlyRenewal() {
        ReOpportunityEntity poolOpp = new ReOpportunityEntity();
        poolOpp.setId(100L);
        poolOpp.setTenantId(10L);
        poolOpp.setInPool(1);
        poolOpp.setStage("NEW");
        poolOpp.setDeleted(0);
        when(opportunityMapper.selectById(100L)).thenReturn(poolOpp);
        when(opportunityMapper.claimFromPoolAtomic(any(), any(), any(), any(), any(), any(), any())).thenReturn(0);

        assertThatThrownBy(() -> poolService.claimFromPool(100L))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("POOL_CLAIM_CONFLICT");

        // NOTE_ONLY 纯文字备注在要求有效续保时不延长保护期
        ReOpportunityEntity activeOpp = new ReOpportunityEntity();
        activeOpp.setId(101L);
        activeOpp.setTenantId(10L);
        activeOpp.setOwnerUserId(101L);
        activeOpp.setStage("CONTACTED");
        activeOpp.setCurrentPoolId(5L);
        activeOpp.setDeleted(0);
        when(opportunityMapper.selectById(101L)).thenReturn(activeOpp);

        RePoolConfigEntity poolCfg = new RePoolConfigEntity();
        poolCfg.setId(5L);
        poolCfg.setRequireEffectiveRenewal(1);
        when(poolConfigMapper.selectById(5L)).thenReturn(poolCfg);

        FollowUpResponse fu = visitService.addFollowUp(new FollowUpCreateRequest(
                101L, LocalDateTime.now(), List.of(), "NOTE_ONLY", null, null,
                true, "仅内部备忘一下", null, null, 2, "观察", null, null, null, true, "暂缓", false));
        assertThat(fu.renewsProtection()).isFalse();
    }

    @Test
    void locksOverdueChainOnNoShowAndValidatesDelegateConflictsAndGraceWindow() {
        ReOpportunityEntity opp = new ReOpportunityEntity();
        opp.setId(200L);
        opp.setTenantId(10L);
        opp.setOpportunityCode("REOPP-200");
        opp.setOwnerUserId(101L);
        opp.setOwnerUserName("sales_a");
        opp.setDeleted(0);
        when(opportunityMapper.selectById(200L)).thenReturn(opp);

        // 超过约定时间+宽限（2小时前）爽约重约，原链锁定为 OVERDUE_CLOSED 并建新链
        ReVisitAppointmentEntity overdueAppt = new ReVisitAppointmentEntity();
        overdueAppt.setId(300L);
        overdueAppt.setTenantId(10L);
        overdueAppt.setChainId(400L);
        overdueAppt.setOpportunityId(200L);
        overdueAppt.setOwnerUserId(101L);
        overdueAppt.setHostUserId(101L);
        overdueAppt.setScheduledStartAt(LocalDateTime.now().minusHours(2));
        overdueAppt.setScheduledEndAt(LocalDateTime.now().minusHours(1));
        overdueAppt.setStatus("SCHEDULED");
        overdueAppt.setDeleted(0);
        when(visitMapper.lockForWork(10L,300L)).thenReturn(overdueAppt);

        ReAppointmentChainEntity oldChain = new ReAppointmentChainEntity();
        oldChain.setId(400L);
        oldChain.setStatus("ACTIVE");
        when(chainMapper.selectById(400L)).thenReturn(oldChain);
        when(chainMapper.selectById(isNull())).thenReturn(new ReAppointmentChainEntity());

        visitService.rescheduleVisit(300L, new RescheduleVisitRequest(
                LocalDateTime.now().plusDays(1), null, "客户爽约后重新邀约", null, null, false, null));
        assertThat(overdueAppt.getStatus()).isEqualTo("NO_SHOW");
        assertThat(oldChain.getStatus()).isEqualTo("OVERDUE_CLOSED");

        // 请假代班时若代班人撞档应拦截
        ReVisitAppointmentEntity futureAppt = new ReVisitAppointmentEntity();
        futureAppt.setId(301L);
        futureAppt.setTenantId(10L);
        futureAppt.setOwnerUserId(101L);
        futureAppt.setScheduledStartAt(LocalDateTime.now().plusHours(4));
        futureAppt.setScheduledEndAt(LocalDateTime.now().plusHours(5));
        futureAppt.setStatus("SCHEDULED");
        futureAppt.setDeleted(0);
        when(visitMapper.selectList(any())).thenReturn(List.of(futureAppt));
        when(visitMapper.findUserConflicts(eq(10L), eq(102L), any(), any(), eq(301L)))
                .thenReturn(List.of(new ReVisitAppointmentEntity()));

        assertThatThrownBy(() -> visitService.submitLeaveAndApproveDelegation(new LeaveDelegationRequest(
                LocalDateTime.now().plusHours(2), LocalDateTime.now().plusHours(8), "周六事假", 102L, 24)))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("DELEGATE_SCHEDULE_CONFLICT");

        // 代班人超过 24h 复盘宽限期后无法提交复盘
        AuthContext.set(new AuthPrincipal(
                10L, 10L, "alpha", 102L, "sales_b", "代班B",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:visit"), List.of(), List.of(), List.of()));
        ReVisitAppointmentEntity expiredGraceVisit = new ReVisitAppointmentEntity();
        expiredGraceVisit.setId(302L);
        expiredGraceVisit.setTenantId(10L);
        expiredGraceVisit.setOpportunityId(200L);
        expiredGraceVisit.setOwnerUserId(101L);
        expiredGraceVisit.setDelegateUserId(102L);
        expiredGraceVisit.setRecapGraceUntil(LocalDateTime.now().minusMinutes(5));
        expiredGraceVisit.setDeleted(0);
        when(visitMapper.lockForWork(10L,302L)).thenReturn(expiredGraceVisit);

        assertThatThrownBy(() -> visitService.completeVisit(302L, new VisitCompletionRequest(
                "COMPLETED", null, null, 2, List.of("采光好"), List.of(), null, null)))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("FORBIDDEN_OR_GRACE_EXPIRED");
    }

    @Test
    void recapOnlySuggestsPhrasesFoundInTheAdvisorsNote() {
        var opportunity = new ReOpportunityEntity();
        opportunity.setId(810L);
        opportunity.setTenantId(10L);
        opportunity.setOwnerUserId(101L);
        when(opportunityMapper.selectById(810L)).thenReturn(opportunity);
        var gateway = mock(AiGatewayFacade.class);
        var factory = new DefaultListableBeanFactory();
        factory.registerSingleton("gateway", gateway);
        var guarded = new RealEstateAiRecapService(aiDraftMapper, opportunityMapper, tenantConfigMapper,
                preferenceMapper, visitService, new RealEstateSecurityService(null, opportunityMapper, auditLogMapper, tenantConfigMapper),
                factory.getBeanProvider(AiGatewayFacade.class), new ObjectMapper().findAndRegisterModules());
        var request = new AiRecapGenerateRequest(810L, null, "TEXT", false, "母亲想靠电梯", null);
        String grounded = """
                {"speakerLabel":"母亲","memberPreferences":["想靠电梯"],"rawTimePhrase":"待确认",
                 "timeToConfirm":true,"nextAction":"自动通知","other":"不相关字段"}
                """;
        when(gateway.complete(any())).thenReturn(
                new AiGatewayFacade.ChatCompletionOutput("1", "controlled", grounded, 1, 1, 1),
                new AiGatewayFacade.ChatCompletionOutput("2", "controlled", grounded.replace("想靠电梯", "预算三百万"), 1, 1, 1));
        var accepted = guarded.generateDraft(request);
        assertThat(accepted.modelId()).isEqualTo("controlled");
        assertThat(accepted.extractedJson()).contains("想靠电梯").doesNotContain("不相关字段", "自动通知");
        var manual = guarded.generateDraft(request);
        assertThat(manual.modelId()).isEqualTo("manual-review");
        assertThat(manual.extractedJson()).contains("想靠电梯").doesNotContain("预算三百万");

        var draft = new ReAiRecapDraftEntity();
        draft.setId(11L);
        draft.setTenantId(10L);
        draft.setOpportunityId(810L);
        draft.setAuthorUserId(101L);
        draft.setExtractedJson(accepted.extractedJson());
        draft.setRawTranscript(accepted.rawTranscript());
        when(aiDraftMapper.lockForReview(10L, 11L)).thenReturn(draft);
        var due = LocalDateTime.now().plusDays(1);
        guarded.confirmDraft(11L, new AiRecapConfirmRequest("复盘", List.of(), "顾问回电", due, false, null), "review");
        verify(followUpMapper).insert(argThat((ReFollowUpEntity row) -> "NOTE_ONLY".equals(row.getChannel())
                && Integer.valueOf(0).equals(row.getEffectiveComm()) && Integer.valueOf(0).equals(row.getRenewsProtection())
                && Integer.valueOf(0).equals(row.getDeferred()) && due.equals(row.getNextDueAt())));
        verify(workPlanMapper).insert(any(ReWorkPlanEntity.class));

    }

    @Test
    void enforcesAiRecordingConsentIdempotentConfirmAndDndSuppression() {
        ReOpportunityEntity opp = new ReOpportunityEntity();
        opp.setId(500L);
        opp.setTenantId(10L);
        opp.setOpportunityCode("REOPP-500");
        opp.setFamilyId(600L);
        opp.setOwnerUserId(101L);
        opp.setStage("CONTACTED");
        opp.setDeleted(0);
        when(opportunityMapper.selectById(500L)).thenReturn(opp);

        // 未开启录音开关禁止 VOICE_RECORDING
        assertThatThrownBy(() -> aiService.generateDraft(new AiRecapGenerateRequest(
                500L, null, "VOICE_RECORDING", false, "录音文本", null)))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("RECORDING_CONSENT_REQUIRED");

        // 口述复盘文本提取（包含“母亲”和“下周再说”转待确认）
        AiRecapDraftResponse draft = aiService.generateDraft(new AiRecapGenerateRequest(
                500L, null, "TEXT", false, "母亲想靠电梯，我先生还没定，下周再说", null));
        assertThat(draft.status()).isEqualTo("DRAFT");
        assertThat(draft.extractedJson()).contains("母亲").contains("\"timeToConfirm\":true");

        // 客户开启勿扰时确认草稿，不得创建自动联系计划且重复确认幂等返回
        ReFamilyMemberEntity dndMember = new ReFamilyMemberEntity();
        dndMember.setDndEnabled(1);
        when(memberMapper.findMembersByFamilyId(10L, 600L)).thenReturn(List.of(dndMember));

        ReAiRecapDraftEntity stored = new ReAiRecapDraftEntity();
        stored.setId(700L);
        stored.setTenantId(10L);
        stored.setOpportunityId(500L);
        stored.setAuthorUserId(101L);
        stored.setRawTranscript("母亲想靠电梯，我先生还没定，下周再说");
        stored.setExtractedJson(draft.extractedJson());
        stored.setStatus("DRAFT");
        when(aiDraftMapper.lockForReview(10L,700L)).thenReturn(stored);

        AiRecapDraftResponse confirmed = aiService.confirmDraft(700L, new AiRecapConfirmRequest(
                "母亲需要电梯直达车库", List.of("电梯直达车库"), "下周待确认", null, true, "勿扰保护"), "idem-ai-1");
        assertThat(confirmed.status()).isEqualTo("CONFIRMED");
        verify(workPlanMapper, never()).insert(any(ReWorkPlanEntity.class));

        // 再次点击确认（模拟连点）直接返回原确认态，不重复写库
        stored.setStatus("CONFIRMED");
        AiRecapDraftResponse replayed = aiService.confirmDraft(700L, null, "idem-ai-1");
        assertThat(replayed.status()).isEqualTo("CONFIRMED");
        verify(followUpMapper, times(1)).insert(any(ReFollowUpEntity.class));
    }

    @Test
    void reopensStandaloneDonePlanAndRejectsVisitLinkedReopenAndUnauthorizedTeamRange() {
        ReWorkPlanEntity standaloneDone = new ReWorkPlanEntity();
        standaloneDone.setId(88L);
        standaloneDone.setTenantId(10L);
        standaloneDone.setOwnerUserId(101L);
        standaloneDone.setTaskType("PERSONAL");
        standaloneDone.setTitle("整理本周回访清单");
        standaloneDone.setStatus("DONE");
        standaloneDone.setVersion(1);
        when(workPlanMapper.selectById(88L)).thenReturn(standaloneDone);

        WorkPlanResponse reopened = visitService.reopenWorkPlan(88L);
        assertThat(reopened.status()).isEqualTo("TODO");
        assertThat(reopened.version()).isEqualTo(2);

        ReWorkPlanEntity visitLinkedDone = new ReWorkPlanEntity();
        visitLinkedDone.setId(89L);
        visitLinkedDone.setTenantId(10L);
        visitLinkedDone.setOwnerUserId(101L);
        visitLinkedDone.setRelatedAppointmentId(55L);
        visitLinkedDone.setStatus("DONE");
        visitLinkedDone.setVersion(1);
        when(workPlanMapper.selectById(89L)).thenReturn(visitLinkedDone);

        assertThatThrownBy(() -> visitService.reopenWorkPlan(89L))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("VISIT_PLAN_REOPEN_FORBIDDEN");

        assertThatThrownBy(() -> visitService.listVisitRange(
                java.time.LocalDate.now(), java.time.LocalDate.now().plusDays(6), "TEAM"))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("FORBIDDEN");
    }
}
