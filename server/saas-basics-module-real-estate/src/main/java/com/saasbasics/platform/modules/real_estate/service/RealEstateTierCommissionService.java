package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.dto.CommissionTierRule;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.PersonalDeficitLedgerResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.TierRollbackRecalcRequest;
import com.saasbasics.platform.modules.real_estate.entity.ReCommissionLedgerEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReOrderEntity;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateTierCommissionService {
    @org.springframework.beans.factory.annotation.Autowired @org.springframework.context.annotation.Lazy private RealEstateOperationsService operations;
    private final ReTierMapper tiers;
    private final ReCommissionLedgerMapper ledgers;
    private final ReOrderMapper orders;
    private final ReProjectMapper projects;
    private final RealEstatePostingPeriods periods;

    public RealEstateTierCommissionService(ReTierMapper tiers,ReCommissionLedgerMapper ledgers,ReOrderMapper orders,
                                           ReProjectMapper projects,RealEstatePostingPeriods periods) {
        this.tiers=tiers;this.ledgers=ledgers;this.orders=orders;this.projects=projects;this.periods=periods;
    }
    @Transactional
    public void publish(CommissionTierRule rule) {
        var actor=AuthContext.get();
        RealEstateRoleAccess.require(actor,"commission_rules");
        if(rule.projectId()==null || rule.effectiveMonth()==null || rule.qualifyingUnits()<2 || rule.bonusPct()==null ||
                rule.bonusPct().signum()<=0 || rule.bonusPct().compareTo(BigDecimal.valueOf(100))>0 ||
                !Set.of("RETROACTIVE_MONTH","NEW_ONLY").contains(Objects.toString(rule.awardMode(),"")))
            throw new BizException("INVALID_TIER","请填写生效月、至少两套的签约门槛、加奖比例及适用范围");
        var project=projects.selectById(rule.projectId());
        if(project==null || !actor.tenantId().equals(project.getTenantId())) throw new BizException("NOT_FOUND","项目不存在");
        var effective=RealEstatePostingPeriods.month(rule.effectiveMonth());
        if(effective.isBefore(YearMonth.now())) throw new BizException("INVALID_TIER","新方案可从本月或将来的月份生效");
        if(tiers.rules(actor.tenantId(),rule.projectId()).stream().anyMatch(r->r.effectiveMonth().equals(rule.effectiveMonth())))
            throw new BizException("DUPLICATE_TIER","该项目本月已有生效规则");
        tiers.add(actor.tenantId(),actor.userId(),rule);
    }
    public List<CommissionTierRule> list(Long project) {
        var actor=AuthContext.get();RealEstateRoleAccess.require(actor,"commission_rules","commission_review","commission_adjust");
        return tiers.rules(actor.tenantId(),project);
    }
    public void synchronize(ReOrderEntity event,String postingMonth) {
        if(event.getSignedAt()==null) return;
        YearMonth month=YearMonth.from(event.getSignedAt());
        var rule=tiers.rule(event.getTenantId(),event.getProjectId(),month.toString());
        if(rule==null) return;
        var users=new TreeSet<>(tiers.beneficiaries(event.getTenantId(),event.getId()));
        if(event.getOwnerUserId()!=null) users.add(event.getOwnerUserId());
        for(Long user:users) reconcile(event,rule,user,month,postingMonth);
    }
    private void reconcile(ReOrderEntity event,CommissionTierRule rule,Long user,YearMonth month,String postingMonth) {
        Long tenant=event.getTenantId(), project=event.getProjectId();
        String baseMonth=month.toString();
        tiers.makeLock(tenant,project,user,baseMonth);tiers.lock(tenant,project,user,baseMonth);
        var start=month.atDay(1);var end=month.plusMonths(1).atDay(1);
        var signed=tiers.signedOrders(tenant,project,user,start,end);
        Set<Long> eligible=Set.of();
        if(signed.size()>=rule.qualifyingUnits()) {
            int first="NEW_ONLY".equals(rule.awardMode())?rule.qualifyingUnits()-1:0;
            eligible=new HashSet<>(signed.subList(first,signed.size()));
        }
        Map<Long,List<ReCommissionLedgerEntity>> awards=new LinkedHashMap<>();
        for(var award:tiers.activeAwards(tenant,rule.id(),user,baseMonth)) {
            if(award.getTierEligibleAmount().signum()>0)
                awards.computeIfAbsent(award.getSourceLedgerId(),ignored->new ArrayList<>()).add(award);
        }
        for(var base:tiers.originals(tenant,project,user,start,end)) {
            if(!eligible.contains(base.getOrderId())) continue;
            var previous=awards.remove(base.getId());
            BigDecimal target=base.getTierEligibleAmount().max(BigDecimal.ZERO).multiply(rule.bonusPct())
                    .divide(BigDecimal.valueOf(100),2,RoundingMode.HALF_UP);
            var covered=previous==null?BigDecimal.ZERO:previous.stream().map(ReCommissionLedgerEntity::getTierEligibleAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
            int change=target.compareTo(covered);
            if(change>0) entry(base,rule,baseMonth,postingMonth,"TIER_BONUS",target.subtract(covered));
            else if(change<0) reduce(event,rule,baseMonth,postingMonth,previous,covered.subtract(target));
        }
        for(var lost:awards.values()) {
            var total=lost.stream().map(ReCommissionLedgerEntity::getTierEligibleAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
            reduce(event,rule,baseMonth,postingMonth,lost,total);
        }
    }
    private void reduce(ReOrderEntity event,CommissionTierRule rule,String baseMonth,String postingMonth,
                        List<ReCommissionLedgerEntity> awards,BigDecimal reduction) {
        // Newer unissued entitlements can absorb a loss before a paid voucher creates a debt.
        awards.sort(Comparator.comparing((ReCommissionLedgerEntity a)->"PAID".equals(a.getSettlementStatus()))
                .thenComparing(ReCommissionLedgerEntity::getId,Comparator.reverseOrder()));
        for(var award:awards) {
            if(reduction.signum()==0) break;
            BigDecimal before=award.getTierEligibleAmount(),cut=before.min(reduction),after=before.subtract(cut);
            var reversal=entry(award,rule,baseMonth,postingMonth,"TIER_REVERSAL",cut.negate());
            var paid=Objects.requireNonNullElse(award.getPaidCommissionAmount(),BigDecimal.ZERO);
            BigDecimal debt=paid.min(before).subtract(after).max(BigDecimal.ZERO);
            if("PAID".equals(award.getSettlementStatus()) && debt.signum()>0)
                tiers.debt(event.getTenantId(),award,reversal.getId(),event.getId(),debt,reversal.getSettlementMonth());
            reduction=reduction.subtract(cut);
        }
    }
    private ReCommissionLedgerEntity entry(ReCommissionLedgerEntity base,CommissionTierRule rule,String baseMonth,
                                             String requested,String kind,BigDecimal amount) {
        var origin=orders.selectById(base.getOrderId());
        String posting=periods.forPosting(base.getTenantId(),origin.getReceivingLegalEntity(),requested);
        var entry=new ReCommissionLedgerEntity();
        entry.setTenantId(base.getTenantId());entry.setProjectId(base.getProjectId());entry.setOrderId(base.getOrderId());
        entry.setBeneficiaryUserId(base.getBeneficiaryUserId());entry.setContributionRole(base.getContributionRole());
        entry.setLedgerType(kind);entry.setBaseAmount(base.getCommissionAmount());entry.setSplitPct(rule.bonusPct());
        entry.setCommissionAmount(amount);entry.setSettlementMonth(posting);entry.setTierRuleId(rule.id());entry.setTierBaseMonth(baseMonth);
        entry.setCommissionSchemeId(base.getCommissionSchemeId());
        entry.setCurrency(base.getCurrency());entry.setSourceLedgerId(base.getId());entry.setSourceReceiptId(base.getSourceReceiptId());
        entry.setSettlementStatus(amount.signum()>0?"ACCRUED":"REVERSED");entry.setCreatedAt(LocalDateTime.now());
        entry.setNote(baseMonth+" 签约达到 "+rule.qualifyingUnits()+" 套的阶梯奖金"+(amount.signum()>0?"":"冲回"));
        ledgers.insert(entry);return entry;
    }
    @Transactional(isolation=Isolation.READ_COMMITTED)
    public PersonalDeficitLedgerResponse rollback(TierRollbackRecalcRequest req) {
        var actor=AuthContext.get();RealEstateRoleAccess.require(actor,"commission_adjust","commission_review");
        orders.lockForSettlement(actor.tenantId(),req.cancelledOrderId());var order=operations.order(actor,req.cancelledOrderId());
        if(order==null || !actor.tenantId().equals(order.getTenantId()) || !Objects.equals(req.projectId(),order.getProjectId()))
            throw new BizException("ORDER_NOT_FOUND","找不到该项目的退房单");
        if(!"CANCELLED".equals(order.getOrderStatus())) throw new BizException("TIER_ORDER_NOT_CANCELLED","退房需先审批完成，再结算阶梯差额");
        String month=RealEstatePostingPeriods.month(req.settlementMonth()).toString();synchronize(order,month);
        var summary=tiers.debtSummary(actor.tenantId(),order.getId(),req.beneficiaryUserId());
        BigDecimal amount=new BigDecimal(summary.get("amount").toString()),remaining=new BigDecimal(summary.get("remaining").toString());
        var id=(Number)summary.get("id");
        return new PersonalDeficitLedgerResponse(id==null?null:id.longValue(),order.getProjectId(),order.getId(),req.beneficiaryUserId(),
                "退房后按签约月的有效阶梯重算",amount,remaining,Objects.toString(summary.get("period"),month),
                amount.signum()==0?"NO_DEFICIT":remaining.signum()==0?"OFFSET":"PENDING_OFFSET");
    }
}
