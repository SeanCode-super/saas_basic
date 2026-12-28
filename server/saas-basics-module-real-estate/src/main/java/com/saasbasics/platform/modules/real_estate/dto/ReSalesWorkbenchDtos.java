package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDateTime;
import java.util.List;

public class ReSalesWorkbenchDtos {

    // --- B02 公海、派单与转交 ---
    public record AgendaCounts(long visits, long plans) {}

    public record PoolChoice(Long id, String poolCode, String poolName, String scopeType, Long scopeRefId,
                             Integer protectDays, Integer claimLimitPerUser, Integer excludedPrevOwnerDays) {}

    public record PoolCreateRequest(
            @NotBlank(message = "公海编码不能为空") String poolCode,
            @NotBlank(message = "公海名称不能为空") String poolName,
            String scopeType,
            Long scopeRefId,
            Integer protectDays,
            Integer claimLimitPerUser,
            Boolean requireEffectiveRenewal,
            Integer excludedPrevOwnerDays
    ) {}

    public record AssignOpportunityRequest(
            @NotNull(message = "目标销售不能为空") Long toUserId,
            Integer protectDays,
            String reason,
            String visibleFieldsNotice,
            LocalDateTime acceptDeadline
    ) {}

    public record DropToPoolRequest(
            Long poolId,
            @com.fasterxml.jackson.annotation.JsonAlias("dropReason") @NotBlank(message = "投海原因不能为空") String reason,
            Boolean excludePrevOwner,
            List<String> unresolvedCommitments,
            Long handoverOwnerUserId
    ) {}

    public record PoolOpportunityCardResponse(
            Long opportunityId,
            String opportunityCode,
            String title,
            String stage,
            String budgetBand,
            String dropReason,
            String nextAction,
            LocalDateTime protectionUntil,
            Long poolId,
            String originChannel,
            String originalSource,
            String prevOwnerUserName,
            LocalDateTime droppedAt,
            String poolName,
            Integer aiScore,
            String aiTag,
            String aiHook,
            Boolean claimableByMe,
            LocalDateTime reclaimBlockedUntil,
            String reclaimBlockReason
    ) {
        public PoolOpportunityCardResponse(
                Long opportunityId, String opportunityCode, String title, String stage,
                String budgetBand, String dropReason, String nextAction, LocalDateTime protectionUntil,
                Long poolId, String originChannel, String originalSource, String prevOwnerUserName,
                LocalDateTime droppedAt, String poolName) {
            this(opportunityId, opportunityCode, title, stage, budgetBand, dropReason, nextAction,
                    protectionUntil, poolId, originChannel, originalSource, prevOwnerUserName,
                    droppedAt, poolName, null, null, null, true, null, null);
        }

        public PoolOpportunityCardResponse(
                Long opportunityId, String opportunityCode, String title, String stage,
                String budgetBand, String dropReason, String nextAction, LocalDateTime protectionUntil,
                Long poolId, String originChannel, String originalSource, String prevOwnerUserName,
                LocalDateTime droppedAt, String poolName, Integer aiScore, String aiTag, String aiHook) {
            this(opportunityId, opportunityCode, title, stage, budgetBand, dropReason, nextAction,
                    protectionUntil, poolId, originChannel, originalSource, prevOwnerUserName,
                    droppedAt, poolName, aiScore, aiTag, aiHook, true, null, null);
        }
    }

    public record AssignmentResponse(
            Long id,
            Long opportunityId,
            String actionType,
            Long poolId,
            Long fromUserId,
            Long toUserId,
            String status,
            LocalDateTime acceptDeadline,
            LocalDateTime protectionUntil,
            String reason,
            String visibleFieldsNotice
    ) {}

    public record ContributionEventResponse(
            Long id,
            Long opportunityId,
            Long contributorUserId,
            String contributorUserName,
            Long deptId,
            String roleType,
            String eventSource,
            String evidenceRef,
            LocalDateTime occurredAt
    ) {}

