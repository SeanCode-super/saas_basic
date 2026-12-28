package com.saasbasics.platform.modules.real_estate.mapper;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReLeadDispatchMapper {

    int insertDispatchRecord(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("dispatcherUserId") Long dispatcherUserId,
            @Param("dispatcherUserName") String dispatcherUserName,
            @Param("targetUserId") Long targetUserId,
            @Param("targetUserName") String targetUserName,
            @Param("targetDeptId") Long targetDeptId,
            @Param("targetDeptName") String targetDeptName,
            @Param("sourceChannel") String sourceChannel,
            @Param("dispatchNote") String dispatchNote,
            @Param("dispatchType") String dispatchType,
            @Param("dispatchedAt") LocalDateTime dispatchedAt
    );

    @com.saasbasics.platform.common.auth.DataScope(resource="real_estate:opportunity", tableAlias="o", orgColumn="dept_id", unitColumn="dept_id", userColumn="owner_user_id")
    List<Map<String, Object>> listDispatchedLeads(@Param("tenantId") Long tenantId,@Param("managed") boolean managed);

    List<Map<String, Object>> listDispatchHistory(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId
    );

    Map<String, Object> findOpportunityBasic(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId
    );

    List<Map<String, Object>> listOpportunityVisits(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId
    );

    List<Map<String, Object>> listOpportunityFollowUps(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId
    );

    List<Map<String, Object>> listOpportunityOrders(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId
    );

    List<Map<String, Object>> listOpportunityAssignments(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId
    );
}
