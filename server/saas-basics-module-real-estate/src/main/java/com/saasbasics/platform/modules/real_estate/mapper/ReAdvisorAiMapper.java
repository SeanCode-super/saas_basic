package com.saasbasics.platform.modules.real_estate.mapper;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Mapper
public interface ReAdvisorAiMapper {

    // 1. 客户机会与档案读取
    Map<String, Object> findOpportunityDetail(@Param("tenantId") Long tenantId, @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> listOpportunityPreferences(@Param("tenantId") Long tenantId, @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> listFamilyMembers(@Param("tenantId") Long tenantId, @Param("familyId") Long familyId);

    List<Map<String, Object>> listScopedActiveOpportunities(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds
    );

    List<Map<String, Object>> listAvailableUnitsForCustomer(
            @Param("tenantId") Long tenantId,
            @Param("budgetMin") BigDecimal budgetMin,
            @Param("budgetMax") BigDecimal budgetMax,
            @Param("limit") int limit
    );

    // 2. 自动回写 CRM 档案、偏好、待办、跟进
    int updateOpportunityFromAiSync(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("budgetMin") BigDecimal budgetMin,
            @Param("budgetMax") BigDecimal budgetMax,
            @Param("downPaymentMax") BigDecimal downPaymentMax,
            @Param("monthlyPayMax") BigDecimal monthlyPayMax,
            @Param("paymentMethod") String paymentMethod,
            @Param("intentLevel") Integer intentLevel,
            @Param("intentBasis") String intentBasis,
            @Param("blockersText") String blockersText,
            @Param("competingProjectsJson") String competingProjectsJson,
            @Param("nextAction") String nextAction,
            @Param("nextActionDueAt") LocalDateTime nextActionDueAt,
            @Param("operatorUserId") Long operatorUserId
    );

    int insertPreference(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("proposerLabel") String proposerLabel,
            @Param("category") String category,
            @Param("requirementLevel") String requirementLevel,
            @Param("content") String content,
            @Param("operatorUserId") Long operatorUserId
    );

    int insertWorkPlan(Map<String, Object> params);

    int insertFollowUp(Map<String, Object> params);

    int insertCrmSyncLog(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("operatorUserId") Long operatorUserId,
            @Param("updatedFieldsJson") String updatedFieldsJson,
            @Param("preferencesAdded") int preferencesAdded,
            @Param("workPlanId") Long workPlanId,
            @Param("followUpId") Long followUpId
    );

    // 3. 战前简报快照
    Map<String, Object> findBattleCard(@Param("tenantId") Long tenantId, @Param("opportunityId") Long opportunityId);

    int upsertBattleCard(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("sourceCallCount") int sourceCallCount,
            @Param("sourceWechatCount") int sourceWechatCount,
            @Param("aiSource") String aiSource,
            @Param("payloadJson") String payloadJson,
            @Param("analyzedAt") LocalDateTime analyzedAt
    );

    // 4. 秒回副驾驶日志
    int insertCopilotLog(Map<String, Object> params);

    // 5. 真实丢分录音对练会话
    Map<String, Object> findRoleplaySession(@Param("tenantId") Long tenantId, @Param("sessionId") Long sessionId);

    int insertRoleplaySession(Map<String, Object> params);

    int updateRoleplaySession(
            @Param("tenantId") Long tenantId,
            @Param("sessionId") Long sessionId,
            @Param("roundNo") int roundNo,
            @Param("latestScore") int latestScore,
            @Param("passed") int passed,
            @Param("aiSource") String aiSource,
            @Param("historyJson") String historyJson
    );
}
