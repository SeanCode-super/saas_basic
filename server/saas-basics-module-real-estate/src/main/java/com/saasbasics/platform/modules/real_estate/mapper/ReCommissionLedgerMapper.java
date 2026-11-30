package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReCommissionLedgerEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import java.math.BigDecimal;

@Mapper
public interface ReCommissionLedgerMapper extends BaseMapper<ReCommissionLedgerEntity> {
    java.util.List<ReCommissionLedgerEntity> visible(@Param("tenant") Long tenant,@Param("order") Long order,
        @Param("beneficiary") Long beneficiary,@Param("manage") boolean manage,@Param("ids") java.util.List<Long> ids,
        @Param("scope") com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope scope,
        @Param("project") Long project,@Param("before") Long before,@Param("adjustments") boolean adjustments,@Param("size") int size);
    java.util.List<com.saasbasics.platform.modules.real_estate.entity.ReCommissionDisputeEntity> disputes(@Param("tenant") Long tenant,@Param("manage") boolean manage,@Param("scope") com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope scope);
    java.util.List<com.saasbasics.platform.modules.real_estate.entity.RePersonalDeficitLedgerEntity> deficits(@Param("tenant") Long tenant,@Param("beneficiary") Long beneficiary,@Param("manage") boolean manage,@Param("scope") com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope scope);
    ReCommissionLedgerEntity lockForPayment(@Param("tenant") Long tenant,@Param("id") Long id);
    BigDecimal reversed(@Param("tenant") Long tenant,@Param("source") Long source);
    BigDecimal settledRefunds(@Param("tenant") Long tenant,@Param("receipt") Long receipt);
    void recordRefundDeficit(@Param("row") ReCommissionLedgerEntity reversal,@Param("amount") BigDecimal debt);
}
