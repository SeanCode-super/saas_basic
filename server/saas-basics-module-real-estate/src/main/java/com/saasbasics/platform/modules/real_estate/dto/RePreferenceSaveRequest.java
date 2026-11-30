package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;

public record RePreferenceSaveRequest(
        Integer proposerMemberIndex,
        Long proposerMemberId,
        String proposerLabel,
        Boolean isJointRequirement,
        @NotBlank(message = "偏好类别不能为空") String category,
        String requirementLevel,
        String sourceKind,
        @NotBlank(message = "偏好内容不能为空") String content,
        Boolean confirmedJoint,
        String conflictGroupKey
) {}
