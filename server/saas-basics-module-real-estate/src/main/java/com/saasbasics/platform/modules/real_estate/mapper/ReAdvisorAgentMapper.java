package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.common.auth.DataScope;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.AgentHistoryItem;
import java.math.BigDecimal;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReAdvisorAgentMapper {
    record Grant(String menuCode, String apiCode) {}
    record StoredPlan(Long opportunityId, String planJson, String status, String executionResultJson) {}

    List<Grant> currentGrants(@Param("tenant") long tenant, @Param("user") long user);

    StoredPlan lockPlan(@Param("tenant") long tenant, @Param("user") long user, @Param("id") long id);

    record Scope(long tenant, long viewer, boolean team, boolean full, List<Long> departments) {}
    record Opportunity(long id, String customerName, String phoneMasked, BigDecimal budgetMin,
                       BigDecimal budgetMax, Integer intentLevel) {}
    record Project(long id, String projectCode, String projectName) {}
    record AvailableUnit(long unitId, long projectId, String projectCode, String projectName,
                         String unitLabel, String layoutText, BigDecimal areaSqm, BigDecimal totalPrice) {}
    record Plan(long tenant, long user, String username, Long opportunity, String instruction,
                String planJson, String aiSource) {}
    final class PlanKey {
        public Long id;
    }

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<Opportunity> visibleOpportunities(@Param("scope") Scope scope, @Param("opportunity") Long opportunity);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    Long lockOpportunity(@Param("scope") Scope scope, @Param("opportunity") long opportunity);

    List<Project> projects(@Param("tenant") long tenant);

    List<AvailableUnit> availableUnits(@Param("tenant") long tenant, @Param("project") Long project);

    int insertPlan(@Param("plan") Plan plan, @Param("key") PlanKey key);

    int completePlan(@Param("tenant") long tenant, @Param("user") long user, @Param("id") long planId,
                        @Param("opportunity") Long opportunity,
                        @Param("resultJson") String resultJson);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<AgentHistoryItem> history(@Param("scope") Scope scope);
}
