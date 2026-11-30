package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.CurrentDepartmentResolver;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.outbox.PlatformOutboxService;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * B02 派单、指定转交、机会级公海分池、并发认领与历史贡献溯源服务。
 */
@Service
public class RealEstatePoolAndTransferService {

    private final RePoolConfigMapper poolConfigMapper;
    private final ReOpportunityMapper opportunityMapper;
    private final ReOpportunityAssignmentMapper assignmentMapper;
    private final ReContributionEventMapper contributionMapper;
    private final ReVisitAppointmentMapper visitMapper;
    private final ReTenantConfigMapper tenantConfigMapper;
    private final RealEstateSecurityService securityService;
    private final ObjectProvider<CurrentDepartmentResolver> departmentResolverProvider;
    private final ObjectProvider<PlatformOutboxService> outboxProvider;
    private final ObjectMapper objectMapper;

    public RealEstatePoolAndTransferService(
            RePoolConfigMapper poolConfigMapper,
            ReOpportunityMapper opportunityMapper,
            ReOpportunityAssignmentMapper assignmentMapper,
            ReContributionEventMapper contributionMapper,
            ReVisitAppointmentMapper visitMapper,
            ReTenantConfigMapper tenantConfigMapper,
            RealEstateSecurityService securityService,
            ObjectProvider<CurrentDepartmentResolver> departmentResolverProvider,
            ObjectProvider<PlatformOutboxService> outboxProvider,
            ObjectMapper objectMapper) {
        this.poolConfigMapper = poolConfigMapper;
        this.opportunityMapper = opportunityMapper;
        this.assignmentMapper = assignmentMapper;
        this.contributionMapper = contributionMapper;
        this.visitMapper = visitMapper;
        this.tenantConfigMapper = tenantConfigMapper;
        this.securityService = securityService;
        this.departmentResolverProvider = departmentResolverProvider;
        this.outboxProvider = outboxProvider;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public Long createPool(PoolCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        LocalDateTime now = LocalDateTime.now();

        RePoolConfigEntity pool = new RePoolConfigEntity();
        pool.setTenantId(tenantId);
        pool.setPoolCode(req.poolCode().trim());
        pool.setPoolName(req.poolName().trim());
        if (req.scopeType()!=null && !Set.of("STORE","DEPT","GROUP","TENANT","PERSONAL","USER").contains(req.scopeType())) {
            throw new BizException("POOL_SCOPE", "目标公海范围无效");
        }
        pool.setScopeType(req.scopeType() != null && !req.scopeType().isBlank() ? req.scopeType().trim() : "STORE");
        pool.setScopeRefId(req.scopeRefId() == null && "STORE".equals(pool.getScopeType())
                ? resolveDeptId(tenantId, actor.userId()) : req.scopeRefId());
        pool.setProtectDays(req.protectDays() != null ? req.protectDays() : 15);
        pool.setClaimLimitPerUser(req.claimLimitPerUser() != null ? req.claimLimitPerUser() : 30);
        pool.setRequireEffectiveRenewal(Boolean.FALSE.equals(req.requireEffectiveRenewal()) ? 0 : 1);
        pool.setExcludedPrevOwnerDays(req.excludedPrevOwnerDays() != null ? req.excludedPrevOwnerDays() : 7);
        pool.setCreatedAt(now);
        pool.setCreatedBy(actor.userId());
        pool.setUpdatedAt(now);
        pool.setUpdatedBy(actor.userId());
        pool.setDeleted(0);
        poolConfigMapper.insert(pool);
        return pool.getId();
    }

    public List<PoolChoice> poolChoices() {
        return listPools().stream().map(p -> new PoolChoice(p.getId(),p.getPoolCode(),p.getPoolName(),p.getScopeType(),
                p.getScopeRefId(),p.getProtectDays(),p.getClaimLimitPerUser(),p.getExcludedPrevOwnerDays())).toList();
    }

    public List<RePoolConfigEntity> listPools() {
        AuthPrincipal actor = requirePrincipal();
        return poolConfigMapper.selectList(new LambdaQueryWrapper<RePoolConfigEntity>()
                .eq(RePoolConfigEntity::getTenantId, actor.tenantId())
                .eq(RePoolConfigEntity::getDeleted, 0)
                .orderByAsc(RePoolConfigEntity::getId)).stream().filter(pool -> mayUsePool(actor, pool)).toList();
    }

    private boolean mayUsePool(AuthPrincipal actor, RePoolConfigEntity pool) {
        if (pool == null || !actor.tenantId().equals(pool.getTenantId()) || Integer.valueOf(1).equals(pool.getDeleted())) return false;
        if (actor.isSuperAdmin()) return true;
        return switch (pool.getScopeType()) {
            case "TENANT", "GROUP" -> pool.getScopeRefId() == null || actor.tenantId().equals(pool.getScopeRefId());
            case "PERSONAL", "USER" -> actor.userId().equals(pool.getScopeRefId());
            case "STORE", "DEPT" -> {
                Long department = pool.getScopeRefId() != null ? pool.getScopeRefId() : resolveDeptId(actor.tenantId(), pool.getCreatedBy());
                yield department != null && department.equals(resolveDeptId(actor.tenantId(), actor.userId()));
            }
            default -> false;
        };
    }

    public long countPoolOpportunities() {
        var pools = listPools().stream().map(RePoolConfigEntity::getId).toList();
        return pools.isEmpty() ? 0 : opportunityMapper.selectCount(new LambdaQueryWrapper<ReOpportunityEntity>()
                .eq(ReOpportunityEntity::getTenantId, requirePrincipal().tenantId()).eq(ReOpportunityEntity::getDeleted, 0)
                .eq(ReOpportunityEntity::getInPool, 1).in(ReOpportunityEntity::getCurrentPoolId, pools));
    }

    public List<AssignmentResponse> listPendingAssignments() {
        AuthPrincipal actor = requirePrincipal();
        LambdaQueryWrapper<ReOpportunityAssignmentEntity> qw = new LambdaQueryWrapper<ReOpportunityAssignmentEntity>()
                .eq(ReOpportunityAssignmentEntity::getTenantId, actor.tenantId())
                .eq(ReOpportunityAssignmentEntity::getStatus, "PENDING_ACCEPT")
                .eq(ReOpportunityAssignmentEntity::getToUserId,actor.userId());
        return assignmentMapper.selectList(qw.orderByDesc(ReOpportunityAssignmentEntity::getId).last("LIMIT 100"))
                .stream().map(this::toAssignmentResponse).toList();
    }

    @Transactional
    public AssignmentResponse assignOrTransfer(Long opportunityId, AssignOpportunityRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = opportunityMapper.lockForNeeds(tenantId, opportunityId);
        securityService.requireOpportunityDetails(opp, actor);
        if (Integer.valueOf(1).equals(opp.getInPool())) throw new BizException("POOL_CLAIM_REQUIRED", "请先认领公海需求");
        if (opportunityMapper.lockRecipient(tenantId, req.toUserId()) == null) throw new BizException("RECIPIENT_NOT_FOUND", "接手人不可用");
        boolean isManager = securityService.isManagerViewer(actor);
        if (!isManager && !Objects.equals(opp.getOwnerUserId(), actor.userId())) {
            throw new BizException("FORBIDDEN", "无权转交他人负责的购房机会");
        }

        LocalDateTime now = LocalDateTime.now();
        var pending = assignmentMapper.selectOne(new LambdaQueryWrapper<ReOpportunityAssignmentEntity>()
                .eq(ReOpportunityAssignmentEntity::getTenantId, tenantId)
                .eq(ReOpportunityAssignmentEntity::getOpportunityId, opportunityId)
                .eq(ReOpportunityAssignmentEntity::getStatus, "PENDING_ACCEPT")
                .eq(ReOpportunityAssignmentEntity::getFromUserId, opp.getOwnerUserId())
                .gt(ReOpportunityAssignmentEntity::getAcceptDeadline, now).orderByDesc(ReOpportunityAssignmentEntity::getId).last("LIMIT 1"));
        if (pending != null) {
            if (Objects.equals(pending.getToUserId(), req.toUserId())) return toAssignmentResponse(pending);
            throw new BizException("ASSIGNMENT_PENDING", "该需求已有待接指派");
        }
        int protectDays = req.protectDays() != null ? req.protectDays() : defaultProtectDays(tenantId);

        ReOpportunityAssignmentEntity assignment = new ReOpportunityAssignmentEntity();
        assignment.setTenantId(tenantId);
        assignment.setOpportunityId(opportunityId);
        assignment.setActionType(isManager && !Objects.equals(opp.getOwnerUserId(), actor.userId()) ? "ASSIGN" : "TRANSFER");
        assignment.setFromUserId(opp.getOwnerUserId());
        assignment.setToUserId(req.toUserId());
        assignment.setStatus("PENDING_ACCEPT");
        assignment.setAcceptDeadline(req.acceptDeadline() != null ? req.acceptDeadline() : now.plusHours(24));
        assignment.setProtectionUntil(now.plusDays(protectDays));
        assignment.setExcludePrevOwner(0);
        assignment.setReason(req.reason());
        assignment.setVisibleFieldsNotice(req.visibleFieldsNotice() != null
                ? req.visibleFieldsNotice()
                : "接单后需承接当前阶段、下次跟进与预约履约；原顾问保留历史贡献");
        assignment.setCreatedAt(now);
        assignment.setCreatedBy(actor.userId());
        assignment.setUpdatedAt(now);
        assignment.setUpdatedBy(actor.userId());
        assignmentMapper.insert(assignment);

        // 签收前原负责人继续履约；记录转交发起事件
        enqueueOutbox(tenantId, "RE_ASSIGNMENT_CREATED", opportunityId, Map.of(
                "assignmentId", assignment.getId(), "toUserId", req.toUserId()));
        return toAssignmentResponse(assignment);
    }

    @Transactional
    public AssignmentResponse respondAssignment(Long assignmentId, boolean accept, String rejectReason, String toUserName) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityAssignmentEntity assignment = opportunityMapper.lockAssignment(tenantId, assignmentId);
        if (assignment == null || !tenantId.equals(assignment.getTenantId())) {
            throw new BizException("ASSIGNMENT_NOT_FOUND", "转交派单记录不存在");
        }
        if (!Objects.equals(assignment.getToUserId(), actor.userId()) ) {
            throw new BizException("FORBIDDEN", "仅指定接收人可签收或拒收");
        }
        if (!"PENDING_ACCEPT".equalsIgnoreCase(assignment.getStatus())) {
            throw new BizException("ASSIGNMENT_ALREADY_HANDLED", "该派单已被处理: " + assignment.getStatus());
        }

        LocalDateTime now = LocalDateTime.now();
        assignment.setRespondedAt(now);
        assignment.setUpdatedAt(now);
        assignment.setUpdatedBy(actor.userId());

        if (!accept) {
            assignment.setStatus("REJECTED");
            assignment.setReason(rejectReason != null ? rejectReason : assignment.getReason());
            assignmentMapper.updateById(assignment);
            return toAssignmentResponse(assignment);
        }

        ReOpportunityEntity opp = opportunityMapper.lockForNeeds(tenantId, assignment.getOpportunityId());
        if (opp == null || Integer.valueOf(1).equals(opp.getInPool()) || !Objects.equals(assignment.getFromUserId(), opp.getOwnerUserId())
                || (assignment.getAcceptDeadline() != null && now.isAfter(assignment.getAcceptDeadline()))) {
            throw new BizException("ASSIGNMENT_EXPIRED", "经办人已变更或签收已过期，请刷新派单");
        }
        Long prevOwnerId = opp.getOwnerUserId();
        String prevOwnerName = opp.getOwnerUserName();
        Long prevDeptId = opp.getDeptId();

        // 保留原开发人贡献事件
        ensureDeveloperContributionRecorded(tenantId, opp, prevOwnerId, prevOwnerName, prevDeptId, now);

        // 更新机会主责（保留 originalSource 不变，仅更新取得方式 sourceType）
        opp.setOwnerUserId(actor.userId());
        opp.setOwnerUserName(toUserName != null && !toUserName.isBlank() ? toUserName : actor.username());
        opp.setDeptId(resolveDeptId(tenantId, actor.userId()));
        opp.setSourceType("ASSIGN".equals(assignment.getActionType()) ? "COMPANY_ASSIGNED" : "COLLEAGUE_TRANSFER");
        opp.setInPool(0);
        opp.setCurrentPoolId(null);
        opp.setProtectionUntil(assignment.getProtectionUntil());
        opp.setVersion(opp.getVersion() + 1);
        opp.setUpdatedAt(now);
        opp.setUpdatedBy(actor.userId());
        opportunityMapper.updateById(opp);

        syncBusinessOwner(tenantId, opp);
        assignment.setStatus("ACCEPTED");
        assignmentMapper.updateById(assignment);

        recordContribution(tenantId, opp.getId(), actor.userId(), opp.getOwnerUserName(),
                opp.getDeptId(), "TRANSFER_RECEIVER", assignment.getActionType(),
                "ASSIGN-" + assignment.getId(), now);
        return toAssignmentResponse(assignment);
    }

