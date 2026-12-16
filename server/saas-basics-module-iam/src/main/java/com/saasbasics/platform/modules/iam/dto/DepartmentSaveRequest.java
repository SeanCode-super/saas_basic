package com.saasbasics.platform.modules.iam.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record DepartmentSaveRequest(
        @NotNull Long tenantId,
        Long parentId,
        @NotBlank String deptCode,
        @NotBlank String deptName,
        String deptFullName,
        Long leaderUserId,
        @NotBlank String status,
        Integer sortNo,
        String remark,
        String deptType,
        String legalEntityCode
) {
    public DepartmentSaveRequest(
            Long tenantId,
            Long parentId,
            String deptCode,
            String deptName,
            String deptFullName,
            Long leaderUserId,
            String status,
            Integer sortNo,
            String remark
    ) {
        this(tenantId, parentId, deptCode, deptName, deptFullName, leaderUserId, status, sortNo, remark, null, null);
    }
}