    // --- B03 跟进、邀约与预约链 ---
    public record FollowUpCreateRequest(
            @NotNull(message = "购房机会不能为空") Long opportunityId,
            LocalDateTime occurredAt,
            List<Long> communicatedMemberIds,
            @NotBlank(message = "跟进方式不能为空") String channel,
            String projectCode,
            String unitLabel,
            Boolean effectiveComm,
            @NotBlank(message = "跟进内容不能为空") String quoteOrSummary,
            String interestsAndObjections,
            String stageAfter,
            Integer intentLevel,
            String intentBasis,
            String nextAction,
            Long nextOwnerUserId,
            LocalDateTime nextDueAt,
            Boolean deferred,
            String deferReason,
            Boolean isBackfill
    ) {}

    public record FollowUpParticipant(Long id,String salutation) {}

    public record FollowUpResponse(
            Long id,
            Long opportunityId,
            LocalDateTime occurredAt,
            LocalDateTime recordedAt,
            Long operatorUserId,
            String operatorUserName,
            String channel,
            boolean effectiveComm,
            String quoteOrSummary,
            String stageBefore,
            String stageAfter,
            Integer intentLevel,
            String nextAction,
            LocalDateTime nextDueAt,
            boolean renewsProtection,
            List<FollowUpParticipant> communicatedMembers,
            String projectCode,String projectName,String unitLabel,
            String interestsAndObjections,String intentBasis,Long nextOwnerUserId,String nextOwnerName,
            boolean deferred,String deferReason,boolean backfill
    ) {}

    public record FollowUpCursor(LocalDateTime occurredAt,String id) {}
    public record FollowUpPage(List<FollowUpResponse> items,FollowUpCursor nextCursor,boolean summaryRestricted) {}

    public record InvitationCreateRequest(
            @NotNull(message = "购房机会不能为空") Long opportunityId,
            @NotBlank(message = "邀约类型不能为空") String visitKind,
            List<Long> participantMemberIds,
            @NotBlank(message = "邀约方式不能为空") String channel,
            String purpose,
            @NotNull(message = "候选时间不能为空") LocalDateTime candidateTime,
            String location,
            Long hostUserId,
            String projectCode,
            String exclusiveVenueCode,
            List<String> unitLabels
    ) {}

    public record InvitationResponseRequest(
            @NotBlank(message = "邀约结果不能为空") String status,
            String decisionReason,
            LocalDateTime nextContactAt,
            Long nextOwnerUserId,
            Integer durationMinutes,
            List<String> unitLabels
    ) {}

    public record InvitationResponse(
            Long id,
            Long opportunityId,
            String visitKind,
            String channel,
            LocalDateTime candidateTime,
            String status,
            String decisionReason,
            Long appointmentChainId,
            Long createdAppointmentId,
            LocalDateTime nextContactAt,
            Long nextOwnerUserId,
            String purpose,
            String location
    ) {}

    public record RescheduleVisitRequest(
            @NotNull(message = "新预约开始时间不能为空") LocalDateTime newStartAt,
            LocalDateTime newEndAt,
            @NotBlank(message = "改约原因不能为空") String reason,
            Long newHostUserId,
            String newExclusiveVenueCode,
            Boolean backfillBeforeDeadline,
            String communicationEvidence
    ) {}

    public record RoomDecision(@NotBlank String unitLabel,@NotBlank String decision,String reason) {}

    public record VisitCompletionRequest(
            @NotBlank(message = "履约结果不能为空") String outcome,
            LocalDateTime actualStartAt,
            LocalDateTime actualEndAt,
            Integer actualAttendeeCount,
            List<String> unitFeedbacks,
            List<String> pendingQuestions,
            String nextPromise,
            String cancelOrNoShowReason, List<RoomDecision> roomDecisions, LocalDateTime followUpAt
    ) {
        public VisitCompletionRequest(String outcome,LocalDateTime start,LocalDateTime end,Integer count,List<String> feedback,List<String> questions,String promise,String reason){
            this(outcome,start,end,count,feedback,questions,promise,reason,null,null);
        }
        public VisitCompletionRequest(String outcome,LocalDateTime start,LocalDateTime end,Integer count,List<String> feedback,
                List<String> questions,String promise,String reason,List<RoomDecision> rooms) {
            this(outcome,start,end,count,feedback,questions,promise,reason,rooms,null);
        }
    }

