package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * D01–D06 实收结佣、OA 直接成本、售后办证、历史导入、离线冲突箱与预警中心 DTO。
 */
public final class ReFinanceAndServiceDtos {

    private ReFinanceAndServiceDtos() {
    }

    public record CommissionSchemeCreateRequest(
            @NotNull Long projectId,
            @NotBlank String schemeName,
            @NotNull @DecimalMin("0.01") BigDecimal commissionRatePct,
            BigDecimal developerSplitPct,
            BigDecimal visitSplitPct,
            BigDecimal closerSplitPct,
            BigDecimal collectionTriggerPct,
            BigDecimal penaltySplitPct,
            String barterSettleMode,
            String productType
    ) {
        public CommissionSchemeCreateRequest(Long projectId,String schemeName,BigDecimal commissionRatePct,
                BigDecimal developerSplitPct,BigDecimal visitSplitPct,BigDecimal closerSplitPct,BigDecimal collectionTriggerPct,
                BigDecimal penaltySplitPct,String barterSettleMode) {
            this(projectId,schemeName,commissionRatePct,developerSplitPct,visitSplitPct,closerSplitPct,collectionTriggerPct,penaltySplitPct,barterSettleMode,"ANY");
        }
    }

    public record CommissionSchemeResponse(
            Long id,
            Long projectId,
            String schemeName,
            BigDecimal commissionRatePct,
            BigDecimal developerSplitPct,
            BigDecimal visitSplitPct,
            BigDecimal closerSplitPct,
            BigDecimal collectionTriggerPct,
            BigDecimal penaltySplitPct,
            String barterSettleMode,
            boolean active,
            String productType
    ) {
    }

    public record ReceiptRecordRequest(
            @NotNull Long orderId,
            Long scheduleId,
            @NotBlank String receiptKind,
            String settlementChannel,
            @NotNull @DecimalMin("0.01") BigDecimal amount,
            @NotBlank String voucherNo,
            LocalDateTime receivedAt,
            @jakarta.validation.constraints.Size(max=120) String payerName,
            @jakarta.validation.constraints.Size(max=128) String payerAccountRef
    ) {
        public ReceiptRecordRequest(Long order,Long schedule,String kind,String channel,BigDecimal amount,String voucher,LocalDateTime date){
            this(order,schedule,kind,channel,amount,voucher,date,null,null);
        }
    }

    public record ReceiptRecordResponse(
            Long id,
            Long orderId,
            Long projectId,
            Long scheduleId,
            String receiptKind,
            String saleMode,
            String receivingLegalEntity,
            String settlementChannel,
            BigDecimal amount,
            String currency,
            String voucherNo,
            LocalDateTime receivedAt,
            String status
    ) {
    }

    public record CommissionClawbackRequest(
            @NotNull Long orderId,
            @NotBlank String reason,
            String settlementMonth,
            BigDecimal forfeitedPenaltyAmount
    ) {
    }

    public record CommissionLedgerResponse(
            Long id,
            Long orderId,
            Long projectId,
            Long beneficiaryUserId,
            String contributionRole,
            String ledgerType,
            BigDecimal baseAmount,
            BigDecimal splitPct,
            BigDecimal commissionAmount,
            String currency,
            String settlementMonth,
            String settlementStatus,
            String note
    ) {
    }

    public record DirectExpenseRequest(
            Long projectId,
            Long orderId,
            @NotBlank String expenseCategory,
            @NotNull @DecimalMin("0.01") BigDecimal amount,
            @NotBlank String description,
            LocalDate expenseDate
    ) {
    }

    public record DirectExpenseResponse(
            Long id,
            Long projectId,
            Long orderId,
            Long applicantUserId,
            String expenseCategory,
            BigDecimal amount,
            String currency,
            String description,
            LocalDate expenseDate,
            String approvalStatus,
            Long approvedBy
    ) {
    }

    public record AfterSalesTicketCreateRequest(
            @NotNull Long orderId,
            @NotBlank String ticketType,
            @NotBlank String title,
            String commitmentText,
            Long handlerUserId,
            String deedStage,
            String priority,
            LocalDateTime slaDueAt
    ) {
    }

    public record AfterSalesTicketUpdateRequest(
            String deedStage,
            String ticketStatus,
            Long newHandlerUserId,
            String resolutionNote,
            Long referralOpportunityId
    ) {
    }

    public record AfterSalesTicketResponse(
            Long id,
            Long orderId,
            Long opportunityId,
            Long projectId,
            String ticketType,
            String title,
            String commitmentText,
            Long handlerUserId,
            String deedStage,
            String priority,
            LocalDateTime slaDueAt,
            String ticketStatus,
            String resolutionNote,
            Long referralOpportunityId
    ) {
    }

    public record LegacyImportRow(
            String customerSalutation,
            String customerMobile,
            String opportunityTitle,
            String projectCode,
            BigDecimal pendingOrderAmount,
            String sourceRef, Long ownerUserId, String opportunityRef, Long opportunityId,
            LocalDateTime scheduledAt, String unitLabel, String orderNo, String settlementMonth,
            ReProjectAndTradeDtos.UnitUpsertItem unit
    ) {
        public LegacyImportRow(String customerSalutation, String mobile, String title, String project, BigDecimal amount) {
            this(customerSalutation, mobile, title, project, amount, null, null, null, null, null, null, null, null, null);
        }
    }

    public record LegacyImportRequest(
            @NotBlank String importKind,
            boolean previewOnly,
            List<LegacyImportRow> rows
    ) {
    }

    public record LegacyImportResponse(
            Long batchId,
            String importKind,
            int totalCount,
            int successCount,
            String errorSummary,
            String status, int skippedCount, BigDecimal reconciledAmount
    ) {
    }

    public record OfflineSyncRequest(
            @NotBlank String draftType,
            @NotNull Long targetId,
            Integer clientVersion,
            @NotBlank String localPayloadJson,
            String draftKey
    ) {
        public OfflineSyncRequest(String draftType,Long targetId,Integer version,String payload) { this(draftType,targetId,version,payload,null); }
    }

    public record OfflineConflictResponse(
            Long id,
            String draftType,
            Long targetId,
            Integer clientVersion,
            Integer serverVersion,
            String localPayloadJson,
            String conflictReason,
            String serverPayloadJson,
            String resolutionStatus
    ) {
    }

    public record AlertItemResponse(
            String category,
            String severity,
            String title,
            String targetType,
            Long targetId,
            LocalDateTime dueAt
    ) {
    }

    public record FinanceOverviewResponse(
            BigDecimal subscribedGmv,
            BigDecimal signedGmv,
            BigDecimal companyHousingCashReceived,
            BigDecimal agencyServiceFeeReceived,
            BigDecimal accruedCommission,
            BigDecimal clawbackCommission,
            BigDecimal approvedDirectExpense,
            BigDecimal netOperatingContribution
    ) {
    }
}
