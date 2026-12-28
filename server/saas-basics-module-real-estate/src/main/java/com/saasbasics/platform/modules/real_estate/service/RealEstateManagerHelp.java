package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;

/** Tenant entitlement and role checks are separate from per-opportunity data access. */
public record RealEstateManagerHelp(boolean request, boolean resolve) {
    static final RealEstateManagerHelp NONE = new RealEstateManagerHelp(false, false);
    private static final String WORKSPACE = "real_estate.workspace";
    private static final String HELP = "real_estate.manager_help";

    static RealEstateManagerHelp forUser(TenantFeatureProvider provider, AuthPrincipal actor,RealEstateUsage edition) {
        // A provisioned workspace's edition wins over generic feature flags, even for pre-marker accounts.
        if (actor==null || actor.tenantId()==null || (edition!=null && edition.managed(actor.tenantId()))) return NONE;
        return forUser(provider,actor);
    }

    static RealEstateManagerHelp forUser(TenantFeatureProvider provider, AuthPrincipal actor) {
        if (actor == null || actor.tenantId() == null || actor.tenantId() <= 0 || actor.userId() == null
                || !RealEstateRoleAccess.has(actor, "query") || !RealEstateRoleAccess.has(actor, "ai")
                || !enabled(provider.getEffectiveFeatures(actor.tenantId()))) {
            return NONE;
        }
        return new RealEstateManagerHelp(RealEstateRoleAccess.has(actor, "followup"),
                RealEstateRoleAccess.managesOpportunities(actor));
    }

    // hasFeature() matches app wildcards. A workspace edition and its add-on must both be explicit.
    private static boolean enabled(Set<String> flags) {
        if (flags == null || flags.isEmpty()) return false;
        boolean legacyApp = false, company = false, help = false;
        for (String value : flags) {
            if (value == null) return false;
            String flag = value.trim().toLowerCase(Locale.ROOT);
            if (flag.startsWith("saas.")) flag = flag.substring(5);
            if (flag.equals(WORKSPACE) || flag.startsWith(WORKSPACE + ".")) {
                // Any conflicting, unknown, personal, team or group marker overrides all other grants.
                if (!flag.equals(WORKSPACE + ".company")) return false;
                company = true;
            } else if (flag.equals(HELP)) {
                help = true;
            } else if (flag.equals("real_estate") || flag.equals("real_estate.basic")
                    || flag.equals("real_estate.all") || flag.equals("*")) {
                legacyApp = true;
            }
        }
        if (company || help) return company && help;
        return legacyApp;
    }

    RealEstateManagerHelp forOpportunity(AuthPrincipal actor, ReOpportunityEntity opportunity, RealEstateSalesAccess access) {
        return new RealEstateManagerHelp(request && Objects.equals(actor.userId(), opportunity.getOwnerUserId()),
                resolve && access.canViewTeam(actor, opportunity));
    }

    boolean visible() {
        return request || resolve;
    }
}
