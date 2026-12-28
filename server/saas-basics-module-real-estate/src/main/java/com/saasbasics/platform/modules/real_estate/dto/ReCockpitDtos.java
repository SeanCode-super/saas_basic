package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 动态组织树指挥台、多级目标拆解与五大经营统计大屏 DTO。
 */
public final class ReCockpitDtos {

    private ReCockpitDtos() {
    }

    public record OrgNodeItem(
            Long id,
            Long parentId,
            String deptName,
            String deptType,
            int memberCount,
            int childCount
    ) {
        public OrgNodeItem(Long id, Long parentId, String deptName, int memberCount, int childCount) {
            this(id, parentId, deptName, "DEPARTMENT", memberCount, childCount);
        }
    }

    public record OrgTreeResponse(
            boolean companyWide,
            Long currentUserDeptId,
            List<Long> rootDeptIds,
            List<OrgNodeItem> nodes
    ) {
    }

    public record HeadlineKpis(
            long activeOpportunities,
            long overdueOpportunities,
            long periodVisits,
            long subscribedOrders,
            long signedOrders,
            BigDecimal signedGmv,
            BigDecimal cashReceived,
            BigDecimal agencyFeeReceived,
            BigDecimal accruedCommission,
            BigDecimal clawbackCommission,
            BigDecimal targetSignedAmount,
            int targetSignedUnits,
            BigDecimal achievementPct
    ) {
    }

    public record FunnelStageItem(
            String stageKey,
            String stageLabel,
            long count,
            BigDecimal conversionPct, long openCount, long lostCount
    ) {}

    public record FunnelOwner(Long ownerId, String ownerName, int count) {}
    public record FunnelCustomer(Long id, String title, String ownerName, String nextStep) {}
    public record FunnelPage(List<FunnelOwner> owners, List<FunnelCustomer> items, int total, int page, int pages) {}

    public record ChildNodeSummary(
            Long deptId,
            String deptName,
            int childCount,
            int memberCount,
            long activeOpportunities,
            long overdueOpportunities,
            long periodVisits,
            long signedOrders,
            BigDecimal signedGmv,
            BigDecimal targetSignedAmount,
            int targetSignedUnits,
            BigDecimal achievementPct
    ) {
    }

    public record MemberPerformanceRow(
            Long userId,
            String userName,
            Long deptId,
            String deptName,
            long activeOpportunities,
            long overdueOpportunities,
            long periodVisits,
            long signedOrders,
            BigDecimal signedGmv,
            BigDecimal conversionPct,
            BigDecimal targetSignedAmount,
            BigDecimal achievementPct,
            String quadrantTag
    ) {
    }

    public record MonthlyTrendPoint(
            String month,
            BigDecimal signedGmv,
            BigDecimal cashReceived,
            long visitCount,
            long signedUnits
    ) {
    }

    public record PendingActionCounts(
            long pendingLeaves,
            long pendingQuotes,
            long pendingCoops,
            long pendingOrphans,
            long openDisputes,
            long overdueOpportunities
    ) {
    }

    public record RecentDealTickerItem(
            Long orderId,
            String orderNo,
            String projectName,
            String unitLabel,
            String deptName,
            BigDecimal amount,
            LocalDateTime signedAt
    ) {
    }

    public record CockpitOverviewResponse(
            String periodMonth,
            Long activeDeptId,
            String activeDeptName,
            boolean companyWide,
            boolean hasChildDepts,
            HeadlineKpis kpis,
            List<FunnelStageItem> funnel,
            List<ChildNodeSummary> childNodes,
            List<MemberPerformanceRow> memberRankings,
            List<MonthlyTrendPoint> trend,
            PendingActionCounts pendingActions,
            List<RecentDealTickerItem> recentDeals
    ) {
    }

