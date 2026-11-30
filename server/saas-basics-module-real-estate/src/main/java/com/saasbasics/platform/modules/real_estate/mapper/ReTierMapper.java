package com.saasbasics.platform.modules.real_estate.mapper;
import com.saasbasics.platform.modules.real_estate.dto.CommissionTierRule;
import com.saasbasics.platform.modules.real_estate.entity.ReCommissionLedgerEntity;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
@Mapper
public interface ReTierMapper {
    int add(@Param("t") Long tenant,@Param("user") Long actor,@Param("r") CommissionTierRule req);
    List<CommissionTierRule> rules(@Param("t") Long tenant,@Param("p") Long project);
    CommissionTierRule rule(@Param("t") Long tenant,@Param("p") Long project,@Param("m") String month);
    int makeLock(@Param("t") Long tenant,@Param("p") Long project,@Param("u") Long user,@Param("m") String month);
    Long lock(@Param("t") Long tenant,@Param("p") Long project,@Param("u") Long user,@Param("m") String month);
    List<Long> signedOrders(@Param("t") Long tenant,@Param("p") Long project,@Param("u") Long user,@Param("start") java.time.LocalDate start,@Param("end") java.time.LocalDate end);
    List<Long> beneficiaries(@Param("t") Long tenant,@Param("order") Long order);
    List<ReCommissionLedgerEntity> originals(@Param("t") Long tenant,@Param("p") Long project,@Param("u") Long user,@Param("start") java.time.LocalDate start,@Param("end") java.time.LocalDate end);
    // Both the award and all reversals are explicitly tenant-bound. Preserve MySQL ORDER BY ... FOR UPDATE.
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    List<ReCommissionLedgerEntity> activeAwards(@Param("t") Long tenant,@Param("rule") Long rule,@Param("u") Long user,@Param("m") String month);
    int debt(@Param("t") Long tenant,@Param("award") ReCommissionLedgerEntity award,@Param("source") Long source,@Param("trigger") Long trigger,@Param("amount") BigDecimal amount,@Param("period") String period);
    Map<String,Object> debtSummary(@Param("t") Long tenant,@Param("trigger") Long trigger,@Param("u") Long user);
}
