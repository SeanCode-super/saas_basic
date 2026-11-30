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
import com.saasbasics.platform.modules.crm.entity.CrmBusinessEntity;
import com.saasbasics.platform.modules.crm.entity.CrmCustomerEntity;
import com.saasbasics.platform.modules.crm.mapper.CrmBusinessMapper;
import com.saasbasics.platform.modules.crm.mapper.CrmCustomerMapper;
import com.saasbasics.platform.modules.real_estate.dto.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOpportunityService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSecurityService;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class RealEstateOpportunityServiceTest {

    private ReFamilyMapper familyMapper;
    private ReFamilyMemberMapper familyMemberMapper;
    private ReOpportunityMapper opportunityMapper;
    private ReCandidateProjectMapper candidateProjectMapper;
    private RePreferenceMapper preferenceMapper;
    private ReConsentRecordMapper consentRecordMapper;
    private ReMergeHistoryMapper mergeHistoryMapper;
    private ReIdempotencyRecordMapper idempotencyRecordMapper;
    private CrmCustomerMapper crmCustomerMapper;
    private CrmBusinessMapper crmBusinessMapper;
    private ReAuditLogMapper auditLogMapper;
    private ReTenantConfigMapper tenantConfigMapper;
    private RealEstateSecurityService securityService;
    private RealEstateOpportunityService service;

    @BeforeAll
    static void initMybatisPlusLambdaCache() {
        MapperBuilderAssistant assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "");
        TableInfoHelper.initTableInfo(assistant, ReTenantConfigEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReFamilyEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReFamilyMemberEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReOpportunityEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReCandidateProjectEntity.class);
        TableInfoHelper.initTableInfo(assistant, RePreferenceEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReConsentRecordEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReMergeHistoryEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReAuditLogEntity.class);
        TableInfoHelper.initTableInfo(assistant, ReIdempotencyRecordEntity.class);
    }

    @BeforeEach
    void setUp() {
        familyMapper = mock(ReFamilyMapper.class);
        familyMemberMapper = mock(ReFamilyMemberMapper.class);
        opportunityMapper = mock(ReOpportunityMapper.class);
        candidateProjectMapper = mock(ReCandidateProjectMapper.class);
        preferenceMapper = mock(RePreferenceMapper.class);
        consentRecordMapper = mock(ReConsentRecordMapper.class);
        mergeHistoryMapper = mock(ReMergeHistoryMapper.class);
        idempotencyRecordMapper = mock(ReIdempotencyRecordMapper.class);
        crmCustomerMapper = mock(CrmCustomerMapper.class);
        crmBusinessMapper = mock(CrmBusinessMapper.class);
        auditLogMapper = mock(ReAuditLogMapper.class);
        tenantConfigMapper = mock(ReTenantConfigMapper.class);

        var beans=new org.springframework.beans.factory.support.DefaultListableBeanFactory();
        beans.registerSingleton("vault",new com.saasbasics.platform.security.vault.CredentialVaultService(new com.saasbasics.platform.security.vault.VaultCryptoProperties()));
        securityService = new RealEstateSecurityService(beans.getBeanProvider(com.saasbasics.platform.security.vault.CredentialVaultService.class), opportunityMapper, auditLogMapper, tenantConfigMapper);
        service = new RealEstateOpportunityService(
                familyMapper, familyMemberMapper, opportunityMapper, candidateProjectMapper,
                preferenceMapper, consentRecordMapper, mergeHistoryMapper, idempotencyRecordMapper,
                crmCustomerMapper, crmBusinessMapper, securityService, null, null, new ObjectMapper()
        );

        AuthContext.set(new AuthPrincipal(
                10L, 10L, "tenant_a", 101L, "sales_a", "顾问小周",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:query", "biz_real_estate:create", "biz_real_estate:phone"),
                List.of(), List.of(), List.of()
        ));
    }

    @AfterEach
    void tearDown() {
        AuthContext.clear();
    }

    @Test
    void rejectsInvalidBudgetRangeAndBlocksUnmergeAfterSubscription() {
        ReOpportunityCreateRequest badBudget = new ReOpportunityCreateRequest(
                null, null, "陈女士", null, "13800138000", null, null,
                "改善三房", null, null, null, "PUBLIC", null, null, "CNY",
                new BigDecimal("3000000"), new BigDecimal("2500000"),
                null, null, null, null, null, null, false, null, null, null, null, null, null,
                null, null, null, null, null
        );

        assertThatThrownBy(() -> service.createOpportunity(badBudget, null))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("INVALID_RANGE");

        // 模拟已认购的机会不允许直接拆档
        ReMergeHistoryEntity merge = new ReMergeHistoryEntity();
        merge.setId(55L);
        merge.setTenantId(10L);
        merge.setSourceCustomerId(1L);
        merge.setTargetCustomerId(2L);
        merge.setStatus("MERGED");
        merge.setSnapshotJson("{\"movedOpportunityIds\":[901]}");
        when(mergeHistoryMapper.selectById(55L)).thenReturn(merge);

        ReOpportunityEntity subscribedOpp = new ReOpportunityEntity();
        subscribedOpp.setId(901L);
        subscribedOpp.setTenantId(10L);
        subscribedOpp.setStage("SUBSCRIBED");
        when(opportunityMapper.selectById(901L)).thenReturn(subscribedOpp);

        assertThatThrownBy(() -> service.unmergeHistory(55L, new ReUnmergeRequest("误合并")))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("UNMERGE_BLOCKED_AFTER_TRANSACTION");
    }

    @Test
    void masksPrivateSummaryForManagerAndBlocksPlainPhoneRateLimit() {
        ReOpportunityEntity privateOpp = new ReOpportunityEntity();
        privateOpp.setId(801L);
        privateOpp.setTenantId(10L);
        privateOpp.setOpportunityCode("REOPP-20261128-TEST01");
        privateOpp.setTitle("陈女士城南三房");
        privateOpp.setCrmBusinessId(7001L);
        privateOpp.setPrimaryCustomerId(5001L);
        privateOpp.setFamilyId(6001L);
        privateOpp.setOwnerUserId(101L);
        privateOpp.setOwnerUserName("sales_a");
        privateOpp.setVisibilityScope("SUMMARY_ONLY");
        privateOpp.setStage("NEW");
        privateOpp.setBudgetCurrency("CNY");
        privateOpp.setBudgetMax(new BigDecimal("2800000"));
        privateOpp.setVersion(1);
        when(opportunityMapper.selectById(801L)).thenReturn(privateOpp);

        // 切换为门店经理账号查看同一条私密机会
        AuthContext.set(new AuthPrincipal(
                10L, 10L, "tenant_a", 201L, "manager_a", "店长",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:query", "biz_real_estate:manage", "biz_real_estate:phone"),
                List.of(), List.of(), List.of()
        ));

        when(opportunityMapper.countVisibleForManager(10L,801L)).thenReturn(0,1);
        assertThatThrownBy(() -> service.getOpportunityDetail(801L)).isInstanceOf(BizException.class);
        ReOpportunityDetailResponse detail = service.getOpportunityDetail(801L);
        assertThat(detail.summaryRestricted()).isTrue();
        assertThat(detail.title()).isEqualTo("私密购房机会(REOPP-20261128-TEST01)");
        assertThat(detail.budgetMax()).isNull();
        assertThat(detail.familyMembers()).isEmpty();

        // 切回顾问账号测试明文号码查看超限告警拦截
        AuthContext.set(new AuthPrincipal(
                10L, 10L, "tenant_a", 101L, "sales_a", "顾问小周",
                "TENANT", "ENABLED", LocalDateTime.now().plusHours(2),
                List.of("biz_real_estate:query", "biz_real_estate:phone"),
                List.of(), List.of(), List.of()
        ));
        ReFamilyMemberEntity member = new ReFamilyMemberEntity();
        member.setId(301L);
        member.setTenantId(10L);
        member.setFamilyId(6001L);
        member.setMobileCipher("13800138000");
        member.setDeleted(0);
        when(familyMemberMapper.selectById(301L)).thenReturn(member);
        when(opportunityMapper.selectList(any())).thenReturn(List.of(privateOpp));
        when(auditLogMapper.countActionsSince(any(), any(), any(), any())).thenReturn(50L);

        assertThatThrownBy(() -> service.revealMemberPhone(301L))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("PLAIN_PHONE_RATE_LIMIT_EXCEEDED");
        ArgumentCaptor<ReAuditLogEntity> auditCaptor = ArgumentCaptor.forClass(ReAuditLogEntity.class);
        verify(auditLogMapper).insert(auditCaptor.capture());
        assertThat(auditCaptor.getValue().getActionType()).isEqualTo("PLAIN_PHONE_RATE_ALERT");

        when(familyMemberMapper.selectList(any())).thenReturn(List.of(member));
        when(candidateProjectMapper.selectList(any())).thenReturn(List.of());
        when(preferenceMapper.selectList(any())).thenReturn(List.of());
        when(consentRecordMapper.selectList(any())).thenReturn(List.of());
        ReOpportunityDetailResponse afterMember = service.addFamilyMember(801L, new ReFamilyMemberSaveRequest(
                null, "母亲", null, List.of("RESIDENT"), true, false, null,
                null, null, false, null, null, null, null, "AGENT_INPUT"));
        assertThat(afterMember).isNotNull();
        verify(familyMemberMapper, atLeastOnce()).insert(any(ReFamilyMemberEntity.class));

        ReOpportunityDetailResponse afterPref = service.addPreference(801L, new RePreferenceSaveRequest(
                null, null, "母亲", true, "ELEVATOR", "REQUIRED", "DIRECT_QUOTE",
                "车库直达电梯", true, null));
        assertThat(afterPref).isNotNull();
        verify(preferenceMapper, atLeastOnce()).insert(any(RePreferenceEntity.class));

        ReOpportunityDetailResponse updatedOpp = service.updateOpportunity(801L, new ReOpportunityUpdateRequest(
                "陈女士学区改善四房", "IMPROVE", "MORTGAGE", new BigDecimal("3500000"),
                new BigDecimal("4200000"), 4, "VISITING", true, "待售老破小", "周六复看", privateOpp.getVersion()));
        assertThat(updatedOpp.title()).isEqualTo("陈女士学区改善四房");
        assertThat(updatedOpp.budgetMax()).isEqualByComparingTo("4200000");
        verify(opportunityMapper, atLeastOnce()).updateById(any(ReOpportunityEntity.class));
    }
}
