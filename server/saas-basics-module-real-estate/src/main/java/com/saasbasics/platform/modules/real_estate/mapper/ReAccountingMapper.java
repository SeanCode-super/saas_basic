package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.entity.ReLegalEntityLedgerEntity;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReAccountingMapper {
    int openPeriod(@Param("tenant") Long t,@Param("legal") String legal,@Param("month") String month);
    String lockPeriod(@Param("tenant") Long t,@Param("legal") String legal,@Param("month") String month);
    int closePeriod(@Param("tenant") Long t,@Param("legal") String legal,@Param("month") String month,@Param("actor") Long actor,@Param("evidence") String reason);
    List<String> authorizedEntities(@Param("tenant") Long t,@Param("scope") Scope scope);
    List<Map<String,Object>> periods(@Param("tenant") Long t,@Param("legal") String legal);
    List<ReLegalEntityLedgerEntity> recent(@Param("tenant") Long tenant,@Param("legal") String legal,@Param("month") String month,@Param("beforeId") Long beforeId);
    ReLegalEntityLedgerEntity lockBatch(@Param("tenant") Long t,@Param("id") Long id);
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    long capture(@Param("tenant") Long t,@Param("legal") String legal,@Param("month") String month,@Param("batch") long batch);
    List<Map<String,Object>> totals(@Param("tenant") Long t,@Param("batch") long batch);
    List<Map<String,Object>> lines(@Param("tenant") Long t,@Param("batch") Long batch,@Param("after") long after,@Param("size") int size);
    int createAttempt(@Param("tenant") Long t,@Param("batch") Long batch,@Param("key") String key,@Param("no") int no,@Param("actor") Long actor);
    Map<String,Object> attempt(@Param("tenant") Long t,@Param("batch") Long batch,@Param("key") String key);
    int acknowledge(@Param("tenant") Long t,@Param("batch") Long batch,@Param("key") String key,@Param("status") String status,@Param("reference") String ref,@Param("note") String note);
}
