package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * v1.3 全缺口补齐 DTO：
 * FR-15 现场分段录音与购房情况、FR-16 建档即推荐、FR-05 免登录外客选房、
 * FR-09 无主成交、FR-12 佣金异议与欠款台账、FR-19 通知去重升级。
 */
public final class ReV13Dtos {

    private ReV13Dtos() {
    }

    public record RecordingSegmentItem(
            int startSec,
            int endSec,
            String speakerLabel,
            Long linkedMemberId,
            String unitLabel,
            String content,
            String reviewedUse,
            String confirmedValue
    ) {
        public RecordingSegmentItem(int startSec, int endSec, String speakerLabel, Long linkedMemberId, String unitLabel, String content) {
            this(startSec,endSec,speakerLabel,linkedMemberId,unitLabel,content,null,null);
        }
    }
    public record SituationEvidence(Long recordingId,Long visitId,int startSec,int endSec,String speaker,String unitLabel,
                                   String useAs,String value,String quote,LocalDateTime recordedAt) {}

    public record VisitRecordingCreateRequest(
            @NotNull Long opportunityId,
            @NotNull Long visitAppointmentId,
            String audioFileRef,
            int durationSeconds,
            boolean consentConfirmed,
            List<RecordingSegmentItem> segments,
            List<String> consentParticipants,
            String captureKey
    ) {
        public VisitRecordingCreateRequest(Long opportunityId, Long visitAppointmentId, String audioFileRef, int durationSeconds,
                                           boolean consentConfirmed, List<RecordingSegmentItem> segments) {
            this(opportunityId, visitAppointmentId, audioFileRef, durationSeconds, consentConfirmed, segments, null, null);
        }
    }

    public record CaptureVisit(Long id, String projectCode, LocalDateTime scheduledStartAt, String status, List<String> unitLabels, List<String> participants) {}
    public record RecordingCapability(boolean enabled, String reason, List<CaptureVisit> visits) {}
    public record ReviewedSegment(int sourceIndex, String speakerRole, Long linkedMemberId, String unitLabel,
                                  String useAs, String confirmedValue, Long excludedUnitId) {}
    public record RecordingReviewRequest(List<ReviewedSegment> selections, Integer expectedNeedVersion, String sharedSummary) {
        public RecordingReviewRequest(List<ReviewedSegment> selections, Integer expectedNeedVersion) {
            this(selections, expectedNeedVersion, null);
        }
    }


    public record VisitRecordingResponse(
            Long id,
            Long opportunityId,
            Long visitAppointmentId,
            String audioFileRef,
            int durationSeconds,
            boolean consentConfirmed,
            boolean consentWithdrawn,
            String transcriptionStatus,
            List<RecordingSegmentItem> segments,
            String failureNote,
            Long confirmedFollowUpId
    ) {
    }

    public record SituationConflictItem(
            String topic,
            String priorStatement,
            String latestStatement,
            String dateLabel
    ) {
    }

    public record PurchaseSituationResponse(
            Long opportunityId,
            String opportunityCode,
            String title,
            boolean summaryRestricted,
            List<String> jointGoals,
            List<String> memberRequirements,
            List<SituationConflictItem> statementConflicts,
            List<String> evaluatedUnits,
            List<String> blockers,
            List<String> nextVerificationItems,
            List<SituationEvidence> recordingEvidence
    ) {
    }

    public record AutoRecommendationResponse(
            Long id,
            Long opportunityId,
            int needVersion,
            int inventoryVersion,
            String triggerSource,
            String status,
            String invalidReason,
            List<String> followUpQuestions,
            List<ReProjectAndTradeDtos.AiMatchedUnitItem> topRecommendations
    ) {
    }

    public record PublicShareCreateRequest(
            @NotNull Long opportunityId,
            @NotNull List<Long> unitIds,
            @NotBlank String recipientPhoneLast4,
            LocalDateTime expiresAt, boolean includeTour, String channel, Integer selectionRevision,
            java.util.Map<Long, BigDecimal> prices, String requestId
    ) {
        public PublicShareCreateRequest(Long opportunityId,List<Long> unitIds,String phone,LocalDateTime expiresAt,
                boolean tour,String channel,Integer revision,java.util.Map<Long, BigDecimal> prices) {
            this(opportunityId,unitIds,phone,expiresAt,tour,channel,revision,prices,null);
        }
        public PublicShareCreateRequest withRequestId(String id) {
            return new PublicShareCreateRequest(opportunityId,unitIds,recipientPhoneLast4,expiresAt,includeTour,
                    channel,selectionRevision,prices,id);
        }
        public PublicShareCreateRequest(Long opportunityId,List<Long> unitIds,String phone,LocalDateTime expiresAt,boolean tour) {
            this(opportunityId,unitIds,phone,expiresAt,tour,null,null,null);
        }
        public PublicShareCreateRequest(Long opportunityId,List<Long> unitIds,String phone,LocalDateTime expiresAt) {
            this(opportunityId,unitIds,phone,expiresAt,false);
        }
    }

