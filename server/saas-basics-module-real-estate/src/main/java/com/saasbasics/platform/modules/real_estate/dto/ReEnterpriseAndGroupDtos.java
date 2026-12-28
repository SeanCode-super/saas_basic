package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * E01–E08 跨店协作、门店扩展 OA、可撤回选房分享、经理 AI 洞察及 F01–F05 集团政策/多法人/总部汇总 DTO。
 */
public final class ReEnterpriseAndGroupDtos {

    private ReEnterpriseAndGroupDtos() {
    }

    public record CrossStoreCoopRequest(
            @NotNull Long opportunityId,
            Long orderId,
            @NotNull Long partnerDeptId,
            @NotNull Long partnerUserId,
            @NotNull @DecimalMin("0.01") @DecimalMax("100.00") BigDecimal partnerSplitPct,
            LocalDateTime expireAt
    ) {
    }

    public record CrossStoreCoopDecisionRequest(
            @NotBlank String action,
            String reason
    ) {
    }

    public record CrossStoreCoopResponse(
            Long id,
            Long opportunityId,
            Long orderId,
            Long initiatorDeptId,
            Long initiatorUserId,
            Long partnerDeptId,
            Long partnerUserId,
            BigDecimal partnerSplitPct,
            String coopStatus,
            String disputeReason,
            String adjudicationNote,
            LocalDateTime expireAt,
            List<String> allowedActions
    ) {
    }

    public record CrossPeriodCommissionAdjustRequest(
            @NotNull Long originalLedgerId,
            @NotNull BigDecimal deltaAmount,
            @NotBlank String settlementMonth,
            @NotBlank @jakarta.validation.constraints.Size(max=180) String reason
    ) {
    }

    public record StoreOaCreateRequest(
            Long deptId,
            @NotBlank String oaKind,
            @NotBlank String title,
            String payloadJson,
            BigDecimal amount, Long projectId, Long workflowDefinitionId
    ) {
        public StoreOaCreateRequest(Long deptId,String oaKind,String title,String payloadJson,BigDecimal amount) {
            this(deptId,oaKind,title,payloadJson,amount,null,null);
        }
    }

    public record StoreOaResponse(
            Long id,
            Long deptId,
            Long applicantUserId,
            String oaKind,
            String title,
            String payloadJson,
            BigDecimal amount,
            String status,
            Long reviewerUserId, Long projectId, Long workflowInstanceId, Long expenseId
    ) {
    }

    public record ShareGrantCreateRequest(
            @NotNull Long opportunityId,
            @NotNull List<Long> unitIds,
            LocalDateTime expiresAt
    ) {
    }

    public record ShareFeedbackRequest(
            String memberFeedbackJson
    ) {
    }

    public record ShareRevocation(boolean revoked) {}

    public record ShareGrantResponse(
            Long id,
            Long opportunityId,
            String shareToken,
            List<Long> unitIds,
            String memberFeedbackJson,
            boolean revoked,
            LocalDateTime expiresAt,
            String channel,
            Integer selectionRevision,
            boolean canImportFeedback
    ) {
    }

    public record QuoteCompareResponse(
            Long quoteIdA,
            Long quoteIdB,
            BigDecimal payableA,
            BigDecimal payableB,
            BigDecimal payableDiff,
            BigDecimal benefitValueA,BigDecimal benefitValueB,BigDecimal benefitDifference,
            String recommendation
    ) {
    }

    public record AiManagerInsightRequest(
            Long projectId,
            @NotBlank String question
    ) {
    }

    public record AiManagerInsightResponse(
            String answer,
            int includedPublicCount,
            int redactedSummaryOnlyCount,
            List<String> sampledOpportunityCodes
    ) {
    }

    public record GroupPolicyCreateRequest(
            @NotBlank String scopeLevel,
            Long orgNodeId,
            Long parentPolicyId,
            @NotBlank String policyKey,
            @NotBlank String policyJson,
            LocalDate effectiveFrom,LocalDate effectiveUntil,String reason
    ) {
        public GroupPolicyCreateRequest(String level,Long org,Long parent,String key,String value,LocalDate from){this(level,org,parent,key,value,from,null,null);}
    }

    public record GroupPolicyResponse(
            Long id,
            String scopeLevel,
            Long orgNodeId,
            Long parentPolicyId,
            String policyKey,
            String policyJson,
            LocalDate effectiveFrom,
            Integer version,LocalDate effectiveUntil,String status,String reason,Long reviewedBy
    ) {
    }

    public record LegalEntityBatchRequest(
            @NotBlank String batchNo,
            @NotBlank String settlementMonth
    ) {
    }

    public record LegalEntityLedgerResponse(
            Long id,
            String batchNo,
            String legalEntityName,
            String settlementMonth,
            BigDecimal totalCommissionAmount,
            BigDecimal totalReceiptAmount,
            String reconcileStatus,
            Integer retryCount,String appliedPoliciesJson,String totalsByCurrencyJson,String voucherKey
    ) {
    }

    public record StoreShareRow(
            Long deptId,
            BigDecimal allocatedGmv,
            int coopOrderCount
    ) {
    }

    public record GroupConsolidatedReportResponse(
            int deduplicatedOrderCount,
            BigDecimal deduplicatedSignedGmv,
            BigDecimal totalReceipts,
            BigDecimal totalNetCommissions,
            Map<String, BigDecimal> legalEntityBreakdown,
            List<StoreShareRow> storeBreakdown,
            long unassignedOrderCount, BigDecimal unassignedSignedGmv
    ) {
    }
}
