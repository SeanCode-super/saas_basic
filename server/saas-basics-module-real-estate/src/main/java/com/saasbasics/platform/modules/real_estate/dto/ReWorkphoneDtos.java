package com.saasbasics.platform.modules.real_estate.dto;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * EC 开放平台双推同步 & 定制工作机通话录音 / 微信留痕 DTO 定义
 */
public final class ReWorkphoneDtos {

    private ReWorkphoneDtos() {}

    public record WorkphoneConfigDto(
            String providerMode,
            boolean ecEnabled,
            String ecCorpId,
            String ecAppId,
            String ecAppSecretMasked,
            String ecApiBaseUrl,
            String webhookSecret,
            boolean dualForwardEnabled,
            String dualForwardUrl,
            int validCallMinSeconds,
            boolean autoWriteFollowup,
            List<String> riskKeywords,
            LocalDateTime lastSyncAt,
            String ecWebhookUrl,
            String callWebhookUrl,
            String wechatWebhookUrl
    ) {}

    public record WorkphoneConfigUpdateRequest(
            String providerMode,
            Boolean ecEnabled,
            String ecCorpId,
            String ecAppId,
            String ecAppSecret,
            String ecApiBaseUrl,
            String webhookSecret,
            Boolean dualForwardEnabled,
            String dualForwardUrl,
            Integer validCallMinSeconds,
            Boolean autoWriteFollowup,
            List<String> riskKeywords
    ) {}

    public record WorkphoneDeviceDto(
            Long id,
            String deviceCode,
            String deviceModel,
            String workPhone,
            String wechatId,
            String wechatNickname,
            String ecUserId,
            Long boundUserId,
            String boundUserName,
            String boundDeptName,
            String deviceStatus,
            LocalDateTime lastHeartbeatAt,
            String remark,
            long callCount,
            long wechatCount
    ) {}

    public record WorkphoneDeviceSaveRequest(
            Long id,
            String deviceCode,
            String deviceModel,
            String workPhone,
            String wechatId,
            String wechatNickname,
            String ecUserId,
            Long boundUserId,
            String deviceStatus,
            String remark
    ) {}

    public record WorkphoneHandoverRequest(
            Long targetUserId,
            Boolean transferOpportunities,
            String remark
    ) {}

    public record WorkphoneHandoverReceipt(
            Long deviceId,
            String deviceCode,
            String previousUserName,
            String newUserName,
            int transferredOpportunityCount
    ) {}

    public record CallRecordDto(
            Long id,
            String externalCallId,
            String sourceChannel,
            String sceneType,
            String projectName,
            Long opportunityId,
            String customerName,
            String customerPhoneMasked,
            Long advisorUserId,
            String advisorName,
            String deviceCode,
            String workPhone,
            String direction,
            String connectStatus,
            int durationSec,
            boolean validCall,
            String recordingUrl,
            String transcriptText,
            String aiSummary,
            boolean riskFlag,
            String riskReason,
            boolean dualForwarded,
            boolean autoFollowupWritten,
            LocalDateTime startedAt
    ) {}

    public record PagedCallRecordsResponse(
            long totalCalls,
            long connectedCalls,
            long validCalls,
            long totalDurationSec,
            long riskCallCount,
            int validCallMinSeconds,
            long total,
            int page,
            int size,
            List<CallRecordDto> items
    ) {}

    public record WechatMessageDto(
            Long id,
            String externalMsgId,
            String sourceChannel,
            Long opportunityId,
            String customerName,
            String customerWechatId,
            String customerWechatNick,
            String customerPhoneMasked,
            Long advisorUserId,
            String advisorName,
            String workWechatId,
            String deviceCode,
            String senderRole,
            String msgType,
            String contentText,
            String mediaUrl,
            boolean recalled,
            boolean riskFlag,
            String riskReason,
            boolean dualForwarded,
            LocalDateTime sentAt
    ) {}

    public record PagedWechatMessagesResponse(
            long totalMessages,
            long riskMessageCount,
            long recalledCount,
            long total,
            int page,
            int size,
            List<WechatMessageDto> items
    ) {}

    public record AdvisorCommStatDto(
            Long advisorUserId,
            String advisorName,
            String deptName,
            String deviceCode,
            String workPhone,
            String wechatNickname,
            long totalCalls,
            long connectedCalls,
            long validCalls,
            long totalDurationSec,
            long wechatMsgCount,
            long riskCount
    ) {}

    public record CustomerCommTimelineResponse(
            Long opportunityId,
            String customerName,
            int validCallMinSeconds,
            long totalCalls,
            long validCalls,
            long totalDurationSec,
            long totalWechatMsgs,
            long riskCount,
            List<CallRecordDto> calls,
            List<WechatMessageDto> wechatMessages
    ) {}

    public record CallIngestRequest(
            String externalCallId,
            String sourceChannel,
            String sceneType,
            String projectName,
            Long opportunityId,
            String customerName,
            String customerPhone,
            Long advisorUserId,
            String ecUserId,
            String deviceCode,
            String workPhone,
            String direction,
            String connectStatus,
            Integer durationSec,
            String recordingUrl,
            String transcriptText,
            String startedAt
    ) {}

    public record WechatIngestRequest(
            String externalMsgId,
            String sourceChannel,
            Long opportunityId,
            String customerName,
            String customerPhone,
            String customerWechatId,
            String customerWechatNick,
            Long advisorUserId,
            String ecUserId,
            String workWechatId,
            String deviceCode,
            String senderRole,
            String msgType,
            String contentText,
            String mediaUrl,
            Boolean recalled,
            String sentAt
    ) {}

    public record BatchWechatImportRequest(
            Long opportunityId,
            String rawChatText,
            String sourceChannel
    ) {}

    public record EcSyncResult(
            boolean success,
            String mode,
            int syncedCalls,
            int syncedWechatMsgs,
            int riskAlertsTriggered,
            boolean dualForwardActive,
            String message,
            Map<String, Object> detail
    ) {}
}
