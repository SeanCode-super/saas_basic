package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;

public final class RealEstateRoleAccess {
    private RealEstateRoleAccess() {}
    public static boolean managesOpportunities(AuthPrincipal actor) {
        return actor != null && actor.permissions() != null
                && (actor.permissions().contains("*") || has(actor, "manage", "team"));
    }
    public static boolean has(AuthPrincipal actor, String... actions) {
        if (actor == null) return false;
        if (actor.isSuperAdmin()) return true;
        if (actor.permissions() == null) return false;
        for (String action : actions) {
            if (actor.permissions().contains("biz_real_estate:" + action)) return true;
        }
        return false;
    }
    public static void require(AuthPrincipal actor, String... actions) {
        if (!has(actor, actions)) throw new BizException("FORBIDDEN", "当前岗位无权办理此业务");
    }
}
