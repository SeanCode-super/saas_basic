package com.saasbasics.platform.modules.real_estate.mapper;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReSubtreeGovernanceMapper {

    Map<String, Object> queryPeriodKpis(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate,
            @Param("monthPrefix") String monthPrefix);

    List<Map<String, Object>> queryPeriodTrend(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate,
            @Param("granularity") String granularity);

    List<Map<String, Object>> queryPeriodDeals(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate);

    List<Map<String, Object>> listSubordinateOpportunities(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("overdueOnly") boolean overdueOnly);

    List<Map<String, Object>> listSubordinateActivities(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate);

    List<Map<String, Object>> listSubtreePeers(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts);

    Map<String, Object> findUserWithDept(@Param("tenant") Long tenantId, @Param("userId") Long userId);

    Map<String, Object> findDeptById(@Param("tenant") Long tenantId, @Param("deptId") Long deptId);

    BigDecimal findUserMaxDiscountCeiling(@Param("tenant") Long tenantId, @Param("userId") Long userId);

    int batchReassignOpportunities(
            @Param("tenant") Long tenantId,
            @Param("ids") List<Long> ids,
            @Param("targetUserId") Long targetUserId,
            @Param("targetUserName") String targetUserName,
            @Param("targetDeptId") Long targetDeptId,
            @Param("actorId") Long actorId);

    int batchDropOpportunitiesToPool(
            @Param("tenant") Long tenantId,
            @Param("ids") List<Long> ids,
            @Param("actorId") Long actorId);

    int upsertPersonalTarget(
            @Param("tenant") Long tenantId,
            @Param("ownerUserId") Long ownerUserId,
            @Param("deptId") Long deptId,
            @Param("periodMonth") String periodMonth,
            @Param("signedAmount") BigDecimal signedAmount,
            @Param("signedUnits") int signedUnits,
            @Param("visitTarget") int visitTarget,
            @Param("actorId") Long actorId);

    int updateEmployeeDept(
            @Param("tenant") Long tenantId,
            @Param("userId") Long userId,
            @Param("targetDeptId") Long targetDeptId);

    int insertSubDepartment(
            @Param("tenant") Long tenantId,
            @Param("parentDeptId") Long parentDeptId,
            @Param("deptCode") String deptCode,
            @Param("deptName") String deptName);

    List<Map<String, Object>> listPendingApprovals(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId);

    int decideQuoteApproval(
            @Param("tenant") Long tenantId,
            @Param("id") Long id,
            @Param("status") String status);

    int decideLeaveApproval(
            @Param("tenant") Long tenantId,
            @Param("id") Long id,
            @Param("status") String status,
            @Param("actorId") Long actorId);

    int decideCoopApproval(
            @Param("tenant") Long tenantId,
            @Param("id") Long id,
            @Param("status") String status,
            @Param("note") String note,
            @Param("actorId") Long actorId);

    int reassignAllUserOpportunities(
            @Param("tenant") Long tenantId,
            @Param("fromUserId") Long fromUserId,
            @Param("toUserId") Long toUserId,
            @Param("toUserName") String toUserName,
            @Param("toDeptId") Long toDeptId,
            @Param("actorId") Long actorId);

    int reassignAllUserVisits(
            @Param("tenant") Long tenantId,
            @Param("fromUserId") Long fromUserId,
            @Param("toUserId") Long toUserId);

    int reassignAllUserWorkPlans(
            @Param("tenant") Long tenantId,
            @Param("fromUserId") Long fromUserId,
            @Param("toUserId") Long toUserId);

    int disableUserAccount(
            @Param("tenant") Long tenantId,
            @Param("userId") Long userId);

    Map<String, Object> queryFinanceLedgerSummary(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate);

    List<Map<String, Object>> listSubtreeReceipts(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate);

    List<Map<String, Object>> listSubtreeOverdueSchedules(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId);

    List<Map<String, Object>> listSubtreeCommissions(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate);

    Map<String, Object> queryRiskAuditSummary(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate);

    List<Map<String, Object>> listSubtreeAuditEvents(
            @Param("tenant") Long tenantId,
            @Param("all") boolean all,
            @Param("depts") List<Long> depts,
            @Param("targetUserId") Long targetUserId,
            @Param("startDate") String startDate,
            @Param("endDate") String endDate);
}
