package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.common.auth.DataScope;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReAiReportMapper {
    record Counts(long total, long highIntent, long inPool) {}

    record CustomerQuery(long tenant, String keyword, Integer minimum, Integer maximum, int limit) {}

    record InventoryQuery(long tenant, String city, String keyword, BigDecimal budget) {}

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    Counts customerCounts(@Param("tenant") long tenant);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<Map<String, Object>> customers(CustomerQuery query);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    long visits(@Param("tenant") long tenant, @Param("scheduledOnly") boolean scheduledOnly);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    long followUps(@Param("tenant") long tenant);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    long orders(@Param("tenant") long tenant);

    Map<String, Object> inventory(@Param("tenant") long tenant);
    List<Map<String, Object>> projects(InventoryQuery query);
    List<Map<String, Object>> topProjects(@Param("tenant") long tenant);
    long projectCount(@Param("tenant") long tenant);
}
