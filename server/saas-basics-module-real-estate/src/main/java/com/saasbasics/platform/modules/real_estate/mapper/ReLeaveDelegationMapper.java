package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReLeaveDelegationEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import com.saasbasics.platform.common.auth.DataScope;

@Mapper
public interface ReLeaveDelegationMapper extends BaseMapper<ReLeaveDelegationEntity> {
    ReLeaveDelegationEntity lockApplication(@Param("tenantId") Long tenantId,@Param("id") Long id);

    @DataScope(resource="real_estate:team",tableAlias="staff",orgColumn="dept_id",unitColumn="dept_id",userColumn="user_id")
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    int countVisiblePerson(@Param("tenantId") Long tenantId,@Param("userId") Long userId);

}
