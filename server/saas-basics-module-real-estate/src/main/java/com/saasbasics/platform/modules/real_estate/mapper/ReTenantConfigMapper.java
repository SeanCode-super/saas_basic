package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReTenantConfigEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReTenantConfigMapper extends BaseMapper<ReTenantConfigEntity> {
    String salesCities(@Param("tenantId") long tenantId, @Param("lock") boolean lock);
    void ensureCityConfig(@Param("tenantId") long tenantId, @Param("actor") long actor);
    void updateSalesCities(@Param("tenantId") long tenantId, @Param("actor") long actor, @Param("cities") String cities);
}
