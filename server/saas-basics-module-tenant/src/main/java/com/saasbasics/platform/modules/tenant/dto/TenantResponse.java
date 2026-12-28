package com.saasbasics.platform.modules.tenant.dto;

public record TenantResponse(
        Long id,
        String tenantCode,
        String tenantName,
        Long packageId,
        String packageName,
        String status,
        String isolationMode,
        String expireAt,
        Long daysRemaining,
        String contactName,
        String contactMobile,
        String contactEmail,
        String remark,
        String workspaceKind,
        String tenantType
) {
    public TenantResponse(
            Long id,
            String tenantCode,
            String tenantName,
            Long packageId,
            String packageName,
            String status,
            String isolationMode,
            String expireAt,
            Long daysRemaining,
            String contactName,
            String contactMobile,
            String contactEmail,
            String remark,
            String workspaceKind
    ) {
        this(id, tenantCode, tenantName, packageId, packageName, status, isolationMode, expireAt,
                daysRemaining, contactName, contactMobile, contactEmail, remark, workspaceKind, null);
    }
}
