package com.saasbasics.platform.modules.real_estate.service;

import static com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.check;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.mapper.RePublicStudioMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReStudioSelectionMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReStudioSelectionMapper.Consent;
import com.saasbasics.platform.modules.real_estate.mapper.ReStudioSelectionMapper.Session;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSelection.Plan;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** One new inquiry, one named publisher and one private, revocable draft. No CRM plan or AI event is created. */
@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class RealEstateStudioSelection {
    private static final String VERSION = "studio-selection-v1";
    private static final String NO_RECEIPT = "请在提交申请的原浏览器内操作";
    private static final String UNAVAILABLE = "本次选盘授权或客户归属已变更，请返回咨询接待核对";

    public record Decision(String requestKey, String action, String version, String advisor, String mobile) {}
    public record Draft(@Valid @NotNull Plan plan,
                        @NotNull @Size(min=1, max=3) Map<@Positive Long, @NotNull @Positive BigDecimal> prices) {}
    public record Options(List<RealEstateSelection.Project> projects, boolean more, BigDecimal ceiling,
                          Draft saved, String expiresAt) {}

    private final ReStudioSelectionMapper grants;
    private final RePublicStudioMapper pages;
    private final RealEstatePlanAccess rights;
    private final RealEstateSalesAccess customers;
    private final RealEstateSelection selection;
    private final RealEstateSecurityService security;
    private final ObjectMapper json;

    public RealEstateStudioSelection(ReStudioSelectionMapper grants, RePublicStudioMapper pages,
            RealEstatePlanAccess rights, RealEstateSalesAccess customers, RealEstateSelection selection,
            RealEstateSecurityService security, ObjectMapper json) {
        this.grants = grants;
        this.pages = pages;
        this.rights = rights;
        this.customers = customers;
        this.selection = selection;
        this.security = security;
        this.json = json;
    }

    public Consent decide(String token, String device, Decision input) {
        check(AuthContext.get() == null && token != null && token.matches("[0-9a-f]{32}")
                && input != null && input.requestKey() != null && input.requestKey().matches("[0-9a-f]{32}"), NO_RECEIPT);
        check(input.action() != null && Set.of("STATUS", "GRANT", "REVOKE").contains(input.action()), "请选择授权操作");
        String digest = RealEstateShareFeedback.deviceKey(token + ":" + input.requestKey(), device);
        check(digest != null, NO_RECEIPT);
        RePublicStudioMapper.Scope source;
        // A customer must still be able to withdraw after a store, user or subscription has been disabled.
        try (var ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-studio-consent")) {
            source = pages.resolveCancellation(token);
            check(source != null, NO_RECEIPT);
        }
        long tenant = source.tenant();
        try (var ignored = TenantAccessContextHolder.openTenant(tenant, "public_re_consent", 0L)) {
            var q = grants.lockReceipt(tenant, source.work(), input.requestKey());
            check(q != null && (q.digest() == null || digest.equals(q.digest())), NO_RECEIPT);
            if (!Set.of("帮我选房", "另找房源").contains(q.purpose())) return new Consent("INELIGIBLE", null);
            var prior = grants.consent(tenant, q.id());
            if ("REVOKE".equals(input.action())) {
                check(prior != null && q.digest() != null, NO_RECEIPT);
                grants.revoke(tenant, q.id());
                return grants.consent(tenant, q.id());
            }
            if (prior != null) {
                // Delayed or repeated grants never extend a deadline or reactivate a withdrawn plan.
                if ("GRANT".equals(input.action())) check("ACTIVE".equals(prior.state()), UNAVAILABLE);
                return prior;
            }
            if (!q.recent()) return new Consent("EXPIRED", null);
            if ("STATUS".equals(input.action())) return new Consent(q.digest() == null ? "VERIFY" : "AVAILABLE", null);
            check(VERSION.equals(input.version()), "请重新阅读本次选盘授权");
            long user = source.advisor();
            var profile = pages.lockActiveProfile(tenant, user);
            check(profile != null && profile.name().equals(input.advisor()) && rights.active(tenant, user, true)
                    && pages.lockPublication(tenant, user, source.work()) != null, "顾问信息已变更或暂不可用，请刷新核对");
            if (q.digest() == null) {
                // Never bind an older receipt on a mere page view or on a replay of /inquire.
                check(input.mobile() != null && input.mobile().matches("1[3-9][0-9]{9}")
                        && security.phoneLookupIndexes(tenant, input.mobile()).contains(q.mobileHash())
                        && grants.bindReceipt(tenant, q.id(), digest) == 1, "请核对原申请手机号");
            }
            check(grants.grant(tenant, q.id(), source.work(), user, RealEstateAcquisition.token(), VERSION) == 1,
                    UNAVAILABLE);
            return grants.consent(tenant, q.id());
        }
    }

    private Session session(String ref) {
        var actor = rights.publisher(true);
        long tenant = actor.tenantId(), user = actor.userId();
        check(ref != null && ref.matches("[0-9a-f]{32}") && pages.lockActiveProfile(tenant, user) != null, UNAVAILABLE);
        var session = grants.lockSession(tenant, user, ref);
        check(session != null, UNAVAILABLE);
        var row = customers.lock(actor, session.opportunity(), true);
        check(!row.ordered && "SUMMARY_ONLY".equals(row.getVisibilityScope()), UNAVAILABLE);
        return session;
    }

    public int revision(String ref) {
        return session(ref).revision();
    }

    public Options open(String ref, long after) {
        var current = session(ref);
        // Deliberately request only inventory. No household, profile, preferences, history or raw inquiry.
        var inventory = selection.catalog(null, after);
        try {
            var saved = current.payload() == null ? null : json.readValue(current.payload(), Draft.class);
            return new Options(inventory.projects(), inventory.more(), current.ceiling(), saved, current.expiresAt());
        } catch (JsonProcessingException invalid) {
            throw new BizException("SELECTION_INVALID", "请核实选盘记录");
        }
    }

    public Draft save(String ref, Draft draft) {
        var current = session(ref);
        var actor = AuthContext.get();
        var plan = draft.plan();
        check(plan.notes().isEmpty() && plan.needs().minutes() == 0 && "".equals(plan.needs().delivery()),
                "本次授权仅可保存选房条件和房号");
        check(current.revision() == plan.revision(), "方案已更新，请刷新后核对");
        selection.verifySelected(actor.tenantId(), plan, draft.prices(), current.ceiling());
        var saved = new Draft(new Plan(plan.revision()+1, plan.needs(), plan.shortlist(), Map.of()), draft.prices());
        try {
            check(grants.save(actor.tenantId(), actor.userId(), ref, current.revision(),
                    json.writeValueAsString(saved)) == 1, UNAVAILABLE);
        } catch (JsonProcessingException invalid) {
            throw new BizException("SELECTION_INVALID", "请核实选盘记录");
        }
        return saved;
    }
}
