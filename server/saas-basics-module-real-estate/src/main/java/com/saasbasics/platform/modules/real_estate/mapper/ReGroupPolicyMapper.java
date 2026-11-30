package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReGroupPolicyEntity;
import org.apache.ibatis.annotations.*;
import java.util.*;
import java.time.LocalDate;

@Mapper
public interface ReGroupPolicyMapper extends BaseMapper<ReGroupPolicyEntity> {

    int lockKey(@Param("t")long tenant,@Param("key")String key);
    ReGroupPolicyEntity lockPolicy(@Param("t")long tenant,@Param("id")long id);
    List<Map<String,Object>> scopes(@Param("t")long tenant,@Param("scope")String scope,@Param("search")String search);
    boolean validNode(@Param("t")long tenant,@Param("scope")String scope,@Param("id")long id);
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    boolean containsNode(@Param("t")long tenant,@Param("ancestor")long ancestor,@Param("id")long id);
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    List<Map<String,Object>> snapshot(@Param("t")long tenant,@Param("batch")long batch,@Param("asOf")LocalDate date);

}
