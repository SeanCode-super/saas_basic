package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReCrossStoreCoopEntity;
import org.apache.ibatis.annotations.Mapper;

import java.util.List;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReCrossStoreCoopMapper extends BaseMapper<ReCrossStoreCoopEntity> {
    Long lockOpportunity(@Param("tenantId") Long tenantId, @Param("id") Long id);
    ReCrossStoreCoopEntity lockCoop(@Param("tenantId") Long tenantId, @Param("id") Long id);
    List<ReCrossStoreCoopEntity> matchingAgreements(@Param("tenantId") Long tenantId, @Param("opportunityId") Long opportunityId, @Param("orderId") Long orderId);
}

