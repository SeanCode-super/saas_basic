package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReFamilyMemberSaveRequest;
import com.saasbasics.platform.modules.real_estate.dto.RePreferenceSaveRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.FollowUpCreateRequest;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateReviewedNoteService {
    public record Request(@NotNull Integer expectedVersion, @NotBlank String channel,
            @NotBlank @Size(max=500) String summary, @NotNull @AssertTrue Boolean confirmedEffective,
            @Positive @Digits(integer=12,fraction=2) BigDecimal budgetMax,
            @Size(max=200) String preference, @Size(max=200) String concern, Long deciderId,
            @Size(max=30) String newDecider, @Size(max=150) String nextAction, LocalDateTime nextDueAt,
            @Size(max=256) String priorAction, LocalDateTime priorDueAt) {}

    private final ReOpportunityMapper opportunities;
    private final ReFamilyMemberMapper members;
    private final RealEstateSecurityService security;
    private final RealEstateSalesBriefService briefs;
    private final RealEstateOpportunityService profiles;
    private final RealEstateFollowUpAndVisitService followUps;
    private final RealEstateV13CompletionService matching;
    private final ObjectMapper json;

    public RealEstateReviewedNoteService(ReOpportunityMapper opportunities, ReFamilyMemberMapper members,
            RealEstateSecurityService security, RealEstateSalesBriefService briefs, RealEstateOpportunityService profiles,
            RealEstateFollowUpAndVisitService followUps, RealEstateV13CompletionService matching, ObjectMapper json) {
        this.opportunities=opportunities;
        this.members=members;
        this.security=security;
        this.briefs=briefs;
        this.profiles=profiles;
        this.followUps=followUps;
        this.matching=matching;
        this.json=json;
    }

    private static boolean filled(String s) { return s!=null && !s.isBlank(); }

    static void validate(Request req, ReOpportunityEntity opp, LocalDateTime now) {
        if (!Objects.equals(opp.getVersion(),req.expectedVersion()) || req.expectedVersion()==null)
            throw new BizException("VERSION_CONFLICT","档案已更新，请刷新核对是否已保存");
        if (!Boolean.TRUE.equals(req.confirmedEffective()) || !Set.of("CALL","WECHAT","ONSITE").contains(req.channel()))
            throw new BizException("INVALID_CONTACT","请确认本次有效沟通和联系渠道");
        if (filled(req.nextAction()) != (req.nextDueAt()!=null) || req.nextDueAt()!=null && !req.nextDueAt().isAfter(now))
            throw new BizException("INVALID_PLAN","请同时确认下一步和未来的回访时间");
        if (req.nextDueAt()!=null && (!Objects.equals(req.priorAction(),opp.getNextAction())
                || !Objects.equals(req.priorDueAt(),opp.getNextActionDueAt())))
            throw new BizException("PLAN_CHANGED","原回访安排已变化，请刷新核对");
        if (req.nextDueAt()!=null && req.nextDueAt().equals(opp.getNextActionDueAt()))
            throw new BizException("PLAN_EXISTS","该时间已有安排，请取消新增计划或另选时间");
        if (req.budgetMax()!=null && (!"CNY".equals(opp.getBudgetCurrency()) || req.budgetMax().signum()<=0
                || opp.getBudgetMin()!=null && req.budgetMax().compareTo(opp.getBudgetMin())<0))
            throw new BizException("INVALID_BUDGET","请核实预算币种与原预算下限");
        if (req.deciderId()!=null && filled(req.newDecider()))
            throw new BizException("INVALID_MEMBER","请选择已有成员或新增一人");
    }

    @Transactional
    public boolean save(Long id, Request req) {
        var actor = AuthContext.get();
        RealEstateRoleAccess.require(actor,"query");
        RealEstateRoleAccess.require(actor,"followup");
        if (req.budgetMax()!=null || filled(req.preference()) || filled(req.concern()) || req.deciderId()!=null || filled(req.newDecider()))
            RealEstateRoleAccess.require(actor,"update");
        Long tenant = actor.tenantId();
        var opp = opportunities.lockForNeeds(tenant,id);
        security.requireOpportunityDetails(opp,actor);
        var now = LocalDateTime.now();
        validate(req,opp,now);
        if ("STOP".equals(briefs.read(id).plan().action()))
            throw new BizException("CONTACT_PAUSED","当前客户不可跟进，请刷新核对客户状态");
        if (filled(req.concern())) {
            String combined = filled(opp.getBlockersText()) ? opp.getBlockersText() + "；" + req.concern().strip() : req.concern().strip();
            if (combined.length()>500) throw new BizException("BLOCKERS_LIMIT","原顾虑与新增内容合计超过500字，请精简后重试");
            opp.setBlockersText(combined);
        }
        if (req.budgetMax()!=null) opp.setBudgetMax(req.budgetMax());
        // Consume this review version under the same row lock as the follow-up and work plan.
        opp.setVersion(req.expectedVersion()+1);
        opp.setUpdatedBy(actor.userId());
        opp.setUpdatedAt(now);
        if (opportunities.updateById(opp)!=1) throw new BizException("VERSION_CONFLICT","客户资料已变化，请重新核对");

        if (req.deciderId()!=null || filled(req.newDecider())) {
            var family = members.forDemand(tenant,id);
            if (req.deciderId()!=null) {
                var member = family.stream().filter(m -> req.deciderId().equals(m.getId())).findFirst()
                        .orElseThrow(() -> new BizException("INVALID_MEMBER","请选择本次购房档案中的成员"));
                var roles = withDecider(json,member.getRolesJson());
                if (members.update(null,new LambdaUpdateWrapper<ReFamilyMemberEntity>()
                        .eq(ReFamilyMemberEntity::getTenantId,tenant).eq(ReFamilyMemberEntity::getId,member.getId())
                        .eq(ReFamilyMemberEntity::getDeleted,0).eq(ReFamilyMemberEntity::getFamilyId,opp.getFamilyId())
                        .set(ReFamilyMemberEntity::getRolesJson,roles).set(ReFamilyMemberEntity::getUpdatedAt,now)
                        .set(ReFamilyMemberEntity::getUpdatedBy,actor.userId()))!=1)
                    throw new BizException("MEMBER_CHANGED","家庭成员已变更，请刷新后重试");
            } else {
                String name = req.newDecider().strip();
                if (family.stream().anyMatch(m -> name.equals(m.getSalutation())))
                    throw new BizException("MEMBER_EXISTS","已有同称谓成员，请直接选择");
                profiles.addFamilyMember(id,new ReFamilyMemberSaveRequest(null,name,null,List.of("DECIDER"),false,false,
                        null,null,null,false,null,null,null,null,null));
            }
        }
        if (filled(req.preference())) {
            profiles.addPreference(id,new RePreferenceSaveRequest(null,null,null,false,"OTHER","PREFERRED","CONFIRMED",
                    req.preference().strip(),false,null));
        } else if (req.budgetMax()!=null) {
            matching.autoRecommendTop3(id,"ON_BUDGET_UPDATE");
        }
        followUps.addFollowUp(new FollowUpCreateRequest(id,null,List.of(),req.channel(),null,null,true,
                req.summary().strip(),filled(req.concern()) ? req.concern().strip() : null,null,null,null,
                filled(req.nextAction()) ? req.nextAction().strip() : null,null,req.nextDueAt(),false,null,false));
        security.recordAudit(tenant,actor,"REVIEWED_NOTE","RE_OPPORTUNITY",String.valueOf(id),
                "{\"reviewedVersion\":" + req.expectedVersion() + "}");
        return true;
    }

    static String withDecider(ObjectMapper json,String before) {
        try {
            List<String> roles = filled(before) ? json.readValue(before,new TypeReference<>() {}) : List.of();
            var next = new LinkedHashSet<>(roles);
            next.add("DECIDER");
            return json.writeValueAsString(next);
        } catch (JsonProcessingException malformed) {
            throw new BizException("INVALID_ROLES","成员原角色无法读取，请先核对家庭档案");
        }
    }
}
