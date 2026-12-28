package com.saasbasics.platform.modules.real_estate.mapper;

import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReSmartReminderMapper {

    List<Map<String, Object>> findUpcomingVisitsToRemind(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    List<Map<String, Object>> findDuePlansToRemind(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    List<Map<String, Object>> findOverdueOppsToRemind(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    List<Map<String, Object>> listDueCustomerPromises(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    List<Map<String, Object>> listUserOverduePlans(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    List<Map<String, Object>> listUserOverdueOpportunities(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    List<Map<String, Object>> listFollowQueue(@Param("tenantId") Long tenantId, @Param("userId") Long userId,
            @Param("team") boolean team, @Param("all") boolean all, @Param("depts") List<Long> depts);

    List<Map<String, Object>> listUserUpcomingVisits(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    long countUserPendingAssignments(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    long countPendingStoreOaItems(@Param("tenantId") Long tenantId, @Param("actorUserId") Long actorUserId);

    long countOverduePaymentSchedules(@Param("tenantId") Long tenantId, @Param("all") boolean all, @Param("depts") List<Long> depts, @Param("userId") Long userId);

    long countUnreadBizNotifications(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    int markPlanNotificationsRead(
            @Param("tenantId") Long tenantId,
            @Param("userId") Long userId,
            @Param("opportunityId") Long opportunityId,
            @Param("planTitle") String planTitle);
}
