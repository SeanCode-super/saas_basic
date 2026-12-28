package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReOrderEntity;
import java.util.List;
import java.math.BigDecimal;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.StoreShareRow;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReOrderMapper extends BaseMapper<ReOrderEntity> {
    int completePaidScheduleTasks(@Param("tenant") Long tenant, @Param("orderId") Long orderId,
            @Param("scheduleId") Long scheduleId, @Param("actor") Long actor);

    int updateLinkedBusinessStage(@Param("tenant") Long tenant, @Param("opp") Long opportunityId,
            @Param("now") java.time.LocalDateTime now);

    record SaleBundle(Long id,String requestHash,Long mainOrderId,Long parkingOrderId,Long mainQuoteId,Long parkingQuoteId) {}
    SaleBundle byBundleKey(@Param("t") Long tenant,@Param("key") String key);
    SaleBundle byBundleOrder(@Param("t") Long tenant,@Param("id") Long order);
    int addBundle(@Param("t") Long tenant,@Param("key") String key,@Param("hash") String hash,@Param("opp") Long opp,
                  @Param("main") Long main,@Param("parking") Long parking,@Param("mainQuote") Long mainQuote,
                  @Param("parkingQuote") Long parkingQuote,@Param("actor") Long actor);
    int bindCommissionScheme(@Param("tenant") Long tenant,@Param("id") Long order,@Param("scheme") Long scheme);
    String projectDeveloper(@Param("tenant") Long tenant,@Param("id") Long project);
    int createHandover(@Param("tenant") Long tenant,@Param("id") Long id,@Param("actor") Long actor);
    int clearMortgageStage(@Param("tenant") Long tenant,@Param("id") Long id);
    void insertAmendment(@Param("row") java.util.Map<String,Object> row);
    com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.AmendmentDetails amendment(
            @Param("tenant") Long tenant,@Param("order") Long order,@Param("id") Long id);
    int reviewAmendment(@Param("tenant") Long tenant,@Param("id") Long id,@Param("actor") Long actor,
                        @Param("status") String status,@Param("evidence") String evidence);
    Long lockForSettlement(@Param("tenantId") Long tenantId,@Param("id") Long id);


    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.FinanceOverviewResponse financialSummary(
            @Param("tenant") Long tenant,@Param("project") Long project,@Param("currency") String currency,
            @Param("scope") com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope scope);
    record SignedTotal(String legalEntity, long orderCount, BigDecimal amount) {}
    List<SignedTotal> signedTotals(@Param("tenantId") Long tenantId,@Param("scope") com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope scope);
    // All base tables in the CTE are bound to tenantId, while the derived allocation rows have no tenant column.
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine = "true")
    List<StoreShareRow> storeAllocations(@Param("tenantId") Long tenantId,@Param("scope") com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope scope);
    BigDecimal confirmedReceipts(@Param("tenantId") Long tenantId,@Param("scope") com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope scope);
    BigDecimal netCommissions(@Param("tenantId") Long tenantId,@Param("scope") com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope scope);
    int bindOpportunityAgreements(@Param("tenantId") Long tenantId, @Param("opportunityId") Long opportunityId, @Param("orderId") Long orderId);
    List<ReOrderEntity> findByProjectAndStatus(
            @Param("tenantId") Long tenantId,
            @Param("projectId") Long projectId,
            @Param("orderStatus") String orderStatus,
            @Param("limit") int limit);
}
