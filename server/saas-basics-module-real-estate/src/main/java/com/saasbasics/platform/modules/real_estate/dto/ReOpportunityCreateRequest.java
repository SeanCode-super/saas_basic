package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public record ReOpportunityCreateRequest(
        Long existingCustomerId,
        Long existingFamilyId,
        @NotBlank(message = "主客户称呼不能为空") String customerSalutation,
        String customerFullName,
        String customerMobile,
        String preferredChannel,
        String contactWindow,
        String title,
        String sourceType,
        String originalSource,
        String sourceEvidenceNo,
        String visibilityScope,
        String purpose,
        String paymentMethod,
        String budgetCurrency,
        BigDecimal budgetMin,
        BigDecimal budgetMax,
        BigDecimal downPaymentMin,
        BigDecimal downPaymentMax,
        BigDecimal monthlyPayMin,
        BigDecimal monthlyPayMax,
        LocalDate plannedMoveInDate,
        LocalDate plannedDecisionDate,
        Boolean oldHomeSaleDependent,
        String oldHomeNotes,
        List<String> competingProjects,
        String blockersText,
        String nextAction,
        LocalDateTime nextActionDueAt,
        String customFieldsJson,
        String consentVersion,
        String consentMethod,
        @Valid List<ReFamilyMemberSaveRequest> familyMembers,
        @Valid List<ReCandidateProjectSaveRequest> candidateProjects,
        @Valid List<RePreferenceSaveRequest> preferences
) {}
