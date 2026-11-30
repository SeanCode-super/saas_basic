package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.common.auth.DataScope;
import com.saasbasics.platform.modules.real_estate.entity.ReOrphanDealEntity;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReOrphanDealMapper extends BaseMapper<ReOrphanDealEntity> {
    record ReviewGrant(Long id, boolean disclose) {}

    @DataScope(resource="real_estate:opportunity",tableAlias="o",orgColumn="dept_id",unitColumn="dept_id",userColumn="owner_user_id")
    List<ReviewGrant> reviewGrants(@Param("tenant") Long tenant,@Param("ids") List<Long> ids,@Param("scope") Scope scope);
}
