package com.saasbasics.platform.modules.crm.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.crm.CustomerPrivacyExtension;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.crm.dto.CrmCustomerResponse;
import com.saasbasics.platform.modules.crm.dto.CrmReceivableSaveRequest;
import com.saasbasics.platform.modules.crm.entity.*;
import com.saasbasics.platform.modules.crm.mapper.*;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.math.BigDecimal;
import java.util.List;

class CrmSoftDeleteAndIsolationTest {

    private CrmClueMapper clueMapper;
    private CrmCustomerMapper customerMapper;
    private CrmBusinessMapper businessMapper;
    private CrmContractMapper contractMapper;
    private CrmReceivableMapper receivableMapper;
    private CrmFollowUpRecordMapper followUpRecordMapper;
    private CrmService crmService;

    @BeforeAll
    static void initMybatisPlusLambdaCache() {
        MapperBuilderAssistant assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "");
        TableInfoHelper.initTableInfo(assistant, CrmCustomerEntity.class);
        TableInfoHelper.initTableInfo(assistant, CrmReceivableEntity.class);
        TableInfoHelper.initTableInfo(assistant, CrmBusinessEntity.class);
        TableInfoHelper.initTableInfo(assistant, CrmContractEntity.class);
        TableInfoHelper.initTableInfo(assistant, CrmClueEntity.class);
        TableInfoHelper.initTableInfo(assistant, CrmFollowUpRecordEntity.class);
    }

    @BeforeEach
    void setUp() {
        clueMapper = mock(CrmClueMapper.class);
        customerMapper = mock(CrmCustomerMapper.class);
        businessMapper = mock(CrmBusinessMapper.class);
        contractMapper = mock(CrmContractMapper.class);
        receivableMapper = mock(CrmReceivableMapper.class);
        followUpRecordMapper = mock(CrmFollowUpRecordMapper.class);

        crmService = new CrmService(
                clueMapper, customerMapper, businessMapper, contractMapper,
                receivableMapper, followUpRecordMapper
        );

        AuthContext.set(new AuthPrincipal(
                1L, 1L, "platform", 100L, "test_admin", "Admin",
                "PLATFORM", "ENABLED", java.time.LocalDateTime.now().plusHours(2),
                List.of("*"), List.of(), List.of(1L), List.of()
        ));
    }

    @AfterEach
    void tearDown() {
        AuthContext.clear();
    }

    @Test
    void verifiesSoftDeleteBusinessAndEnforcesTenantBoundary() {
        CrmBusinessEntity business = new CrmBusinessEntity();
        business.setId(10L);
        business.setTenantId(1L);
        business.setName("智能电网数字中台");
        business.setDeleted(0);

        when(businessMapper.selectById(10L)).thenReturn(business);

        crmService.deleteBusiness(10L);

        assertThat(business.getDeleted()).isEqualTo(1);
        assertThat(business.getDeletedAt()).isNotNull();
        assertThat(business.getUpdatedBy()).isEqualTo(100L);
        verify(businessMapper).updateById(business);

        // 跨租户删除应拦截
        CrmBusinessEntity crossTenantBiz = new CrmBusinessEntity();
        crossTenantBiz.setId(20L);
        crossTenantBiz.setTenantId(999L);
        crossTenantBiz.setDeleted(0);
        when(businessMapper.selectById(20L)).thenReturn(crossTenantBiz);

        assertThatThrownBy(() -> crmService.deleteBusiness(20L))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("BUSINESS_NOT_FOUND");
    }

    @Test
    void verifiesSoftDeleteCustomerAndClue() {
        CrmCustomerEntity customer = new CrmCustomerEntity();
        customer.setId(5L);
        customer.setTenantId(1L);
        customer.setName("苏州汇能动力");
        customer.setDeleted(0);
        when(customerMapper.selectById(5L)).thenReturn(customer);

        crmService.deleteCustomer(5L);
        assertThat(customer.getDeleted()).isEqualTo(1);
        assertThat(customer.getDeletedAt()).isNotNull();
        verify(customerMapper).updateById(customer);

        CrmClueEntity clue = new CrmClueEntity();
        clue.setId(8L);
        clue.setTenantId(1L);
        clue.setName("储能中台商机线索");
        clue.setDeleted(0);
        when(clueMapper.selectById(8L)).thenReturn(clue);

        crmService.deleteClue(8L);
        assertThat(clue.getDeleted()).isEqualTo(1);
        assertThat(clue.getDeletedAt()).isNotNull();
        verify(clueMapper).updateById(clue);
    }

    @Test
    void enforcesReceivableTenantCheckIdempotentApproveAndAtomicClaim() {
        CrmContractEntity otherTenantContract = new CrmContractEntity();
        otherTenantContract.setId(77L);
        otherTenantContract.setTenantId(999L);
        otherTenantContract.setDeleted(0);
        when(contractMapper.selectById(77L)).thenReturn(otherTenantContract);

        CrmReceivableSaveRequest req = new CrmReceivableSaveRequest();
        req.setContractId(77L);
        req.setPrice(new BigDecimal("10000"));
        assertThatThrownBy(() -> crmService.createReceivable(req))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("CONTRACT_NOT_FOUND");

        // 已核准回款重复调用 approveReceivable 应幂等返回而不二次修改
        CrmReceivableEntity approved = new CrmReceivableEntity();
        approved.setId(88L);
        approved.setTenantId(1L);
        approved.setStatus("APPROVED");
        approved.setDeleted(0);
        when(receivableMapper.selectById(88L)).thenReturn(approved);
        crmService.approveReceivable(88L);
        verify(receivableMapper, never()).update(any(), any());

        // 并发抢单仅有一笔更新成功，影响行数为 0 时抛 ALREADY_CLAIMED
        CrmCustomerEntity poolCustomer = new CrmCustomerEntity();
        poolCustomer.setId(66L);
        poolCustomer.setTenantId(1L);
        poolCustomer.setIsPool(1);
        poolCustomer.setDeleted(0);
        when(customerMapper.selectById(66L)).thenReturn(poolCustomer);
        when(customerMapper.update(isNull(), any())).thenReturn(0);

        assertThatThrownBy(() -> crmService.claimCustomer(66L))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("ALREADY_CLAIMED");
    }

    @Test
    void masksPoolPhoneAndEnforcesRealEstatePrivacyExtension() {
        CustomerPrivacyExtension ext = mock(CustomerPrivacyExtension.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<CustomerPrivacyExtension> extProvider = mock(ObjectProvider.class);
        when(extProvider.getIfAvailable()).thenReturn(ext);
        CrmService serviceWithPrivacy = new CrmService(
                clueMapper, customerMapper, businessMapper, contractMapper,
                receivableMapper, followUpRecordMapper, null, extProvider
        );

        CrmCustomerEntity poolCust = new CrmCustomerEntity();
        poolCust.setId(30L);
        poolCust.setTenantId(1L);
        poolCust.setCustomerCode("CUST-30");
        poolCust.setName("李四");
        poolCust.setIsPool(1);
        poolCust.setMobile("13812345678");
        poolCust.setEmail("lisi@example.com");
        when(customerMapper.selectList(any())).thenReturn(List.of(poolCust));

        List<CrmCustomerResponse> poolList = serviceWithPrivacy.listCustomers(1, null, null);
        assertThat(poolList).hasSize(1);
        assertThat(poolList.get(0).getMobile()).isEqualTo("138****5678");
        assertThat(poolList.get(0).getEmail()).isEqualTo("l***@example.com");

        // 私密客户在按姓名/手机号关键字搜索时必须被直接排除，不能反推身份
        CrmCustomerEntity privateCust = new CrmCustomerEntity();
        privateCust.setId(31L);
        privateCust.setTenantId(1L);
        privateCust.setCustomerCode("CUST-31");
        privateCust.setName("陈女士");
        privateCust.setIsPool(0);
        privateCust.setMobile("13900001111");
        when(customerMapper.selectList(any())).thenReturn(List.of(privateCust));
        when(ext.isSummaryOnlyForViewer(1L, 31L, 100L)).thenReturn(true);

        assertThat(serviceWithPrivacy.listCustomers(0, "13900001111", null)).isEmpty();

        List<CrmCustomerResponse> summaryList = serviceWithPrivacy.listCustomers(0, null, null);
        assertThat(summaryList).hasSize(1);
        assertThat(summaryList.get(0).getName()).isEqualTo("私密客户(CUST-31)");
        assertThat(summaryList.get(0).getMobile()).isEqualTo("139****1111");

        // 有活跃房产机会时拦截整户退海
        CrmCustomerEntity activeCust = new CrmCustomerEntity();
        activeCust.setId(32L);
        activeCust.setTenantId(1L);
        activeCust.setLockStatus(0);
        activeCust.setDeleted(0);
        when(customerMapper.selectOne(any())).thenReturn(activeCust);
        when(ext.blocksWholeCustomerReturnToPool(1L, 32L)).thenReturn(true);

        assertThatThrownBy(() -> serviceWithPrivacy.returnCustomerToPool(32L))
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getCode())
                .isEqualTo("MULTI_OPPORTUNITY_POOL_CONFLICT");
    }
}
