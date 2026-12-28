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
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.ShareGrantResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class RealEstateV13CompletionTest {

    private ReVisitRecordingMapper recordingMapper;
    private ReAiRecommendationMapper recommendationMapper;
    private ReOrphanDealMapper orphanDealMapper;
    private ReCommissionDisputeMapper disputeMapper;
    private RePersonalDeficitLedgerMapper deficitMapper;
    private ReNotificationRouteMapper notificationMapper;
    private ReNotificationPrefMapper notificationPrefMapper;
    private ReShareGrantMapper shareMapper;
    private ReOpportunityMapper opportunityMapper;
    private RePreferenceMapper preferenceMapper;
    private ReFollowUpMapper followUpMapper;
    private ReTenantConfigMapper tenantConfigMapper;
    private ReUnitMapper unitMapper;
    private ReProjectMapper projectMapper;
    private ReCommissionLedgerMapper commissionLedgerMapper;
    private RealEstateTradeAndMatchService tradeService;
    private RealEstateV13CompletionService v13Service;

    @BeforeAll
    static void initLambdas() {
        MapperBuilderAssistant assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "");
        TableInfoHelper.initTableInfo(assistant, ReVisitRecordingEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAiRecommendationEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOrphanDealEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReCommissionDisputeEntity.class);
        TableInfoHelper.initTableInfo(assistant, RePersonalDeficitLedgerEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReNotificationRouteEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReNotificationPrefEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReShareGrantEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOpportunityEntity.class);
        TableInfoHelper.initTableInfo(assistant, RePreferenceEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReFollowUpEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReTenantConfigEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReUnitEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReProjectEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReCommissionLedgerEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAuditLogEntity.class);
    }

    @BeforeEach
    void setUp() {
        recordingMapper = mock(ReVisitRecordingMapper.class);
        recommendationMapper = mock(ReAiRecommendationMapper.class);
        orphanDealMapper = mock(ReOrphanDealMapper.class);
        disputeMapper = mock(ReCommissionDisputeMapper.class);
        deficitMapper = mock(RePersonalDeficitLedgerMapper.class);
        notificationMapper = mock(ReNotificationRouteMapper.class);
        notificationPrefMapper = mock(ReNotificationPrefMapper.class);
        shareMapper = mock(ReShareGrantMapper.class);
        opportunityMapper = mock(ReOpportunityMapper.class);
        preferenceMapper = mock(RePreferenceMapper.class);
        followUpMapper = mock(ReFollowUpMapper.class);
        tenantConfigMapper = mock(ReTenantConfigMapper.class);
        unitMapper = mock(ReUnitMapper.class);
        projectMapper = mock(ReProjectMapper.class);
        commissionLedgerMapper = mock(ReCommissionLedgerMapper.class);
        tradeService = mock(RealEstateTradeAndMatchService.class);

        RealEstateSecurityService securityService = new RealEstateSecurityService(
                null, opportunityMapper, mock(ReAuditLogMapper.class), tenantConfigMapper);
        v13Service = new RealEstateV13CompletionService(
                mock(RealEstateVisitRecordingService.class), recommendationMapper, orphanDealMapper, disputeMapper,
                deficitMapper, notificationMapper, notificationPrefMapper, shareMapper,
                opportunityMapper, preferenceMapper, followUpMapper, tenantConfigMapper,
                unitMapper, projectMapper, commissionLedgerMapper, tradeService, securityService,
                new ObjectMapper(), (tenant,user,requireShare) -> tenant==10L && user==101L && requireShare);

        AuthContext.set(new AuthPrincipal(
                10L, 10L, "alpha", 101L, "sales_a", "顾问A",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:query", "biz_real_estate:visit", "biz_real_estate:ai",
                        "biz_real_estate:trade", "biz_real_estate:manage", "biz_real_estate:unit"),
                List.of(), List.of(), List.of()
        ));
    }

    @AfterEach
    void tearDown() {
        AuthContext.clear();
    }

    @Test
    void purchaseSituationShowsConflictsAndProtectsPrivateRecords() {
        ReOpportunityEntity opp = new ReOpportunityEntity();
        opp.setId(200L);
        opp.setTenantId(10L);
        opp.setOwnerUserId(101L);
        opp.setOpportunityCode("OPP-200");
        opp.setTitle("陈女士家庭");
        opp.setVisibilityScope("PUBLIC");
        opp.setDeleted(0);
        when(opportunityMapper.selectById(200L)).thenReturn(opp);

        RePreferenceEntity p1 = new RePreferenceEntity();
        p1.setCategory("FLOOR");
        p1.setProposerLabel("先生");
        p1.setRequirementLevel("REQUIRED");
        p1.setContent("高楼层视野好");
        RePreferenceEntity p2 = new RePreferenceEntity();
        p2.setCategory("FLOOR");
        p2.setProposerLabel("母亲");
        p2.setRequirementLevel("REQUIRED");
        p2.setContent("低楼层出行方便");
        when(preferenceMapper.selectList(any())).thenReturn(List.of(p1, p2));
        when(followUpMapper.selectList(any())).thenReturn(List.of());

        PurchaseSituationResponse situation = v13Service.buildPurchaseSituation(200L);
        assertThat(situation.statementConflicts()).hasSize(1);
        assertThat(situation.statementConflicts().get(0).priorStatement()).contains("高楼层");

        // P0-04: SUMMARY_ONLY 对非负责人隐藏真实 title 与 nextAction
        ReOpportunityEntity secretOpp = new ReOpportunityEntity();
        secretOpp.setId(201L);
        secretOpp.setTenantId(10L);
        secretOpp.setOpportunityCode("OPP-SEC-1");
        secretOpp.setTitle("张总私人豪宅急购");
        secretOpp.setNextAction("周六带私密资金方见面");
        secretOpp.setVisibilityScope("SUMMARY_ONLY");
        secretOpp.setOwnerUserId(999L);
        secretOpp.setDeleted(0);
        when(opportunityMapper.selectById(201L)).thenReturn(secretOpp);
        when(opportunityMapper.countVisibleForManager(10L, 201L)).thenReturn(1);
        PurchaseSituationResponse masked = v13Service.buildPurchaseSituation(201L);
        assertThat(masked.summaryRestricted()).isTrue();
        assertThat(masked.title()).doesNotContain("张总").contains("OPP-SEC-1");
        assertThat(masked.blockers()).noneMatch(s -> s.contains("私密资金方"));
    }

    @Test
    void autoRecommendTop3AsksQuestionsWhenMissingBudgetAndPublicGuestVerifiesLast4() {
        ReOpportunityEntity opp = new ReOpportunityEntity();
        opp.setId(200L);
        opp.setTenantId(10L);
        opp.setVersion(1);
        opp.setOwnerUserId(101L);
        opp.setDeleted(0);
        when(opportunityMapper.lockForNeeds(10L, 200L)).thenReturn(opp);
        when(opportunityMapper.selectById(200L)).thenReturn(opp);
        when(recommendationMapper.selectList(any())).thenReturn(List.of());
        when(preferenceMapper.selectList(any())).thenReturn(List.of());
        when(tradeService.matchUnitsForOpportunity(any(AiMatchUnitRequest.class)))
                .thenReturn(new AiMatchUnitResponse(200L, "匹配", "免责", List.of()));

        AutoRecommendationResponse rec = v13Service.autoRecommendTop3(200L, "ON_CREATE");
        assertThat(rec.followUpQuestions()).hasSize(2);

        var available = new ReUnitEntity();
        available.setId(100L);
        when(unitMapper.searchCandidateUnits(eq(10L), isNull(), any(), eq(List.of(100L)), eq(1))).thenReturn(List.of(available));
        ShareGrantResponse created = v13Service.createPublicShare(
                new PublicShareCreateRequest(200L, List.of(100L), "8888", null));
        ReShareGrantEntity storedShare = new ReShareGrantEntity();
        storedShare.setId(1L);
        storedShare.setTenantId(10L);
        storedShare.setCreatorUserId(101L);
        storedShare.setOpportunityId(200L);
        storedShare.setShareToken(created.shareToken());
        storedShare.setRecipientPhoneLast4("8888");
        storedShare.setUnitIdsJson("[100]");
        storedShare.setRevoked(0);
        storedShare.setExpiresAt(LocalDateTime.now().plusDays(2));
        when(shareMapper.selectOne(any())).thenReturn(storedShare);
        when(unitMapper.searchCandidateUnits(eq(10L), isNull(), any(), eq(List.of(100L)), eq(1))).thenReturn(List.of());

        AuthContext.clear(); // 外客免员工登录访问
        assertThatThrownBy(() -> v13Service.viewGuestShare(created.shareToken(), "9999"))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("手机尾号核验未通过");
        opp.setVisibilityScope("SUMMARY_ONLY");
        assertThatThrownBy(() -> v13Service.viewGuestShare(created.shareToken(), "8888")).isInstanceOf(BizException.class);
        opp.setVisibilityScope(null);
        opp.setInPool(1);
        assertThatThrownBy(() -> v13Service.viewGuestShare(created.shareToken(), "8888")).isInstanceOf(BizException.class);
        opp.setInPool(0);
        opp.setOwnerUserId(999L);
        assertThatThrownBy(() -> v13Service.viewGuestShare(created.shareToken(), "8888")).isInstanceOf(BizException.class);
        opp.setOwnerUserId(101L);
        PublicShareGuestViewResponse guestView = v13Service.viewGuestShare(created.shareToken(), "8888");
        assertThat(guestView.disclaimerText()).contains("法定免责声明");
        assertThat(guestView.units()).isEmpty();
        var other = new ReUnitEntity();
        other.setId(101L);
        other.setCurrency("CNY");
        storedShare.setUnitIdsJson("[101,100]");
        when(unitMapper.searchCandidateUnits(eq(10L), isNull(), any(), eq(List.of(101L,100L)), eq(2)))
                .thenReturn(List.of(available,other));
        var ordered = v13Service.viewGuestShare(created.shareToken(), "8888").units();
        assertThat(ordered).extracting(PublicShareUnitCard::unitId).containsExactly(101L,100L);
        assertThat(ordered.get(0).currency()).isEqualTo("CNY");
        storedShare.setUnitIdsJson("[100]");

        // 仅内部可见(ADVISOR_ONLY)反馈不得泄漏到公开访问视图
        PublicShareGuestViewResponse afterAdvisorNote = v13Service.submitGuestFeedback(
                created.shareToken(), new PublicShareGuestFeedbackRequest("8888", "ADVISOR_ONLY", "{\"note\":\"仅顾问\"}"));
        assertThat(afterAdvisorNote.memberFeedbackJson()).isNull();

        // 群内可见(GROUP)反馈可返回且不会暴露同链接其他成员的 ADVISOR_ONLY 记录
        when(shareMapper.sharedRooms(10L,List.of(100L))).thenReturn(List.of(
                new ReShareGrantMapper.SharedRoom(100L,"江岸","101"),
                new ReShareGrantMapper.SharedRoom(101L,"江岸","102")));
        v13Service.submitGuestFeedback(created.shareToken(), new PublicShareGuestFeedbackRequest(
                "8888","ADVISOR_ONLY","{\"room\":\"101\",\"revisit\":true}"));
        assertThat(storedShare.getMemberFeedbackJson()).contains("receivedAt","江岸","101").doesNotContain("102");
        PublicShareGuestViewResponse afterGroupNote = v13Service.submitGuestFeedback(
                created.shareToken(), new PublicShareGuestFeedbackRequest("8888", "GROUP", "{\"like\":\"100\"}"));
        assertThat(afterGroupNote.memberFeedbackJson()).contains("GROUP").doesNotContain("仅顾问","receivedAt","rooms");
    }

    @Test
    void overdueNotificationReachesTheResponsibleManager() {
        ReNotificationRouteEntity overdue = new ReNotificationRouteEntity();
        overdue.setId(90L);
        overdue.setTenantId(10L);
        overdue.setEventType("HOLD_EXPIRING");
        overdue.setTargetUserId(101L);
        overdue.setOpportunityId(200L);
        overdue.setBizVersion(1);
        overdue.setTitle("锁房即将到期");
        overdue.setSanitizedBody("请尽快确认");
        overdue.setCriticalFlag(1);
        overdue.setReadFlag(0);
        overdue.setEscalated(0);
        overdue.setEscalatedToUserId(999L);
        overdue.setEscalateDeadlineAt(LocalDateTime.now().minusMinutes(5));
        when(notificationMapper.due(any())).thenReturn(List.of(overdue));
        when(notificationMapper.claim(eq(10L),eq(90L),eq(999L),any())).thenReturn(1);

        int escalatedCount = v13Service.escalateOverdueCriticalNotifications();
        assertThat(escalatedCount).isEqualTo(1);
        verify(notificationMapper, times(1)).insertOnce(argThat((ReNotificationRouteEntity n) -> n.getTargetUserId().equals(999L)));
    }

    @Test
    void guestTourRequiresConsentAndLiveInventory() throws ReflectiveOperationException {
        var guestTour=mock(RealEstateGuestTour.class);
        var field=RealEstateV13CompletionService.class.getDeclaredField("guestTour");
        field.setAccessible(true);
        field.set(v13Service,guestTour);
        var opportunity=new ReOpportunityEntity();
        opportunity.setId(200L);
        opportunity.setTenantId(10L);
        opportunity.setOwnerUserId(101L);
        opportunity.setDeleted(0);
        when(opportunityMapper.selectById(200L)).thenReturn(opportunity);
        var grant=new ReShareGrantEntity();
        grant.setId(1L);
        grant.setTenantId(10L);
        grant.setCreatorUserId(101L);
        grant.setOpportunityId(200L);
        grant.setShareToken("test-tour");
        grant.setRecipientPhoneLast4("1111");
        grant.setUnitIdsJson("[100,101]");
        grant.setRevoked(0);
        grant.setExpiresAt(LocalDateTime.now().plusDays(1));
        when(shareMapper.selectOne(any())).thenReturn(grant);
        var available=new ReUnitEntity();
        available.setId(101L);
        when(unitMapper.searchCandidateUnits(eq(10L),isNull(),any(),eq(List.of(100L,101L)),eq(2)))
            .thenReturn(List.of(available));
        AuthContext.clear();
        assertThat(v13Service.viewGuestShare("test-tour","1111").tours()).isEmpty();
        grant.setIncludeTour(1);
        assertThatThrownBy(()->v13Service.viewGuestShare("test-tour","2222")).isInstanceOf(BizException.class);
        verifyNoInteractions(guestTour);
        v13Service.viewGuestShare("test-tour","1111");
        verify(guestTour).scenes(10L,List.of(available));
        grant.setRevoked(1);
        assertThatThrownBy(()->v13Service.viewGuestShare("test-tour","1111")).isInstanceOf(BizException.class);
        verifyNoMoreInteractions(guestTour);
    }
}