    @Transactional
    public AssignmentResponse dropToPool(Long opportunityId, DropToPoolRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = opportunityMapper.lockForNeeds(tenantId, opportunityId);
        securityService.requireOpportunityDetails(opp, actor);
        if (Integer.valueOf(1).equals(opp.getInPool())) throw new BizException("POOL_ALREADY_OPEN", "该条需求已在公海");
        if (!Objects.equals(opp.getOwnerUserId(), actor.userId()) && !securityService.isManagerViewer(actor)) {
            throw new BizException("FORBIDDEN", "无权将该购房机会投入公海");
        }
        if (List.of("SUBSCRIBED", "SIGNED").contains(opp.getStage())) {
            if (req.handoverOwnerUserId() == null) {
                throw new BizException("SUBSCRIBED_REQUIRES_HANDOVER", "已认购/签约机会须先指定经办人承接");
            }
        }
        Long futureVisits = visitMapper.selectCount(new LambdaQueryWrapper<ReVisitAppointmentEntity>()
                .eq(ReVisitAppointmentEntity::getTenantId, tenantId)
                .eq(ReVisitAppointmentEntity::getOpportunityId, opportunityId)
                .eq(ReVisitAppointmentEntity::getStatus, "SCHEDULED")
                .eq(ReVisitAppointmentEntity::getDeleted, 0)
                .gt(ReVisitAppointmentEntity::getScheduledEndAt, LocalDateTime.now()));
        if (futureVisits != null && futureVisits > 0 && req.handoverOwnerUserId() == null) {
            throw new BizException("FUTURE_VISIT_REQUIRES_HANDOVER", "存在未履约带看预约，投海前须指定接办人或先改约");
        }

        Long targetPool = req.poolId();
        if (targetPool == null) {
            var choices = listPools();
            if (choices.size() != 1) throw new BizException("POOL_REQUIRED", "请选择目标公海");
            targetPool = choices.getFirst().getId();
        }
        RePoolConfigEntity pool = poolConfigMapper.selectById(targetPool);
        if (!mayUsePool(actor, pool)) {
            throw new BizException("POOL_NOT_FOUND", "指定公海池不存在");
        }

        LocalDateTime now = LocalDateTime.now();
        ensureDeveloperContributionRecorded(tenantId, opp, opp.getOwnerUserId(), opp.getOwnerUserName(), opp.getDeptId(), now);

        if (req.handoverOwnerUserId() != null) {
            if (opportunityMapper.lockRecipient(tenantId, req.handoverOwnerUserId()) == null
                    || !Objects.equals(opp.getDeptId(), resolveDeptId(tenantId, req.handoverOwnerUserId()))) {
                throw new BizException("INVALID_VISIT_DELEGATE", "请选择本门店有效接办人");
            }
            opportunityMapper.delegateVisits(tenantId, opportunityId, req.handoverOwnerUserId());
        }
        Long prevOwner = opp.getOwnerUserId();
        opp.setExcludedReclaimUserId(null);
        opp.setExcludedReclaimUntil(null);
        opp.setInPool(1);
        opp.setCurrentPoolId(pool.getId());
        if (Boolean.TRUE.equals(req.excludePrevOwner())) {
            int days = pool.getExcludedPrevOwnerDays() != null ? pool.getExcludedPrevOwnerDays() : 7;
            opp.setExcludedReclaimUserId(prevOwner);
            opp.setExcludedReclaimUntil(now.plusDays(days));
        }
        opp.setVersion(opp.getVersion() + 1);
        opp.setUpdatedAt(now);
        opp.setUpdatedBy(actor.userId());
        opportunityMapper.updatePoolState(opp);

        ReOpportunityAssignmentEntity rec = new ReOpportunityAssignmentEntity();
        rec.setTenantId(tenantId);
        rec.setOpportunityId(opportunityId);
        rec.setActionType("DROP_TO_POOL");
        rec.setPoolId(pool.getId());
        rec.setFromUserId(prevOwner);
        rec.setToUserId(req.handoverOwnerUserId());
        rec.setStatus("POOL_OPEN");
        rec.setExcludePrevOwner(Boolean.TRUE.equals(req.excludePrevOwner()) ? 1 : 0);
        rec.setReason(req.reason());
        rec.setUnresolvedCommitmentsJson(toJson(req.unresolvedCommitments()));
        rec.setCreatedAt(now);
        rec.setCreatedBy(actor.userId());
        rec.setUpdatedAt(now);
        rec.setUpdatedBy(actor.userId());
        assignmentMapper.insert(rec);

        securityService.recordAudit(tenantId, actor, "OPPORTUNITY_DROP_TO_POOL",
                "RE_OPPORTUNITY", String.valueOf(opportunityId), "{\"poolId\":" + pool.getId() + "}");
        return toAssignmentResponse(rec);
    }

