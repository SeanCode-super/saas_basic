package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.mapper.ReDailyQueueMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReDailyQueueMapper.RadarRow;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import java.util.List;
import java.util.Objects;
import java.util.function.Consumer;
import org.springframework.stereotype.Service;

/** Re-evaluate customer visibility and contact eligibility under the opportunity lock on writes. */
@Service
public class RealEstateSalesAccess {
    private final ReOpportunityMapper opportunities;
    private final ReDailyQueueMapper queue;
    private final RealEstateOperationsService operations;
    private final RealEstateSecurityService security;

    public RealEstateSalesAccess(ReOpportunityMapper opportunities, ReDailyQueueMapper queue,
            RealEstateOperationsService operations, RealEstateSecurityService security) {
        this.opportunities = opportunities;
        this.queue = queue;
        this.operations = operations;
        this.security = security;
    }

    private List<Long> departments(AuthPrincipal actor, boolean team) {
        if (!team) return null;
        var scope = operations.scope(actor);
        if (scope.all()) return null;
        return scope.departments().isEmpty() ? List.of(-1L) : scope.departments();
    }

    boolean canViewTeam(AuthPrincipal actor, com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity opp) {
        if (!RealEstateRoleAccess.managesOpportunities(actor) || "SUMMARY_ONLY".equalsIgnoreCase(opp.getVisibilityScope())
                || !Objects.equals(actor.tenantId(),opp.getTenantId())) return false;
        var allowed = departments(actor,true);
        return allowed == null || opp.getDeptId()!=null && allowed.contains(opp.getDeptId());
    }

    void scan(AuthPrincipal actor, Consumer<RadarRow> consume) {
        RealEstateRoleAccess.require(actor,"query");
        boolean team = RealEstateRoleAccess.managesOpportunities(actor);
        var departments = departments(actor,team);
        long cursor = 0;
        while (true) {
            var rows = queue.radar(actor.tenantId(),actor.userId(),team,departments,cursor,null);
            rows.forEach(consume);
            if (rows.size() < 300) return;
            cursor = rows.getLast().getId();
        }
    }

    static boolean mayAssign(AuthPrincipal actor, Long owner) {
        return Objects.equals(owner,actor.userId()) ? RealEstateRoleAccess.has(actor,"followup")
                : RealEstateRoleAccess.has(actor,"team");
    }

    RadarRow lock(AuthPrincipal actor, Long id, boolean ownerOnly) {
        RealEstateRoleAccess.require(actor,"query");
        var opp = opportunities.lockForNeeds(actor.tenantId(),id);
        security.requireOpportunityDetails(opp,actor);
        boolean team = !Objects.equals(actor.userId(),opp.getOwnerUserId());
        if ((team && ownerOnly) || !mayAssign(actor,opp.getOwnerUserId()))
            throw new BizException("FORBIDDEN","仅客户负责人可登记跟进，团队督办需有辅导权限");
        var rows = queue.radar(actor.tenantId(),actor.userId(),team,departments(actor,team),0,id);
        if (rows.isEmpty() || !rows.getFirst().actionable)
            throw new BizException("CONTACT_PAUSED","当前客户不在可跟进范围，请刷新核对");
        return rows.getFirst();
    }
}
