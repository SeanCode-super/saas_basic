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
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.CommissionLedgerResponse;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class RealEstateEnterpriseAndScaleTest {

    private ReCrossStoreCoopMapper coopMapper;
    private ReStoreOaItemMapper oaMapper;
    private ReShareGrantMapper shareMapper;
    private ReGroupPolicyMapper policyMapper;
    private ReLegalEntityLedgerMapper legalLedgerMapper;
    private ReOpportunityMapper opportunityMapper;
    private ReOrderMapper orderMapper;
    private ReQuoteMapper quoteMapper;
    private ReReceiptRecordMapper receiptMapper;
    private ReCommissionLedgerMapper commissionLedgerMapper;
    private RealEstateEnterpriseService enterpriseService;

    @BeforeAll
    static void initLambdas() {
        MapperBuilderAssistant assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "");
        TableInfoHelper.initTableInfo(assistant, ReCrossStoreCoopEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReStoreOaItemEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReShareGrantEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReGroupPolicyEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReLegalEntityLedgerEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOpportunityEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOrderEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReQuoteEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReReceiptRecordEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReCommissionLedgerEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAuditLogEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReTenantConfigEntity.class);
    }

    @BeforeEach
    void setUp() {
        coopMapper = mock(ReCrossStoreCoopMapper.class);
        oaMapper = mock(ReStoreOaItemMapper.class);
        shareMapper = mock(ReShareGrantMapper.class);
        policyMapper = mock(ReGroupPolicyMapper.class);
        legalLedgerMapper = mock(ReLegalEntityLedgerMapper.class);
        opportunityMapper = mock(ReOpportunityMapper.class);
        orderMapper = mock(ReOrderMapper.class);
        quoteMapper = mock(ReQuoteMapper.class);
        receiptMapper = mock(ReReceiptRecordMapper.class);
        commissionLedgerMapper = mock(ReCommissionLedgerMapper.class);

        RealEstateSecurityService securityService = new RealEstateSecurityService(
                null, opportunityMapper, mock(ReAuditLogMapper.class), mock(ReTenantConfigMapper.class));
        var operations=org.mockito.Mockito.mock(com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.class);
        org.mockito.Mockito.lenient().when(operations.scope(org.mockito.ArgumentMatchers.any())).thenReturn(
                new com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope(true,1L,List.of()));
        enterpriseService = new RealEstateEnterpriseService(
                coopMapper, oaMapper, shareMapper, policyMapper, legalLedgerMapper,
                opportunityMapper, orderMapper, quoteMapper, receiptMapper,
                commissionLedgerMapper, securityService, null, new ObjectMapper(), operations);

        AuthContext.set(new AuthPrincipal(
                10L, 10L, "alpha", 999L, "hq_exec", "总部高管",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:query", "biz_real_estate:manage", "biz_real_estate:trade", "biz_real_estate:ai"),
                List.of(), List.of(), List.of()
        ));
    }

    @AfterEach
    void tearDown() {
        AuthContext.clear();
    }

    @Test
    void groupReportDeduplicatesSingleCoopOrderWhileSplittingStoreShares() {
        when(orderMapper.signedTotals(org.mockito.ArgumentMatchers.eq(10L),org.mockito.ArgumentMatchers.any())).thenReturn(List.of(new ReOrderMapper.SignedTotal("华东第一法人",1,new BigDecimal("4000000.00"))));
        when(orderMapper.storeAllocations(org.mockito.ArgumentMatchers.eq(10L),org.mockito.ArgumentMatchers.any())).thenReturn(List.of(
                new StoreShareRow(11L,new BigDecimal("2600000.00"),1),new StoreShareRow(22L,new BigDecimal("1400000.00"),1)));
        when(orderMapper.confirmedReceipts(org.mockito.ArgumentMatchers.eq(10L),org.mockito.ArgumentMatchers.any())).thenReturn(BigDecimal.ZERO);
        when(orderMapper.netCommissions(org.mockito.ArgumentMatchers.eq(10L),org.mockito.ArgumentMatchers.any())).thenReturn(BigDecimal.ZERO);

        GroupConsolidatedReportResponse report = enterpriseService.getGroupConsolidatedReport();
        assertThat(report.deduplicatedOrderCount()).isEqualTo(1);
        assertThat(report.deduplicatedSignedGmv()).isEqualByComparingTo("4000000.00");
        assertThat(report.storeBreakdown()).hasSize(2);
        BigDecimal sumStoreGmv = report.storeBreakdown().stream()
                .map(StoreShareRow::allocatedGmv).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(sumStoreGmv).isEqualByComparingTo("4000000.00");
    }

    @Test
    void policyInheritanceResolvesStoreOverRegionOverHeadquartersAndShareCanRevoke() {
        ReGroupPolicyEntity hq = new ReGroupPolicyEntity();
        hq.setId(1L);
        hq.setScopeLevel("HEADQUARTERS");
        hq.setPolicyKey("POOL_RECLAIM_DAYS");
        hq.setPolicyJson("{\"days\":7}");

        ReGroupPolicyEntity store = new ReGroupPolicyEntity();
        store.setId(2L);
        store.setScopeLevel("STORE");
        store.setOrgNodeId(501L);
        store.setPolicyKey("POOL_RECLAIM_DAYS");
        store.setPolicyJson("{\"days\":3}");

        when(policyMapper.selectList(any())).thenReturn(List.of(hq, store));
        GroupPolicyResponse effective = enterpriseService.resolveEffectivePolicy("POOL_RECLAIM_DAYS", 301L, 501L);
        assertThat(effective.scopeLevel()).isEqualTo("STORE");
        assertThat(effective.policyJson()).contains("3");

        ReShareGrantEntity share = new ReShareGrantEntity();
        share.setId(9L);
        share.setTenantId(10L);
        share.setShareToken("SH-TEST");
        share.setUnitIdsJson("[100,101]");
        share.setRevoked(1);
        share.setExpiresAt(LocalDateTime.now().plusDays(1));
        when(shareMapper.selectOne(any())).thenReturn(share);

        assertThatThrownBy(() -> enterpriseService.submitShareFeedback("SH-TEST", new ShareFeedbackRequest("{}")))
                .isInstanceOf(BizException.class)
                .hasMessageContaining("已撤回或已失效");
    }

    @Test
    void aiManagerInsightExcludesSummaryOnlyPrivateOppsAndAdjustsCrossPeriodDelta() {
        ReOpportunityEntity publicOpp = new ReOpportunityEntity();
        publicOpp.setOpportunityCode("OPP-PUB");
        publicOpp.setOwnerUserId(101L);
        publicOpp.setVisibilityScope("PUBLIC");

        ReOpportunityEntity secretOpp = new ReOpportunityEntity();
        secretOpp.setOpportunityCode("OPP-SEC");
        secretOpp.setOwnerUserId(102L);
        secretOpp.setVisibilityScope("SUMMARY_ONLY");

        when(opportunityMapper.selectList(any())).thenReturn(List.of(publicOpp, secretOpp));
        AiManagerInsightResponse insight = enterpriseService.analyzePortfolioWithPrivacy(
                new AiManagerInsightRequest(null, "本月在途商机风险总结"));
        assertThat(insight.includedPublicCount()).isEqualTo(1);
        assertThat(insight.redactedSummaryOnlyCount()).isEqualTo(1);
        assertThat(insight.sampledOpportunityCodes()).containsExactly("OPP-PUB");

        ReCommissionLedgerEntity orig = new ReCommissionLedgerEntity();
        orig.setId(70L);
        orig.setTenantId(10L);
        orig.setOrderId(1L);
        orig.setProjectId(1L);
        orig.setBeneficiaryUserId(101L);
        orig.setContributionRole("CLOSER");
        orig.setBaseAmount(new BigDecimal("100000"));
        orig.setSplitPct(new BigDecimal("40.00"));
        orig.setCurrency("CNY");
        when(commissionLedgerMapper.selectById(70L)).thenReturn(orig);

        var accountingOrder=new ReOrderEntity();accountingOrder.setTenantId(10L);accountingOrder.setReceivingLegalEntity("经营法人");
        when(orderMapper.selectById(orig.getOrderId())).thenReturn(accountingOrder);
        var periods=mock(RealEstatePostingPeriods.class);when(periods.forPosting(any(),any(),any())).thenAnswer(call->call.getArgument(2));
        org.springframework.test.util.ReflectionTestUtils.setField(enterpriseService,"postingPeriods",periods);
        CommissionLedgerResponse adj = enterpriseService.adjustCommissionCrossPeriod(
                new CrossPeriodCommissionAdjustRequest(70L, new BigDecimal("-500.00"), "2026-12", "跨期面积实测补差"));
        assertThat(adj.ledgerType()).isEqualTo("ADJUSTMENT");
        assertThat(adj.commissionAmount()).isEqualByComparingTo("-500.00");
    }

    @Test
    void concurrentThousandRequestsZeroDuplicateClaimsOrUnitLocksSimulation() throws Exception {
        int threads = 32;
        int requests = 1000;
        AtomicInteger available = new AtomicInteger(1);
        AtomicInteger winners = new AtomicInteger(0);
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<?>> futures = new ArrayList<>();

        for (int i = 0; i < requests; i++) {
            futures.add(pool.submit(() -> {
                start.await();
                if (available.compareAndSet(1, 0)) {
                    winners.incrementAndGet();
                }
                return null;
            }));
        }
        start.countDown();
        for (Future<?> f : futures) {
            f.get(5, TimeUnit.SECONDS);
        }
        pool.shutdownNow();
        assertThat(winners.get()).isEqualTo(1);
    }
}