    public List<PoolOpportunityCardResponse> listPoolOpportunities(Long poolId, int page, int size) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        int safeSize = Math.min(Math.max(size, 1), 100);
        long offset = (long) (Math.max(page, 1) - 1) * safeSize;
        var pools = listPools().stream().map(RePoolConfigEntity::getId).filter(id -> poolId == null || id.equals(poolId)).toList();
        return pools.isEmpty() ? List.of() : opportunityMapper.poolCards(tenantId, pools, offset, safeSize);
    }

    private void syncBusinessOwner(Long tenantId, ReOpportunityEntity opp) {
        if (opportunityMapper.syncBusinessOwner(tenantId, opp.getId()) != 1) {
            throw new BizException("CRM_LINK_REVIEW", "关联商机缺失或客户不一致，请门店核对");
        }
    }

    @Transactional
    public AssignmentResponse claimFromPool(Long opportunityId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        opportunityMapper.lockRecipient(tenantId, actor.userId());
        ReOpportunityEntity opp = opportunityMapper.lockForNeeds(tenantId, opportunityId);
        if (opp == null || !Integer.valueOf(1).equals(opp.getInPool())) {
            throw new BizException("POOL_CLAIM_CONFLICT", "该购房机会已被其他顾问认领");
        }
        RePoolConfigEntity pool = opp.getCurrentPoolId() != null ? poolConfigMapper.selectById(opp.getCurrentPoolId()) : null;
        if (!mayUsePool(actor, pool)) throw new BizException("POOL_CLAIM_CONFLICT", "需求已不可领取，请刷新公海");
        int protectDays = pool != null && pool.getProtectDays() != null ? pool.getProtectDays() : defaultProtectDays(tenantId);
        int claimLimit = pool != null && pool.getClaimLimitPerUser() != null ? pool.getClaimLimitPerUser() : 30;

        Long activeCount = opportunityMapper.selectCount(new LambdaQueryWrapper<ReOpportunityEntity>()
                .eq(ReOpportunityEntity::getTenantId, tenantId)
                .eq(ReOpportunityEntity::getOwnerUserId, actor.userId())
                .eq(ReOpportunityEntity::getInPool, 0)
                .eq(ReOpportunityEntity::getDeleted, 0)
                .notIn(ReOpportunityEntity::getStage, List.of("LOST", "SIGNED")));
        if (activeCount != null && activeCount >= claimLimit) {
            throw new BizException("CLAIM_LIMIT_REACHED", "本人当前在手有效机会已达公海领取上限(" + claimLimit + ")");
        }

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime protectionUntil = now.plusDays(protectDays);
        Long claimerDeptId = resolveDeptId(tenantId, actor.userId());

        int affected = opportunityMapper.claimFromPoolAtomic(
                tenantId, opportunityId, actor.userId(), actor.username(), claimerDeptId, protectionUntil, now);
        if (affected == 0) {
            throw new BizException("POOL_CLAIM_CONFLICT", "认领失败：机会已被他人抢先认领或当前人员受回领限制");
        }

        syncBusinessOwner(tenantId, opp);
        opportunityMapper.closePoolEntry(tenantId, opportunityId);
        ReOpportunityAssignmentEntity claimRec = new ReOpportunityAssignmentEntity();
        claimRec.setTenantId(tenantId);
        claimRec.setOpportunityId(opportunityId);
        claimRec.setActionType("CLAIM");
        claimRec.setPoolId(opp.getCurrentPoolId());
        claimRec.setFromUserId(opp.getOwnerUserId());
        claimRec.setToUserId(actor.userId());
        claimRec.setStatus("CLAIMED");
        claimRec.setProtectionUntil(protectionUntil);
        claimRec.setRespondedAt(now);
        claimRec.setCreatedAt(now);
        claimRec.setCreatedBy(actor.userId());
        claimRec.setUpdatedAt(now);
        claimRec.setUpdatedBy(actor.userId());
        assignmentMapper.insert(claimRec);

        recordContribution(tenantId, opportunityId, actor.userId(), actor.username(),
                claimerDeptId, "POOL_CLAIMER", "CLAIM", "CLAIM-" + claimRec.getId(), now);
        enqueueOutbox(tenantId, "RE_POOL_CLAIMED", opportunityId, Map.of(
                "opportunityId", opportunityId, "claimerUserId", actor.userId(), "revision",opp.getVersion()+1));
        return toAssignmentResponse(claimRec);
    }

    public List<ContributionEventResponse> listContributions(Long opportunityId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        var opportunity = requireOpportunity(tenantId, opportunityId);
        boolean seesOpportunity = securityService.mayViewOpportunity(opportunity,actor) && !securityService.isSummaryRestrictedFor(opportunity,actor.userId());
        return contributionMapper.selectList(new LambdaQueryWrapper<ReContributionEventEntity>()
                        .eq(!seesOpportunity,ReContributionEventEntity::getContributorUserId,actor.userId())
                        .eq(ReContributionEventEntity::getTenantId, tenantId)
                        .eq(ReContributionEventEntity::getOpportunityId, opportunityId)
                        .orderByAsc(ReContributionEventEntity::getOccurredAt, ReContributionEventEntity::getId))
                .stream()
                .map(c -> new ContributionEventResponse(
                        c.getId(), c.getOpportunityId(), c.getContributorUserId(), c.getContributorUserName(),
                        c.getDeptId(), c.getRoleType(), c.getEventSource(), c.getEvidenceRef(), c.getOccurredAt()
                ))
                .toList();
    }

    private void ensureDeveloperContributionRecorded(Long tenantId, ReOpportunityEntity opp,
                                                     Long userId, String userName, Long deptId, LocalDateTime now) {
        if (userId == null || !Objects.equals(opp.getCreatedBy(), userId)) {
            return;
        }
        Long existing = contributionMapper.selectCount(new LambdaQueryWrapper<ReContributionEventEntity>()
                .eq(ReContributionEventEntity::getTenantId, tenantId)
                .eq(ReContributionEventEntity::getOpportunityId, opp.getId())
                .eq(ReContributionEventEntity::getContributorUserId, userId));
        if (existing == null || existing == 0) {
            recordContribution(tenantId, opp.getId(), userId, userName, deptId,
                    "FIRST_DEVELOPER", opp.getOriginalSource(), opp.getOpportunityCode(),
                    opp.getCreatedAt() != null ? opp.getCreatedAt() : now);
        }
    }

    public void recordContribution(Long tenantId, Long opportunityId, Long userId, String userName,
                                   Long deptId, String roleType, String eventSource, String evidenceRef,
                                   LocalDateTime occurredAt) {
        ReContributionEventEntity ev = new ReContributionEventEntity();
        ev.setTenantId(tenantId);
        ev.setOpportunityId(opportunityId);
        ev.setContributorUserId(userId);
        ev.setContributorUserName(userName);
        ev.setDeptId(deptId);
        ev.setRoleType(roleType);
        ev.setEventSource(eventSource);
        ev.setEvidenceRef(evidenceRef);
        ev.setOccurredAt(occurredAt);
        ev.setCreatedAt(LocalDateTime.now());
        contributionMapper.insert(ev);
    }

    private ReOpportunityEntity requireOpportunity(Long tenantId, Long opportunityId) {
        ReOpportunityEntity opp = opportunityMapper.selectById(opportunityId);
        if (opp == null || Integer.valueOf(1).equals(opp.getDeleted()) || !tenantId.equals(opp.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        return opp;
    }

    private int defaultProtectDays(Long tenantId) {
        ReTenantConfigEntity cfg = tenantConfigMapper.selectOne(new LambdaQueryWrapper<ReTenantConfigEntity>()
                .eq(ReTenantConfigEntity::getTenantId, tenantId)
                .eq(ReTenantConfigEntity::getDeleted, 0)
                .last("LIMIT 1"));
        return cfg != null && cfg.getDefaultPoolProtectDays() != null ? cfg.getDefaultPoolProtectDays() : 15;
    }

    private String formatBudgetBand(String currency, BigDecimal min, BigDecimal max) {
        if (min == null && max == null) {
            return "预算待核";
        }
        String c = currency != null ? currency : "CNY";
        return (min != null ? min.stripTrailingZeros().toPlainString() : "0")
                + "~" + (max != null ? max.stripTrailingZeros().toPlainString() : "-") + " " + c;
    }

    private Long resolveDeptId(Long tenantId, Long userId) {
        CurrentDepartmentResolver resolver = departmentResolverProvider != null
                ? departmentResolverProvider.getIfAvailable() : null;
        return resolver != null ? resolver.resolveDepartmentId(tenantId, userId) : null;
    }

    private void enqueueOutbox(Long tenantId, String eventType, Long aggregateId, Object payload) {
        PlatformOutboxService outbox = outboxProvider != null ? outboxProvider.getIfAvailable() : null;
        if (outbox != null) {
            outbox.enqueue(eventType, "RE_OPPORTUNITY", String.valueOf(aggregateId), tenantId, payload);
        }
    }

    private AssignmentResponse toAssignmentResponse(ReOpportunityAssignmentEntity a) {
        return new AssignmentResponse(
                a.getId(), a.getOpportunityId(), a.getActionType(), a.getPoolId(),
                a.getFromUserId(), a.getToUserId(), a.getStatus(),
                a.getAcceptDeadline(), a.getProtectionUntil(), a.getReason(), a.getVisibleFieldsNotice()
        );
    }

    private String toJson(Object obj) {
        if (obj == null) return null;
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("JSON serialization failed", ex);
        }
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal principal = AuthContext.get();
        if (principal == null || principal.tenantId() == null || principal.userId() == null) {
            throw new BizException("AUTH_UNAUTHORIZED", "缺少有效登录身份");
        }
        return principal;
    }
}
