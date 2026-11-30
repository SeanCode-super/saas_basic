package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReAiRecommendationEntity;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface ReAiRecommendationMapper extends BaseMapper<ReAiRecommendationEntity> {
    int linkUnits(@org.apache.ibatis.annotations.Param("tenantId") Long tenantId,
                  @org.apache.ibatis.annotations.Param("id") Long recommendationId,
                  @org.apache.ibatis.annotations.Param("units") java.util.List<Long> unitIds);
    int invalidateForUnit(@org.apache.ibatis.annotations.Param("tenantId") Long tenantId,
                          @org.apache.ibatis.annotations.Param("unitId") Long unitId,
                          @org.apache.ibatis.annotations.Param("reason") String reason);
}
