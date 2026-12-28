package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.ShareGrantResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.AiMatchUnitRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.AiMatchUnitResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.AiMatchedUnitItem;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * v1.3 需求全缺口补齐核心服务：
 * FR-15 现场分段录音与购房情况总结、FR-16 建档自动 AI 推荐与动态重算、
 * FR-05 免登录外客选房页、FR-09 无主成交暂存认领、
 * FR-12/U22 佣金异议与阶梯退佣个人欠款台账、FR-19 统一通知去重与超时升级经理。
 */
@Service
public class RealEstateV13CompletionService {
    @org.springframework.beans.factory.annotation.Autowired @org.springframework.context.annotation.Lazy
    private RealEstateTeamProgress teamProgress;
    @org.springframework.beans.factory.annotation.Autowired private RealEstatePostingPeriods postingPeriods;
    @org.springframework.beans.factory.annotation.Autowired private RealEstateTierCommissionService tiers;
    @org.springframework.beans.factory.annotation.Autowired private RealEstateOperationsService financialAccess;
    @org.springframework.beans.factory.annotation.Autowired private com.saasbasics.platform.modules.real_estate.mapper.ReOrderMapper accountingOrders;
    @org.springframework.beans.factory.annotation.Autowired(required = false) private com.saasbasics.platform.modules.real_estate.mapper.ReProjectFloorPlanMapper floorPlanMapper;

    @org.springframework.beans.factory.annotation.Autowired private RealEstateGuestTour guestTour;
    @org.springframework.beans.factory.annotation.Autowired private RealEstateChannelFeedback channelFeedback;

    private static final String DEFAULT_DISCLAIMER =
            "法定免责声明：房源面积、交付日期、周边配套及优惠政策以正式商品房买卖合同及政府规划公示为准，本页面仅作选房沟通参考，禁止截屏扩散。";

    private final RealEstateVisitRecordingService visitRecordings;
    private final ReAiRecommendationMapper recommendationMapper;
    private final ReOrphanDealMapper orphanDealMapper;
    private final ReCommissionDisputeMapper disputeMapper;
    private final RePersonalDeficitLedgerMapper deficitMapper;
    private final ReNotificationRouteMapper notificationMapper;
    private final ReNotificationPrefMapper notificationPrefMapper;
    private final ReShareGrantMapper shareMapper;
    private final ReOpportunityMapper opportunityMapper;
    private final RePreferenceMapper preferenceMapper;
    private final ReFollowUpMapper followUpMapper;
    private final ReTenantConfigMapper tenantConfigMapper;
    private final ReUnitMapper unitMapper;
    private final ReProjectMapper projectMapper;
    private final ReCommissionLedgerMapper commissionLedgerMapper;
    private final RealEstateTradeAndMatchService tradeService;
    private final RealEstateSecurityService securityService;
    private final ObjectMapper objectMapper;
    private final com.saasbasics.platform.common.auth.WorkspacePublisherGuard publishers;

    public RealEstateV13CompletionService(
            RealEstateVisitRecordingService visitRecordings,
            ReAiRecommendationMapper recommendationMapper,
            ReOrphanDealMapper orphanDealMapper,
            ReCommissionDisputeMapper disputeMapper,
            RePersonalDeficitLedgerMapper deficitMapper,
            ReNotificationRouteMapper notificationMapper,
            ReNotificationPrefMapper notificationPrefMapper,
            ReShareGrantMapper shareMapper,
            ReOpportunityMapper opportunityMapper,
            RePreferenceMapper preferenceMapper,
            ReFollowUpMapper followUpMapper,
            ReTenantConfigMapper tenantConfigMapper,
            ReUnitMapper unitMapper,
            ReProjectMapper projectMapper,
            ReCommissionLedgerMapper commissionLedgerMapper,
            RealEstateTradeAndMatchService tradeService,
            RealEstateSecurityService securityService,
            ObjectMapper objectMapper,
            com.saasbasics.platform.common.auth.WorkspacePublisherGuard publishers) {
        this.publishers=publishers;
        this.visitRecordings = visitRecordings;
        this.recommendationMapper = recommendationMapper;
        this.orphanDealMapper = orphanDealMapper;
        this.disputeMapper = disputeMapper;
        this.deficitMapper = deficitMapper;
        this.notificationMapper = notificationMapper;
        this.notificationPrefMapper = notificationPrefMapper;
        this.shareMapper = shareMapper;
        this.opportunityMapper = opportunityMapper;
        this.preferenceMapper = preferenceMapper;
        this.followUpMapper = followUpMapper;
        this.tenantConfigMapper = tenantConfigMapper;
        this.unitMapper = unitMapper;
        this.projectMapper = projectMapper;
        this.commissionLedgerMapper = commissionLedgerMapper;
        this.tradeService = tradeService;
        this.securityService = securityService;
        this.objectMapper = objectMapper;
    }

    // ==================== FR-15 现场分段录音与购房情况总结 ====================

    public VisitRecordingResponse saveVisitRecording(VisitRecordingCreateRequest req) { return visitRecordings.start(req); }
    public VisitRecordingResponse withdrawRecordingConsent(Long recordingId) { return visitRecordings.withdraw(recordingId); }
    public List<VisitRecordingResponse> listVisitRecordings(Long opportunityId) { return visitRecordings.listFor(opportunityId); }

    public PurchaseSituationResponse buildPurchaseSituation(Long opportunityId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = requireOpportunity(tenantId, opportunityId);
        if (!securityService.mayViewOpportunity(opp, actor))
            throw new BizException("FORBIDDEN", "当前岗位无权查看该家庭的购房情况");
        boolean restricted = securityService.isSummaryRestrictedFor(opp, actor.userId());
        if (restricted) {
            return new PurchaseSituationResponse(
                    opp.getId(),
                    opp.getOpportunityCode(),
                    "仅摘要私密机会（" + opp.getOpportunityCode() + "）",
                    true,
                    List.of("仅摘要：已隐藏详细家庭成员与客户原话"),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of("当前处于仅摘要权限，详细客户计划与原话已脱敏隐藏"),
                    List.of(), List.of());
        }

        List<RePreferenceEntity> prefs = preferenceMapper.selectList(new LambdaQueryWrapper<RePreferenceEntity>()
                .eq(RePreferenceEntity::getTenantId, tenantId)
                .eq(RePreferenceEntity::getOpportunityId, opportunityId)
                .eq(RePreferenceEntity::getDeleted, 0));

        List<String> joint = new ArrayList<>();
        List<String> memberReqs = new ArrayList<>();
        Map<String, List<RePreferenceEntity>> byCategory = new LinkedHashMap<>();
        for (RePreferenceEntity p : prefs) {
            String desc = "[" + p.getProposerLabel() + "/" + p.getRequirementLevel() + "] " + p.getContent();
            if (Integer.valueOf(1).equals(p.getIsJointRequirement())) {
                joint.add(desc);
            } else {
                memberReqs.add(desc);
            }
            if (p.getCategory() != null) {
                byCategory.computeIfAbsent(p.getCategory(), k -> new ArrayList<>()).add(p);
            }
        }

        List<SituationConflictItem> conflicts = new ArrayList<>();
        for (Map.Entry<String, List<RePreferenceEntity>> entry : byCategory.entrySet()) {
            if (entry.getValue().size() > 1) {
                RePreferenceEntity first = entry.getValue().get(0);
                RePreferenceEntity last = entry.getValue().get(entry.getValue().size() - 1);
                if (!Objects.equals(first.getContent(), last.getContent())) {
                    conflicts.add(new SituationConflictItem(
                            entry.getKey(),
                            first.getProposerLabel() + "：" + first.getContent(),
                            last.getProposerLabel() + "：" + last.getContent(),
                            "新旧需求并列待确认"));
                }
            }
        }

        List<ReFollowUpEntity> followUps = followUpMapper.selectList(new LambdaQueryWrapper<ReFollowUpEntity>()
                .eq(ReFollowUpEntity::getTenantId, tenantId)
                .eq(ReFollowUpEntity::getOpportunityId, opportunityId)
                .eq(ReFollowUpEntity::getDeleted, 0)
                .orderByDesc(ReFollowUpEntity::getId)
                .last("LIMIT 30"));

        Set<String> evaluatedUnits = new LinkedHashSet<>();
        List<String> nextChecks = new ArrayList<>();
        for (ReFollowUpEntity fu : followUps) {
            if (fu.getUnitLabel() != null && !fu.getUnitLabel().isBlank()) {
                evaluatedUnits.add(fu.getUnitLabel() + (fu.getInterestsAndObjections() != null
                        ? "（" + fu.getInterestsAndObjections() + "）" : ""));
            }
            if (fu.getNextAction() != null && !fu.getNextAction().isBlank()) {
                nextChecks.add(fu.getNextAction());
            }
        }
        List<String> blockers = new ArrayList<>();
        if (opp.getBlockersText() != null && !opp.getBlockersText().isBlank()) {
            blockers.add(opp.getBlockersText());
        }
        if (opp.getBudgetMax() == null) {
            nextChecks.add("待核实明确总价预算上限");
        }

        return new PurchaseSituationResponse(
                opp.getId(), opp.getOpportunityCode(), opp.getTitle(), false,
                joint, memberReqs, conflicts, new ArrayList<>(evaluatedUnits), blockers, nextChecks, visitRecordings.confirmedEvidence(opportunityId));
    }

