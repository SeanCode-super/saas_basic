package com.saasbasics.platform.modules.tenant.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record TenantSaveRequest(
        @NotBlank String tenantCode,
        @NotBlank String tenantName,
        @NotNull Long packageId,
        @NotBlank String status,
        @NotBlank String isolationMode,
        String expireAt,
        String contactName,
        String contactMobile,
        String contactEmail,
        String remark,
        Boolean enableRealEstate
) {
    public TenantSaveRequest(
            String tenantCode,
            String tenantName,
            Long packageId,
            String status,
            String isolationMode,
            String expireAt,
            String contactName,
            String contactMobile,
            String contactEmail,
            String remark
    ) {
        this(tenantCode, tenantName, packageId, status, isolationMode, expireAt,
                contactName, contactMobile, contactEmail, remark, Boolean.FALSE);
    }
}
