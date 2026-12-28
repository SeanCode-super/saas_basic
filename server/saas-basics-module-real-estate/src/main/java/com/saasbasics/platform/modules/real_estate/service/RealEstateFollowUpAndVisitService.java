package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.crm.entity.CrmFollowUpRecordEntity;
import com.saasbasics.platform.modules.crm.mapper.CrmFollowUpRecordMapper;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * B03–B05 跟进、邀约、预约链（改约/爽约断链）、日带看、个人计划与请假代班服务。
 */
@Service
public class RealEstateFollowUpAndVisitService {
    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private RealEstateTeamProgress teamProgress;
    @org.springframework.beans.factory.annotation.Autowired private org.springframework.beans.factory.ObjectProvider<RealEstateSalesReviewService> salesReviews;
    @org.springframework.beans.factory.annotation.Autowired private org.springframework.beans.factory.ObjectProvider<RealEstateAiConversionService> aiConversion;

    private static final Set<String> SALES_ADVANCE_STAGES = Set.of("NEW", "CONTACTED", "VISITING", "NEGOTIATING", "DEFERRED", "LOST");
    private static final Set<String> ACTIVE_CHANNELS = Set.of("CALL", "WECHAT", "ONSITE", "ONLINE_TOUR");

    private final ReOpportunityMapper opportunityMapper;
    private final ReFamilyMemberMapper memberMapper;
    private final RePoolConfigMapper poolConfigMapper;
    private final ReTenantConfigMapper tenantConfigMapper;
    private final ReFollowUpMapper followUpMapper;
    private final ReInvitationMapper invitationMapper;
    private final ReAppointmentChainMapper chainMapper;
    private final ReVisitAppointmentMapper visitMapper;
    private final ReWorkPlanMapper workPlanMapper;
    private final ReLeaveDelegationMapper leaveDelegationMapper;
    private final ReIdempotencyRecordMapper idempotencyRecordMapper;
    private final CrmFollowUpRecordMapper crmFollowUpRecordMapper;
    private final RealEstateSecurityService securityService;
    private final RealEstatePoolAndTransferService poolService;
    private final ObjectMapper objectMapper;
    private final RealEstateTradeAndMatchService roomMatching;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ReSmartReminderMapper smartReminderMapper;

    public RealEstateFollowUpAndVisitService(
            ReOpportunityMapper opportunityMapper,
            ReFamilyMemberMapper memberMapper,
            RePoolConfigMapper poolConfigMapper,
            ReTenantConfigMapper tenantConfigMapper,
            ReFollowUpMapper followUpMapper,
            ReInvitationMapper invitationMapper,
            ReAppointmentChainMapper chainMapper,
            ReVisitAppointmentMapper visitMapper,
            ReWorkPlanMapper workPlanMapper,
            ReLeaveDelegationMapper leaveDelegationMapper,
            ReIdempotencyRecordMapper idempotencyRecordMapper,
            CrmFollowUpRecordMapper crmFollowUpRecordMapper,
            RealEstateSecurityService securityService,
            RealEstatePoolAndTransferService poolService,
            ObjectMapper objectMapper, @org.springframework.context.annotation.Lazy RealEstateTradeAndMatchService roomMatching) {
        this.roomMatching = roomMatching;
        this.opportunityMapper = opportunityMapper;
        this.memberMapper = memberMapper;
        this.poolConfigMapper = poolConfigMapper;
        this.tenantConfigMapper = tenantConfigMapper;
        this.followUpMapper = followUpMapper;
        this.invitationMapper = invitationMapper;
        this.chainMapper = chainMapper;
        this.visitMapper = visitMapper;
        this.workPlanMapper = workPlanMapper;
        this.leaveDelegationMapper = leaveDelegationMapper;
        this.idempotencyRecordMapper = idempotencyRecordMapper;
        this.crmFollowUpRecordMapper = crmFollowUpRecordMapper;
        this.securityService = securityService;
        this.poolService = poolService;
        this.objectMapper = objectMapper;
    }

    // ==================== B03 跟进与意向 ====================

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public FollowUpResponse addFollowUp(FollowUpCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,req.nextOwnerUserId(),false);
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = requireEditableOpportunity(actor, req.opportunityId());
        LocalDateTime now = LocalDateTime.now();

        // 勿扰检查：若联系渠道受主联系人勿扰限制，阻止外呼或发送触达任务
        enforceDndOnContact(tenantId, opp.getFamilyId(), req.channel(), now);

        if (!Boolean.TRUE.equals(req.deferred()) && req.nextAction() != null && !req.nextAction().isBlank() && req.nextDueAt() == null) {
            throw new BizException("NEXT_DUE_REQUIRED", "待跟进事项须填写计划时间或标记暂缓");
        }
        if (req.intentLevel() != null && (req.intentLevel() < 0 || req.intentLevel() > 5)) {
            throw new BizException("INVALID_INTENT_LEVEL", "意向分仅支持 0(资料不足) 至 5 级");
        }

        String stageBefore = opp.getStage();
        String stageAfter = stageBefore;
        if (req.stageAfter() != null && !req.stageAfter().isBlank() && !Objects.equals(req.stageAfter(), stageBefore)) {
            if (!SALES_ADVANCE_STAGES.contains(req.stageAfter())) {
                throw new BizException("TRANSACTION_STAGE_PROTECTED", "认购/签约阶段须由交易单事件推动，不可手动修改");
            }
            stageAfter = req.stageAfter();
        }

        boolean effective = !Boolean.FALSE.equals(req.effectiveComm());
        boolean renewsProtection = shouldRenewProtection(tenantId, opp, req.channel(), effective);

        // 同步记录通用 CRM 跟进摘要（受控脱敏）
        CrmFollowUpRecordEntity crmFu = new CrmFollowUpRecordEntity();
        crmFu.setTenantId(tenantId);
        crmFu.setBizType("BUSINESS");
        crmFu.setBizId(opp.getCrmBusinessId());
        crmFu.setFollowType(req.channel());
        crmFu.setContent("[房产跟进] " + req.quoteOrSummary());
        crmFu.setNextContactTime(req.nextDueAt());
        crmFu.setContactUserName(actor.username());
        crmFu.setDeptId(opp.getDeptId());
        crmFu.setCreatedAt(now);
        crmFu.setCreatedBy(actor.userId());
        crmFu.setUpdatedAt(now);
        crmFu.setUpdatedBy(actor.userId());
        crmFu.setDeleted(0);
        crmFollowUpRecordMapper.insert(crmFu);

        ReFollowUpEntity fu = new ReFollowUpEntity();
        fu.setTenantId(tenantId);
        fu.setOpportunityId(opp.getId());
        fu.setCrmFollowUpId(crmFu.getId());
        fu.setOccurredAt(req.occurredAt() != null ? req.occurredAt() : now);
        fu.setRecordedAt(now);
        fu.setOperatorUserId(actor.userId());
        fu.setOperatorUserName(actor.username());
        fu.setCommunicatedMemberIdsJson(toJson(req.communicatedMemberIds()));
        fu.setChannel(req.channel());
        fu.setProjectCode(req.projectCode());
        fu.setUnitLabel(req.unitLabel());
        fu.setEffectiveComm(effective ? 1 : 0);
        fu.setQuoteOrSummary(req.quoteOrSummary());
        fu.setInterestsAndObjections(req.interestsAndObjections());
        fu.setStageBefore(stageBefore);
        fu.setStageAfter(stageAfter);
        fu.setIntentLevel(req.intentLevel() != null ? req.intentLevel() : opp.getIntentLevel());
        fu.setIntentBasis(req.intentBasis());
        fu.setNextAction(req.nextAction());
        fu.setNextOwnerUserId(req.nextOwnerUserId() != null ? req.nextOwnerUserId() : opp.getOwnerUserId());
        fu.setNextDueAt(req.nextDueAt());
        fu.setDeferred(Boolean.TRUE.equals(req.deferred()) ? 1 : 0);
        fu.setDeferReason(req.deferReason());
        fu.setIsBackfill(Boolean.TRUE.equals(req.isBackfill()) ? 1 : 0);
        fu.setRenewsProtection(renewsProtection ? 1 : 0);
        fu.setCreatedAt(now);
        fu.setDeleted(0);
        followUpMapper.insert(fu);

        opp.setStage(stageAfter);
        if (req.intentLevel() != null) {
            opp.setIntentLevel(req.intentLevel());
            opp.setIntentBasis(req.intentBasis());
        }
        if (req.nextAction() != null) {
            opp.setNextAction(req.nextAction());
            opp.setNextActionDueAt(req.nextDueAt());
        }
        if (Boolean.TRUE.equals(req.deferred())) {
            opp.setDeferReason(req.deferReason());
        }
        if (renewsProtection) {
            int protectDays = resolveProtectDays(tenantId, opp.getCurrentPoolId());
            opp.setProtectionUntil(now.plusDays(protectDays));
        }
        opp.setUpdatedAt(now);
        opp.setUpdatedBy(actor.userId());
        opportunityMapper.updateById(opp);