    // ==================== FR-16 建档即自动推荐（Top-3）与版本失效 ====================

    @Transactional
    public AutoRecommendationResponse autoRecommendTop3(Long opportunityId, String triggerSource) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = opportunityMapper.lockForNeeds(tenantId, opportunityId);
        securityService.requireOpportunityDetails(opp, actor);
        List<ReAiRecommendationEntity> priorActive = recommendationMapper.selectList(
                new LambdaQueryWrapper<ReAiRecommendationEntity>().eq(ReAiRecommendationEntity::getTenantId, tenantId)
                        .eq(ReAiRecommendationEntity::getOpportunityId, opportunityId)
                        .eq(ReAiRecommendationEntity::getStatus, "ACTIVE").orderByDesc(ReAiRecommendationEntity::getId));

        List<RePreferenceEntity> prefs = preferenceMapper.selectList(new LambdaQueryWrapper<RePreferenceEntity>()
                .eq(RePreferenceEntity::getTenantId, tenantId)
                .eq(RePreferenceEntity::getOpportunityId, opportunityId)
                .eq(RePreferenceEntity::getDeleted, 0));

        List<String> questions = new ArrayList<>();
        if (opp.getBudgetMax() == null) {
            questions.add("客户总价预算上限希望控制在多少？");
        }
        if (prefs.isEmpty()) {
            questions.add("家庭成员最优先看重哪个区域板块、学区或地铁通勤条件？");
        }

        var criteria = com.saasbasics.platform.modules.real_estate.dto.ReMatchRequirements.from(opp, prefs, null, null, null);
        questions.addAll(criteria.questions());
        AiMatchUnitResponse match = opp.getBudgetMax() == null && prefs.isEmpty()
                ? new AiMatchUnitResponse(opportunityId, "请先补充购房需求", "", List.of())
                : tradeService.matchUnitsForOpportunity(
                new AiMatchUnitRequest(opportunityId, null, opp.getBudgetMax(), null, null, 3));
        List<AiMatchedUnitItem> top3 = match.candidates().stream().limit(3).toList();

        int needVersion = Objects.requireNonNullElse(opp.getVersion(), 1);
        var inventory = top3.stream().map(item -> java.util.Arrays.asList(item.unit().id(), item.unit().version(), item.unit().priceVersion())).toList();
        for (ReAiRecommendationEntity old : priorActive) {
            List<AiMatchedUnitItem> previous = fromJson(old.getRecommendationsJson(), new TypeReference<>() {});
            if (Objects.equals(old.getNeedVersion(), needVersion) && inventory.equals(previous.stream()
                    .map(item -> java.util.Arrays.asList(item.unit().id(), item.unit().version(), item.unit().priceVersion())).toList())
                    && toJson(questions).equals(old.getFollowUpQuestionsJson())) {
                return toRecommendationResponse(old, previous, questions);
            }
            old.setStatus("SUPERSEDED");
            old.setInvalidReason("已按当前需求或房态重新选房");
            recommendationMapper.updateById(old);
        }
        ReAiRecommendationEntity entity = new ReAiRecommendationEntity();
        entity.setTenantId(tenantId);
        entity.setOpportunityId(opportunityId);
        entity.setNeedVersion(opp.getVersion() != null ? opp.getVersion() : 1);
        entity.setInventoryVersion(inventory.hashCode() & Integer.MAX_VALUE);
        entity.setTriggerSource(triggerSource != null ? triggerSource : "ON_CREATE");
        entity.setStatus("ACTIVE");
        entity.setRecommendationsJson(toJson(top3));
        entity.setFollowUpQuestionsJson(toJson(questions));
        entity.setCreatedAt(LocalDateTime.now());
        recommendationMapper.insert(entity);
        if (!top3.isEmpty()) recommendationMapper.linkUnits(tenantId, entity.getId(), top3.stream().map(i -> i.unit().id()).toList());

