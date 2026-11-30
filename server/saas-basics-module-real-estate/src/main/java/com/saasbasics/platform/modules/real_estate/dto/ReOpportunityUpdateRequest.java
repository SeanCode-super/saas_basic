package com.saasbasics.platform.modules.real_estate.dto;

import java.math.BigDecimal;

public record ReOpportunityUpdateRequest(
        String title,
        String purpose,
        String paymentMethod,
        BigDecimal budgetMin,
        BigDecimal budgetMax,
        Integer intentLevel,
        String stage,
        Boolean oldHomeSaleDependent,
        String oldHomeNotes,
        String nextAction,
        Integer expectedVersion
) {
}
