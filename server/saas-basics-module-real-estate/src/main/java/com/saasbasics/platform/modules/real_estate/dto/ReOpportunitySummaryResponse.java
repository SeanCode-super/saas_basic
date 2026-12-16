package com.saasbasics.platform.modules.real_estate.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record ReOpportunitySummaryResponse(
        Long id,
        String opportunityCode,
        String title,
        Long crmBusinessId,
        Long primaryCustomerId,
        Long familyId,
        Long ownerUserId,
        String ownerUserName,
        String sourceType,
        String originalSource,
        String originChannel,
        String visibilityScope,
        boolean summaryRestricted,
        String stage,
        Integer intentLevel,
        String budgetCurrency,
        BigDecimal budgetMin,
        BigDecimal budgetMax,
        String nextAction,
        LocalDateTime nextActionDueAt,
        Integer version,
        LocalDateTime createdAt,
        String primaryCustomerName,
        String primaryCustomerPhoneMasked
) {
    public ReOpportunitySummaryResponse(
            Long id, String opportunityCode, String title, Long crmBusinessId,
            Long primaryCustomerId, Long familyId, Long ownerUserId, String ownerUserName,
            String sourceType, String originalSource, String originChannel, String visibilityScope,
            boolean summaryRestricted, String stage, Integer intentLevel, String budgetCurrency,
            BigDecimal budgetMin, BigDecimal budgetMax, String nextAction, LocalDateTime nextActionDueAt,
            Integer version, LocalDateTime createdAt) {
        this(id, opportunityCode, title, crmBusinessId, primaryCustomerId, familyId, ownerUserId, ownerUserName,
                sourceType, originalSource, originChannel, visibilityScope, summaryRestricted, stage, intentLevel,
                budgetCurrency, budgetMin, budgetMax, nextAction, nextActionDueAt, version, createdAt, null, null);
    }
}
