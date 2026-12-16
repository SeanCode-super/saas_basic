package com.saasbasics.platform.modules.real_estate.mapper;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReFeedAiMapper {

    List<Map<String, Object>> listChannelBudgets(
            @Param("tenantId") Long tenantId,
            @Param("budgetMonth") String budgetMonth);

    int upsertChannelBudget(
            @Param("tenantId") Long tenantId,
            @Param("budgetMonth") String budgetMonth,
            @Param("channelCode") String channelCode,
            @Param("channelName") String channelName,
            @Param("platformName") String platformName,
            @Param("monthlySpend") BigDecimal monthlySpend,
            @Param("reportedLeads") int reportedLeads,
            @Param("remark") String remark,
            @Param("updatedBy") Long updatedBy);

    List<Map<String, Object>> listOpportunitiesWithSignals(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds);

    List<Map<String, Object>> listRecentCallsForOpportunities(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds);

    List<Map<String, Object>> listRecentWechatForOpportunities(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds);

    List<Map<String, Object>> listRecentFollowupsForOpportunities(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds);

    List<Map<String, Object>> listAdvisorHorseRaceMetrics(@Param("tenantId") Long tenantId);

    Map<String, Object> findOpportunityBasic(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    Map<String, Object> findUserBasic(
            @Param("tenantId") Long tenantId,
            @Param("userId") Long userId);

    int reassignOpportunityOwner(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("newOwnerUserId") Long newOwnerUserId,
            @Param("newOwnerUserName") String newOwnerUserName);

    Map<String, Object> findCallRecordById(
            @Param("tenantId") Long tenantId,
            @Param("callId") Long callId);

    List<Map<String, Object>> listCallsByOpportunityAsc(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> listWechatsByOpportunityAsc(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    int updateCallDeepAnalysis(
            @Param("tenantId") Long tenantId,
            @Param("callId") Long callId,
            @Param("status") String status,
            @Param("source") String source,
            @Param("hash") String hash,
            @Param("analysisJson") String analysisJson);

    Map<String, Object> findCustomerAudioSynthesis(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId);

    int upsertCustomerAudioSynthesis(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("dataHash") String dataHash,
            @Param("aiSource") String aiSource,
            @Param("totalAudioCount") int totalAudioCount,
            @Param("callAudioCount") int callAudioCount,
            @Param("visitAudioCount") int visitAudioCount,
            @Param("negotiationAudioCount") int negotiationAudioCount,
            @Param("wechatMsgCount") int wechatMsgCount,
            @Param("synthesisJson") String synthesisJson);

    List<Map<String, Object>> listCustomerAudioGroups(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds);
}