        return toRecommendationResponse(entity, top3, questions);
    }

    @Transactional
    public int invalidateRecommendationsOnInventoryChange(Long opportunityId, String reason) {
        AuthPrincipal actor = requirePrincipal();
        List<ReAiRecommendationEntity> list = recommendationMapper.selectList(new LambdaQueryWrapper<ReAiRecommendationEntity>()
                .eq(ReAiRecommendationEntity::getTenantId, actor.tenantId())
                .eq(ReAiRecommendationEntity::getOpportunityId, opportunityId)
                .eq(ReAiRecommendationEntity::getStatus, "ACTIVE"));
        for (ReAiRecommendationEntity r : list) {
            r.setStatus("INVALIDATED");
            r.setInvalidReason(reason);
            recommendationMapper.updateById(r);
        }
        return list.size();
    }

    public List<AutoRecommendationResponse> listRecommendations(Long opportunityId) {
        AuthPrincipal actor = requirePrincipal();
        ReOpportunityEntity opp = requireOpportunity(actor.tenantId(), opportunityId);
        securityService.requireOpportunityDetails(opp, actor);
        return recommendationMapper.selectList(new LambdaQueryWrapper<ReAiRecommendationEntity>()
                        .eq(ReAiRecommendationEntity::getTenantId, actor.tenantId())
                        .eq(ReAiRecommendationEntity::getOpportunityId, opportunityId)
                        .orderByDesc(ReAiRecommendationEntity::getId)
                        .last("LIMIT 20"))
                .stream()
                .map(r -> currentRecommendation(opp, r))
                .toList();
    }

    private AutoRecommendationResponse currentRecommendation(ReOpportunityEntity opp, ReAiRecommendationEntity record) {
        List<AiMatchedUnitItem> items = fromJson(record.getRecommendationsJson(), new TypeReference<>() {});
        List<String> questions = fromJson(record.getFollowUpQuestionsJson(), new TypeReference<>() {});
        if ("ACTIVE".equals(record.getStatus()) && !items.isEmpty()) {
            var ids = items.stream().map(i -> i.unit().id()).toList();
            var live = availableFor(opp, ids).stream().collect(java.util.stream.Collectors.toMap(ReUnitEntity::getId, u -> u));
            if (items.stream().anyMatch(i -> !live.containsKey(i.unit().id())
                    || !Objects.equals(live.get(i.unit().id()).getVersion(), i.unit().version()))) {
                record.setStatus("INVALIDATED");
                record.setInvalidReason("需求、房态或核验时效已变化，请重新选房");
            }
        }
        return toRecommendationResponse(record, items, questions);
    }

    private List<ReUnitEntity> availableFor(ReOpportunityEntity opp, List<Long> ids) {
        if (ids == null || ids.isEmpty()) return List.of();
        return unitMapper.searchCandidateUnits(opp.getTenantId(), null, tradeService.matchRequirements(opp, null), ids, ids.size());
    }

    // ==================== FR-05 免登录外客选房短链页（手机尾号核验+水印+撤回） ====================

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public ShareGrantResponse createPublicShare(PublicShareCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        if (teamProgress!=null) teamProgress.checkTeamAction(actor,null,false);
        RealEstateRoleAccess.require(actor,"query");
        RealEstateRoleAccess.require(actor,"share","trade");
        if (!publishers.activePublisher(actor.tenantId(),actor.userId(),true))
            throw new BizException("SHARE_REVOKED", "当前空间或分享权限已失效");
        // Serialize both regular and channel issues with changes of ownership and saved selection.
        ReOpportunityEntity opportunity = opportunityMapper.lockForNeeds(actor.tenantId(),req.opportunityId());
        securityService.requireOpportunityDetails(opportunity, actor);
        if (!shareableBy(opportunity,actor.userId()))
            throw new BizException("SHARE_RESTRICTED","当前客户未授权对外分享");
        if (req.unitIds() == null || req.unitIds().isEmpty() || req.unitIds().size() > 20
                || req.recipientPhoneLast4() == null || !req.recipientPhoneLast4().matches("[0-9]{4}")
                || req.unitIds().stream().anyMatch(Objects::isNull)) {
            throw new BizException("SHARE_STOCK_CHANGED", "请核对受邀人尾号和所选房号，部分房源已不符合客户条件或库存待核");
        }
        var stock = availableFor(opportunity, req.unitIds());
        if (stock.size() != req.unitIds().size())
            throw new BizException("SHARE_STOCK_CHANGED", "部分房源已不符合客户条件或库存待核");
        if (opportunity.getFamilyId()!=null && opportunityMapper.countRestrictedShareRecipients(actor.tenantId(),opportunity.getFamilyId(),req.recipientPhoneLast4())>0)
            throw new BizException("CUSTOMER_DND_ACTIVE","受邀客户已设置勿扰，请保留内部选房记录");
        ReShareGrantEntity share = new ReShareGrantEntity();
        share.setTenantId(actor.tenantId());
        share.setOpportunityId(req.opportunityId());
        share.setCreatorUserId(actor.userId());
        share.setShareToken("PUB-" + UUID.randomUUID().toString().replace("-", ""));
        share.setRecipientPhoneLast4(req.recipientPhoneLast4().trim());
        share.setUnitIdsJson(toJson(req.unitIds()));
        share.setIncludeTour(req.includeTour()?1:0);
        share.setFeedbackScope("ADVISOR_ONLY");
        share.setDisclaimerText(DEFAULT_DISCLAIMER);
        share.setRevoked(0);
        share.setExpiresAt((req.expiresAt() != null ? req.expiresAt() : LocalDateTime.now().plusDays(7)).withNano(0));
        if (!share.getExpiresAt().isAfter(LocalDateTime.now()))
            throw new BizException("SHARE_REVOKED", "请核对分享有效期");
        share.setCreatedAt(LocalDateTime.now());
        share.setPublicStockHash(RealEstateShareIssue.stockHash(stock));
        if (req.channel()!=null || req.selectionRevision()!=null || req.prices()!=null) channelFeedback.bind(share,req);
        RealEstateShareIssue.identify(share,req);
        var prior = shareMapper.issued(actor.tenantId(),actor.userId(),share.getIssueKey());
        if (prior != null) {
            if (!share.getIssueHash().equals(prior.getIssueHash()))
                throw new BizException("IDEMPOTENCY_CONFLICT", "发卡请求编号已用于其他内容，请核对原卡片");
            if (req.requestId()==null && !prior.getExpiresAt().isAfter(LocalDateTime.now())) {
                // An old client has no way to start a fresh issue after the previous card's lifetime.
                shareMapper.update(null,new LambdaUpdateWrapper<ReShareGrantEntity>()
                        .eq(ReShareGrantEntity::getTenantId,actor.tenantId())
                        .eq(ReShareGrantEntity::getCreatorUserId,actor.userId())
                        .eq(ReShareGrantEntity::getId,prior.getId())
                        .eq(ReShareGrantEntity::getIssueKey,share.getIssueKey())
                        .le(ReShareGrantEntity::getExpiresAt,LocalDateTime.now())
                        .set(ReShareGrantEntity::getIssueKey,null));
            } else {
                if (!Integer.valueOf(0).equals(prior.getRevoked()) || prior.getChannelRevokedAt()!=null
                        || !prior.getExpiresAt().isAfter(LocalDateTime.now()))
                    throw new BizException("SHARE_REVOKED","原卡片或授权已失效，请重新核对后再发卡");
                if (!share.getPublicStockHash().equals(prior.getPublicStockHash()))
                    throw new BizException("SHARE_STOCK_CHANGED","房态或价格已变动，请重新选房");
                if (prior.getSelectionChannel()!=null) channelFeedback.requireCurrent(prior);
                return toShareResponse(prior);
            }
        }
        try {
            shareMapper.insert(share);
        } catch (DuplicateKeyException collision) {
            // Two different opportunities can race for the same explicit request ID.
            throw new BizException("IDEMPOTENCY_CONFLICT", "发卡请求编号已使用，请核对原卡片");
        }
        return toShareResponse(share);
    }

    @Transactional
    public PublicShareGuestViewResponse viewGuestShare(String token, String phoneLast4) {
        return viewGuestShare(token,phoneLast4,null);
    }

    @Transactional
    public PublicShareGuestViewResponse viewGuestShare(String token, String phoneLast4, String device) {
        ReShareGrantEntity share;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-public-share-view")) {
            share = validatePublicShareAccess(token, phoneLast4, false);
        }
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                share.getTenantId(), "public_share", 0L)) {
            if (share.getSelectionChannel()!=null) channelFeedback.requireCurrent(share);
            List<Long> unitIds = fromJson(share.getUnitIdsJson(), new TypeReference<>() {});
            List<PublicShareUnitCard> cards = new ArrayList<>();
            ReOpportunityEntity opportunity = requireOpportunity(share.getTenantId(), share.getOpportunityId());
            // Keep the advisor's comparison baseline even when the matching order changes.
            var current = new java.util.HashMap<Long, ReUnitEntity>();
            var stock = availableFor(opportunity, unitIds);
            requireCurrentPublicStock(share,unitIds,stock);
            for (var unit : stock) current.put(unit.getId(),unit);
            for (Long unitId : new java.util.LinkedHashSet<>(unitIds)) {
                var u = current.get(unitId);
                if (u == null) continue;
                ReProjectEntity p = projectMapper.selectById(u.getProjectId());
                String fpImg = null;
                String fpName = null;
                if (floorPlanMapper != null && u.getProjectId() != null && u.getLayoutText() != null && !u.getLayoutText().isBlank()) {
                    ReProjectFloorPlanEntity fp = floorPlanMapper.selectOne(new LambdaQueryWrapper<ReProjectFloorPlanEntity>()
                            .select(ReProjectFloorPlanEntity::getId, ReProjectFloorPlanEntity::getLayoutName, ReProjectFloorPlanEntity::getImageUrl)
                            .eq(ReProjectFloorPlanEntity::getTenantId, share.getTenantId())
                            .eq(ReProjectFloorPlanEntity::getProjectId, u.getProjectId())
                            .eq(ReProjectFloorPlanEntity::getRoomStructure, u.getLayoutText())
                            .eq(ReProjectFloorPlanEntity::getDeleted, 0)
                            .last("LIMIT 1"));
                    if (fp != null) {
                        fpImg = fp.getImageUrl();
                        fpName = fp.getLayoutName();
                    }
                }
                cards.add(new PublicShareUnitCard(
                        u.getId(), p != null ? p.getProjectName() : "", u.getUnitLabel(),
                        u.getLayoutText(), u.getAreaSqm(), u.getTotalPrice(),
                        shareMapper.approvedBenefits(share.getTenantId(), share.getOpportunityId(), u.getId(), u.getPriceVersion())
                                .stream().map(q -> RealEstateCustomerBenefits.label(objectMapper, q)).filter(label -> !label.isEmpty()).distinct().toList(),
                        fpImg, fpName, u.getCurrency()));
            }
            String watermark = "天枢外客选房只读页 · 尾号" + share.getRecipientPhoneLast4() + " · 严禁外传";
            String author = RealEstateShareFeedback.deviceKey(share.getShareToken(),device);
            var notes = RealEstateShareFeedback.visible(objectMapper, share, false, author);
            var familyLinks = shareMapper.selectList(new LambdaQueryWrapper<ReShareGrantEntity>()
                    .eq(ReShareGrantEntity::getTenantId,share.getTenantId())
                    .eq(ReShareGrantEntity::getOpportunityId,share.getOpportunityId())
                    .ne(ReShareGrantEntity::getId,share.getId()).eq(ReShareGrantEntity::getRevoked,0)
                    .gt(ReShareGrantEntity::getExpiresAt,LocalDateTime.now())
                    .isNotNull(ReShareGrantEntity::getRecipientPhoneLast4).isNotNull(ReShareGrantEntity::getMemberFeedbackJson));
            var sharedRooms = new HashSet<>(unitIds);
            for (var link : familyLinks) {
                List<Long> otherRooms = fromJson(link.getUnitIdsJson(),new TypeReference<>() {});
                if (sharedRooms.equals(new HashSet<>(otherRooms)))
                    notes.addAll(RealEstateShareFeedback.visible(objectMapper,link,false,null));
            }
            String visibleFeedback = RealEstateShareFeedback.writeVisible(objectMapper,notes);
            var me=author==null?null:RealEstateShareFeedback.entries(objectMapper,share).get(author);
            var notices=me==null || me.get("memberRef")==null ? List.<ReShareGrantMapper.GuestNotice>of():
                    shareMapper.guestNotices(share.getTenantId(),share.getId(),me.get("memberRef"),me.get("requestRef"));
            return new PublicShareGuestViewResponse(
                    share.getShareToken(),
                    watermark,
                    share.getDisclaimerText() != null ? share.getDisclaimerText() : DEFAULT_DISCLAIMER,
                    notes.stream().filter(note -> "true".equals(note.get("mine"))).map(note -> note.get("scope")).findFirst().orElse("ADVISOR_ONLY"),
                    visibleFeedback,
                    cards,
                    Integer.valueOf(1).equals(share.getIncludeTour()) ?
                        guestTour.scenes(share.getTenantId(),cards.stream().map(card->current.get(card.unitId())).toList()) : List.of(),notices,
                    share.getSelectionChannel(),author!=null && author.equals(share.getChannelMemberDigest())
                            && share.getChannelGrantedAt()!=null && share.getChannelRevokedAt()==null);
        }
    }

    private void requireCurrentPublicStock(ReShareGrantEntity share, List<Long> ids, List<ReUnitEntity> stock) {
        boolean channel = share.getSelectionChannel()!=null;
        boolean legacy = share.getPublicStockHash()==null;
        // Earlier channel cards already carry the price and version snapshot checked in requireCurrent.
        if (legacy && channel && stock.size()==ids.size()) return;
        // For a pre-migration regular card, use inventory history and the original live-room filter.
        // Only live units are rendered. The change log rejects any post-issue change,
        // including withdrawals. A missing issue timestamp is rejected by changedSince.
        if (legacy && !channel && !ids.isEmpty()
                && !shareMapper.changedSince(share.getTenantId(),ids,share.getCreatedAt())) return;
        if (!channel && stock.isEmpty() && !ids.isEmpty()) {
            // The original regular-card protocol keeps the conversation after signing, with no quote.
            var signed = unitMapper.selectCount(new LambdaQueryWrapper<ReUnitEntity>()
                    .eq(ReUnitEntity::getTenantId,share.getTenantId())
                    .eq(ReUnitEntity::getDeleted,0).eq(ReUnitEntity::getUnitStatus,"SIGNED")
                    .in(ReUnitEntity::getId,ids));
            if (signed==ids.size()) return;
        }
        if (legacy || ids.isEmpty() || stock.size()!=ids.size()
                || !share.getPublicStockHash().equals(RealEstateShareIssue.stockHash(stock)))
            throw new BizException("SHARE_STOCK_CHANGED","房态或价格已变动，请联系顾问重新分享");
    }

    @Transactional
    public PublicShareGuestViewResponse submitGuestFeedback(String token, PublicShareGuestFeedbackRequest req) {
        return submitGuestFeedback(token,req,null);
    }

    @Transactional
    public PublicShareGuestViewResponse submitGuestFeedback(String token, PublicShareGuestFeedbackRequest req, String device) {
        String scope = req.feedbackScope().trim().toUpperCase(Locale.ROOT);
        if (!Set.of("SELF_ONLY", "ADVISOR_ONLY", "GROUP").contains(scope)) {
            throw new BizException("INVALID_FEEDBACK_SCOPE", "无效的意见共享范围");
        }
        ReShareGrantEntity share;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-public-share-feedback-resolve")) {
            share = validatePublicShareAccess(token, req.phoneLast4(), true);
        }
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                share.getTenantId(), "public_share", 0L)) {
            if (req.memberFeedbackJson() == null || req.memberFeedbackJson().isBlank() || req.memberFeedbackJson().length() > 4096)
                throw new BizException("INVALID_FEEDBACK", "请输入选房意见，最多 4000 字");
            Map<String, Map<String, String>> entries = RealEstateShareFeedback.entries(objectMapper,share);
            var grantedAt = share.getChannelGrantedAt();
            var revokedAt = share.getChannelRevokedAt();
            if (share.getSelectionChannel()!=null) {
                channelFeedback.recordConsent(share,device,scope,req.allowChannelFeedback());
            } else if (Boolean.TRUE.equals(req.allowChannelFeedback())) {
                throw new BizException("SELECTION_CHANNEL","请使用已绑定原选盘方案的微信或企微卡片");
            }
            String memberKey = RealEstateShareFeedback.deviceKey(share.getShareToken(),device);
            if (memberKey == null) memberKey = "legacy-" + req.phoneLast4().trim();
            if (!entries.containsKey(memberKey) && entries.size() >= 80) throw new BizException("FEEDBACK_LIMIT", "此清单的反馈人数已满，请联系顾问");
            Map<String, String> entry = new LinkedHashMap<>();
            if (device!=null && RealEstateShareFeedback.deviceKey(share.getShareToken(),device)!=null) {
                entry.put("memberRef",entries.getOrDefault(memberKey,Map.of()).getOrDefault("memberRef",java.util.UUID.randomUUID().toString()));
                entry.put("requestRef",java.util.UUID.randomUUID().toString());
            }
            entry.put("scope", scope);
            entry.put("payload", req.memberFeedbackJson());
            if (!"SELF_ONLY".equals(scope)) {
                entry.put("receivedAt", LocalDateTime.now().toString());
                try {
                    var payload = objectMapper.readTree(req.memberFeedbackJson());
                    if (payload!=null && payload.hasNonNull("visitAt")) {
                        if (!"ADVISOR_ONLY".equals(scope) || !payload.path("revisit").asBoolean() || !entry.containsKey("memberRef"))
                            throw new BizException("VISIT_SCOPE","请选择仅顾问可见，并在本浏览器中提交复看意愿");
                        List<Long> unitIds=fromJson(share.getUnitIdsJson(),new TypeReference<>() {});
                        if (unitIds==null || !unitIds.contains(payload.path("visitUnit").asLong(-1)))
                            throw new BizException("VISIT_ROOM","请在本选房单内选择房源");
                        try {
                            var at=LocalDateTime.parse(payload.path("visitAt").asText());
                            if (!at.isAfter(LocalDateTime.now()) || at.isAfter(LocalDateTime.now().plusDays(90)))
                                throw new BizException("VISIT_TIME","请在未来 90 天内选一个时间");
                        } catch(java.time.DateTimeException bad) { throw new BizException("VISIT_TIME","请核对复看时间"); }
                    }
                    boolean activity=payload!=null && "ADVISOR_ONLY".equals(scope)
                            && payload.path("shareActivity").isBoolean() && payload.path("shareActivity").booleanValue();
                    if (payload instanceof com.fasterxml.jackson.databind.node.ObjectNode obj && !activity
                            && (obj.has("interest") || obj.has("shareActivity"))) {
                        obj.remove(List.of("interest","shareActivity"));
                        entry.put("payload",toJson(obj));
                    }
                    if (payload != null && (payload.hasNonNull("room") || payload.path("reactions").size() > 0
                            || payload.hasNonNull("visitAt") || activity && payload.path("interest").size()>0)) {
                        List<Long> ids = fromJson(share.getUnitIdsJson(), new TypeReference<>() {});
                        if (ids != null && !ids.isEmpty()) {
                            var rooms = shareMapper.sharedRooms(share.getTenantId(),ids).stream()
                                    .filter(r -> r.unitLabel() != null && (r.unitLabel().equals(payload.path("room").asText())
                                            || payload.path("reactions").has(r.unitLabel())
                                            || activity && payload.path("interest").has(r.id().toString())
                                            || r.id().equals(payload.path("visitUnit").asLong(-1)))).toList();
                            entry.put("rooms",toJson(rooms));
                        }
                    }
                } catch (JsonProcessingException legacyText) {
                    // Plain-text feedback has no room selections.
                }
            }
            // A dropped acknowledgement must not move the customer's request or detach an advisor's reply.
            var previous = entries.get(memberKey);
            if (!RealEstateShareFeedback.sameSubmission(objectMapper,previous,entry)) {
                entries.put(memberKey, entry);
                share.setFeedbackScope(scope);
                String encoded = toJson(entries);
                if (encoded.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 65535)
                    throw new BizException("FEEDBACK_LIMIT","此清单的反馈已满，请联系顾问");
                share.setMemberFeedbackJson(encoded);
                shareMapper.updateById(share);
            } else if (!Objects.equals(grantedAt,share.getChannelGrantedAt())
                    || !Objects.equals(revokedAt,share.getChannelRevokedAt())) {
                shareMapper.updateById(share);
            }
        }
        return viewGuestShare(token, req.phoneLast4(),device);
    }

    private static boolean shareableBy(ReOpportunityEntity opportunity,Long user) {
        return user!=null && Objects.equals(opportunity.getOwnerUserId(),user)
                && !Integer.valueOf(1).equals(opportunity.getInPool())
                && !"SUMMARY_ONLY".equalsIgnoreCase(opportunity.getVisibilityScope());
    }

    private ReShareGrantEntity validatePublicShareAccess(String token, String phoneLast4, boolean lock) {
        ReShareGrantEntity share = shareMapper.selectOne(new LambdaQueryWrapper<ReShareGrantEntity>()
                .eq(ReShareGrantEntity::getShareToken, token.trim())
                .last(lock ? "FOR UPDATE" : "LIMIT 1"));
        if (share == null || !Objects.equals(share.getShareToken(),token.trim()) || Integer.valueOf(1).equals(share.getRevoked())
                || (share.getExpiresAt() != null && !share.getExpiresAt().isAfter(LocalDateTime.now()))) {
            throw new BizException("SHARE_REVOKED", "选房分享链接已撤回或已失效");
        }
        if (share.getRecipientPhoneLast4() == null || !share.getRecipientPhoneLast4().matches("[0-9]{4}"))
            throw new BizException("SHARE_REISSUE", "此旧清单未绑定受邀客户，请联系顾问重新生成分享");
        if (phoneLast4 == null || !share.getRecipientPhoneLast4().equals(phoneLast4.trim())) {
            throw new BizException("SHARE_PHONE_VERIFY_FAILED", "受邀人手机尾号核验未通过");
        }
        // Limit the privileged lookup to the opaque token. Do not trust the
        // original grant for current employment, sharing rights or ownership.
        try (var scope=TenantAccessContextHolder.openTenant(share.getTenantId(),"public_share",0L)) {
            if (share.getCreatorUserId()==null || !publishers.activePublisher(share.getTenantId(),share.getCreatorUserId(),true))
                throw new BizException("SHARE_REVOKED","发布权限已失效，请联系顾问重新确认");
            var opportunity=requireOpportunity(share.getTenantId(),share.getOpportunityId());
            if (!shareableBy(opportunity,share.getCreatorUserId())
                    || (opportunity.getFamilyId()!=null && opportunityMapper.countRestrictedShareRecipients(
                            share.getTenantId(),opportunity.getFamilyId(),share.getRecipientPhoneLast4())>0))
                throw new BizException("SHARE_REVOKED","客户授权或归属已变化，请联系顾问重新确认");
        }
        return share;
    }

    // ==================== FR-09 外部无主成交暂存池与认领审批 ====================

    @Transactional
    public OrphanDealResponse importOrphanDeal(OrphanDealImportRequest req) {
        AuthPrincipal actor = requirePrincipal();
        var project=projectMapper.selectById(req.projectId());
        if(project==null || !actor.tenantId().equals(project.getTenantId()) || Integer.valueOf(1).equals(project.getDeleted()))
            throw new BizException("PROJECT_NOT_FOUND","请选择当前企业的成交项目");
        ReOrphanDealEntity deal = new ReOrphanDealEntity();
        deal.setTenantId(actor.tenantId());
        deal.setProjectId(req.projectId());
        deal.setExternalDealRef(req.externalDealRef().trim());
        deal.setBuyerMaskedName(req.buyerMaskedName());
        deal.setUnitLabel(req.unitLabel().trim());
        deal.setDealAmount(req.dealAmount());
        deal.setClaimStatus("UNCLAIMED");
        deal.setCreatedAt(LocalDateTime.now());
        deal.setUpdatedAt(LocalDateTime.now());
        orphanDealMapper.insert(deal);
        return toOrphanResponse(deal);
    }

    @Transactional
    public OrphanDealResponse claimOrphanDeal(Long orphanDealId, OrphanDealClaimRequest req) {
        AuthPrincipal actor = requirePrincipal();
        ReOrphanDealEntity deal = requireOrphanDeal(actor.tenantId(), orphanDealId);
        if (!"UNCLAIMED".equals(deal.getClaimStatus()) && !"REJECTED".equals(deal.getClaimStatus())) {
            throw new BizException("ORPHAN_DEAL_CLAIMED", "该外部无主成交已在认领或已核准");
        }
        securityService.requireOpportunityDetails(requireOpportunity(actor.tenantId(),req.opportunityId()),actor);
        deal.setClaimUserId(actor.userId());
        deal.setClaimOpportunityId(req.opportunityId());
        deal.setClaimEvidence(req.claimEvidence());
        deal.setClaimStatus("CLAIM_PENDING");
        deal.setApprovedBy(null);
        deal.setUpdatedAt(LocalDateTime.now());
        orphanDealMapper.update(deal,new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<ReOrphanDealEntity>()
                .eq(ReOrphanDealEntity::getTenantId,actor.tenantId()).eq(ReOrphanDealEntity::getId,orphanDealId)
                .set(ReOrphanDealEntity::getApprovedBy,null));
        return toOrphanResponse(deal);
    }

    @Transactional
    public OrphanDealResponse approveOrphanClaim(Long orphanDealId, boolean approved) {
        AuthPrincipal actor = requirePrincipal();
        ReOrphanDealEntity deal = requireOrphanDeal(actor.tenantId(), orphanDealId);
        RealEstateRoleAccess.require(actor,"team");
        var grant=reviewableClaims(actor,List.of(deal)).get(deal.getId());
        if (grant==null)
            throw new BizException("FORBIDDEN","此认领的申请人与购房机会不在当前岗位可复核范围内");
        String decision=approved?"APPROVED":"REJECTED";
        if(decision.equals(deal.getClaimStatus()))return toOrphanResponse(deal,grant);
        if(!"CLAIM_PENDING".equals(deal.getClaimStatus()))throw new BizException("CLAIM_STATE","请先提交有效的认领申请");
        deal.setClaimStatus(decision);
        deal.setApprovedBy(actor.userId());
        deal.setUpdatedAt(LocalDateTime.now());
        orphanDealMapper.updateById(deal);
        return toOrphanResponse(deal,grant);
    }

    private Map<Long,ReOrphanDealMapper.ReviewGrant> reviewableClaims(AuthPrincipal actor,List<ReOrphanDealEntity> rows){
        if(!RealEstateRoleAccess.has(actor,"team"))return Map.of();
        var ids=rows.stream().filter(row->row.getClaimOpportunityId()!=null && row.getClaimUserId()!=null)
                .map(ReOrphanDealEntity::getId).toList();
        if(ids.isEmpty())return Map.of();
        return orphanDealMapper.reviewGrants(actor.tenantId(),ids,financialAccess.scope(actor)).stream()
                .collect(java.util.stream.Collectors.toMap(ReOrphanDealMapper.ReviewGrant::id,g->g));
    }

    public List<OrphanDealResponse> listOrphanDeals(Long projectId) {
        return listOrphanDeals(projectId, null);
    }

    public List<OrphanDealResponse> listOrphanDeals(Long projectId, Long recordId) {
        AuthPrincipal actor = requirePrincipal();
        LambdaQueryWrapper<ReOrphanDealEntity> qw = new LambdaQueryWrapper<ReOrphanDealEntity>()
                .eq(ReOrphanDealEntity::getTenantId, actor.tenantId())
                .eq(recordId != null, ReOrphanDealEntity::getId,recordId);
        if (projectId != null) {
            qw.eq(ReOrphanDealEntity::getProjectId, projectId);
        }
        var rows=orphanDealMapper.selectList(qw.orderByDesc(ReOrphanDealEntity::getId).last("LIMIT 100"));
        var reviewable=reviewableClaims(actor,rows);
        return rows.stream().map(row->toOrphanResponse(row,reviewable.get(row.getId()))).toList();
    }

    // ==================== FR-12 / U22 佣金异议 & 阶梯退佣个人欠款台账 ====================

    @Transactional
    public CommissionDisputeResponse createCommissionDispute(CommissionDisputeCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReCommissionLedgerEntity ledger = commissionLedgerMapper.selectById(req.ledgerId());
        if (ledger == null || !tenantId.equals(ledger.getTenantId())) {
            throw new BizException("LEDGER_NOT_FOUND", "分佣明细不存在");
        }
        if (!Objects.equals(ledger.getBeneficiaryUserId(),actor.userId()))
            throw new BizException("FORBIDDEN", "只能对本人的佣金明细提出异议");
        LocalDateTime now = LocalDateTime.now();
        ReCommissionDisputeEntity d = new ReCommissionDisputeEntity();
        d.setTenantId(tenantId);
        d.setLedgerId(ledger.getId());
        d.setOrderId(ledger.getOrderId());
        d.setAppellantUserId(actor.userId());
        d.setReasonCode(req.reasonCode().trim().toUpperCase(Locale.ROOT));
        d.setDetailText(req.detailText().trim());
        d.setDisputeStatus("OPEN");
        d.setSlaDueAt(now.plusDays(3));
        d.setCreatedAt(now);
        d.setUpdatedAt(now);
        disputeMapper.insert(d);
        return toDisputeResponse(d);
    }

    @Transactional
    public CommissionDisputeResponse resolveCommissionDispute(Long disputeId, CommissionDisputeResolveRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReCommissionDisputeEntity d = disputeMapper.selectOne(new LambdaQueryWrapper<ReCommissionDisputeEntity>()
                .eq(ReCommissionDisputeEntity::getTenantId, tenantId).eq(ReCommissionDisputeEntity::getId, disputeId).last("FOR UPDATE"));
        if (d == null || !tenantId.equals(d.getTenantId())) {
            throw new BizException("DISPUTE_NOT_FOUND", "佣金异议单不存在");
        }
        if (Objects.equals(d.getAppellantUserId(), actor.userId())) {
            throw new BizException("SELF_DISPUTE_RESOLVE_FORBIDDEN", "佣金异议申请人不可自审自批，须由财务或主管独立复核");
        }
        financialAccess.order(actor,d.getOrderId());
        if (!"OPEN".equals(d.getDisputeStatus())) throw new BizException("DISPUTE_CLOSED", "该异议已经复核，请查看处理记录");
        if (req.upheld() && req.adjustmentDelta() != null && req.adjustmentDelta().signum() != 0)
            RealEstateRoleAccess.require(actor, "commission_adjust");
        Long adjId = null;
        if (req.upheld() && req.adjustmentDelta() != null && req.adjustmentDelta().compareTo(BigDecimal.ZERO) != 0) {
            ReCommissionLedgerEntity orig = commissionLedgerMapper.selectById(d.getLedgerId());
            if (orig != null) {
                ReCommissionLedgerEntity adj = new ReCommissionLedgerEntity();
                adj.setTenantId(tenantId);
                adj.setOrderId(orig.getOrderId());
                adj.setProjectId(orig.getProjectId());
                adj.setBeneficiaryUserId(orig.getBeneficiaryUserId());
                adj.setContributionRole(orig.getContributionRole());
                adj.setLedgerType("ADJUSTMENT");
                adj.setBaseAmount(orig.getBaseAmount());
                adj.setSplitPct(orig.getSplitPct());
                adj.setCommissionAmount(req.adjustmentDelta());
                adj.setCurrency(orig.getCurrency());
                adj.setSettlementMonth(req.settlementMonth() != null && !req.settlementMonth().isBlank()
                        ? req.settlementMonth().trim()
                        : java.time.YearMonth.now().toString());
                var sourceOrder=accountingOrders.selectById(orig.getOrderId());
                adj.setSettlementMonth(postingPeriods.forPosting(tenantId,sourceOrder.getReceivingLegalEntity(),adj.getSettlementMonth()));
                adj.setSourceLedgerId(orig.getId());
                adj.setSettlementStatus("ADJUSTED");
                adj.setNote("佣金异议 #" + disputeId + " 财务复核调账");
                adj.setCreatedAt(LocalDateTime.now());
                commissionLedgerMapper.insert(adj);
                adjId = adj.getId();
            }
        }
        d.setDisputeStatus(req.upheld() ? "UPHELD_ADJUSTED" : "REJECTED");
        d.setFinanceReply(req.financeReply());
        d.setAdjustmentLedgerId(adjId);
        d.setResolvedBy(actor.userId());
        d.setUpdatedAt(LocalDateTime.now());
        disputeMapper.updateById(d);
        return toDisputeResponse(d);
    }

    public List<CommissionDisputeResponse> listMyCommissionDisputes() {
        AuthPrincipal actor = requirePrincipal();
        RealEstateRoleAccess.require(actor,"commission_self","commission_review","commission_adjust");
        return commissionLedgerMapper.disputes(actor.tenantId(),RealEstateRoleAccess.has(actor,"commission_review","commission_adjust"),financialAccess.scope(actor))
                .stream().map(this::toDisputeResponse).toList();
    }

    /**
     * U22 累计阶梯跳档退佣回算：前两套已发佣金绝不篡改原已发凭证；
     * 计算因累计套数跌回低档产生的退佣差额，写入个人待抵扣负向欠款台账。
     */
    public PersonalDeficitLedgerResponse recalculateTierAndCreateDeficit(TierRollbackRecalcRequest req) {
        return tiers.rollback(req);
    }

    public List<PersonalDeficitLedgerResponse> listPersonalDeficits(Long beneficiaryUserId) {
        AuthPrincipal actor = requirePrincipal();
        RealEstateRoleAccess.require(actor,"commission_self","commission_review","commission_adjust");
        boolean team=RealEstateRoleAccess.has(actor,"commission_review","commission_adjust");
        if (!team && beneficiaryUserId!=null && !beneficiaryUserId.equals(actor.userId())) throw new BizException("FORBIDDEN","只可查看本人佣金欠款");
        return commissionLedgerMapper.deficits(actor.tenantId(),beneficiaryUserId,team,financialAccess.scope(actor))
                .stream().map(this::toDeficitResponse).toList();
    }

    // ==================== FR-19 统一通知路由（去重、隐私脱敏与未读超时升级经理） ====================

    @Transactional
    public NotificationRouteResponse dispatchNotification(NotificationDispatchRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        long oppId = req.opportunityId() != null ? req.opportunityId() : 0L;
        int bizVer = req.bizVersion() != null ? req.bizVersion() : 1;
        String eventType = req.eventType().trim().toUpperCase(Locale.ROOT);

        ReNotificationRouteEntity dup = notificationMapper.selectOne(new LambdaQueryWrapper<ReNotificationRouteEntity>()
                .eq(ReNotificationRouteEntity::getTenantId, tenantId)
                .eq(ReNotificationRouteEntity::getEventType, eventType)
                .eq(ReNotificationRouteEntity::getTargetUserId, req.targetUserId())
                .eq(ReNotificationRouteEntity::getOpportunityId, oppId)
                .eq(ReNotificationRouteEntity::getBizVersion, bizVer)
                .last("LIMIT 1"));
        if (dup != null) {
            return toNotifResponse(dup);
        }

        if(!notificationMapper.recipientExists(tenantId,req.targetUserId()))throw new BizException("NOTIFICATION_RECIPIENT","通知接收人不在当前企业");
        String title=req.title();
        String body = req.body();
        if (oppId > 0) {
            ReOpportunityEntity opp = opportunityMapper.selectById(oppId);
            if(opp==null || !tenantId.equals(opp.getTenantId()))throw new BizException("OPPORTUNITY_NOT_FOUND","通知关联的机会不存在");
            if ("SUMMARY_ONLY".equals(opp.getVisibilityScope()) || securityService.isSummaryRestrictedFor(opp, req.targetUserId())) {
                title="购房事项有更新";
                body = "[隐私脱敏] 机会 #" + opp.getOpportunityCode() + " 发生业务节点更新，请按摘要查看";
            }
        }

        LocalDateTime now = LocalDateTime.now();
        ReNotificationRouteEntity notif = new ReNotificationRouteEntity();
        notif.setTenantId(tenantId);
        notif.setEventType(eventType);
        notif.setTargetUserId(req.targetUserId());
        notif.setOpportunityId(oppId);
        notif.setBizVersion(bizVer);
        notif.setTitle(title);
        notif.setSanitizedBody(body);
        boolean critical=req.critical() || Set.of("HOLD_EXPIRING","SIGN_DEADLINE","DELEGATE_ASSIGNED").contains(eventType);
        notif.setCriticalFlag(critical ? 1 : 0);
        notif.setReadFlag(0);
        notif.setEscalated(0);
        // The scheduler resolves the actual reporting line from IAM when the deadline is reached.
        int hours = req.escalateAfterHours() != null ? req.escalateAfterHours() : 2;
        notif.setEscalateDeadlineAt(critical ? now.plusHours(Math.max(0,Math.min(hours,168))) : null);
        notif.setCreatedAt(now);
        notificationMapper.insertOnce(notif);
        return toNotifResponse(notificationMapper.readIdentity(notif));
    }

    @Transactional
    public NotificationRouteResponse markNotificationRead(Long notifId) {
        AuthPrincipal actor = requirePrincipal();
        ReNotificationRouteEntity n = notificationMapper.selectById(notifId);
        if (n==null || !actor.tenantId().equals(n.getTenantId()) || !actor.userId().equals(n.getTargetUserId()))
            throw new BizException("NOTIFICATION_NOT_FOUND","本人收件箱中没有这条提醒");
        notificationMapper.readOwn(actor.tenantId(),notifId,actor.userId());
        return listMyNotifications(notifId,null,false).getFirst();
    }

    @Scheduled(fixedDelay = 300000)
    @Transactional
    public int escalateOverdueCriticalNotifications() {
        LocalDateTime now = LocalDateTime.now();
        List<ReNotificationRouteEntity> overdue;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.SYSTEM_TASK_OR_ANNOTATION_IGNORE, "re-notification-escalation")) {
            overdue=notificationMapper.due(now);
        }
        int sent=0;
        for (var n:overdue) {
            try (var tenant=TenantAccessContextHolder.openTenant(n.getTenantId(),"scheduler",0L)) {
                if (notificationMapper.requiresWorkspaceCheck(n.getTenantId())
                        && (!publishers.activePublisher(n.getTenantId(),n.getTargetUserId())
                        || !publishers.activePublisher(n.getTenantId(),n.getEscalatedToUserId()))) continue;
                if(notificationMapper.claim(n.getTenantId(),n.getId(),n.getEscalatedToUserId(),now)!=1)continue;
                var esc=new ReNotificationRouteEntity();
                esc.setTenantId(n.getTenantId());esc.setEventType("ESCALATED_"+n.getEventType());
                esc.setTargetUserId(n.getEscalatedToUserId());esc.setOpportunityId(n.getOpportunityId());esc.setBizVersion(n.getBizVersion());
                esc.setTitle("下属有逾期未读事项");esc.setSanitizedBody("请与当班顾问核实处理进度。");
                esc.setCriticalFlag(1);esc.setCreatedAt(now);notificationMapper.insertOnce(esc);sent++;
            }
        }
        return sent;
    }

    public List<NotificationRouteResponse> listMyNotifications() {
        return listMyNotifications(null,null,false);
    }
    public long unreadNotifications() {
        var actor=requirePrincipal();
        return notificationMapper.selectCount(new LambdaQueryWrapper<ReNotificationRouteEntity>()
                .eq(ReNotificationRouteEntity::getTenantId,actor.tenantId()).eq(ReNotificationRouteEntity::getTargetUserId,actor.userId())
                .eq(ReNotificationRouteEntity::getReadFlag,0));
    }
    @Transactional
    public void readAllNotifications() {
        var actor=requirePrincipal();
        notificationMapper.update(null,new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<ReNotificationRouteEntity>()
                .eq(ReNotificationRouteEntity::getTenantId,actor.tenantId()).eq(ReNotificationRouteEntity::getTargetUserId,actor.userId())
                .eq(ReNotificationRouteEntity::getReadFlag,0).set(ReNotificationRouteEntity::getReadFlag,1)
                .set(ReNotificationRouteEntity::getReadAt,LocalDateTime.now()));
    }
    public List<NotificationRouteResponse> listMyNotifications(Long recordId,Long beforeId,boolean unreadOnly) {
        AuthPrincipal actor = requirePrincipal();
        var rows=notificationMapper.inbox(actor.tenantId(),actor.userId(),recordId,beforeId,unreadOnly);
        if(rows.isEmpty()) return List.of();
        boolean manager=actor.isSuperAdmin() || securityService.isManagerViewer(actor);
        var scope=manager ? financialAccess.scope(actor) : new RealEstateOperationsService.Scope(false,actor.userId(),List.of(-1L));
        var targets=new HashMap<Long,NotificationTarget>();
        var protectedMessages=new HashSet<Long>();
        for(var target:notificationMapper.targets(actor.tenantId(),actor.userId(),rows.stream().map(ReNotificationRouteEntity::getId).toList(),
                scope.all(),scope.departments(),manager,RealEstateRoleAccess.has(actor,"assign"))){
            if("PROTECTED".equals(target.kind())){protectedMessages.add(target.notificationId());continue;}
            targets.put(target.notificationId(),new NotificationTarget(target.kind(),target.recordId(),target.projectId(),target.reference()));
        }
        return rows.stream().map(n->toNotifResponse(n,targets.get(n.getId()),protectedMessages.contains(n.getId()))).toList();
    }

    @Transactional
    public NotificationPrefRequest updateNotificationPref(NotificationPrefRequest req) {
        AuthPrincipal actor = requirePrincipal();
        ReNotificationPrefEntity pref = notificationPrefMapper.selectOne(new LambdaQueryWrapper<ReNotificationPrefEntity>()
                .eq(ReNotificationPrefEntity::getTenantId, actor.tenantId())
                .eq(ReNotificationPrefEntity::getUserId, actor.userId())
                .last("LIMIT 1"));
        if (pref == null) {
            pref = new ReNotificationPrefEntity();
            pref.setTenantId(actor.tenantId());
            pref.setUserId(actor.userId());
        }
        pref.setMutedCategoriesJson(toJson(req.mutedCategories() != null ? req.mutedCategories() : List.of()));
        pref.setDndQuietHours(req.dndQuietHours());
        pref.setUpdatedAt(LocalDateTime.now());
        if (pref.getId() == null) {
            notificationPrefMapper.insert(pref);
        } else {
            notificationPrefMapper.updateById(pref);
        }
        return req;
    }

    private ReOpportunityEntity requireOpportunity(Long tenantId, Long oppId) {
        ReOpportunityEntity o = opportunityMapper.selectById(oppId);
        if (o == null || Integer.valueOf(1).equals(o.getDeleted()) || !tenantId.equals(o.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        return o;
    }

    /**
     * 房源调价或停售/锁定时，作废包含该房源的 ACTIVE AI 推荐单，提示顾问重算。
     */
    @Transactional
    public int invalidateRecommendationsForUnit(Long tenantId, Long unitId, String reason) {
        if (tenantId == null || unitId == null) {
            return 0;
        }
        return recommendationMapper.invalidateForUnit(tenantId, unitId,
                reason == null ? "房源价格或可售状态发生变更，请重算推荐" : reason);
    }

    private ReOrphanDealEntity requireOrphanDeal(Long tenantId, Long id) {
        ReOrphanDealEntity d = orphanDealMapper.selectOne(new LambdaQueryWrapper<ReOrphanDealEntity>()
                .eq(ReOrphanDealEntity::getId,id).eq(ReOrphanDealEntity::getTenantId,tenantId).last("FOR UPDATE"));
        if (d == null || !tenantId.equals(d.getTenantId())) {
            throw new BizException("ORPHAN_DEAL_NOT_FOUND", "无主成交记录不存在");
        }
        return d;
    }

    private AutoRecommendationResponse toRecommendationResponse(
            ReAiRecommendationEntity r, List<AiMatchedUnitItem> items, List<String> questions) {
        return new AutoRecommendationResponse(
                r.getId(), r.getOpportunityId(), r.getNeedVersion(), r.getInventoryVersion(),
                r.getTriggerSource(), r.getStatus(), r.getInvalidReason(), questions, items);
    }

    private ShareGrantResponse toShareResponse(ReShareGrantEntity s) {
        return new ShareGrantResponse(
                s.getId(), s.getOpportunityId(), s.getShareToken(),
                fromJson(s.getUnitIdsJson(), new TypeReference<>() {}),
                RealEstateShareFeedback.staffView(objectMapper,s), Integer.valueOf(1).equals(s.getRevoked()), s.getExpiresAt(),
                s.getSelectionChannel(),s.getSelectionRevision(),false);
    }

    private OrphanDealResponse toOrphanResponse(ReOrphanDealEntity d) {
        return toOrphanResponse(d,null);
    }

    private OrphanDealResponse toOrphanResponse(ReOrphanDealEntity d,ReOrphanDealMapper.ReviewGrant grant) {
        boolean details=(grant!=null && grant.disclose()) || Objects.equals(requirePrincipal().userId(),d.getClaimUserId());
        return new OrphanDealResponse(
                d.getId(), d.getProjectId(), d.getExternalDealRef(), d.getBuyerMaskedName(),
                d.getUnitLabel(), d.getDealAmount(), details ? d.getClaimUserId():null, details ? d.getClaimOpportunityId():null,
                details ? d.getClaimEvidence():null, d.getClaimStatus(), details ? d.getApprovedBy():null,
                grant!=null && "CLAIM_PENDING".equals(d.getClaimStatus()));
    }

    private CommissionDisputeResponse toDisputeResponse(ReCommissionDisputeEntity d) {
        return new CommissionDisputeResponse(
                d.getId(), d.getLedgerId(), d.getOrderId(), d.getAppellantUserId(), d.getReasonCode(),
                d.getDetailText(), d.getDisputeStatus(), d.getSlaDueAt(), d.getFinanceReply(), d.getAdjustmentLedgerId());
    }

    private PersonalDeficitLedgerResponse toDeficitResponse(RePersonalDeficitLedgerEntity e) {
        return new PersonalDeficitLedgerResponse(
                e.getId(), e.getProjectId(), e.getOrderId(), e.getBeneficiaryUserId(),
                e.getTriggerReason(), e.getDeficitAmount(), e.getRemainingDeficitAmount(),
                e.getSettlementMonth(), e.getStatus());
    }

    private NotificationRouteResponse toNotifResponse(ReNotificationRouteEntity n) {
        return toNotifResponse(n,null,false);
    }
    private NotificationRouteResponse toNotifResponse(ReNotificationRouteEntity n,NotificationTarget target,boolean protectContent) {
        String title=n.getTitle(),body=n.getSanitizedBody();
        if(protectContent) {
            String event=n.getEventType();
            if ("PLAN_OVERDUE".equals(event) || "PLAN_DUE_TODAY".equals(event) || "VISIT_UPCOMING".equals(event)) {
                // 本人待办计划与日程提醒保留明确标题，避免全部退化为模糊的「购房事项有更新」
                if (title == null || title.isBlank()) {
                    title = "PLAN_OVERDUE".equals(event) ? "待办计划已逾期"
                            : "PLAN_DUE_TODAY".equals(event) ? "今日待办计划提醒" : "即将开始带看提醒";
                }
            } else {
                if(event.startsWith("ESCALATED_")) title="下属有逾期未读事项";
                else if(event.startsWith("RE_ASSIGNMENT_")) title="有新的客户待签收";
                else if(event.startsWith("RE_UNIT_ALERT_")) title="带看或成交房号需要核对";
                else title=switch(event) {
                    case "RE_OPPORTUNITY_CREATED" -> "购房机会已建档";
                    case "RE_POOL_CLAIMED" -> "客户认领已生效";
                    case "UNIT_PRICE_CHANGED" -> "关联房源价格有更新";
                    case "LEAD_DISPATCHED" -> "收到公司下发新客户";
                    default -> "购房事项有更新";
                };
                body=null;
            }
        }
        var sentAt=n.getQueuedEpoch()!=null ? java.time.Instant.ofEpochSecond(n.getQueuedEpoch())
                : n.getCreatedAt().atZone(java.time.ZoneId.systemDefault()).toInstant();
        return new NotificationRouteResponse(
                n.getId(), n.getEventType(), n.getTargetUserId(), n.getOpportunityId(),
                n.getBizVersion(), title, body,
                Integer.valueOf(1).equals(n.getCriticalFlag()), Integer.valueOf(1).equals(n.getReadFlag()),
                Integer.valueOf(1).equals(n.getEscalated()), n.getEscalatedToUserId(),
                n.getEscalateDeadlineAt(), n.getCreatedAt(),target,sentAt);
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (JsonProcessingException e) {
            throw new BizException("JSON_SERIALIZE_ERROR", "序列化失败");
        }
    }

    private <T> List<T> fromJson(String json, TypeReference<List<T>> typeRef) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return objectMapper.readValue(json, typeRef);
        } catch (JsonProcessingException e) {
            return List.of();
        }
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal p = AuthContext.get();
        if (p == null) {
            throw new BizException("UNAUTHORIZED", "未登录或上下文缺失");
        }
        return p;
    }
}