        // 生成下次联系待办（遵循勿扰设置）
        if (req.nextDueAt() != null && !Boolean.TRUE.equals(req.deferred()) && !hasActiveDnd(tenantId, opp.getFamilyId(), now)) {
            createPlanInternal(tenantId, fu.getNextOwnerUserId(), opp.getId(), null,
                    "FOLLOW_UP", nonBlankOr(req.nextAction(), "跟进客户 " + opp.getOpportunityCode()),
                    req.nextDueAt().toLocalDate(), req.nextDueAt(), req.nextDueAt().plusMinutes(30),
                    false, "NORMAL", req.nextDueAt().minusMinutes(15), actor.userId(), now);
        }

        RealEstateAiConversionService conv = aiConversion.getIfAvailable();
        if (conv != null) {
            String fullText = Objects.toString(req.quoteOrSummary(), "") + " " + Objects.toString(req.interestsAndObjections(), "");
            conv.inspectTextForBypassRisk(tenantId, opp.getId(), opp.getTitle(), actor.userId(), actor.username(), "跟进记录", fullText);
        }

        return followUpResponses(List.of(fu),opp).getFirst();
    }

    public List<FollowUpResponse> listFollowUps(Long opportunityId) {
        return followUpPage(opportunityId, null, null, 100).items();
    }

    public FollowUpPage followUpPage(Long opportunityId, LocalDateTime beforeOccurredAt, Long beforeId, int size) {
        AuthPrincipal actor = requirePrincipal();
        var opportunity = requireVisibleOpportunity(actor, opportunityId);
        if (securityService.isSummaryRestrictedFor(opportunity, actor.userId())) {
            return new FollowUpPage(List.of(), null, true);
        }
        if (size < 1 || size > 100 || (beforeOccurredAt == null) != (beforeId == null) || beforeId != null && beforeId <= 0) {
            throw new BizException("INVALID_FOLLOWUP_CURSOR", "请用上一页返回的时间和记录编号继续查看，每页可取 1 至 100 条");
        }
        var rows = followUpMapper.history(actor.tenantId(), opportunityId, beforeOccurredAt, beforeId, size + 1);
        var items = followUpResponses(rows.subList(0, Math.min(size, rows.size())), opportunity);
        if (rows.size() <= size) return new FollowUpPage(items, null, false);
        var last = items.getLast();
        return new FollowUpPage(items, new FollowUpCursor(last.occurredAt(), last.id().toString()), false);
    }

    // ==================== B03/B04 邀约、改约（爽约断链）与日带看 ====================

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public InvitationResponse createInvitation(InvitationCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,req.hostUserId(),false);
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = requireEditableOpportunity(actor, req.opportunityId());
        LocalDateTime now = LocalDateTime.now();
        enforceDndOnContact(tenantId, opp.getFamilyId(), req.channel(), now);

        Long hostId = req.hostUserId() != null ? req.hostUserId() : opp.getOwnerUserId();
        ReInvitationEntity inv = new ReInvitationEntity();
        inv.setTenantId(tenantId);
        inv.setOpportunityId(opp.getId());
        inv.setVisitKind(req.visitKind());
        inv.setParticipantMemberIdsJson(toJson(req.participantMemberIds()));
        roomMatching.verifyVisitRooms(opp,req.projectCode(),req.unitLabels());
        inv.setSelectedUnitLabelsJson(toJson(req.unitLabels()));
        inv.setChannel(req.channel());
        inv.setPurpose(req.purpose());
        inv.setCandidateTime(req.candidateTime());
        inv.setLocation(req.location());
        inv.setHostUserId(hostId);
        inv.setProjectCode(req.projectCode());
        inv.setExclusiveVenueCode(req.exclusiveVenueCode());
        inv.setStatus("PENDING");
        inv.setVersion(1);
        inv.setCreatedAt(now);
        inv.setCreatedBy(actor.userId());
        inv.setUpdatedAt(now);
        inv.setUpdatedBy(actor.userId());
        inv.setDeleted(0);
        invitationMapper.insert(inv);
        return invitationResult(inv, null);
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public InvitationResponse respondInvitation(Long invitationId, InvitationResponseRequest req, String idempotencyKey) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,req.nextOwnerUserId(),false);
        Long tenantId = actor.tenantId();
        ReInvitationEntity inv = invitationMapper.lockForWork(tenantId,invitationId);
        if (inv == null || Integer.valueOf(1).equals(inv.getDeleted()) || !tenantId.equals(inv.getTenantId())) {
            throw new BizException("INVITATION_NOT_FOUND", "邀约记录不存在");
        }
        ReOpportunityEntity opp = requireEditableOpportunity(actor, inv.getOpportunityId());
        String op = "RESPOND_INVITATION_" + invitationId;
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            ReIdempotencyRecordEntity existingIdem = findIdem(tenantId, actor.userId(), op, idempotencyKey);
            if (existingIdem != null) {
                return deserialize(existingIdem.getResponseJson(), InvitationResponse.class);
            }
        }

        LocalDateTime now = LocalDateTime.now();

        if (!"PENDING".equalsIgnoreCase(inv.getStatus()) && !inv.getStatus().equalsIgnoreCase(req.status()))
            throw new BizException("INVITATION_ALREADY_HANDLED","该邀约已登记结果，请通过预约改期或另发邀约");
        if (!"PENDING".equalsIgnoreCase(inv.getStatus()) && !"ACCEPTED".equalsIgnoreCase(req.status()))
            return invitationResult(inv, null);
        if (!"ACCEPTED".equalsIgnoreCase(req.status())) {
            inv.setStatus(req.status().toUpperCase(Locale.ROOT));
            inv.setDecisionReason(req.decisionReason());
            inv.setNextContactAt(req.nextContactAt());
            inv.setNextOwnerUserId(req.nextOwnerUserId() != null ? req.nextOwnerUserId() : opp.getOwnerUserId());
            inv.setUpdatedAt(now);
            inv.setUpdatedBy(actor.userId());
            invitationMapper.updateById(inv);

            if (req.nextContactAt() != null && !hasActiveDnd(tenantId, opp.getFamilyId(), now)) {
                Long nextOwner = req.nextOwnerUserId() != null ? req.nextOwnerUserId() : opp.getOwnerUserId();
                createPlanInternal(tenantId, nextOwner, opp.getId(), null, "CALL_BACK",
                        "婉拒后跟进：" + opp.getOpportunityCode(), req.nextContactAt().toLocalDate(),
                        req.nextContactAt(), req.nextContactAt().plusMinutes(30), false,
                        "NORMAL", req.nextContactAt().minusMinutes(15), actor.userId(), now);
            }
            InvitationResponse resp = invitationResult(inv, null);
            saveIdem(tenantId, actor.userId(), op, idempotencyKey, resp, now);
            return resp;
        }

        // 若已接受过直接幂等返回
        if ("ACCEPTED".equalsIgnoreCase(inv.getStatus()) && inv.getAppointmentChainId() != null) {
            ReAppointmentChainEntity chain = chainMapper.selectById(inv.getAppointmentChainId());
            InvitationResponse resp = invitationResult(inv, chain != null ? chain.getActiveAppointmentId() : null);
            saveIdem(tenantId, actor.userId(), op, idempotencyKey, resp, now);
            return resp;
        }

        var selectedRooms = req.unitLabels() == null ? parseStringList(inv.getSelectedUnitLabelsJson()) : req.unitLabels();
        roomMatching.verifyVisitRooms(opp, inv.getProjectCode(), selectedRooms);
        int duration = req.durationMinutes() != null && req.durationMinutes() > 0 ? req.durationMinutes() : 60;
        LocalDateTime startAt = inv.getCandidateTime();
        LocalDateTime endAt = startAt.plusMinutes(duration);

        checkVenueAndUserConflicts(tenantId, opp.getOwnerUserId(), inv.getHostUserId(),
                inv.getExclusiveVenueCode(), startAt, endAt, null);

        ReAppointmentChainEntity chain = new ReAppointmentChainEntity();
        chain.setTenantId(tenantId);
        chain.setChainCode("CHN-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(now) + "-" + shortUuid());
        chain.setOpportunityId(opp.getId());
        chain.setProjectCode(inv.getProjectCode());
        chain.setStatus("ACTIVE");
        chain.setVersion(1);
        chain.setCreatedAt(now);
        chain.setUpdatedAt(now);
        chainMapper.insert(chain);

        String visitMode = "ONLINE_TOUR".equalsIgnoreCase(inv.getVisitKind()) ? "ONLINE" : "ONSITE";
        ReVisitAppointmentEntity appt = new ReVisitAppointmentEntity();
        appt.setTenantId(tenantId);
        appt.setChainId(chain.getId());
        appt.setOpportunityId(opp.getId());
        appt.setInvitationId(inv.getId());
        appt.setOwnerUserId(opp.getOwnerUserId());
        appt.setOwnerUserName(opp.getOwnerUserName());
        appt.setHostUserId(inv.getHostUserId());
        appt.setProjectCode(inv.getProjectCode());
        appt.setExclusiveVenueCode(inv.getExclusiveVenueCode());
        appt.setScheduledStartAt(startAt);
        appt.setScheduledEndAt(endAt);
        appt.setVisitMode(visitMode);
        appt.setParticipantMemberIdsJson(inv.getParticipantMemberIdsJson());
        appt.setUnitLabelsJson(toJson(selectedRooms));
        appt.setStatus("SCHEDULED");
        appt.setVersion(1);
        appt.setCreatedAt(now);
        appt.setCreatedBy(actor.userId());
        appt.setUpdatedAt(now);
        appt.setUpdatedBy(actor.userId());
        appt.setDeleted(0);
        visitMapper.insert(appt);

        chain.setActiveAppointmentId(appt.getId());
        chainMapper.updateById(chain);

        inv.setStatus("ACCEPTED");
        inv.setDecisionReason(req.decisionReason());
        inv.setAppointmentChainId(chain.getId());
        inv.setUpdatedAt(now);
        inv.setUpdatedBy(actor.userId());
        invitationMapper.updateById(inv);

        // 唯一对应日程写入工作计划
        createPlanInternal(tenantId, opp.getOwnerUserId(), opp.getId(), appt.getId(),
                "VISIT", "带看预约：" + opp.getOpportunityCode(), startAt.toLocalDate(),
                startAt, endAt, false, "HIGH", startAt.minusMinutes(30), actor.userId(), now);

        InvitationResponse resp = invitationResult(inv, appt.getId());
        saveIdem(tenantId, actor.userId(), op, idempotencyKey, resp, now);
        return resp;
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public VisitAppointmentResponse rescheduleVisit(Long appointmentId, RescheduleVisitRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,null,false);
        Long tenantId = actor.tenantId();
        ReVisitAppointmentEntity oldAppt = requireVisit(tenantId, appointmentId);
        ReOpportunityEntity opp = requireEditableOpportunity(actor, oldAppt.getOpportunityId());
        if (!"SCHEDULED".equals(oldAppt.getStatus())) {
            var successor = visitMapper.selectOne(new LambdaQueryWrapper<ReVisitAppointmentEntity>()
                    .eq(ReVisitAppointmentEntity::getTenantId,tenantId).eq(ReVisitAppointmentEntity::getRescheduledFromId,appointmentId)
                    .eq(ReVisitAppointmentEntity::getDeleted,0).orderByDesc(ReVisitAppointmentEntity::getId).last("LIMIT 1"));
            if (successor != null && req.newStartAt().withNano(0).equals(successor.getScheduledStartAt().withNano(0))
                    && Objects.equals(successor.getRescheduleReason(),req.reason())
                    && Objects.equals(successor.getHostUserId(),req.newHostUserId()!=null ? req.newHostUserId() : oldAppt.getHostUserId())
                    && Objects.equals(successor.getExclusiveVenueCode(),req.newExclusiveVenueCode()!=null ? req.newExclusiveVenueCode() : oldAppt.getExclusiveVenueCode())
                    && Objects.equals(successor.getScheduledEndAt().withNano(0),(req.newEndAt()!=null?req.newEndAt():req.newStartAt().plusHours(1)).withNano(0)))
                return toVisitResponse(successor,opp,actor.userId());
            if (successor != null || !"NO_SHOW".equals(oldAppt.getStatus()))
                throw new BizException("VISIT_STATUS_INVALID","该预约已处理，请刷新后查看新的日程");
        }
        roomMatching.verifyVisitRooms(opp,oldAppt.getProjectCode(),parseStringList(oldAppt.getUnitLabelsJson()));
        LocalDateTime now = LocalDateTime.now();
        int lateGrace = resolveLateGraceMinutes(tenantId);
        boolean overdue = "NO_SHOW".equals(oldAppt.getStatus()) || now.isAfter(oldAppt.getScheduledStartAt().plusMinutes(lateGrace));
        boolean managerConfirmedBackfill = Boolean.TRUE.equals(req.backfillBeforeDeadline())
                && securityService.isManagerViewer(actor)
                && req.communicationEvidence() != null && !req.communicationEvidence().isBlank();

        LocalDateTime newEnd = req.newEndAt() != null ? req.newEndAt() : req.newStartAt().plusMinutes(60);
        Long newHost = req.newHostUserId() != null ? req.newHostUserId() : oldAppt.getHostUserId();
        String newVenue = req.newExclusiveVenueCode() != null ? req.newExclusiveVenueCode() : oldAppt.getExclusiveVenueCode();

        checkVenueAndUserConflicts(tenantId, opp.getOwnerUserId(), newHost, newVenue,
                req.newStartAt(), newEnd, oldAppt.getId());

        // 关闭旧预约关联的旧提醒
        deactivatePlanReminderForAppointment(tenantId, oldAppt.getId(), now);

        ReAppointmentChainEntity chain = chainMapper.selectById(oldAppt.getChainId());
        Long targetChainId;
        if (overdue && !managerConfirmedBackfill) {
            // 超过约定时间+宽限未履约（爽约）：原链锁定为 OVERDUE_CLOSED，重约必须生成新链，不可洗白逾期率
            oldAppt.setStatus("NO_SHOW");
            oldAppt.setRescheduleReason("逾期爽约后重约：" + req.reason());
            oldAppt.setUpdatedAt(now);
            oldAppt.setUpdatedBy(actor.userId());
            visitMapper.updateById(oldAppt);

            chain.setStatus("OVERDUE_CLOSED");
            chain.setUpdatedAt(now);
            chainMapper.updateById(chain);

            ReAppointmentChainEntity newChain = new ReAppointmentChainEntity();
            newChain.setTenantId(tenantId);
            newChain.setChainCode("CHN-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(now) + "-" + shortUuid());
            newChain.setOpportunityId(opp.getId());
            newChain.setProjectCode(oldAppt.getProjectCode());
            newChain.setStatus("ACTIVE");
            newChain.setVersion(1);
            newChain.setCreatedAt(now);
            newChain.setUpdatedAt(now);
            chainMapper.insert(newChain);
            targetChainId = newChain.getId();
        } else {
            // 到点前改约（或经理凭沟通记录确认到点前已改约）：延续原链
            oldAppt.setStatus("RESCHEDULED");
            oldAppt.setRescheduleReason(req.reason());
            oldAppt.setUpdatedAt(now);
            oldAppt.setUpdatedBy(actor.userId());
            visitMapper.updateById(oldAppt);

            if (overdue && managerConfirmedBackfill) {
                chain.setStatus("ACTIVE");
                chain.setOverdueCorrectedBy(actor.userId());
                chain.setOverdueCorrectionReason(req.communicationEvidence());
                securityService.recordAudit(tenantId, actor, "RESCHEDULE_OVERDUE_CORRECTION",
                        "RE_APPOINTMENT_CHAIN", String.valueOf(chain.getId()), req.communicationEvidence());
            }
            targetChainId = chain.getId();
        }

        ReVisitAppointmentEntity nextAppt = new ReVisitAppointmentEntity();
        nextAppt.setTenantId(tenantId);
        nextAppt.setChainId(targetChainId);
        nextAppt.setOpportunityId(opp.getId());
        nextAppt.setInvitationId(oldAppt.getInvitationId());
        nextAppt.setOwnerUserId(opp.getOwnerUserId());
        nextAppt.setOwnerUserName(opp.getOwnerUserName());
        nextAppt.setHostUserId(newHost);
        nextAppt.setProjectCode(oldAppt.getProjectCode());
        nextAppt.setExclusiveVenueCode(newVenue);
        nextAppt.setScheduledStartAt(req.newStartAt());
        nextAppt.setScheduledEndAt(newEnd);
        nextAppt.setVisitMode(oldAppt.getVisitMode());
        nextAppt.setParticipantMemberIdsJson(oldAppt.getParticipantMemberIdsJson());
        nextAppt.setUnitLabelsJson(oldAppt.getUnitLabelsJson());
        nextAppt.setStatus("SCHEDULED");
        nextAppt.setRescheduledFromId(oldAppt.getId());
        nextAppt.setRescheduleReason(req.reason());
        nextAppt.setVersion(1);
        nextAppt.setCreatedAt(now);
        nextAppt.setCreatedBy(actor.userId());
        nextAppt.setUpdatedAt(now);
        nextAppt.setUpdatedBy(actor.userId());
        nextAppt.setDeleted(0);
        visitMapper.insert(nextAppt);

        ReAppointmentChainEntity activeChain = chainMapper.selectById(targetChainId);
        activeChain.setActiveAppointmentId(nextAppt.getId());
        activeChain.setUpdatedAt(now);
        chainMapper.updateById(activeChain);

        createPlanInternal(tenantId, opp.getOwnerUserId(), opp.getId(), nextAppt.getId(),
                "VISIT", "改约带看：" + opp.getOpportunityCode(), req.newStartAt().toLocalDate(),
                req.newStartAt(), newEnd, false, "HIGH", req.newStartAt().minusMinutes(30), actor.userId(), now);

        return toVisitResponse(nextAppt, opp, actor.userId());
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public VisitAppointmentResponse completeVisit(Long appointmentId, VisitCompletionRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,null,false);
        Long tenantId = actor.tenantId();
        ReVisitAppointmentEntity appt = requireVisit(tenantId, appointmentId);
        ReOpportunityEntity opp = req.followUpAt() == null ? opportunityMapper.selectById(appt.getOpportunityId())
                : opportunityMapper.lockForNeeds(tenantId, appt.getOpportunityId());
        if (opp == null || !tenantId.equals(opp.getTenantId()) || Integer.valueOf(1).equals(opp.getDeleted()))
            throw new BizException("OPPORTUNITY_NOT_FOUND","带看所属客户不存在");

        LocalDateTime now = LocalDateTime.now();
        boolean isOwnerOrMgr = Objects.equals(opp.getOwnerUserId(),actor.userId()) ||
                (securityService.isManagerViewer(actor) && securityService.mayViewOpportunity(opp,actor));
        boolean isDelegateWithinGrace = Objects.equals(appt.getDelegateUserId(), actor.userId())
                && Objects.equals(appt.getOwnerUserId(),opp.getOwnerUserId()) && appt.getRecapGraceUntil()!=null && !now.isAfter(appt.getRecapGraceUntil());
        if (!isOwnerOrMgr && !isDelegateWithinGrace) {
            throw new BizException("FORBIDDEN_OR_GRACE_EXPIRED", "无权提交该带看复盘，或代班 24 小时复盘宽限期已过");
        }

        String outcome = req.outcome().toUpperCase(Locale.ROOT);
        boolean wasCompleted="COMPLETED".equals(appt.getStatus()) || "LATE_COMPLETED".equals(appt.getStatus());
        if (!Set.of("COMPLETED","LATE_COMPLETED","NO_SHOW","CANCELLED","CLIENT_CANCELLED").contains(outcome) || "RESCHEDULED".equals(appt.getStatus()))
            throw new BizException("INVALID_VISIT_STATUS","当前带看不能登记此结果");
        if (wasCompleted && !Set.of("COMPLETED","LATE_COMPLETED").contains(outcome))
            throw new BizException("INVALID_VISIT_STATUS","已接待的带看只能修正接待内容");
        boolean attended = Set.of("COMPLETED","LATE_COMPLETED").contains(outcome);
        if (!attended && (req.followUpAt()!=null || req.roomDecisions()!=null && !req.roomDecisions().isEmpty()))
            throw new BizException("VISIT_NOT_ATTENDED","未到场不能登记房源选择或带看回访");
        if (req.followUpAt() != null) {
            RealEstateRoleAccess.require(actor, "followup");
            if (!Objects.equals(actor.userId(),opp.getOwnerUserId()) || !Objects.equals(appt.getOwnerUserId(),opp.getOwnerUserId())
                    || Integer.valueOf(1).equals(opp.getInPool()))
                throw new BizException("FORBIDDEN","请由当前客户负责人安排回访，或清空回访时间仅保存复盘");
            if (wasCompleted)
                throw new BizException("VISIT_ALREADY_COMPLETED","已登记过带看，请在日程中核对回访，避免重复创建");
            if (!req.followUpAt().isAfter(now) || req.nextPromise()==null || req.nextPromise().isBlank() || req.nextPromise().length()>200)
                throw new BizException("INVALID_CALLBACK","请填写不超过200字的下一步安排和未来的回访时间");
            if (!opportunityMapper.activeForVisitCallback(tenantId,opp.getId()))
                throw new BizException("VISIT_CALLBACK_PAUSED","当前客户不适合安排回访，请清空时间仅保存复盘");
        }
        appt.setStatus(outcome);
        appt.setVersion(appt.getVersion()==null?1:appt.getVersion()+1);
        if (Set.of("COMPLETED","LATE_COMPLETED").contains(outcome)) {
            appt.setActualStartAt(req.actualStartAt()!=null ? req.actualStartAt() : appt.getScheduledStartAt());
            appt.setActualEndAt(req.actualEndAt()!=null ? req.actualEndAt() : now);
            appt.setActualAttendeeCount(req.actualAttendeeCount()!=null ? req.actualAttendeeCount() : 1);
        } else {
            visitMapper.clearAttendance(tenantId,appt.getId());
            appt.setActualStartAt(null);
            appt.setActualEndAt(null);
            appt.setActualAttendeeCount(0);
        }
        appt.setFeedbackItemsJson(toJson(req.unitFeedbacks()));
        appt.setPendingQuestionsJson(toJson(req.pendingQuestions()));
        appt.setNextPromise(req.nextPromise());
        if (req.cancelOrNoShowReason() != null) {
            appt.setRescheduleReason(req.cancelOrNoShowReason());
        }
        appt.setUpdatedAt(now);
        appt.setUpdatedBy(actor.userId());
        visitMapper.updateById(appt);
        if(req.roomDecisions()!=null && !req.roomDecisions().isEmpty()){
            var review=salesReviews.getObject();
            for(var d:req.roomDecisions())review.unitDecision(appt.getId(),d.unitLabel(),d.decision(),d.reason()==null?"UNKNOWN":d.reason());
        }

        ReAppointmentChainEntity chain = chainMapper.selectById(appt.getChainId());
        if (chain != null) {
            if ("COMPLETED".equals(outcome) || "LATE_COMPLETED".equals(outcome)) {
                chain.setStatus("COMPLETED");
            } else if ("NO_SHOW".equals(outcome)) {
                chain.setStatus("OVERDUE_CLOSED");
            } else if ("CANCELLED".equals(outcome)) {
                chain.setStatus("MUTUAL_CANCELLED");
            } else if ("CLIENT_CANCELLED".equals(outcome)) {
                chain.setStatus("CLIENT_CANCELLED");
            }
            chain.setUpdatedAt(now);
            chainMapper.updateById(chain);
        }

        if (!wasCompleted && attended) {
            workPlanMapper.update(null, new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<ReWorkPlanEntity>()
                    .eq(ReWorkPlanEntity::getTenantId,tenantId).eq(ReWorkPlanEntity::getRelatedAppointmentId,appointmentId)
                    .eq(ReWorkPlanEntity::getDeleted,0).eq(ReWorkPlanEntity::getTaskType,"VISIT")
                    .in(ReWorkPlanEntity::getStatus,"TODO","IN_PROGRESS")
                    .set(ReWorkPlanEntity::getStatus,"DONE").set(ReWorkPlanEntity::getReminderActive,0)
                    .set(ReWorkPlanEntity::getUpdatedBy,actor.userId()).set(ReWorkPlanEntity::getUpdatedAt,now));
        }
        if (req.followUpAt() != null) {
            var due = req.followUpAt();
            var remind = due.minusMinutes(15);
            createPlanInternal(tenantId,opp.getOwnerUserId(),opp.getId(),appt.getId(),"FOLLOW_UP",
                    req.nextPromise().trim(),due.toLocalDate(),due,due.plusMinutes(30),false,"NORMAL",
                    remind.isBefore(now) ? now : remind,actor.userId(),now);
            // Preserve an earlier promise. Both appointments remain in the calendar.
            if (opp.getNextActionDueAt()==null || !opp.getNextActionDueAt().isAfter(now) || due.isBefore(opp.getNextActionDueAt())) {
                opp.setNextAction(req.nextPromise().trim());
                opp.setNextActionDueAt(due);
                opp.setUpdatedAt(now);
                opp.setUpdatedBy(actor.userId());
                opp.setVersion(opp.getVersion()==null ? 1 : opp.getVersion()+1);
                if (opportunityMapper.updateById(opp)!=1) throw new BizException("VISIT_CONFLICT","客户安排已变化，请刷新后重试");
            }
        }
        if (!wasCompleted && ("COMPLETED".equals(outcome) || "LATE_COMPLETED".equals(outcome))) {
            poolService.recordContribution(tenantId, appt.getOpportunityId(), actor.userId(), actor.username(),
                    opp.getDeptId(), Objects.equals(appt.getDelegateUserId(), actor.userId()) ? "DELEGATE_VISIT" : "FIRST_VISIT",
                    "VISIT_COMPLETED", "VISIT-" + appt.getId(), now);
        }

        return toVisitResponse(appt, opp, actor.userId());
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public VisitAppointmentResponse recordWalkInVisit(WalkInVisitRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,null,false);
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = requireEditableOpportunity(actor, req.opportunityId());
        LocalDateTime now = LocalDateTime.now();

        ReAppointmentChainEntity chain = new ReAppointmentChainEntity();
        chain.setTenantId(tenantId);
        chain.setChainCode("WALK-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(now) + "-" + shortUuid());
        chain.setOpportunityId(opp.getId());
        chain.setProjectCode(req.projectCode());
        chain.setStatus("COMPLETED");
        chain.setVersion(1);
        chain.setCreatedAt(now);
        chain.setUpdatedAt(now);
        chainMapper.insert(chain);

        ReVisitAppointmentEntity appt = new ReVisitAppointmentEntity();
        appt.setTenantId(tenantId);
        appt.setChainId(chain.getId());
        appt.setOpportunityId(opp.getId());
        appt.setOwnerUserId(opp.getOwnerUserId());
        appt.setOwnerUserName(opp.getOwnerUserName());
        appt.setHostUserId(actor.userId());
        appt.setProjectCode(req.projectCode());
        appt.setScheduledStartAt(now);
        appt.setScheduledEndAt(now);
        appt.setVisitMode("WALK_IN");
        appt.setParticipantMemberIdsJson(toJson(req.participantMemberIds()));
        appt.setUnitLabelsJson(toJson(req.unitLabels()));
        appt.setStatus("COMPLETED");
        appt.setActualStartAt(now);
        appt.setActualEndAt(now);
        appt.setActualAttendeeCount(req.participantMemberIds() != null && !req.participantMemberIds().isEmpty()
                ? req.participantMemberIds().size() : 1);
        appt.setFeedbackItemsJson(toJson(req.unitFeedbacks()));
        appt.setNextPromise(req.nextPromise());
        appt.setVersion(1);
        appt.setCreatedAt(now);
        appt.setCreatedBy(actor.userId());
        appt.setUpdatedAt(now);
        appt.setUpdatedBy(actor.userId());
        appt.setDeleted(0);
        visitMapper.insert(appt);

        chain.setActiveAppointmentId(appt.getId());
        chainMapper.updateById(chain);
        return toVisitResponse(appt, opp, actor.userId());
    }

    public List<VisitAppointmentResponse> listDailyVisits(LocalDate date) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        boolean managerView = securityService.isManagerViewer(actor);
        LocalDate target = date != null ? date : LocalDate.now();
        List<ReVisitAppointmentEntity> rows = visitMapper.listDailyVisits(
                tenantId, actor.userId(), managerView, target.atStartOfDay(), target.plusDays(1).atStartOfDay());
        List<VisitAppointmentResponse> out = new ArrayList<>();
        for (ReVisitAppointmentEntity v : rows) {
            ReOpportunityEntity opp = opportunityMapper.selectById(v.getOpportunityId());
            out.add(toVisitResponse(v, opp, actor.userId()));
        }
        return out;
    }

    private LambdaQueryWrapper<ReVisitAppointmentEntity> visitsInRange(
            AuthPrincipal actor, LocalDate from, LocalDate to, boolean teamScope) {
        LambdaQueryWrapper<ReVisitAppointmentEntity> qw = new LambdaQueryWrapper<ReVisitAppointmentEntity>()
                .eq(ReVisitAppointmentEntity::getTenantId, actor.tenantId())
                .eq(ReVisitAppointmentEntity::getDeleted, 0)
                .ge(ReVisitAppointmentEntity::getScheduledStartAt, from.atStartOfDay())
                .lt(ReVisitAppointmentEntity::getScheduledStartAt, to.plusDays(1).atStartOfDay());
        if (!teamScope) {
            qw.and(w -> w.eq(ReVisitAppointmentEntity::getOwnerUserId, actor.userId())
                    .or().eq(ReVisitAppointmentEntity::getHostUserId, actor.userId())
                    .or().eq(ReVisitAppointmentEntity::getDelegateUserId, actor.userId()));
        }
        return qw;
    }

    public AgendaCounts agendaCounts(LocalDate date) {
        AuthPrincipal actor = requirePrincipal();
        long visits = visitMapper.selectCount(visitsInRange(actor, date, date, false));
        long plans = workPlanMapper.calendarCount(actor.tenantId(), actor.userId(), date);
        return new AgendaCounts(visits, plans);
    }

    public List<VisitAppointmentResponse> listVisitRange(LocalDate startDate, LocalDate endDate, String scope) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        LocalDate from = startDate != null ? startDate : LocalDate.now();
        LocalDate to = endDate != null ? endDate : from;
        boolean teamScope = "TEAM".equalsIgnoreCase(scope);
        if (teamScope && !securityService.isManagerViewer(actor)) {
            throw new BizException("FORBIDDEN", "当前账号无权查看团队工作日程");
        }
        var qw = visitsInRange(actor, from, to, teamScope);
        List<ReVisitAppointmentEntity> rows = visitMapper.selectList(
                qw.orderByAsc(ReVisitAppointmentEntity::getScheduledStartAt).last("LIMIT 300"));
        List<VisitAppointmentResponse> out = new ArrayList<>();
        for (ReVisitAppointmentEntity v : rows) {
            ReOpportunityEntity opp = opportunityMapper.selectById(v.getOpportunityId());
            out.add(toVisitResponse(v, opp, actor.userId()));
        }
        return out;
    }

    // ==================== B04 个人日/周计划 ====================

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public WorkPlanResponse createWorkPlan(WorkPlanCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,null,false);
        Long tenantId = actor.tenantId();
        if (privateReview(req.taskType()) || teamReport(req.taskType()) || RealEstateCustomerPromises.reserved(req.taskType()) || "INTERNAL_REVIEW".equalsIgnoreCase(req.taskType()))
            throw new BizException("PLAN_TYPE","请在客户档案或团队督办中创建此类计划");
        LocalDateTime start=req.scheduledStartAt(), end=req.scheduledEndAt();
        if(Boolean.TRUE.equals(req.allDay()) && (start!=null || end!=null))
            throw new BizException("WORK_PLAN_TIME","不指定时间的计划只需填写计划日期");
        if(start==null && (end!=null || Boolean.FALSE.equals(req.allDay())))
            throw new BizException("WORK_PLAN_TIME","请选择开始时间");
        if(start!=null && !start.toLocalDate().equals(req.planDate()))
            throw new BizException("WORK_PLAN_TIME","开始时间必须在计划日期当天");
        if(end!=null && !end.isAfter(start))
            throw new BizException("WORK_PLAN_TIME","结束时间须晚于开始时间");
        if (req.opportunityId() != null) {
            requireVisibleOpportunity(actor, req.opportunityId());
        }
        LocalDateTime now = LocalDateTime.now();
        ReWorkPlanEntity plan = createPlanInternal(
                tenantId, actor.userId(), req.opportunityId(), null,
                nonBlankOr(req.taskType(), "SELF_TASK"), req.title(), req.planDate(),
                start, end, Boolean.TRUE.equals(req.allDay()),
                nonBlankOr(req.priority(), "NORMAL"), req.remindAt(), actor.userId(), now);
        return toPlanResponse(plan);
    }

    public List<WorkPlanResponse> listWorkPlans(LocalDate startDate, LocalDate endDate) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        LocalDate from = startDate != null ? startDate : LocalDate.now();
        LocalDate to = endDate != null ? endDate : from;
        return workPlanMapper.calendarForUser(tenantId, actor.userId(), from, to)
                .stream().map(this::toPlanResponse).toList();
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public WorkPlanResponse completeWorkPlan(Long planId, WorkPlanCompleteRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,null,false);
        Long tenantId = actor.tenantId();
        ReWorkPlanEntity plan = requirePlan(tenantId, actor.userId(), planId);
        plan.setStatus("DONE");
        plan.setReminderActive(0);
        plan.setResultNote(privateReview(plan.getTaskType())?"已核对交接安排，未代为答复客户":req != null ? req.resultNote() : null);
        plan.setUpdatedAt(LocalDateTime.now());
        plan.setUpdatedBy(actor.userId());
        workPlanMapper.updateById(plan);
        if (smartReminderMapper != null) {
            try {
                smartReminderMapper.markPlanNotificationsRead(tenantId, actor.userId(), plan.getOpportunityId(), plan.getTitle());
            } catch (Exception ignored) {}
        }
        return toPlanResponse(plan);
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public WorkPlanResponse reopenWorkPlan(Long planId) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,null,false);
        Long tenantId = actor.tenantId();
        ReWorkPlanEntity plan = requirePlan(tenantId, actor.userId(), planId);
        if (plan.getRelatedAppointmentId() != null) {
            throw new BizException("VISIT_PLAN_REOPEN_FORBIDDEN", "带看关联日程请通过带看改期或再约处理，不可直接撤销");
        }
        plan.setStatus("TODO");
        plan.setReminderActive(1);
        plan.setVersion((plan.getVersion() == null ? 0 : plan.getVersion()) + 1);
        plan.setUpdatedAt(LocalDateTime.now());
        plan.setUpdatedBy(actor.userId());
        workPlanMapper.updateById(plan);
        if (smartReminderMapper != null) {
            try {
                smartReminderMapper.markPlanNotificationsRead(tenantId, actor.userId(), plan.getOpportunityId(), plan.getTitle());
            } catch (Exception ignored) {}
        }
        return toPlanResponse(plan);
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public WorkPlanResponse carryOverWorkPlan(Long planId, WorkPlanCarryOverRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,null,false);
        Long tenantId = actor.tenantId();
        ReWorkPlanEntity oldPlan = requirePlan(tenantId, actor.userId(), planId);
        if (privateReview(oldPlan.getTaskType())) throw new BizException("PRIVATE_REVIEW_ONLY","受限交接须按原期限核对，不可顺延");
        LocalDateTime now = LocalDateTime.now();

        oldPlan.setStatus("DEFERRED_NEXT_DAY");
        oldPlan.setReminderActive(0);
        oldPlan.setCarryOverReason(req.reason());
        oldPlan.setUpdatedAt(now);
        oldPlan.setUpdatedBy(actor.userId());
        workPlanMapper.updateById(oldPlan);

        ReWorkPlanEntity nextPlan = new ReWorkPlanEntity();
        nextPlan.setTenantId(tenantId);
        nextPlan.setOwnerUserId(oldPlan.getOwnerUserId());
        nextPlan.setOpportunityId(oldPlan.getOpportunityId());
        nextPlan.setRelatedAppointmentId(oldPlan.getRelatedAppointmentId());
        nextPlan.setTaskType(oldPlan.getTaskType());
        nextPlan.setTitle(oldPlan.getTitle());
        nextPlan.setPlanDate(req.targetDate());
        nextPlan.setAllDay(oldPlan.getAllDay());
        nextPlan.setPriority(oldPlan.getPriority());
        nextPlan.setReminderActive(1);
        nextPlan.setStatus("TODO");
        nextPlan.setCarryOverFromId(oldPlan.getId());
        nextPlan.setCarryOverReason(req.reason());
        nextPlan.setVersion(1);
        nextPlan.setCreatedAt(now);
        nextPlan.setCreatedBy(actor.userId());
        nextPlan.setUpdatedAt(now);
        nextPlan.setUpdatedBy(actor.userId());
        nextPlan.setDeleted(0);
        workPlanMapper.insert(nextPlan);
        return toPlanResponse(nextPlan);
    }

    // ==================== B05 请假与代班（含撞档校验与 24h 复盘宽限期） ====================

    @Transactional
    public LeaveDelegationResponse submitLeaveAndApproveDelegation(LeaveDelegationRequest req) {
        var actor=requirePrincipal();
        if (!req.endAt().isAfter(req.startAt()) || Objects.equals(req.delegateUserId(),actor.userId()))
            throw new BizException("INVALID_LEAVE","请核对请假时段，并选择其他同事代班");
        int grace=req.recapGraceHours()!=null ? req.recapGraceHours() : resolveDelegateRecapGraceHours(actor.tenantId());
        if (grace<0 || grace>24) throw new BizException("INVALID_GRACE","代班复盘期限最长为结束后 24 小时");
        var leave=new ReLeaveDelegationEntity();
        leave.setTenantId(actor.tenantId()); leave.setApplicantUserId(actor.userId()); leave.setStartAt(req.startAt()); leave.setEndAt(req.endAt());
        leave.setReason(req.reason()); leave.setDelegateUserId(req.delegateUserId()); leave.setRecapGraceHours(grace);
        leave.setStatus("PENDING"); leave.setCreatedAt(LocalDateTime.now());
        return applyDelegation(leave,false);
    }

    @Transactional
    public LeaveDelegationResponse decideLeave(long id,Long delegateId,boolean accept) {
        var manager=requirePrincipal();
        var leave=leaveDelegationMapper.lockApplication(manager.tenantId(),id);
        if (leave==null || !securityService.isManagerViewer(manager) || Objects.equals(leave.getApplicantUserId(),manager.userId())
                || leaveDelegationMapper.countVisiblePerson(manager.tenantId(),leave.getApplicantUserId())==0)
            throw new BizException("FORBIDDEN","仅由申请人所在团队的其他负责人办理");
        if (!"PENDING".equals(leave.getStatus())) throw new BizException("LEAVE_ALREADY_REVIEWED","此请假申请已处理");
        Long delegate=delegateId!=null?delegateId:leave.getDelegateUserId();
        if (accept && (delegate==null || delegate.equals(leave.getApplicantUserId())
                || leaveDelegationMapper.countVisiblePerson(manager.tenantId(),delegate)==0))
            throw new BizException("INVALID_DELEGATE","请选择有权指派的在职代班同事");
        if (accept && !leave.getEndAt().isAfter(LocalDateTime.now())) throw new BizException("LEAVE_EXPIRED","本次请假时段已结束");
        leave.setDelegateUserId(delegate); leave.setApprovedBy(manager.userId()); leave.setApprovedAt(LocalDateTime.now());
        leave.setStatus(accept?"APPROVED":"REJECTED");
        return applyDelegation(leave,accept);
    }

    private LeaveDelegationResponse applyDelegation(ReLeaveDelegationEntity leave,boolean activate) {
        var actor=requirePrincipal(); var tenantId=leave.getTenantId(); var now=LocalDateTime.now();
        var visits=visitMapper.selectList(new LambdaQueryWrapper<ReVisitAppointmentEntity>()
                .eq(ReVisitAppointmentEntity::getTenantId,tenantId).eq(ReVisitAppointmentEntity::getOwnerUserId,leave.getApplicantUserId())
                .eq(ReVisitAppointmentEntity::getStatus,"SCHEDULED").eq(ReVisitAppointmentEntity::getDeleted,0)
                .lt(ReVisitAppointmentEntity::getScheduledStartAt,leave.getEndAt()).gt(ReVisitAppointmentEntity::getScheduledEndAt,leave.getStartAt())
                .last("FOR UPDATE"));
        var plans=workPlanMapper.selectList(new LambdaQueryWrapper<ReWorkPlanEntity>()
                .eq(ReWorkPlanEntity::getTenantId,tenantId).eq(ReWorkPlanEntity::getOwnerUserId,leave.getApplicantUserId())
                .in(ReWorkPlanEntity::getStatus,List.of("TODO","IN_PROGRESS")).eq(ReWorkPlanEntity::getDeleted,0)
                .ge(ReWorkPlanEntity::getPlanDate,leave.getStartAt().toLocalDate()).le(ReWorkPlanEntity::getPlanDate,leave.getEndAt().toLocalDate()));
        if (leave.getDelegateUserId()!=null && !"REJECTED".equals(leave.getStatus())) {
            for (var visit:visits) {
                if (!visitMapper.findUserConflicts(tenantId,leave.getDelegateUserId(),visit.getScheduledStartAt(),visit.getScheduledEndAt(),visit.getId()).isEmpty())
                    throw new BizException("DELEGATE_SCHEDULE_CONFLICT","代班同事在 "+visit.getScheduledStartAt()+" 时段已有其他带看安排");
                if (activate) {
                    visit.setDelegateUserId(leave.getDelegateUserId()); visit.setDelegateEndAt(visit.getScheduledEndAt());
                    visit.setRecapGraceUntil(visit.getScheduledEndAt().plusHours(leave.getRecapGraceHours()));
                    visit.setUpdatedAt(now); visit.setUpdatedBy(actor.userId()); visitMapper.updateById(visit);
                }
            }
            if (activate) for(var plan:plans) {
                if (privateReview(plan.getTaskType()) || teamReport(plan.getTaskType()) || RealEstateCustomerPromises.reserved(plan.getTaskType())) continue;
                boolean overlaps=plan.getScheduledStartAt()==null || (plan.getScheduledStartAt().isBefore(leave.getEndAt())
                        && (plan.getScheduledEndAt()==null || plan.getScheduledEndAt().isAfter(leave.getStartAt())));
                if (!overlaps) continue;
                plan.setDelegatedToUserId(leave.getDelegateUserId()); plan.setUpdatedAt(now); plan.setUpdatedBy(actor.userId());
                workPlanMapper.updateById(plan);
            }
        }
        var visitIds=visits.stream().map(ReVisitAppointmentEntity::getId).toList();
        var planIds=plans.stream().map(ReWorkPlanEntity::getId).toList();
        leave.setAffectedAppointmentIdsJson(toJson(visitIds)); leave.setAffectedPlanIdsJson(toJson(planIds));
        if (leave.getId()==null) leaveDelegationMapper.insert(leave); else leaveDelegationMapper.updateById(leave);
        return new LeaveDelegationResponse(leave.getId(),leave.getApplicantUserId(),leave.getStartAt(),leave.getEndAt(),leave.getReason(),
                leave.getDelegateUserId(),leave.getRecapGraceHours(),visitIds,planIds,leave.getStatus());
    }

    public List<LeaveDelegationResponse> listLeaveDelegations() {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        boolean isManager = securityService.isManagerViewer(actor);
        LambdaQueryWrapper<ReLeaveDelegationEntity> qw = new LambdaQueryWrapper<ReLeaveDelegationEntity>()
                .eq(ReLeaveDelegationEntity::getTenantId, tenantId);
        if (!isManager) {
            qw.and(w -> w.eq(ReLeaveDelegationEntity::getApplicantUserId, actor.userId())
                    .or().eq(ReLeaveDelegationEntity::getDelegateUserId, actor.userId()));
        }
        LocalDateTime now = LocalDateTime.now();
        return leaveDelegationMapper.selectList(qw.orderByDesc(ReLeaveDelegationEntity::getId).last("LIMIT 50"))
                .stream()
                .filter(l -> Objects.equals(l.getApplicantUserId(),actor.userId()) || Objects.equals(l.getDelegateUserId(),actor.userId())
                        || (isManager && leaveDelegationMapper.countVisiblePerson(tenantId,l.getApplicantUserId())>0))
                .map(l -> {
                    String effectiveStatus = l.getEndAt() != null && l.getEndAt().isBefore(now)
                            && "APPROVED".equals(l.getStatus()) ? "EXPIRED" : l.getStatus();
                    return new LeaveDelegationResponse(
                            l.getId(), l.getApplicantUserId(), l.getStartAt(), l.getEndAt(), l.getReason(),
                            l.getDelegateUserId(), l.getRecapGraceHours(), List.of(), List.of(), effectiveStatus);
                })
                .toList();
    }

    // ==================== 内部工具 ====================

    private void checkVenueAndUserConflicts(Long tenantId, Long ownerUserId, Long hostUserId,
                                            String venueCode, LocalDateTime startAt, LocalDateTime endAt,
                                            Long excludeApptId) {
        int buffer = resolveTravelBufferMinutes(tenantId);
        LocalDateTime bufferedStart = startAt.minusMinutes(buffer);
        LocalDateTime bufferedEnd = endAt.plusMinutes(buffer);

        if (!visitMapper.findUserConflicts(tenantId, ownerUserId, bufferedStart, bufferedEnd, excludeApptId).isEmpty()) {
            throw new BizException("SALES_SCHEDULE_CONFLICT", "主销售在该时段（含路程缓冲）已有其他预约");
        }
        if (hostUserId != null && !Objects.equals(hostUserId, ownerUserId)
                && !visitMapper.findUserConflicts(tenantId, hostUserId, startAt, endAt, excludeApptId).isEmpty()) {
            throw new BizException("HOST_SCHEDULE_CONFLICT", "指定案场接待人在该时段已有其他预约");
        }
        if (venueCode != null && !venueCode.isBlank()
                && !visitMapper.findVenueConflicts(tenantId, venueCode.trim(), startAt, endAt, excludeApptId).isEmpty()) {
            throw new BizException("VENUE_CONFLICT", "所选独占场地在该时段已被占用，不可重复预约");
        }
    }

    private boolean shouldRenewProtection(Long tenantId, ReOpportunityEntity opp, String channel, boolean effective) {
        if (!effective || !ACTIVE_CHANNELS.contains(channel.toUpperCase(Locale.ROOT))) {
            return false;
        }
        if (opp.getCurrentPoolId() == null) {
            return true;
        }
        RePoolConfigEntity pool = poolConfigMapper.selectById(opp.getCurrentPoolId());
        if (pool == null || Integer.valueOf(1).equals(pool.getRequireEffectiveRenewal())) {
            return ACTIVE_CHANNELS.contains(channel.toUpperCase(Locale.ROOT));
        }
        return true;
    }

    private void enforceDndOnContact(Long tenantId, Long familyId, String channel, LocalDateTime now) {
        if (familyId == null || !ACTIVE_CHANNELS.contains(channel.toUpperCase(Locale.ROOT))) {
            return;
        }
        if (hasActiveDnd(tenantId, familyId, now)) {
            throw new BizException("CUSTOMER_DND_ACTIVE", "客户已开启勿扰保护，当前渠道禁止发起联系触达");
        }
    }

    public boolean hasActiveDnd(Long tenantId, Long familyId, LocalDateTime now) {
        if (familyId == null) return false;
        List<ReFamilyMemberEntity> members = memberMapper.findMembersByFamilyId(tenantId, familyId);
        return members.stream().anyMatch(m -> Integer.valueOf(1).equals(m.getDndEnabled())
                && (m.getDndResumeAt() == null || m.getDndResumeAt().isAfter(now)));
    }

    public ReWorkPlanEntity createPlanInternal(
            Long tenantId, Long ownerUserId, Long opportunityId, Long appointmentId,
            String taskType, String title, LocalDate planDate,
            LocalDateTime startAt, LocalDateTime endAt, boolean allDay,
            String priority, LocalDateTime remindAt, Long actorUserId, LocalDateTime now) {
        ReWorkPlanEntity plan = new ReWorkPlanEntity();
        plan.setTenantId(tenantId);
        plan.setOwnerUserId(ownerUserId);
        plan.setOpportunityId(opportunityId);
        plan.setRelatedAppointmentId(appointmentId);
        plan.setTaskType(taskType);
        plan.setTitle(title);
        plan.setPlanDate(planDate);
        plan.setScheduledStartAt(startAt);
        plan.setScheduledEndAt(endAt);
        plan.setAllDay(allDay ? 1 : 0);
        plan.setPriority(priority);
        plan.setRemindAt(remindAt);
        plan.setReminderActive(1);
        plan.setStatus("TODO");
        plan.setVersion(1);
        plan.setCreatedAt(now);
        plan.setCreatedBy(actorUserId);
        plan.setUpdatedAt(now);
        plan.setUpdatedBy(actorUserId);
        plan.setDeleted(0);
        workPlanMapper.insert(plan);
        return plan;
    }

    private void deactivatePlanReminderForAppointment(Long tenantId, Long appointmentId, LocalDateTime now) {
        List<ReWorkPlanEntity> plans = workPlanMapper.selectList(new LambdaQueryWrapper<ReWorkPlanEntity>()
                .eq(ReWorkPlanEntity::getTenantId, tenantId)
                .eq(ReWorkPlanEntity::getRelatedAppointmentId, appointmentId)
                .eq(ReWorkPlanEntity::getDeleted, 0));
        for (ReWorkPlanEntity p : plans) {
            p.setReminderActive(0);
            p.setStatus("CANCELLED");
            p.setUpdatedAt(now);
            workPlanMapper.updateById(p);
        }
    }

    private ReOpportunityEntity requireEditableOpportunity(AuthPrincipal actor, Long opportunityId) {
        ReOpportunityEntity opp = requireVisibleOpportunity(actor, opportunityId);
        if (!Objects.equals(opp.getOwnerUserId(), actor.userId()) &&
                (!securityService.isManagerViewer(actor) || !securityService.mayViewOpportunity(opp,actor) || securityService.isSummaryRestrictedFor(opp,actor.userId()))) {
            throw new BizException("FORBIDDEN", "无权操作该购房机会");
        }
        return opp;
    }

    private ReOpportunityEntity requireVisibleOpportunity(AuthPrincipal actor, Long opportunityId) {
        ReOpportunityEntity opp = opportunityMapper.selectById(opportunityId);
        if (opp == null || Integer.valueOf(1).equals(opp.getDeleted()) || !actor.tenantId().equals(opp.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        if (!securityService.mayViewOpportunity(opp,actor)) throw new BizException("FORBIDDEN","当前岗位无权查看该客户的跟进记录");
        return opp;
    }

    void verifyRecapVisit(Long tenantId, Long opportunityId, Long appointmentId) {
        var visit = visitMapper.selectById(appointmentId);
        if (visit == null || !tenantId.equals(visit.getTenantId()) || Integer.valueOf(1).equals(visit.getDeleted())
                || !opportunityId.equals(visit.getOpportunityId())) {
            throw new BizException("VISIT_NOT_FOUND", "该购房机会没有这条带看预约");
        }
    }

    private ReVisitAppointmentEntity requireVisit(Long tenantId, Long appointmentId) {
        ReVisitAppointmentEntity appt = visitMapper.lockForWork(tenantId,appointmentId);
        if (appt == null || Integer.valueOf(1).equals(appt.getDeleted()) || !tenantId.equals(appt.getTenantId())) {
            throw new BizException("VISIT_NOT_FOUND", "带看预约记录不存在");
        }
        return appt;
    }

    private static boolean privateReview(String type) {
        return type!=null && "PRIVATE_REVIEW".equalsIgnoreCase(type.strip());
    }

    private static boolean teamReport(String type) {
        return type!=null && "TEAM_REPORT".equalsIgnoreCase(type.strip());
    }

    private ReWorkPlanEntity requirePlan(Long tenantId, Long actorUserId, Long planId) {
        ReWorkPlanEntity plan = workPlanMapper.selectById(planId);
        if (plan == null || Integer.valueOf(1).equals(plan.getDeleted()) || !tenantId.equals(plan.getTenantId())) {
            throw new BizException("WORK_PLAN_NOT_FOUND", "工作计划不存在");
        }
        if (RealEstateCustomerPromises.reserved(plan.getTaskType()))
            throw new BizException("PROMISE_ONLY","请在客户档案的客户承诺中登记答复或改期");
        if (!Objects.equals(plan.getOwnerUserId(), actorUserId) && !Objects.equals(plan.getDelegatedToUserId(), actorUserId)) {
            throw new BizException("FORBIDDEN", "无权操作他人工作计划");
        }
        if (teamReport(plan.getTaskType()))
            throw new BizException("TEAM_REPORT_ONLY","请从今日工作进入经营复盘，选择待回报客户后回报进展");
        return plan;
    }

    private int resolveProtectDays(Long tenantId, Long poolId) {
        if (poolId != null) {
            RePoolConfigEntity pool = poolConfigMapper.selectById(poolId);
            if (pool != null && pool.getProtectDays() != null) return pool.getProtectDays();
        }
        ReTenantConfigEntity cfg = loadTenantConfig(tenantId);
        return cfg != null && cfg.getDefaultPoolProtectDays() != null ? cfg.getDefaultPoolProtectDays() : 15;
    }

    private int resolveLateGraceMinutes(Long tenantId) {
        ReTenantConfigEntity cfg = loadTenantConfig(tenantId);
        return cfg != null && cfg.getLateGraceMinutes() != null ? cfg.getLateGraceMinutes() : 30;
    }

    private int resolveDelegateRecapGraceHours(Long tenantId) {
        ReTenantConfigEntity cfg = loadTenantConfig(tenantId);
        return cfg != null && cfg.getDelegateRecapGraceHours() != null ? cfg.getDelegateRecapGraceHours() : 24;
    }

    private int resolveTravelBufferMinutes(Long tenantId) {
        ReTenantConfigEntity cfg = loadTenantConfig(tenantId);
        return cfg != null && cfg.getTravelBufferMinutes() != null ? cfg.getTravelBufferMinutes() : 30;
    }

    private ReTenantConfigEntity loadTenantConfig(Long tenantId) {
        return tenantConfigMapper.selectOne(new LambdaQueryWrapper<ReTenantConfigEntity>()
                .eq(ReTenantConfigEntity::getTenantId, tenantId)
                .eq(ReTenantConfigEntity::getDeleted, 0)
                .last("LIMIT 1"));
    }

    private List<FollowUpResponse> followUpResponses(List<ReFollowUpEntity> rows, ReOpportunityEntity opportunity) {
        var membersByRecord = new IdentityHashMap<ReFollowUpEntity, List<Long>>();
        Set<Long> referenced = new LinkedHashSet<>();
        for (var row : rows) {
            List<Long> ids = new ArrayList<>();
            if (row.getCommunicatedMemberIdsJson() != null) {
                try {
                    var array = objectMapper.readTree(row.getCommunicatedMemberIdsJson());
                    if (array != null && array.isArray()) {
                        for (var item : array) {
                            long id = item.asLong(0);
                            if (id > 0) ids.add(id);
                        }
                    }
                } catch (JsonProcessingException ignored) { /* Older imports can omit structured participants. */ }
            }
            membersByRecord.put(row, ids);
            referenced.addAll(ids);
        }
        Map<Long, FollowUpParticipant> labels = new HashMap<>();
        if (!referenced.isEmpty() && opportunity.getFamilyId() != null) {
            for (var member : followUpMapper.participants(opportunity.getTenantId(), opportunity.getId(), List.copyOf(referenced))) {
                labels.put(member.id(), member);
            }
        }
        var unavailable = new FollowUpParticipant(null, "成员资料当前不可见");
        return rows.stream().map(row -> toFollowUpResponse(row, membersByRecord.get(row).stream()
                .map(id -> labels.getOrDefault(id, unavailable)).toList())).toList();
    }

    private InvitationResponse invitationResult(ReInvitationEntity invitation, Long appointmentId) {
        return new InvitationResponse(invitation.getId(), invitation.getOpportunityId(), invitation.getVisitKind(),
                invitation.getChannel(), invitation.getCandidateTime(), invitation.getStatus(), invitation.getDecisionReason(),
                invitation.getAppointmentChainId(), appointmentId, invitation.getNextContactAt(), invitation.getNextOwnerUserId(),
                invitation.getPurpose(), invitation.getLocation());
    }

    private FollowUpResponse toFollowUpResponse(ReFollowUpEntity f,List<FollowUpParticipant> participants) {
        return new FollowUpResponse(
                f.getId(), f.getOpportunityId(), f.getOccurredAt(), f.getRecordedAt(),
                f.getOperatorUserId(), f.getOperatorUserName(), f.getChannel(),
                Integer.valueOf(1).equals(f.getEffectiveComm()), f.getQuoteOrSummary(),
                f.getStageBefore(), f.getStageAfter(), f.getIntentLevel(),
                f.getNextAction(), f.getNextDueAt(), Integer.valueOf(1).equals(f.getRenewsProtection()),
                participants,f.getProjectCode(),f.getProjectName(),f.getUnitLabel(),f.getInterestsAndObjections(),
                f.getIntentBasis(),f.getNextOwnerUserId(),f.getNextOwnerName(),Integer.valueOf(1).equals(f.getDeferred()),
                f.getDeferReason(),Integer.valueOf(1).equals(f.getIsBackfill())
        );
    }

    private VisitAppointmentResponse toVisitResponse(ReVisitAppointmentEntity v, ReOpportunityEntity opp, Long viewerUserId) {
        boolean restricted = opp != null && securityService.isSummaryRestrictedFor(opp, viewerUserId)
                && !Objects.equals(v.getDelegateUserId(), viewerUserId);
        return new VisitAppointmentResponse(
                v.getId(), v.getChainId(), v.getOpportunityId(),
                restricted || opp == null ? "私密预约(" + v.getOpportunityId() + ")" : opp.getTitle(),
                restricted, v.getOwnerUserId(), v.getOwnerUserName(), v.getHostUserId(),
                v.getDelegateUserId(), v.getDelegateEndAt(), v.getRecapGraceUntil(),
                v.getProjectCode(), v.getExclusiveVenueCode(), v.getScheduledStartAt(), v.getScheduledEndAt(),
                v.getVisitMode(), v.getStatus(), v.getRescheduledFromId(), v.getRescheduleReason(),
                v.getActualAttendeeCount(),
                restricted ? List.of() : parseStringList(v.getUnitLabelsJson()),
                restricted ? List.of() : parseStringList(v.getFeedbackItemsJson()),
                restricted ? null : v.getNextPromise(),
                v.getVersion()
        );
    }

    private WorkPlanResponse toPlanResponse(ReWorkPlanEntity p) {
        return new WorkPlanResponse(
                p.getId(), p.getOwnerUserId(), p.getOpportunityId(), p.getRelatedAppointmentId(),
                p.getTaskType(), p.getTitle(), p.getPlanDate(), p.getScheduledStartAt(), p.getScheduledEndAt(),
                Integer.valueOf(1).equals(p.getAllDay()), p.getPriority(), Integer.valueOf(1).equals(p.getReminderActive()),
                p.getStatus(), p.getDelegatedToUserId(), p.getResultNote(), p.getCarryOverFromId(), p.getVersion()
        );
    }

    private ReIdempotencyRecordEntity findIdem(Long tenantId, Long userId, String op, String key) {
        return idempotencyRecordMapper.selectOne(new LambdaQueryWrapper<ReIdempotencyRecordEntity>()
                .eq(ReIdempotencyRecordEntity::getTenantId, tenantId)
                .eq(ReIdempotencyRecordEntity::getActorUserId, userId)
                .eq(ReIdempotencyRecordEntity::getOperation, op)
                .eq(ReIdempotencyRecordEntity::getIdempotencyKey, key.trim())
                .last("LIMIT 1"));
    }

    private void saveIdem(Long tenantId, Long userId, String op, String key, Object response, LocalDateTime now) {
        if (key == null || key.isBlank()) return;
        ReIdempotencyRecordEntity rec = new ReIdempotencyRecordEntity();
        rec.setTenantId(tenantId);
        rec.setActorUserId(userId);
        rec.setOperation(op);
        rec.setIdempotencyKey(key.trim());
        rec.setRequestHash(op);
        rec.setResponseJson(toJson(response));
        rec.setCreatedAt(now);
        idempotencyRecordMapper.insert(rec);
    }

    private String nonBlankOr(String v, String fallback) {
        return v != null && !v.isBlank() ? v.trim() : fallback;
    }

    private String shortUuid() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);
    }

    private String toJson(Object o) {
        if (o == null) return null;
        try {
            return objectMapper.writeValueAsString(o);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("JSON error", ex);
        }
    }

    private <T> T deserialize(String json, Class<T> clazz) {
        try {
            return objectMapper.readValue(json, clazz);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("JSON error", ex);
        }
    }

    private List<String> parseStringList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (JsonProcessingException ex) {
            return List.of();
        }
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null || p.userId() == null) {
            throw new BizException("AUTH_UNAUTHORIZED", "缺少有效登录身份");
        }
        return p;
    }
}
