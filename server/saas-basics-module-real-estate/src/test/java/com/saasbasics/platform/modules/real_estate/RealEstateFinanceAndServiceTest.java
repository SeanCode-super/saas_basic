package com.saasbasics.platform.modules.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class RealEstateFinanceAndServiceTest {

    private ReReceiptRecordMapper receiptMapper;
    private ReCommissionSchemeMapper schemeMapper;
    private ReCommissionLedgerMapper ledgerMapper;
    private ReDirectExpenseMapper expenseMapper;
    private ReOrderMapper orderMapper;
    private RePaymentScheduleMapper scheduleMapper;
    private ReContributionEventMapper contributionMapper;
    private ReAfterSalesTicketMapper ticketMapper;
    private ReUnitHoldRequestMapper holdRequestMapper;
    private ReUnitMapper unitMapper;
    private ReAuditLogMapper auditLogMapper;
    private ReLegacyImportBatchMapper importBatchMapper;
    private ReOfflineDraftConflictMapper offlineConflictMapper;
    private ReOpportunityMapper opportunityMapper;

    private RealEstateFinanceAndOaService financeService;
    private RealEstateAfterSalesAndGovernanceService afterSalesService;

    @BeforeAll
    static void initLambdas() {
        MapperBuilderAssistant assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "");
        TableInfoHelper.initTableInfo(assistant, ReReceiptRecordEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReCommissionSchemeEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReCommissionLedgerEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReDirectExpenseEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOrderEntity.class);
        TableInfoHelper.initTableInfo(assistant, RePaymentScheduleEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReContributionEventEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAfterSalesTicketEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReUnitHoldRequestEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReUnitEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAuditLogEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReLegacyImportBatchEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOfflineDraftConflictEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOpportunityEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReProjectEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReFollowUpEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOrphanDealEntity.class);
    }

    @BeforeEach
    void setUp() {
        receiptMapper = mock(ReReceiptRecordMapper.class);
        schemeMapper = mock(ReCommissionSchemeMapper.class);
        ledgerMapper = mock(ReCommissionLedgerMapper.class);
        expenseMapper = mock(ReDirectExpenseMapper.class);
        orderMapper = mock(ReOrderMapper.class);
        scheduleMapper = mock(RePaymentScheduleMapper.class);
        contributionMapper = mock(ReContributionEventMapper.class);
        ticketMapper = mock(ReAfterSalesTicketMapper.class);
        holdRequestMapper = mock(ReUnitHoldRequestMapper.class);
        unitMapper = mock(ReUnitMapper.class);
        auditLogMapper = mock(ReAuditLogMapper.class);
        importBatchMapper = mock(ReLegacyImportBatchMapper.class);
        offlineConflictMapper = mock(ReOfflineDraftConflictMapper.class);
        opportunityMapper = mock(ReOpportunityMapper.class);

        RealEstateSecurityService securityService = new RealEstateSecurityService(
                null, opportunityMapper, auditLogMapper, mock(ReTenantConfigMapper.class));
        var periods=mock(RealEstatePostingPeriods.class);
        when(periods.forPosting(any(),any(),any())).thenAnswer(call->call.getArgument(2));
        financeService = new RealEstateFinanceAndOaService(
                receiptMapper, schemeMapper, ledgerMapper, expenseMapper,
                orderMapper, scheduleMapper, contributionMapper, securityService,periods);
        var operations=mock(RealEstateOperationsService.class);
        org.mockito.Mockito.lenient().when(operations.scope(any())).thenReturn(new RealEstateOperationsService.Scope(true,201L,List.of(-1L)));
        org.springframework.test.util.ReflectionTestUtils.setField(financeService,"operations",operations);
        org.springframework.test.util.ReflectionTestUtils.setField(financeService,"tiers",mock(RealEstateTierCommissionService.class));
        afterSalesService = new RealEstateAfterSalesAndGovernanceService(
                ticketMapper, orderMapper, scheduleMapper, holdRequestMapper,
                unitMapper, auditLogMapper, importBatchMapper, offlineConflictMapper,
                opportunityMapper, securityService);

        AuthContext.set(new AuthPrincipal(
                10L, 10L, "alpha", 201L, "finance_mgr", "财务经理",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:query", "biz_real_estate:trade", "biz_real_estate:manage", "biz_real_estate:followup"),
                List.of(), List.of(), List.of()
        ));
    }

    @AfterEach
    void tearDown() {
        AuthContext.clear();
    }

    @Test
    void agencyCannotBookHousingCashAndMultiContributorSplitWorksWithClawback() {
        ReOrderEntity agencyOrder = sampleOrder(1L, "AGENCY", new BigDecimal("3000000"));
        when(orderMapper.selectById(1L)).thenReturn(agencyOrder);

        assertThatThrownBy(() -> financeService.recordReceipt(new ReceiptRecordRequest(
                1L, null, "HOUSING_CASH", "CASH", new BigDecimal("500000"), "V-001", null), "idem-1"))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("AGENCY_SERVICE_FEE");

        ReCommissionSchemeEntity scheme = new ReCommissionSchemeEntity();
        scheme.setId(9L);
        scheme.setProjectId(1L);
        scheme.setCommissionRatePct(new BigDecimal("2.000"));
        scheme.setDeveloperSplitPct(new BigDecimal("30.00"));
        scheme.setVisitSplitPct(new BigDecimal("30.00"));
        scheme.setCloserSplitPct(new BigDecimal("40.00"));
        scheme.setPenaltySplitPct(new BigDecimal("20.00"));
        scheme.setBarterSettleMode("CASH_ONLY");
        when(schemeMapper.forUnit(any(),any(),any())).thenReturn(scheme);
        when(schemeMapper.selectById(9L)).thenReturn(scheme);

        ReContributionEventEntity devEv = new ReContributionEventEntity();
        devEv.setRoleType("DEVELOPER");
        devEv.setContributorUserId(101L);
        ReContributionEventEntity hostEv = new ReContributionEventEntity();
        hostEv.setRoleType("VISIT_HOST");
        hostEv.setContributorUserId(102L);
        when(contributionMapper.selectList(any())).thenReturn(List.of(devEv, hostEv));

        List<ReCommissionLedgerEntity> insertedLedgers = new ArrayList<>();
        doAnswer(inv -> {
            ReCommissionLedgerEntity l = inv.getArgument(0);
            insertedLedgers.add(l);
            return 1;
        }).when(ledgerMapper).insert(any(ReCommissionLedgerEntity.class));

        // 实收代理费 60,000，按 2% 计提 1,200，再按 30/30/40 分给 101(开发), 102(带看), 103(成交)
        financeService.recordReceipt(new ReceiptRecordRequest(
                1L, null, "AGENCY_SERVICE_FEE", "CASH", new BigDecimal("60000"), "INV-009", null), "idem-2");
        assertThat(insertedLedgers).hasSize(3);
        assertThat(insertedLedgers.stream().map(ReCommissionLedgerEntity::getBeneficiaryUserId))
                .containsExactlyInAnyOrder(101L, 102L, 103L);
        assertThat(insertedLedgers.stream().map(ReCommissionLedgerEntity::getCommissionAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add)).isEqualByComparingTo("1200.00");

        // 退房冲回 + 违约金 10,000 * 20% = 2,000 拆分
        when(ledgerMapper.selectList(any())).thenReturn(List.copyOf(insertedLedgers));
        List<CommissionLedgerResponse> clawbacks = financeService.clawbackOrderCommissions(
                new CommissionClawbackRequest(1L, "客户退房退款", "2026-11", new BigDecimal("10000")));
        assertThat(clawbacks.stream().filter(c -> "CLAWBACK".equals(c.ledgerType())).count()).isEqualTo(3);
        assertThat(clawbacks.stream().filter(c -> "PENALTY_SPLIT".equals(c.ledgerType()))
                .findFirst().orElseThrow().commissionAmount()).isEqualByComparingTo("2000.00");
    }

    @Test
    void departedTicketsReassignAndAlertsAggregate() {
        ReAfterSalesTicketEntity openTicket = new ReAfterSalesTicketEntity();
        openTicket.setId(12L);
        openTicket.setTenantId(10L);
        openTicket.setHandlerUserId(101L);
        openTicket.setTitle("办证产调与承诺交接");
        openTicket.setTicketStatus("OPEN");
        openTicket.setSlaDueAt(LocalDateTime.now().minusHours(2));
        openTicket.setVersion(1);
        when(ticketMapper.selectList(any())).thenReturn(List.of(openTicket));

        int reassigned = afterSalesService.reassignDepartedTickets(101L, 108L);
        assertThat(reassigned).isEqualTo(1);
        assertThat(openTicket.getHandlerUserId()).isEqualTo(108L);

        when(unitMapper.selectList(any())).thenReturn(List.of());
        when(holdRequestMapper.selectList(any())).thenReturn(List.of());
        when(scheduleMapper.selectList(any())).thenReturn(List.of());
        when(auditLogMapper.selectList(any())).thenReturn(List.of());
        List<AlertItemResponse> alerts = afterSalesService.listUnifiedAlerts();
        assertThat(alerts).anyMatch(a -> "AFTER_SALES_SLA_OVERDUE".equals(a.category()));

    }

    private RePaymentScheduleEntity phase(long id, String due, String paid) {
        var phase = new RePaymentScheduleEntity();
        phase.setId(id);
        phase.setTenantId(10L);
        phase.setOrderId(1L);
        phase.setPhaseNo((int) id);
        phase.setStatus("PENDING");
        phase.setDueAmount(new BigDecimal(due));
        phase.setPaidAmount(new BigDecimal(paid));
        phase.setExternalReportedAmount(BigDecimal.ZERO);
        phase.setVersion(1);
        return phase;
    }

    @Test
    void automaticReceiptUsesOnlyOutstandingBalancesAndCannotBookTwice() {
        when(orderMapper.selectById(1L)).thenReturn(sampleOrder(1L, "SELF_MANAGED", new BigDecimal("1675600")));
        var deposit = phase(1, "50000", "1000.50");
        var down = phase(2, "452680", "0");
        when(scheduleMapper.selectList(any())).thenReturn(List.of(deposit, down));
        when(scheduleMapper.updateById(any(RePaymentScheduleEntity.class))).thenReturn(1);
        var request = new ReceiptRecordRequest(1L, null, "HOUSING_CASH", "BANK_TRANSFER",
                new BigDecimal("50000"), "trial-1", null);
        financeService.recordReceipt(request, "retry-1");
        assertThat(deposit.getPaidAmount()).isEqualByComparingTo("50000");
        assertThat(deposit.getStatus()).isEqualTo("PAID");
        assertThat(down.getPaidAmount()).isEqualByComparingTo("1000.50");
        assertThat(down.getStatus()).isEqualTo("PENDING");
        verify(orderMapper).completePaidScheduleTasks(10L, 1L, 1L, 201L);
        verify(orderMapper, never()).completePaidScheduleTasks(10L, 1L, 2L, 201L);
        var captor = org.mockito.ArgumentCaptor.forClass(ReReceiptRecordEntity.class);
        verify(receiptMapper).insert(captor.capture());
        when(receiptMapper.selectOne(any())).thenReturn(captor.getValue());
        financeService.recordReceipt(request, "retry-1");
        verify(scheduleMapper, times(2)).updateById(any(RePaymentScheduleEntity.class));
    }

    @Test
    void automaticEscrowDoesNotCountAsCompanyCashAndRejectsExcessBeforePosting() {
        when(orderMapper.selectById(1L)).thenReturn(sampleOrder(1L, "AGENCY", new BigDecimal("50000")));
        var deposit = phase(1, "50000", "0");
        when(scheduleMapper.selectList(any())).thenReturn(List.of(deposit));
        when(scheduleMapper.updateById(any(RePaymentScheduleEntity.class))).thenReturn(1);
        assertThatThrownBy(() -> financeService.recordReceipt(new ReceiptRecordRequest(
                1L, null, "DEVELOPER_ESCROW", "BANK_TRANSFER", new BigDecimal("50000.01"), "over", null), "over"))
                .isInstanceOf(BizException.class);
        verify(receiptMapper, never()).insert(any(ReReceiptRecordEntity.class));
        verify(scheduleMapper, never()).updateById(any(RePaymentScheduleEntity.class));
        financeService.recordReceipt(new ReceiptRecordRequest(
                1L, null, "DEVELOPER_ESCROW", "BANK_TRANSFER", new BigDecimal("50000"), "escrow", null), "escrow");
        assertThat(deposit.getExternalReportedAmount()).isEqualByComparingTo("50000");
        assertThat(deposit.getPaidAmount()).isEqualByComparingTo("0");
        assertThat(deposit.getStatus()).isEqualTo("PAID");
    }

    private ReOrderEntity sampleOrder(Long id, String saleMode, BigDecimal price) {
        ReOrderEntity o = new ReOrderEntity();
        o.setId(id);
        o.setTenantId(10L);
        o.setOrderNo("ORD-" + id);
        o.setOpportunityId(200L);
        o.setProjectId(1L);
        o.setOwnerUserId(103L);
        o.setSaleMode(saleMode);
        o.setReceivingLegalEntity("天枢置业");
        o.setAgreedTotalPrice(price);
        o.setCurrency("CNY");
        o.setOrderStatus("SIGNED");
        o.setDeleted(0);
        return o;
    }
}
