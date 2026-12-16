package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public final class ReSubtreeGovernanceDtos {

    private ReSubtreeGovernanceDtos() {
    }

    public record PeriodKpis(
            BigDecimal signedGmv,
            long signedOrders,
            long subscribedOrders,
            BigDecimal cashReceived,
            long periodVisits,
            long newOpportunities,
            long followUpCount,
            long effectiveFollowUps,
            long activeOpportunities,
            long overdueOpportunities,
            BigDecimal conversionPct,
            BigDecimal targetAmount,
            BigDecimal achievementPct
    ) {}

    public record PeriodTrendPoint(
            String bucket,
            BigDecimal signedGmv,
            long signedOrders,
            long visitCount,
            long followUpCount
    ) {}

    public record PeriodDealRow(
            Long orderId,
            String orderNo,
            String projectName,
            String unitLabel,
            String ownerName,
            BigDecimal amount,
            LocalDateTime signedAt
    ) {}

    public record PeriodComparison(
            String prevPeriodLabel,
            BigDecimal prevSignedGmv,
            BigDecimal gmvDeltaPct,
            long prevSignedOrders,
            long ordersDelta,
            BigDecimal prevCashReceived,
            BigDecimal cashDeltaPct,
            long prevVisits,
            BigDecimal visitsDeltaPct,
            long prevFollowUps,
            BigDecimal followUpsDeltaPct
    ) {}

    public record PerformanceDossierResponse(
            String targetType,
            Long targetId,
            String targetName,
            String deptName,
            String periodType,
            String periodLabel,
            String startDate,
            String endDate,
            PeriodKpis kpis,
            PeriodComparison comparison,
            List<PeriodTrendPoint> trend,
            List<PeriodDealRow> recentDeals
    ) {}

    public record SubordinateOpportunityRow(
            Long id,
            String opportunityCode,
            String title,
            Long ownerUserId,
            String ownerUserName,
            String deptName,
            String stage,
            Integer intentLevel,
            BigDecimal budgetMin,
            BigDecimal budgetMax,
            LocalDateTime nextActionDueAt,
            boolean overdue,
            String nextAction
    ) {}

    public record SubordinateActivityRow(
            Long id,
            String kind,
            LocalDateTime occurredAt,
            String operatorName,
            String opportunityTitle,
            String channel,
            String summary,
            boolean effective,
            String nextAction
    ) {}

    public record PeerUserOption(
            Long userId,
            String userName,
            Long deptId,
            String deptName
    ) {}

    public record BatchReassignRequest(
            @NotEmpty List<Long> opportunityIds,
            @NotNull Long targetUserId,
            String reason
    ) {}

    public record BatchDropPoolRequest(
            @NotEmpty List<Long> opportunityIds,
            String reason
    ) {}

    public record SavePersonalTargetRequest(
            @NotNull Long ownerUserId,
            @NotBlank String periodMonth,
            @NotNull BigDecimal signedAmount,
            Integer signedUnits,
            Integer visitTarget
    ) {}

    public record TransferDeptRequest(
            @NotNull Long userId,
            @NotNull Long targetDeptId,
            String reason
    ) {}

    public record DelegateScopeRequest(
            @NotBlank String subjectType,
            @NotNull Long subjectId,
            List<Long> projectIds,
            List<String> legalEntities,
            BigDecimal maxDiscountPct,
            boolean subtreeAdminFlag,
            String remark
    ) {}

    public record CreateSubDeptRequest(
            @NotNull Long parentDeptId,
            @NotBlank String deptName
    ) {}

    public record ActionReceiptResponse(
            int affectedCount,
            String message
    ) {}

    public record PendingApprovalItem(
            String itemType,
            Long itemId,
            String title,
            String applicantName,
            String deptName,
            String summary,
            BigDecimal amount,
            String status,
            LocalDateTime createdAt
    ) {}

    public record ApprovalDecisionRequest(
            @NotBlank String itemType,
            @NotNull Long itemId,
            boolean approved,
            String comment
    ) {}

    public record OffboardHandoverRequest(
            @NotNull Long userId,
            @NotNull Long successorUserId,
            boolean disableAccount,
            String reason
    ) {}

    public record OffboardHandoverReceipt(
            int reassignedOpportunities,
            int reassignedVisits,
            int reassignedPlans,
            boolean accountDisabled,
            String message
    ) {}

    public record SubtreeReceiptRow(
            Long id,
            String orderNo,
            String projectName,
            String ownerName,
            String receiptKind,
            BigDecimal amount,
            String voucherNo,
            LocalDateTime receivedAt
    ) {}

    public record OverdueScheduleRow(
            Long id,
            String orderNo,
            String projectName,
            String ownerName,
            String phaseKind,
            BigDecimal dueAmount,
            BigDecimal paidAmount,
            BigDecimal unpaidAmount,
            String dueDate,
            long overdueDays
    ) {}

    public record SubtreeCommissionRow(
            Long id,
            String orderNo,
            String projectName,
            String beneficiaryName,
            String contributionRole,
            String ledgerType,
            BigDecimal commissionAmount,
            String settlementMonth,
            String settlementStatus,
            LocalDateTime createdAt
    ) {}

    public record FinanceLedgerResponse(
            BigDecimal confirmedCash,
            BigDecimal overdueReceivable,
            long overdueScheduleCount,
            BigDecimal accruedCommission,
            BigDecimal paidCommission,
            BigDecimal clawbackCommission,
            List<SubtreeReceiptRow> receipts,
            List<OverdueScheduleRow> overdueSchedules,
            List<SubtreeCommissionRow> commissions
    ) {}

    public record RiskAuditEventRow(
            Long id,
            String actorUserName,
            String actionType,
            String actionLabel,
            String riskLevel,
            String targetType,
            String targetId,
            String detailSummary,
            LocalDateTime createdAt
    ) {}

    public record RiskAuditResponse(
            long totalEvents,
            long phoneRevealCount,
            long poolDropCount,
            long priceChangeCount,
            long highRiskCount,
            List<RiskAuditEventRow> events
    ) {}
}
