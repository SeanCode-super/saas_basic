package com.saasbasics.platform.modules.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.crm.entity.CrmBusinessEntity;
import com.saasbasics.platform.modules.crm.entity.CrmContractEntity;
import com.saasbasics.platform.modules.crm.mapper.CrmContractMapper;
import com.saasbasics.platform.modules.crm.mapper.CrmFollowUpRecordMapper;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class RealEstateProjectAndTradeTest {

    private ReProjectMapper projectMapper;
    private ReProjectInfoLayerMapper infoLayerMapper;
    private ReModelBindingMapper modelBindingMapper;
    private ReUnitMapper unitMapper;
    private ReUnitHoldRequestMapper holdRequestMapper;
    private ReProjectFilingMapper filingMapper;
    private ReOpportunityMapper opportunityMapper;
    private ReLotteryChipMapper lotteryChipMapper;
    private ReQuoteMapper quoteMapper;
    private ReOrderMapper orderMapper;
    private RePaymentScheduleMapper paymentScheduleMapper;
    private ReWorkPlanMapper workPlanMapper;
    private ReAuditLogMapper auditLogMapper;
    private CrmContractMapper crmContractMapper;

    private RealEstateProjectAndInventoryService projectService;
    private RealEstateTradeAndMatchService tradeService;

    @BeforeAll
    static void initLambdas() {
        MapperBuilderAssistant assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "");
        TableInfoHelper.initTableInfo(assistant, ReProjectEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReProjectInfoLayerEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReModelBindingEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReUnitEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReUnitHoldRequestEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReProjectFilingEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOpportunityEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReLotteryChipEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReQuoteEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOrderEntity.class);
        TableInfoHelper.initTableInfo(assistant, RePaymentScheduleEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReWorkPlanEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAuditLogEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReTenantConfigEntity.class);
    }

    @BeforeEach
    void setUp() {
        projectMapper = mock(ReProjectMapper.class);
        infoLayerMapper = mock(ReProjectInfoLayerMapper.class);
        modelBindingMapper = mock(ReModelBindingMapper.class);
        unitMapper = mock(ReUnitMapper.class);
        holdRequestMapper = mock(ReUnitHoldRequestMapper.class);
        filingMapper = mock(ReProjectFilingMapper.class);
        opportunityMapper = mock(ReOpportunityMapper.class);
        lotteryChipMapper = mock(ReLotteryChipMapper.class);
        quoteMapper = mock(ReQuoteMapper.class);
        orderMapper = mock(ReOrderMapper.class);
        paymentScheduleMapper = mock(RePaymentScheduleMapper.class);
        workPlanMapper = mock(ReWorkPlanMapper.class);
        auditLogMapper = mock(ReAuditLogMapper.class);
        crmContractMapper = mock(CrmContractMapper.class);

        ReTenantConfigMapper tenantConfigMapper = mock(ReTenantConfigMapper.class);
        RePoolConfigMapper poolConfigMapper = mock(RePoolConfigMapper.class);
        ReOpportunityAssignmentMapper assignmentMapper = mock(ReOpportunityAssignmentMapper.class);
        ReContributionEventMapper contributionMapper = mock(ReContributionEventMapper.class);
        ReVisitAppointmentMapper visitMapper = mock(ReVisitAppointmentMapper.class);
        ReFamilyMemberMapper memberMapper = mock(ReFamilyMemberMapper.class);
        ReFollowUpMapper followUpMapper = mock(ReFollowUpMapper.class);
        ReInvitationMapper invitationMapper = mock(ReInvitationMapper.class);
        ReAppointmentChainMapper chainMapper = mock(ReAppointmentChainMapper.class);
        ReLeaveDelegationMapper leaveDelegationMapper = mock(ReLeaveDelegationMapper.class);
        ReIdempotencyRecordMapper idempotencyMapper = mock(ReIdempotencyRecordMapper.class);
        CrmFollowUpRecordMapper crmFollowUpRecordMapper = mock(CrmFollowUpRecordMapper.class);

        ObjectMapper objectMapper = new ObjectMapper();
        RealEstateSecurityService securityService = new RealEstateSecurityService(
                null, opportunityMapper, auditLogMapper, tenantConfigMapper);
        RealEstatePoolAndTransferService poolService = new RealEstatePoolAndTransferService(
                poolConfigMapper, opportunityMapper, assignmentMapper, contributionMapper,
                visitMapper, tenantConfigMapper, securityService, null, null, objectMapper);
        RealEstateFollowUpAndVisitService visitService = new RealEstateFollowUpAndVisitService(
                opportunityMapper, memberMapper, poolConfigMapper, tenantConfigMapper,
                followUpMapper, invitationMapper, chainMapper, visitMapper, workPlanMapper,
                leaveDelegationMapper, idempotencyMapper, crmFollowUpRecordMapper,
                securityService, poolService, objectMapper, mock(RealEstateTradeAndMatchService.class));

        projectService = new RealEstateProjectAndInventoryService(
                projectMapper, infoLayerMapper, modelBindingMapper, unitMapper,
                holdRequestMapper, filingMapper, opportunityMapper, orderMapper,
                visitService, securityService, null, objectMapper, org.mockito.Mockito.mock(com.saasbasics.platform.modules.real_estate.service.RealEstateProjectDossierService.class));
        tradeService = new RealEstateTradeAndMatchService(
                lotteryChipMapper, quoteMapper, orderMapper, paymentScheduleMapper,
                unitMapper, mock(RePreferenceMapper.class), holdRequestMapper, crmContractMapper,
                projectService, securityService, null, objectMapper,mock(RealEstateOperationsService.class), new RealEstateBuyerRoster(objectMapper, new com.saasbasics.platform.security.vault.CredentialVaultService(new com.saasbasics.platform.security.vault.VaultCryptoProperties())));

        org.springframework.test.util.ReflectionTestUtils.setField(tradeService,"tiers",mock(RealEstateTierCommissionService.class));
        AuthContext.set(new AuthPrincipal(
                10L, 10L, "alpha", 101L, "sales_a", "顾问A",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:query", "biz_real_estate:manage", "biz_real_estate:unit",
                        "biz_real_estate:trade", "biz_real_estate:lottery", "biz_real_estate:ai"),
                List.of(), List.of(), List.of()
        ));
    }

    @AfterEach
    void tearDown() {
        AuthContext.clear();
    }

    @Test
    void effectiveInfoResolvesUnitOverBuildingOverProjectAndFiltersInternalContacts() {
        ReProjectEntity p = sampleProject(1L, "SELF_MANAGED");
        p.setContactsJson("[{\"role\":\"案场负责人\",\"name\":\"张明\",\"phone\":\"13800001111\",\"internalOnly\":false},"
                + "{\"role\":\"甲方底价联系人\",\"name\":\"李总\",\"phone\":\"13900002222\",\"internalOnly\":true}]");
        when(projectMapper.selectById(1L)).thenReturn(p);

        ProjectResponse externalView = projectService.getProjectDetail(1L, true);
        assertThat(externalView.contacts()).hasSize(1);
        assertThat(externalView.contacts().get(0).name()).isEqualTo("张明");

        ReProjectInfoLayerEntity projLayer = new ReProjectInfoLayerEntity();
        projLayer.setId(1L);
        projLayer.setInfoCategory("DELIVERY");
        projLayer.setScopeLevel("PROJECT");
        projLayer.setExpectedDeliveryDate(LocalDate.of(2027, 6, 30));
        projLayer.setVerifyStatus("VERIFIED");

        ReProjectInfoLayerEntity bldgLayer = new ReProjectInfoLayerEntity();
        bldgLayer.setId(2L);
        bldgLayer.setInfoCategory("DELIVERY");
        bldgLayer.setScopeLevel("BUILDING");
        bldgLayer.setScopeRefCode("6#");
        bldgLayer.setExpectedDeliveryDate(LocalDate.of(2027, 3, 15));
        bldgLayer.setVerifyStatus("VERIFIED");

        ReProjectInfoLayerEntity unitLayer = new ReProjectInfoLayerEntity();
        unitLayer.setId(3L);
        unitLayer.setInfoCategory("DECORATION");
        unitLayer.setScopeLevel("UNIT");
        unitLayer.setScopeRefCode("6#-1-1201");
        unitLayer.setDecorationType("HARDCOVER");
        unitLayer.setVerifyStatus("VERIFIED");

        when(infoLayerMapper.selectList(any())).thenReturn(List.of(projLayer, bldgLayer, unitLayer));
        ProjectEffectiveInfoResponse eff = projectService.resolveEffectiveInfo(1L, "一期", "6#", "6#-1-1201");
        assertThat(eff.delivery().expectedDeliveryDate()).isEqualTo(LocalDate.of(2027, 3, 15));
        assertThat(eff.decoration().decorationType()).isEqualTo("HARDCOVER");
    }

    @Test
    void modelNodePendingVerifyCannotSilentlyMapAndPublishedCannotBeUnverified() {
        ReProjectEntity p = sampleProject(1L, "SELF_MANAGED");
        when(projectMapper.selectById(1L)).thenReturn(p);

        assertThatThrownBy(() -> projectService.saveModelBinding(1L, new ModelBindingRequest(
                "v1", "/visualizations/yudaiwan/", "12#", "node-12", "PENDING_VERIFY", true, "待复核")))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("未完成楼栋核验");

        ReModelBindingEntity pending = new ReModelBindingEntity();
        pending.setId(5L);
        pending.setVerifyStatus("PENDING_VERIFY");
        pending.setPublished(0);
        when(modelBindingMapper.selectOne(any())).thenReturn(pending);
        assertThatThrownBy(() -> projectService.listUnitsByModelNode(1L, "node-12"))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("尚未完成核验");
    }

    @Test
    void filedPriceAndExternalConflictBlockOverpricedAndConflictingSigning() {
        ReProjectEntity p = sampleProject(1L, "SELF_MANAGED");
        // Both the initial lookup and the locked current-row read must find the same project.
        when(projectMapper.selectOne(any())).thenReturn(p);
        when(projectMapper.selectById(1L)).thenReturn(p);

        assertThatThrownBy(() -> projectService.upsertUnits(1L, new UnitBatchUpsertRequest(false, List.of(
                new UnitUpsertItem("一期", "6#", "1", 12, "1201", "6#-1-1201", "RESIDENTIAL",
                        "3室2厅", "南北", new BigDecimal("118"), "GROSS", "CNY",
                        new BigDecimal("35000"), new BigDecimal("4200000"), new BigDecimal("4000000"),
                        new BigDecimal("5.00"), "2026-B1", "AVAILABLE", "MANUAL")))))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("一房一价备案价");

        ReUnitEntity unit = sampleUnit(100L, 1L, "SUBSCRIBED", new BigDecimal("3500000"));
        when(unitMapper.selectById(100L)).thenReturn(unit);
        when(holdRequestMapper.selectList(any())).thenReturn(List.of());
        ReOrderEntity order = new ReOrderEntity();
        order.setId(50L);
        order.setTenantId(10L);
        order.setOrderNo("ORD-50");
        order.setOpportunityId(200L);
        order.setProjectId(1L);
        order.setUnitId(100L);
        order.setQuoteId(300L);
        order.setOwnerUserId(101L);
        order.setOrderStatus("SUBSCRIBED");
        order.setVersion(1);
        order.setDeleted(0);
        when(orderMapper.selectList(any())).thenReturn(List.of(order));

        projectService.reportExternalConflict(100L, new ExternalConflictSyncRequest("EXTERNAL_SOLD", "开发商外网已认购"));
        verify(workPlanMapper, atLeastOnce()).insert(any(ReWorkPlanEntity.class));

        when(orderMapper.selectById(50L)).thenReturn(order);
        assertThatThrownBy(() -> tradeService.confirmSigning(50L, null))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("阻断签约");

        unit.setExternalConflictFlag(0);
        order.setComplianceMissingJson("[\"身份证原件核验\",\"购房资格核验\"]");
        assertThatThrownBy(() -> tradeService.confirmSigning(50L, null))
                .isInstanceOf(BizException.class).hasMessageContaining("逐项核验");
        assertThatThrownBy(() -> tradeService.confirmSigning(50L, List.of("购房资格核验")))
                .isInstanceOf(BizException.class).hasMessageContaining("逐项核验");
        assertThat(order.getOrderStatus()).isEqualTo("SUBSCRIBED");
    }

    @Test
    void selfManagedLockIsAtomicAndAgencyRequiresConfirm() {
        ReOpportunityEntity opp = sampleOpportunity(200L, 101L);
        when(opportunityMapper.selectById(200L)).thenReturn(opp);

        ReProjectEntity selfProj = sampleProject(1L, "SELF_MANAGED");
        ReUnitEntity u1 = sampleUnit(100L, 1L, "AVAILABLE", new BigDecimal("3200000"));
        when(projectMapper.selectById(1L)).thenReturn(selfProj);
        when(unitMapper.selectById(100L)).thenReturn(u1);
        when(unitMapper.lockUnitAtomic(eq(10L), eq(100L), eq(1), eq("HELD"), any())).thenReturn(1, 0);

        UnitHoldResponse first = projectService.requestHold(new UnitHoldRequest(100L, 200L, null, null));
        assertThat(first.requestStatus()).isEqualTo("CONFIRMED");
        assertThatThrownBy(() -> projectService.requestHold(new UnitHoldRequest(100L, 200L, null, null)))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("已被其他顾问锁定");

        ReProjectEntity agencyProj = sampleProject(2L, "AGENCY");
        ReUnitEntity u2 = sampleUnit(101L, 2L, "AVAILABLE", new BigDecimal("2800000"));
        when(projectMapper.selectById(2L)).thenReturn(agencyProj);
        when(unitMapper.selectById(101L)).thenReturn(u2);

        UnitHoldResponse agencyHold = projectService.requestHold(new UnitHoldRequest(101L, 200L, null, null));
        assertThat(agencyHold.requestStatus()).isEqualTo("PENDING_CONFIRMATION");
        assertThat(agencyHold.requestMode()).isEqualTo("AGENCY_APPLY");

        ReUnitHoldRequestEntity stored = new ReUnitHoldRequestEntity();
        stored.setId(88L);
        stored.setTenantId(10L);
        stored.setUnitId(101L);
        stored.setProjectId(2L);
        stored.setOpportunityId(200L);
        stored.setRequestStatus("PENDING_CONFIRMATION");
        stored.setRequestMode("AGENCY_APPLY");stored.setRequestedUntil(LocalDateTime.now().plusDays(1));stored.setInventoryVersionAtReq(1);
        stored.setVersion(1);
        when(holdRequestMapper.selectById(88L)).thenReturn(stored);
        when(unitMapper.lockUnitAtomic(eq(10L), eq(101L), eq(1), eq("HELD"), any())).thenReturn(1);

        UnitHoldResponse confirmed = projectService.confirmAgencyHold(88L, new UnitHoldConfirmRequest(true, null, "案场微信确认"));
        assertThat(confirmed.requestStatus()).isEqualTo("CONFIRMED");
    }

    @Test
    void twoPhaseSwapRejectReleasesNewUnitAndKeepsOldUnit() {
        ReUnitEntity oldUnit = sampleUnit(100L, 1L, "SUBSCRIBED", new BigDecimal("3000000"));
        ReUnitEntity newUnit = sampleUnit(102L, 1L, "AVAILABLE", new BigDecimal("3600000"));
        ReOrderEntity order = new ReOrderEntity();
        order.setId(50L);
        order.setTenantId(10L);
        order.setOrderNo("ORD-SWAP");
        order.setOpportunityId(200L);
        order.setProjectId(1L);
        order.setUnitId(100L);
        order.setQuoteId(300L);
        order.setOwnerUserId(101L);
        order.setSaleMode("SELF_MANAGED");
        order.setOrderStatus("SUBSCRIBED");
        order.setPaymentMethod("COMMERCIAL_LOAN");
        order.setAgreedTotalPrice(new BigDecimal("3000000"));
        order.setCurrency("CNY");
        order.setVersion(1);
        order.setDeleted(0);

        when(orderMapper.selectById(50L)).thenReturn(order);
        when(unitMapper.selectById(100L)).thenReturn(oldUnit);
        when(unitMapper.selectById(102L)).thenReturn(newUnit);
        when(unitMapper.lockUnitAtomic(eq(10L), eq(102L), eq(1), eq("HELD"), any())).thenReturn(1);

        OrderResponse pending = tradeService.initiateSwap(50L, new OrderSwapRequest(102L, null));
        assertThat(pending.orderStatus()).isEqualTo("SWAP_PENDING");
        assertThat(pending.swapTargetUnitId()).isEqualTo(102L);
        assertThat(pending.unitId()).isEqualTo(100L);

        when(unitMapper.updateUnitStatusWithVersion(eq(10L), eq(102L), eq(1), eq("AVAILABLE"), any())).thenReturn(1);
        OrderResponse rejected = tradeService.decideSwap(50L, new OrderSwapDecisionRequest(false, "折扣超限驳回"));
        assertThat(rejected.orderStatus()).isEqualTo("SUBSCRIBED");
        assertThat(rejected.unitId()).isEqualTo(100L);
        assertThat(rejected.swapTargetUnitId()).isNull();
    }

    @Test
    void lotteryExpiresAutoSkipsAndAiMatchBlocksProhibitedClaims() {
        ReLotteryChipEntity expiredChip = new ReLotteryChipEntity();
        expiredChip.setId(77L);
        expiredChip.setTenantId(10L);
        expiredChip.setProjectId(1L);
        expiredChip.setSelectionStatus("CALLED");
        expiredChip.setCallExpiresAt(LocalDateTime.now().minusMinutes(1));
        expiredChip.setVersion(1);
        when(lotteryChipMapper.selectionStatus(10L,77L)).thenReturn("CALLED");
        when(lotteryChipMapper.selectById(77L)).thenReturn(expiredChip);

        assertThatThrownBy(() -> tradeService.selectLotteryUnit(77L, new LotterySelectUnitRequest(100L)))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("自动跳过");
        verify(lotteryChipMapper).expireCall(eq(10L),eq(77L),any());

        ReOpportunityEntity opp = sampleOpportunity(200L, 101L);
        opp.setBudgetMax(new BigDecimal("3500000"));
        when(opportunityMapper.selectById(200L)).thenReturn(opp);
        ReProjectEntity proj = sampleProject(1L, "SELF_MANAGED");
        proj.setFaqWhitelistJson("[{\"topic\":\"不利因素\",\"question\":\"临近高架噪音\",\"standardAnswer\":\"东侧临快速路有双层隔音窗\",\"riskCategory\":\"ADVERSE\",\"approvedBy\":\"合规\",\"validUntil\":\"2027-12-31\"}]");
        when(projectMapper.selectById(1L)).thenReturn(proj);
        ReUnitEntity u = sampleUnit(100L, 1L, "AVAILABLE", new BigDecimal("3200000"));
        when(unitMapper.searchCandidateUnits(eq(10L), eq(1L), any(), isNull(), eq(5)))
                .thenReturn(List.of(u));

        AiMatchUnitResponse matchResp = tradeService.matchUnitsForOpportunity(
                new AiMatchUnitRequest(200L, 1L, null, "RESIDENTIAL", "3室", 5));
        assertThat(matchResp.candidates()).hasSize(1);
        assertThat(matchResp.candidates().get(0).adverseFactorNotes()).containsExactly("东侧临快速路有双层隔音窗");

        assertThatThrownBy(() -> tradeService.assertNoProhibitedClaims("本套房源明年必涨且带学区保证"))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("违禁承诺词");
    }

    private ReProjectEntity sampleProject(Long id, String saleMode) {
        ReProjectEntity p = new ReProjectEntity();
        p.setId(id);
        p.setTenantId(10L);
        p.setProjectCode("YDW-01");
        p.setProjectName("玉带湾示范项目");
        p.setCity("杭州");
        p.setSaleMode(saleMode);
        p.setSaleStatus("ON_SALE");
        p.setInventoryFreshnessHours(24);
        p.setLastInventoryVerifiedAt(LocalDateTime.now());
        p.setReceivingLegalEntity("天枢置业");
        p.setDeleted(0);
        return p;
    }

    private ReUnitEntity sampleUnit(Long id, Long projectId, String status, BigDecimal totalPrice) {
        ReUnitEntity u = new ReUnitEntity();
        u.setId(id);
        u.setTenantId(10L);
        u.setProjectId(projectId);
        u.setBuildingCode("6#");
        u.setUnitNo("1");
        u.setFloorNo(12);
        u.setRoomNo("1201");
        u.setUnitLabel("6#-1-1201");
        u.setProductType("RESIDENTIAL");
        u.setLayoutText("3室2厅");
        u.setCurrency("CNY");
        u.setTotalPrice(totalPrice);
        u.setFiledPrice(totalPrice.add(new BigDecimal("200000")));
        u.setMaxDiscountPct(new BigDecimal("5.00"));
        u.setPriceVersion(1);
        u.setUnitStatus(status);
        u.setExternalConflictFlag(0);
        u.setLastVerifiedAt(LocalDateTime.now());
        u.setVersion(1);
        u.setDeleted(0);
        return u;
    }

    private ReOpportunityEntity sampleOpportunity(Long id, Long ownerUserId) {
        ReOpportunityEntity o = new ReOpportunityEntity();
        o.setId(id);
        o.setTenantId(10L);
        o.setOwnerUserId(ownerUserId);
        o.setDeleted(0);
        return o;
    }
}
