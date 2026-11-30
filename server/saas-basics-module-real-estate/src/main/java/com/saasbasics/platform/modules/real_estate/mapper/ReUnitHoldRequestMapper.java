package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReUnitHoldRequestEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope;
import java.util.List;

@Mapper
public interface ReUnitHoldRequestMapper extends BaseMapper<ReUnitHoldRequestEntity> {
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    List<ReUnitHoldRequestEntity> scopedHolds(@Param("tenant") long tenant, @Param("scope") Scope scope,
            @Param("project") Long project, @Param("opportunity") Long opportunity, @Param("id") Long id);
}
