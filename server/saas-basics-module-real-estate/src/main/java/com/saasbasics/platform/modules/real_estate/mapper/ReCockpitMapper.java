package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.annotation.InterceptorIgnore;
import com.saasbasics.platform.modules.real_estate.dto.ReCockpitDtos.OrgTargetItemRequest;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReCockpitMapper {

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> listVisibleDepartments(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts);

    @InterceptorIgnore(tenantLine = "true")
    List<Long> listSubtreeDeptIds(@Param("tenant") Long tenant, @Param("rootDeptId") Long rootDeptId);

    @InterceptorIgnore(tenantLine = "true")
    Map<String, Object> queryHeadlineKpis(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("actor") Long actor,
            @Param("month") String month);

    class CohortRow {
        public Long id, ownerId;
        public String title, ownerName, stage;
        public int followed, invited, visits, quoted, orderStep, paused, scheduled;
        public java.time.LocalDateTime dueAt;
    }

    List<CohortRow> cohort(@Param("tenant") Long tenant, @Param("all") boolean all,
            @Param("depts") List<Long> depts, @Param("actor") Long actor, @Param("manager") boolean manager,
            @Param("selected") boolean selected, @Param("start") java.time.LocalDateTime start,
            @Param("end") java.time.LocalDateTime end, @Param("details") boolean details);

    @InterceptorIgnore(tenantLine = "true")
    Map<String, Object> queryOrgTargetSum(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("month") String month);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryMemberPerformance(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("actor") Long actor,
            @Param("month") String month);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryMonthlyTrend(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("actor") Long actor);

    @InterceptorIgnore(tenantLine = "true")
    Map<String, Object> queryPendingActions(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("actor") Long actor);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryRecentDeals(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("actor") Long actor);

    @InterceptorIgnore(tenantLine = "true")
    int upsertOrgTarget(
            @Param("tenant") Long tenant,
            @Param("actor") Long actor,
            @Param("item") OrgTargetItemRequest item);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryProjectSellThrough(@Param("tenant") Long tenant);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryRejectionReasons(@Param("tenant") Long tenant);

    @InterceptorIgnore(tenantLine = "true")
    Map<String, Object> queryFinanceSummary(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("actor") Long actor);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryAgingBuckets(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("actor") Long actor);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryLegalEntityLedgers(@Param("tenant") Long tenant);

    @InterceptorIgnore(tenantLine = "true")
    Map<String, Object> querySecuritySummary(@Param("tenant") Long tenant);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryTopPhoneRevealers(@Param("tenant") Long tenant);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> listScopeGovernance(@Param("tenant") Long tenant);

    @InterceptorIgnore(tenantLine = "true")
    int upsertScopeGovernance(
            @Param("tenant") Long tenant,
            @Param("subjectType") String subjectType,
            @Param("subjectId") Long subjectId,
            @Param("projectIdsJson") String projectIdsJson,
            @Param("legalEntitiesJson") String legalEntitiesJson,
            @Param("maxDiscountPct") BigDecimal maxDiscountPct,
            @Param("subtreeAdminFlag") int subtreeAdminFlag,
            @Param("remark") String remark,
            @Param("actor") Long actor);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryPersonalRankings(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("actor") Long actor,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate,
            @Param("monthPrefix") String monthPrefix);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryTeamRankings(
            @Param("tenant") Long tenant,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate,
            @Param("monthPrefix") String monthPrefix);

    @InterceptorIgnore(tenantLine = "true")
    List<Map<String, Object>> queryProjectRankings(
            @Param("tenant") Long tenant,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate);
}