    public record PublicShareUnitCard(
            Long unitId,
            String projectName,
            String unitLabel,
            String layoutText,
            BigDecimal areaSqm,
            BigDecimal totalPrice,
            List<String> approvedBenefits,
            String floorPlanImageUrl,
            String floorPlanName,
            String currency
    ) {
        public PublicShareUnitCard(
                Long unitId,
                String projectName,
                String unitLabel,
                String layoutText,
                BigDecimal areaSqm,
                BigDecimal totalPrice,
                List<String> approvedBenefits) {
            this(unitId, projectName, unitLabel, layoutText, areaSqm, totalPrice, approvedBenefits, null, null, null);
        }
    }

    public record PublicShareGuestViewResponse(
            String shareToken,
            String watermarkText,
            String disclaimerText,
            String feedbackScope,
            String memberFeedbackJson,
            List<PublicShareUnitCard> units,
            List<ReTourDtos.GuestScene> tours,
            List<com.saasbasics.platform.modules.real_estate.mapper.ReShareGrantMapper.GuestNotice> notices,
            String channel, boolean allowChannelFeedback
    ) {
        public PublicShareGuestViewResponse(String token,String watermark,String disclaimer,String scope,String feedback,List<PublicShareUnitCard> units) {
            this(token,watermark,disclaimer,scope,feedback,units,List.of(),List.of(),null,false);
        }
    }

    public record PublicShareGuestFeedbackRequest(
            @NotBlank String phoneLast4,
            @NotBlank String feedbackScope,
            @NotBlank String memberFeedbackJson,
            Boolean allowChannelFeedback
    ) {
        public PublicShareGuestFeedbackRequest(String suffix,String scope,String feedback) {
            this(suffix,scope,feedback,null);
        }
    }

    public record OrphanDealImportRequest(
            @NotNull Long projectId,
            @NotBlank String externalDealRef,
            String buyerMaskedName,
            @NotBlank String unitLabel,
            @NotNull @DecimalMin("0.01") BigDecimal dealAmount
    ) {
    }

    public record OrphanDealClaimRequest(
            @NotNull Long opportunityId,
            @NotBlank String claimEvidence
    ) {
    }

    public record OrphanDealResponse(
            Long id,
            Long projectId,
            String externalDealRef,
            String buyerMaskedName,
            String unitLabel,
            BigDecimal dealAmount,
            Long claimUserId,
            Long claimOpportunityId,
            String claimEvidence,
            String claimStatus,
            Long approvedBy, boolean canReview
    ) {
    }

    public record CommissionDisputeCreateRequest(
            @NotNull Long ledgerId,
            @NotBlank String reasonCode,
            @NotBlank String detailText
    ) {
    }

    public record CommissionDisputeResolveRequest(
            boolean upheld,
            @NotBlank String financeReply,
            BigDecimal adjustmentDelta,
            String settlementMonth
    ) {
    }

    public record CommissionDisputeResponse(
            Long id,
            Long ledgerId,
            Long orderId,
            Long appellantUserId,
            String reasonCode,
            String detailText,
            String disputeStatus,
            LocalDateTime slaDueAt,
            String financeReply,
            Long adjustmentLedgerId
    ) {
    }

    public record TierRollbackRecalcRequest(
            @NotNull Long projectId,
            @NotNull Long cancelledOrderId,
            @NotNull Long beneficiaryUserId,
            @NotBlank String settlementMonth
    ) {
    }

    public record PersonalDeficitLedgerResponse(
            Long id,
            Long projectId,
            Long orderId,
            Long beneficiaryUserId,
            String triggerReason,
            BigDecimal deficitAmount,
            BigDecimal remainingDeficitAmount,
            String settlementMonth,
            String status
    ) {
    }

    public record NotificationDispatchRequest(
            @NotBlank String eventType,
            @NotNull Long targetUserId,
            Long opportunityId,
            Integer bizVersion,
            @NotBlank String title,
            @NotBlank String body,
            boolean critical,
            Long escalateToUserId,
            Integer escalateAfterHours
    ) {
    }

    public record NotificationRouteResponse(
            Long id,
            String eventType,
            Long targetUserId,
            Long opportunityId,
            Integer bizVersion,
            String title,
            String sanitizedBody,
            boolean criticalFlag,
            boolean readFlag,
            boolean escalated,
            Long escalatedToUserId,
            LocalDateTime escalateDeadlineAt,
            LocalDateTime createdAt,
            NotificationTarget target,
            java.time.Instant sentAt
    ) {
    }
    public record NotificationTarget(String kind,Long recordId,Long projectId,String reference) {}

    public record NotificationPrefRequest(
            List<String> mutedCategories,
            String dndQuietHours
    ) {
    }
}
