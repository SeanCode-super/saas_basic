package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReWorkPlanEntity;
import java.time.LocalDate;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReWorkPlanMapper extends BaseMapper<ReWorkPlanEntity> {
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine = "true")
    List<ReWorkPlanEntity> calendarForUser(@Param("tenant") long tenant, @Param("user") long user,
            @Param("from") LocalDate from, @Param("through") LocalDate through);
}
