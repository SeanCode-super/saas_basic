package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReProjectFilingEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope;
import java.util.List;

@Mapper
public interface ReProjectFilingMapper extends BaseMapper<ReProjectFilingEntity> {
    Long lockProject(@org.apache.ibatis.annotations.Param("tenant") Long tenant,@org.apache.ibatis.annotations.Param("project") Long project);
    Long lockFilingProject(@org.apache.ibatis.annotations.Param("tenant") Long tenant,@org.apache.ibatis.annotations.Param("id") Long filing);
    int protectShares(@org.apache.ibatis.annotations.Param("tenant") Long tenant,@org.apache.ibatis.annotations.Param("project") Long project,
                      @org.apache.ibatis.annotations.Param("opp") Long opp,@org.apache.ibatis.annotations.Param("user") Long user,
                      @org.apache.ibatis.annotations.Param("freeze") boolean freeze);
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    List<ReProjectFilingEntity> scopedFilings(@Param("tenant") long tenant, @Param("scope") Scope scope,
            @Param("project") Long project, @Param("id") Long id);
}
