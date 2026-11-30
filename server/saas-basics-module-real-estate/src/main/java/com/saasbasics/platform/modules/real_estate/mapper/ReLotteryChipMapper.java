package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReLotteryChipEntity;
import java.time.LocalDateTime;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReLotteryChipMapper extends BaseMapper<ReLotteryChipEntity> {

    Long lockProject(@Param("tenant") Long tenant,@Param("project") Long project);
    Long lockProjectForChip(@Param("tenant") Long tenant,@Param("chip") Long chip);
    String selectionStatus(@Param("tenant") Long tenant, @Param("chip") Long chip);
    Long nextRank(@Param("tenant") Long tenant,@Param("project") Long project,@Param("batch") String batch);
    int callNext(@Param("tenant") Long tenant,@Param("chip") Long chip,@Param("expiry") LocalDateTime expiry);
    int expireCall(@Param("tenant") Long tenant,@Param("chip") Long chip,@Param("now") LocalDateTime now);
    record ExpiredCall(Long tenantId,Long id,String tenantCode) {}
    java.util.List<ExpiredCall> dueCalls(@Param("now") LocalDateTime now);
    int claimSelectionSlotAtomic(
            @Param("tenantId") Long tenantId,
            @Param("chipId") Long chipId,
            @Param("unitId") Long unitId,
            @Param("expectedVersion") Integer expectedVersion,
            @Param("now") LocalDateTime now);
}