    public record WalkInVisitRequest(
            @NotNull(message = "购房机会不能为空") Long opportunityId,
            String projectCode,
            List<Long> participantMemberIds,
            List<String> unitLabels,
            List<String> unitFeedbacks,
            String nextPromise
    ) {}

    public record VisitAppointmentResponse(
            Long id,
            Long chainId,
            Long opportunityId,
            String opportunityTitle,
            boolean summaryRestricted,
            Long ownerUserId,
            String ownerUserName,
            Long hostUserId,
            Long delegateUserId,
            LocalDateTime delegateEndAt,
            LocalDateTime recapGraceUntil,
            String projectCode,
            String exclusiveVenueCode,
            LocalDateTime scheduledStartAt,
            LocalDateTime scheduledEndAt,
            String visitMode,
            String status,
            Long rescheduledFromId,
            String rescheduleReason,
            Integer actualAttendeeCount,
            List<String> unitLabels,
            List<String> feedbackItems,
            String nextPromise,
            Integer version
    ) {}

    // --- B04 工作计划 ---
    public record WorkPlanCreateRequest(
            Long opportunityId,
            String taskType,
            @NotBlank(message = "计划标题不能为空") String title,
            @NotNull(message = "计划日期不能为空") java.time.LocalDate planDate,
            LocalDateTime scheduledStartAt,
            LocalDateTime scheduledEndAt,
            Boolean allDay,
            String priority,
            LocalDateTime remindAt
    ) {}

    public record WorkPlanCarryOverRequest(
            @NotNull(message = "目标日期不能为空") java.time.LocalDate targetDate,
            @NotBlank(message = "转期原因不能为空") String reason
    ) {}

    public record WorkPlanCompleteRequest(
            String resultNote
    ) {}

    public record WorkPlanResponse(
            Long id,
            Long ownerUserId,
            Long opportunityId,
            Long relatedAppointmentId,
            String taskType,
            String title,
            java.time.LocalDate planDate,
            LocalDateTime scheduledStartAt,
            LocalDateTime scheduledEndAt,
            boolean allDay,
            String priority,
            boolean reminderActive,
            String status,
            Long delegatedToUserId,
            String resultNote,
            Long carryOverFromId,
            Integer version
    ) {}

    // --- B05 请假、代班与团队日历 ---
    public record LeaveDelegationRequest(
            @NotNull(message = "开始时间不能为空") LocalDateTime startAt,
            @NotNull(message = "结束时间不能为空") LocalDateTime endAt,
            @NotBlank(message = "请假原因不能为空") String reason,
            Long delegateUserId,
            Integer recapGraceHours
    ) {}

    public record LeaveDelegationResponse(
            Long id,
            Long applicantUserId,
            LocalDateTime startAt,
            LocalDateTime endAt,
            String reason,
            Long delegateUserId,
            Integer recapGraceHours,
            List<Long> affectedAppointmentIds,
            List<Long> affectedPlanIds,
            String status
    ) {}

    // --- B06 AI 口述复盘 ---
    public record AiRecapGenerateRequest(
            @NotNull(message = "购房机会不能为空") Long opportunityId,
            Long visitAppointmentId,
            String inputMode,
            Boolean recordingConsentConfirmed,
            @NotBlank(message = "口述或转写文本不能为空") String transcript,
            LocalDateTime occurredAt,
            String requestId
    ) {
        public AiRecapGenerateRequest(Long opportunityId, Long visitAppointmentId, String inputMode,
                Boolean confirmed, String transcript, LocalDateTime occurredAt) {
            this(opportunityId,visitAppointmentId,inputMode,confirmed,transcript,occurredAt,null);
        }
    }

    public record AiRecapConfirmRequest(
            String editedQuoteOrSummary,
            List<String> editedPreferences,
            String editedNextAction,
            LocalDateTime confirmedNextDueAt,
            Boolean confirmedAsDeferred,
            String deferReason
    ) {}

    public record AiRecapDraftResponse(
            Long id,
            Long opportunityId,
            Long visitAppointmentId,
            String inputMode,
            String rawTranscript,
            String extractedJson,
            String editedJson,
            String modelId,
            String promptVersion,
            String runNo,
            String status,
            Long confirmedFollowUpId
    ) {}
}
