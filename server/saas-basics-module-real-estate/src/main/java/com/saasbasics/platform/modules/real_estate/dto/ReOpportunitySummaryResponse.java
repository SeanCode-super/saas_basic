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
        LocalDateTime createdAt
) {}
