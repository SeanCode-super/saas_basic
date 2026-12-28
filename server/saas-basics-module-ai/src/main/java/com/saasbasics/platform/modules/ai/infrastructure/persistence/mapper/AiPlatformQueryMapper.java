package com.saasbasics.platform.modules.ai.infrastructure.persistence.mapper;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import com.saasbasics.platform.common.auth.DataScope;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** 简报角色、审单与待办工具共用的查询，明细与统计采用同一业务资源的数据范围。 */
@Mapper
public interface AiPlatformQueryMapper {

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    record PendingTask(Long taskId, Long instanceId, String nodeName, String assigneeName, String status,
                       LocalDateTime createdAt, String instanceNo, String processCode, String processName,
                       String title, String initiatorName, String initiatorDeptName) {}

    record ReviewInstance(String instanceNo, String processCode, String processName, String title,
                          Long initiatorId, String initiatorName, String formDataJson) {}

    List<String> findActiveRoleCodes(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    @DataScope(resource = "workflow:task", tableAlias = "t", orgColumn = "", unitColumn = "", userColumn = "assignee_id")
    List<PendingTask> findPendingTasks(@Param("tenantId") Long tenantId, @Param("userId") Long userId,
                                       @Param("includeOthers") boolean includeOthers, @Param("limit") int limit);

    @DataScope(resource = "workflow:task", tableAlias = "t", orgColumn = "", unitColumn = "", userColumn = "assignee_id")
    Long countPendingTasks(@Param("tenantId") Long tenantId);

    @DataScope(resource = "workflow:task", tableAlias = "t", orgColumn = "", unitColumn = "", userColumn = "assignee_id")
    Long countMyPendingTasks(@Param("tenantId") Long tenantId, @Param("userId") Long userId);

    @DataScope(resource = "workflow:instance", orgColumn = "", unitColumn = "initiator_dept_id", userColumn = "initiator_id")
    Long countRunningInstances(@Param("tenantId") Long tenantId);

    @DataScope(resource = "workflow:instance", orgColumn = "", unitColumn = "initiator_dept_id", userColumn = "initiator_id")
    ReviewInstance findReviewInstance(@Param("tenantId") Long tenantId, @Param("instanceId") Long instanceId);

    @DataScope(resource = "workflow:instance", orgColumn = "", unitColumn = "initiator_dept_id", userColumn = "initiator_id")
    Long countRecentSimilarInstances(@Param("tenantId") Long tenantId, @Param("initiatorId") Long initiatorId,
                                     @Param("processCode") String processCode, @Param("instanceId") Long instanceId);
}
