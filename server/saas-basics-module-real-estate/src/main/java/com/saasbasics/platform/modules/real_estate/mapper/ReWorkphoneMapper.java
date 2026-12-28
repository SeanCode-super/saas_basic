package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.annotation.InterceptorIgnore;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReWorkphoneMapper {

    Map<String, Object> findConfig(@Param("tenantId") Long tenantId);

    @InterceptorIgnore(tenantLine = "true")
    Map<String, Object> findConfigByWebhookSecret(@Param("webhookSecret") String webhookSecret);

    int upsertConfig(
            @Param("tenantId") Long tenantId,
            @Param("providerMode") String providerMode,
            @Param("ecEnabled") int ecEnabled,
            @Param("ecCorpId") String ecCorpId,
            @Param("ecAppId") String ecAppId,
            @Param("ecAppSecret") String ecAppSecret,
            @Param("ecApiBaseUrl") String ecApiBaseUrl,
            @Param("webhookSecret") String webhookSecret,
            @Param("dualForwardEnabled") int dualForwardEnabled,
            @Param("dualForwardUrl") String dualForwardUrl,
            @Param("validCallMinSeconds") int validCallMinSeconds,
            @Param("autoWriteFollowup") int autoWriteFollowup,
            @Param("riskKeywordsJson") String riskKeywordsJson,
            @Param("updatedBy") Long updatedBy);

    int touchLastSyncAt(@Param("tenantId") Long tenantId);

    List<Map<String, Object>> listDevices(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds,
            @Param("keyword") String keyword);

    Map<String, Object> findDeviceById(
            @Param("tenantId") Long tenantId,
            @Param("id") Long id);

    Map<String, Object> matchDevice(
            @Param("tenantId") Long tenantId,
            @Param("deviceCode") String deviceCode,
            @Param("workPhone") String workPhone,
            @Param("wechatId") String wechatId,
            @Param("ecUserId") String ecUserId);

    int insertDevice(Map<String, Object> params);

    int updateDevice(Map<String, Object> params);

    int updateDeviceBinding(
            @Param("tenantId") Long tenantId,
            @Param("id") Long id,
            @Param("boundUserId") Long boundUserId,
            @Param("boundUserName") String boundUserName,
            @Param("boundDeptName") String boundDeptName,
            @Param("deviceStatus") String deviceStatus,
            @Param("remark") String remark);

    int transferAdvisorOpportunities(
            @Param("tenantId") Long tenantId,
            @Param("fromUserId") Long fromUserId,
            @Param("toUserId") Long toUserId,
            @Param("toUserName") String toUserName);

    Map<String, Object> findUserWithDept(
            @Param("tenantId") Long tenantId,
            @Param("userId") Long userId);

    Map<String, Object> matchOpportunity(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("mobileHashes") List<String> mobileHashes,
            @Param("phoneMasked") String phoneMasked,
            @Param("customerName") String customerName,
            @Param("preferredAdvisorId") Long preferredAdvisorId);

    Map<String, Object> findCallByExternalId(
            @Param("tenantId") Long tenantId,
            @Param("externalCallId") String externalCallId);

    Map<String, Object> findCallByIdAndTenant(
            @Param("tenantId") Long tenantId,
            @Param("id") Long id);

    @InterceptorIgnore(tenantLine = "true")
    Map<String, Object> findCallByIdGlobal(@Param("id") Long id);

    int insertCallRecord(Map<String, Object> params);

    int updateCallRecordingUrl(
            @Param("tenantId") Long tenantId,
            @Param("id") Long id,
            @Param("recordingUrl") String recordingUrl,
            @Param("audioFilePath") String audioFilePath);

    int updateCallTranscriptAndSummary(
            @Param("tenantId") Long tenantId,
            @Param("id") Long id,
            @Param("transcriptText") String transcriptText,
            @Param("aiSummary") String aiSummary,
            @Param("riskFlag") int riskFlag,
            @Param("riskReason") String riskReason);

    List<Map<String, Object>> selectCallRecordsPaged(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds,
            @Param("opportunityId") Long opportunityId,
            @Param("advisorUserId") Long advisorUserId,
            @Param("filterType") String filterType,
            @Param("sceneType") String sceneType,
            @Param("keyword") String keyword,
            @Param("offset") int offset,
            @Param("limit") int limit);

    long countCallRecordsPaged(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds,
            @Param("opportunityId") Long opportunityId,
            @Param("advisorUserId") Long advisorUserId,
            @Param("filterType") String filterType,
            @Param("sceneType") String sceneType,
            @Param("keyword") String keyword);

    Map<String, Object> summarizeCallRecords(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds,
            @Param("opportunityId") Long opportunityId);

    Map<String, Object> findWechatByExternalId(
            @Param("tenantId") Long tenantId,
            @Param("externalMsgId") String externalMsgId);

    int insertWechatMessage(Map<String, Object> params);

    List<Map<String, Object>> selectWechatMessagesPaged(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds,
            @Param("opportunityId") Long opportunityId,
            @Param("advisorUserId") Long advisorUserId,
            @Param("filterType") String filterType,
            @Param("keyword") String keyword,
            @Param("offset") int offset,
            @Param("limit") int limit);

    long countWechatMessagesPaged(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds,
            @Param("opportunityId") Long opportunityId,
            @Param("advisorUserId") Long advisorUserId,
            @Param("filterType") String filterType,
            @Param("keyword") String keyword);

    Map<String, Object> summarizeWechatMessages(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds,
            @Param("opportunityId") Long opportunityId);

    List<Map<String, Object>> selectAdvisorCommStats(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("scopeAll") boolean scopeAll,
            @Param("deptIds") List<Long> deptIds);

    List<Long> findManagerRecipientIds(@Param("tenantId") Long tenantId);

    int refreshOpportunityProtection(
            @Param("tenantId") Long tenantId,
            @Param("opportunityId") Long opportunityId,
            @Param("protectionUntil") LocalDateTime protectionUntil);
}
