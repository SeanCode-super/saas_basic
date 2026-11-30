package com.saasbasics.platform.modules.real_estate.dto;

public record RePreferenceResponse(
        Long id,
        Long proposerMemberId,
        String proposerLabel,
        boolean isJointRequirement,
        String category,
        String requirementLevel,
        String sourceKind,
        String content,
        boolean confirmedJoint,
        String conflictGroupKey
) {}
