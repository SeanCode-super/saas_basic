package com.saasbasics.platform.common.tenant;

public interface TenantAppAccess {
    enum Availability { AVAILABLE, NOT_ENTITLED, SERVER_REVISION_BEHIND }

    boolean isInstalled(long tenantId, String code, int minimumRevision);

    default Availability availability(long tenantId, String code, int minimumRevision) {
        return isInstalled(tenantId, code, minimumRevision) ? Availability.AVAILABLE : Availability.NOT_ENTITLED;
    }
}