    public record OrgTargetItemRequest(
            @NotNull Long deptId,
            Long parentDeptId,
            @NotBlank @Pattern(regexp = "[0-9]{4}-(0[1-9]|1[0-2])") String periodMonth,
            @NotNull @PositiveOrZero BigDecimal signedAmount,
            @NotNull @PositiveOrZero Integer signedUnits,
            @PositiveOrZero Integer visitTarget,
            @PositiveOrZero BigDecimal cashTarget
    ) {
    }

    public record BatchOrgTargetRequest(
            @NotEmpty List<@jakarta.validation.Valid OrgTargetItemRequest> items
    ) {
    }

    public record ProjectSellThroughRow(
            Long projectId,
            String projectName,
            String city,
            String saleStatus,
            long totalUnits,
            long forSaleUnits,
            long heldUnits,
            long signedUnits,
            BigDecimal totalValue,
            BigDecimal soldValue,
            BigDecimal sellThroughPct,
            long staleUnits
    ) {
    }

    public record RejectionReasonStat(
            String reasonCode,
            String reasonLabel,
            long count
    ) {
    }

    public record InventoryDiagnosticsResponse(
            List<ProjectSellThroughRow> projects,
            List<RejectionReasonStat> rejectionReasons
    ) {
    }

    public record AgingBucketItem(
            String bucketLabel,
            long scheduleCount,
            BigDecimal unpaidAmount
    ) {
    }

    public record LegalEntityClosingRow(
            String legalEntity,
            String periodMonth,
            BigDecimal totalReceipt,
            BigDecimal totalCommission,
            String status
    ) {
    }

    public record FinanceRiskResponse(
            BigDecimal selfSaleCash,
            BigDecimal developerEscrowCash,
            BigDecimal agencyFeeCash,
            BigDecimal totalClawback,
            BigDecimal pendingDeficit,
            List<AgingBucketItem> agingBuckets,
            List<LegalEntityClosingRow> legalEntityLedgers
    ) {
    }

    public record PhoneRevealUserStat(
            Long userId,
            String userName,
            long revealCount
    ) {
    }

    public record SecurityGovernanceResponse(
            long totalPhoneReveals30d,
            long recordingConsentTotal,
            long recordingWithdrawnCount,
            long pendingOfflineConflicts,
            long totalAuditEvents30d,
            List<PhoneRevealUserStat> topPhoneRevealers
    ) {
    }

    public record ScopeGovernanceSaveRequest(
            @NotBlank String subjectType,
            @NotNull Long subjectId,
            List<Long> projectIds,
            List<String> legalEntities,
            BigDecimal maxDiscountPct,
            boolean subtreeAdminFlag,
            @Size(max = 300) String remark
    ) {
    }

    public record ScopeGovernanceRow(
            Long id,
            String subjectType,
            Long subjectId,
            String subjectLabel,
            List<Long> projectIds,
            List<String> legalEntities,
            BigDecimal maxDiscountPct,
            boolean subtreeAdminFlag,
            String remark,
            LocalDateTime updatedAt
    ) {
    }

    public record PersonalRankRow(
            int rank,
            Long userId,
            String userName,
            Long deptId,
            String deptName,
            BigDecimal signedGmv,
            long signedUnits,
            BigDecimal cashReceived,
            long visitCount,
            BigDecimal conversionPct,
            BigDecimal targetAmount,
            BigDecimal achievementPct
    ) {
    }

    public record TeamRankRow(
            int rank,
            Long deptId,
            String deptName,
            int memberCount,
            BigDecimal signedGmv,
            long signedUnits,
            BigDecimal perCapitaGmv,
            long visitCount,
            BigDecimal targetAmount,
            BigDecimal achievementPct
    ) {
    }

    public record ProjectRankRow(
            int rank,
            Long projectId,
            String projectName,
            String city,
            long signedUnits,
            BigDecimal signedGmv,
            BigDecimal sellThroughPct
    ) {
    }

    public record SalesRankingsResponse(
            String periodType,
            String periodLabel,
            Long activeDeptId,
            String activeDeptName,
            List<PersonalRankRow> personalRankings,
            List<TeamRankRow> teamRankings,
            List<ProjectRankRow> projectRankings
    ) {
    }
}
