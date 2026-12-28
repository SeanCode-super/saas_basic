package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.common.tenant.TenantAppAccess;
import com.saasbasics.platform.modules.real_estate.mapper.RePublicStudioMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReStudioInboxMapper;
import java.util.List;
import java.util.Objects;
import org.springframework.stereotype.Service;

/** Re-read the publisher's current identity and roles, even for a cached session or a public card. */
@Service
final class RealEstatePlanAccess {
    @org.springframework.beans.factory.annotation.Autowired
    private com.saasbasics.platform.common.auth.WorkspacePublisherGuard publishers;

    private static final List<String> ACTIONS = List.of("query", "followup", "ai");
    private final TenantAppAccess apps;
    private final RePublicStudioMapper pages;
    private final ReStudioInboxMapper inbox;

    RealEstatePlanAccess(TenantAppAccess apps, RePublicStudioMapper pages, ReStudioInboxMapper inbox) {
        this.apps = apps;
        this.pages = pages;
        this.inbox = inbox;
    }

    boolean active(long tenant, long user, boolean studio) {
        if (!publishers.activePublisher(tenant,user)) return false;
        if (!apps.isInstalled(tenant, RealEstateApplication.APP_CODE, 1)
                || inbox.lockActiveRecipient(tenant, user) == null) return false;
        var roles = pages.advisorPermissions(tenant, user);
        return roles.contains("*") || roles.contains("*:*:*")
                || ((!studio || roles.contains("biz_real_estate:create"))
                && (roles.contains("biz_real_estate:share") || roles.contains("biz_real_estate:trade"))
                && ACTIONS.stream().allMatch(action -> roles.contains("biz_real_estate:" + action)));
    }

    AuthPrincipal publisher(boolean studio) {
        var actor = AuthContext.get();
        for (String action : ACTIONS) RealEstateRoleAccess.require(actor, action);
        RealEstateRoleAccess.require(actor, "share", "trade");
        if (studio) RealEstateRoleAccess.require(actor, "create");
        if (!Objects.equals(actor.tenantId(), TenantAccessContextHolder.requiredTenantId())
                || actor.userId() == null || !actor.userId().equals(TenantAccessContextHolder.current().actorId())
                || !active(actor.tenantId(), actor.userId(), studio)) {
            throw new BizException("FORBIDDEN", "当前空间或选盘权限已变更，请重新进入");
        }
        return actor;
    }
}
