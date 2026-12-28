package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.CommissionLedgerResponse;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * E01–E08 与 F01–F05 跨店协作、门店扩展 OA、可撤回选房分享、经理 AI 洞察、集团分级政策与总部多法人汇总服务。
 */
@Service
public class RealEstateEnterpriseService {

    private static final List<String> POLICY_PRIORITY = List.of("PROJECT","STORE", "CITY_REGION", "HEADQUARTERS");

    private final ReCrossStoreCoopMapper coopMapper;
    private final ReStoreOaItemMapper oaMapper;
    @org.springframework.beans.factory.annotation.Autowired private RealEstateOaSettlement oaSettlement;
    @org.springframework.beans.factory.annotation.Autowired private ObjectProvider<com.saasbasics.platform.modules.workflow.service.WorkflowInstanceService> workflow;
    @org.springframework.beans.factory.annotation.Autowired private com.saasbasics.platform.common.tenant.TenantFeatureProvider features;
    @org.springframework.beans.factory.annotation.Autowired private ReProjectMapper projects;

    private final ReShareGrantMapper shareMapper;
    @org.springframework.beans.factory.annotation.Autowired private RealEstateChannelFeedback channelFeedback;
    private final ReGroupPolicyMapper policyMapper;
    private final ReLegalEntityLedgerMapper legalLedgerMapper;
    private final ReOpportunityMapper opportunityMapper;
    private final ReOrderMapper orderMapper;
    private final ReQuoteMapper quoteMapper;
    private final ReReceiptRecordMapper receiptMapper;
    private final ReCommissionLedgerMapper commissionLedgerMapper;
    private final RealEstateSecurityService securityService;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;
    private final RealEstateOperationsService operations;
    @org.springframework.beans.factory.annotation.Autowired
    private com.saasbasics.platform.common.auth.CurrentDepartmentResolver departments;


    @org.springframework.beans.factory.annotation.Autowired private RealEstateAccountingService accounting;
    @org.springframework.beans.factory.annotation.Autowired private RealEstatePostingPeriods postingPeriods;
    public RealEstateEnterpriseService(
            ReCrossStoreCoopMapper coopMapper,
            ReStoreOaItemMapper oaMapper,
            ReShareGrantMapper shareMapper,
            ReGroupPolicyMapper policyMapper,
            ReLegalEntityLedgerMapper legalLedgerMapper,
            ReOpportunityMapper opportunityMapper,
            ReOrderMapper orderMapper,
            ReQuoteMapper quoteMapper,
            ReReceiptRecordMapper receiptMapper,
            ReCommissionLedgerMapper commissionLedgerMapper,
            RealEstateSecurityService securityService,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper,RealEstateOperationsService operations) {
        this.operations=operations;
        this.coopMapper = coopMapper;
        this.oaMapper = oaMapper;
        this.shareMapper = shareMapper;
        this.policyMapper = policyMapper;
        this.legalLedgerMapper = legalLedgerMapper;
        this.opportunityMapper = opportunityMapper;
        this.orderMapper = orderMapper;
        this.quoteMapper = quoteMapper;
        this.receiptMapper = receiptMapper;
        this.commissionLedgerMapper = commissionLedgerMapper;
        this.securityService = securityService;
        this.aiGatewayProvider = aiGatewayProvider;
        this.objectMapper = objectMapper;
    }

    // ==================== E01 / E03 跨店协作与跨期调佣 ====================

    @Transactional
    public CrossStoreCoopResponse createCoop(CrossStoreCoopRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        coopMapper.lockOpportunity(tenantId, req.opportunityId());
        ReOpportunityEntity opp = opportunityMapper.selectById(req.opportunityId());
        if (opp == null || Integer.valueOf(1).equals(opp.getDeleted()) || !tenantId.equals(opp.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        Long origin = opp.getDeptId();
        if (origin == null || origin <= 0) throw new BizException("STORE_UNKNOWN", "请先核实当前机会所属门店");
        if (!actor.isSuperAdmin() && !Objects.equals(actor.userId(), opp.getOwnerUserId())
                && !(RealEstateRoleAccess.has(actor, "team") && Objects.equals(origin, departments.resolveDepartmentId(tenantId, actor.userId())))) {
            throw new BizException("FORBIDDEN", "只有机会负责人或其门店负责人可发起联卖");
        }
        if (Objects.equals(origin, req.partnerDeptId()) || !Objects.equals(departments.resolveDepartmentId(tenantId, req.partnerUserId()), req.partnerDeptId())) {
            throw new BizException("COOP_PARTNER_INVALID", "请选择其他门店的在职协作人，核对其实际所属门店");
        }
        if (req.orderId() != null) {
            ReOrderEntity order = orderMapper.selectById(req.orderId());
            if (order == null || !tenantId.equals(order.getTenantId()) || !opp.getId().equals(order.getOpportunityId())
                    || !Integer.valueOf(0).equals(order.getDeleted())) throw new BizException("ORDER_MISMATCH", "成交单和购房机会不匹配");
            if (order.getOwnerDeptId() != null) origin = order.getOwnerDeptId();
        }
        if (req.expireAt() != null && !req.expireAt().isAfter(LocalDateTime.now()))
            throw new BizException("COOP_EXPIRED", "合作签收期限应晚于当前时间");
        var agreements = coopMapper.matchingAgreements(tenantId, opp.getId(), req.orderId()).stream()
                .filter(row -> !Set.of("PENDING","PROPOSED").contains(row.getCoopStatus()) || row.getExpireAt() == null || row.getExpireAt().isAfter(LocalDateTime.now())).toList();
        if (agreements.stream().anyMatch(row -> req.partnerDeptId().equals(row.getPartnerDeptId())))
            throw new BizException("COOP_ALREADY_EXISTS", "该门店已有协作单，可在原单上办理");
        var allocated = agreements.stream().map(ReCrossStoreCoopEntity::getPartnerSplitPct)
                .reduce(BigDecimal.ZERO, BigDecimal::add).add(req.partnerSplitPct());
        if (req.partnerSplitPct().signum() <= 0 || allocated.compareTo(new BigDecimal("100")) > 0)
            throw new BizException("COOP_SHARE_EXCEEDED", "各合作门店分摊合计不能超过 100%");
        ReCrossStoreCoopEntity coop = new ReCrossStoreCoopEntity();
        coop.setTenantId(tenantId);
        coop.setOpportunityId(opp.getId());
        coop.setOrderId(req.orderId());
        coop.setInitiatorDeptId(origin);
        coop.setInitiatorUserId(actor.userId());
        coop.setPartnerDeptId(req.partnerDeptId());
        coop.setPartnerUserId(req.partnerUserId());
        coop.setPartnerSplitPct(req.partnerSplitPct());
        coop.setCoopStatus("PENDING");
        coop.setExpireAt(req.expireAt() != null ? req.expireAt() : LocalDateTime.now().plusDays(14));
        coop.setVersion(1);
        coop.setCreatedAt(LocalDateTime.now());
        coop.setUpdatedAt(LocalDateTime.now());
        coopMapper.insert(coop);
        return toCoopResponse(coop);
    }

    @Transactional
    public CrossStoreCoopResponse decideCoop(Long coopId, CrossStoreCoopDecisionRequest req) {
        AuthPrincipal actor = requirePrincipal();
        ReCrossStoreCoopEntity coop = coopMapper.lockCoop(actor.tenantId(), coopId);
        if (coop == null || !actor.tenantId().equals(coop.getTenantId())) {
            throw new BizException("COOP_NOT_FOUND", "跨店协作单不存在");
        }
        String action = req.action().trim().toUpperCase(Locale.ROOT);
        if (!coopActions(actor, coop).contains(action))
            throw new BizException("COOP_ACTION_UNAVAILABLE", "该操作与当前状态或办理人不符，请刷新协作单");
        if (Set.of("DISPUTE","ADJUDICATE","CANCEL").contains(action) && (req.reason() == null || req.reason().isBlank()))
            throw new BizException("REASON_REQUIRED", "请记录处理依据");
        switch (action) {
            case "ACCEPT" -> coop.setCoopStatus("ACTIVE");
            case "DISPUTE" -> {
                coop.setCoopStatus("DISPUTED");
                coop.setDisputeReason(req.reason());
            }
            case "ADJUDICATE" -> {
                coop.setCoopStatus("ADJUDICATED");
                coop.setAdjudicationNote(req.reason());
                coop.setAdjudicatedBy(actor.userId());
            }
            case "CANCEL" -> coop.setCoopStatus("CANCELLED");
            default -> throw new BizException("COOP_ACTION_INVALID", "不支持的联卖操作");
        }
        coop.setVersion(coop.getVersion() + 1);
        coop.setUpdatedAt(LocalDateTime.now());
        coopMapper.updateById(coop);
        securityService.recordAudit(actor.tenantId(), actor, "COOP_" + action, "RE_COOP", String.valueOf(coop.getId()), toJson(Map.of("reason", Objects.toString(req.reason(), ""))));
        return toCoopResponse(coop);
    }

    private List<String> coopActions(AuthPrincipal actor, ReCrossStoreCoopEntity coop) {
        boolean manager = RealEstateRoleAccess.has(actor, "team");
        Long dept = manager && departments != null ? departments.resolveDepartmentId(actor.tenantId(),actor.userId()) : null;
        boolean partner = Objects.equals(actor.userId(),coop.getPartnerUserId()) || (dept != null && dept.equals(coop.getPartnerDeptId()));
        boolean origin = Objects.equals(actor.userId(),coop.getInitiatorUserId()) || (dept != null && dept.equals(coop.getInitiatorDeptId()));
        var actions = new ArrayList<String>();
        switch (coop.getCoopStatus()) {
            case "PENDING", "PROPOSED" -> {
                if (partner && !Objects.equals(actor.userId(),coop.getInitiatorUserId()) && (coop.getExpireAt()==null || coop.getExpireAt().isAfter(LocalDateTime.now()))) actions.add("ACCEPT");
                if (origin || partner || actor.isSuperAdmin()) actions.add("CANCEL");
            }
            case "ACTIVE" -> { if (partner || origin) actions.add("DISPUTE"); }
            case "DISPUTED" -> { if (manager && (actor.isSuperAdmin() || partner || origin)) actions.add("ADJUDICATE"); }
            default -> { }
        }
        return actions;
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public CommissionLedgerResponse adjustCommissionCrossPeriod(CrossPeriodCommissionAdjustRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReCommissionLedgerEntity orig = commissionLedgerMapper.selectById(req.originalLedgerId());
        if (orig == null || !tenantId.equals(orig.getTenantId())) {
            throw new BizException("LEDGER_NOT_FOUND", "原佣金明细不存在");
        }
        orderMapper.lockForSettlement(tenantId,orig.getOrderId());
        var order=orderMapper.selectById(orig.getOrderId());
        if(order==null || !tenantId.equals(order.getTenantId())) throw new BizException("ORDER_NOT_FOUND","未找到原成交单");
        var scope=operations.scope(actor);
        if(!scope.all() && !Objects.equals(order.getOwnerUserId(),actor.userId()) &&
                (order.getOwnerDeptId()==null || !scope.departments().contains(order.getOwnerDeptId()))) throw new BizException("ORDER_NOT_FOUND","该单不在核算范围");
        if(req.deltaAmount()==null || req.deltaAmount().signum()==0) throw new BizException("ADJUSTMENT_AMOUNT","调差金额必须大于或小于零");
        String requested=RealEstatePostingPeriods.month(req.settlementMonth()).toString();
        String note="原单 #"+orig.getId()+"，申请月份 "+requested+"，调差依据 "+req.reason().trim();
        var matching=commissionLedgerMapper.selectList(new LambdaQueryWrapper<ReCommissionLedgerEntity>()
                .eq(ReCommissionLedgerEntity::getTenantId,tenantId).eq(ReCommissionLedgerEntity::getLedgerType,"ADJUSTMENT")
                .eq(ReCommissionLedgerEntity::getSourceLedgerId,orig.getId()).eq(ReCommissionLedgerEntity::getNote,note)
                .eq(ReCommissionLedgerEntity::getCommissionAmount,req.deltaAmount()).last("LIMIT 1"));
        if(!matching.isEmpty()) return adjustmentResponse(matching.getFirst());
        ReCommissionLedgerEntity adj = new ReCommissionLedgerEntity();
        adj.setTenantId(tenantId);
        adj.setOrderId(orig.getOrderId());
        adj.setProjectId(orig.getProjectId());
        adj.setBeneficiaryUserId(orig.getBeneficiaryUserId());
        adj.setContributionRole(orig.getContributionRole());
        adj.setLedgerType("ADJUSTMENT");
        adj.setBaseAmount(orig.getBaseAmount());
        adj.setSplitPct(orig.getSplitPct());
        adj.setCommissionAmount(req.deltaAmount());
        adj.setCurrency(orig.getCurrency());
        adj.setSourceLedgerId(orig.getId());adj.setCommissionSchemeId(orig.getCommissionSchemeId());
        adj.setSettlementMonth(postingPeriods.forPosting(tenantId,order.getReceivingLegalEntity(),requested));
        adj.setSettlementStatus("ADJUSTED");
        adj.setNote(note);
        adj.setCreatedAt(LocalDateTime.now());
        commissionLedgerMapper.insert(adj);
        return adjustmentResponse(adj);
    }
    private CommissionLedgerResponse adjustmentResponse(ReCommissionLedgerEntity adj) {
        return new CommissionLedgerResponse(
                adj.getId(), adj.getOrderId(), adj.getProjectId(), adj.getBeneficiaryUserId(),
                adj.getContributionRole(), adj.getLedgerType(), adj.getBaseAmount(), adj.getSplitPct(),
                adj.getCommissionAmount(), adj.getCurrency(), adj.getSettlementMonth(),
                adj.getSettlementStatus(), adj.getNote());
    }

    // ==================== E02 门店扩展 OA ====================

    @Transactional
    public StoreOaResponse submitOaItem(StoreOaCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        ReStoreOaItemEntity item = new ReStoreOaItemEntity();
        item.setTenantId(actor.tenantId());
        Long ownDept = departments.resolveDepartmentId(actor.tenantId(),actor.userId());
        if (req.deptId() != null && !actor.isSuperAdmin() && !Objects.equals(req.deptId(),ownDept))
            throw new BizException("FORBIDDEN","只能以当前门店提交申请");
        item.setDeptId(req.deptId() != null ? req.deptId() : ownDept);
        if (req.projectId() != null) {
            var project=projects.selectById(req.projectId());
            if (project==null || !actor.tenantId().equals(project.getTenantId()) || !Integer.valueOf(0).equals(project.getDeleted()))
                throw new BizException("PROJECT_NOT_FOUND","项目不存在");
        }
        item.setProjectId(req.projectId());
        if ("EXPENSE_REIMBURSE".equalsIgnoreCase(req.oaKind()) && (req.amount()==null || req.amount().signum()<=0))
            throw new BizException("EXPENSE_INVALID","报销金额必须大于零");
        item.setApplicantUserId(actor.userId());
        item.setOaKind(req.oaKind().trim().toUpperCase(Locale.ROOT));
        item.setTitle(req.title().trim());
        item.setPayloadJson(req.payloadJson());
        item.setAmount(req.amount() != null ? req.amount() : BigDecimal.ZERO);
        item.setStatus("PENDING");
        item.setCreatedAt(LocalDateTime.now());
        oaMapper.insert(item);
        if (req.workflowDefinitionId()!=null) {
            var engine=workflow.getIfAvailable();
            if (engine == null || !features.hasFeature(actor.tenantId(),"workflow")) throw new BizException("WORKFLOW_UNAVAILABLE","当前租户未启用可用的审批工作流");
            var instance=engine.startInstance(new com.saasbasics.platform.modules.workflow.dto.ProcessStartRequest(req.workflowDefinitionId(),
                    req.title(),toJson(Map.of("documentType","RE_STORE_OA","documentId",item.getId(),"oaKind",item.getOaKind(),
                    "amount",item.getAmount(),"projectId",Objects.toString(item.getProjectId(),"")))));
            item.setWorkflowInstanceId(instance.id());
            oaMapper.updateById(item);
            if ("APPROVED".equals(instance.status())) oaSettlement.finish(item,"APPROVED",actor.userId());
        }
        return toOaResponse(item);
    }

    @Transactional
    public StoreOaResponse reviewOaItem(Long oaId, boolean approved) {
        AuthPrincipal actor = requirePrincipal();
        ReStoreOaItemEntity item = oaMapper.lockItem(actor.tenantId(),oaId);
        if (item == null || !actor.tenantId().equals(item.getTenantId())) {
            throw new BizException("OA_NOT_FOUND", "OA 单据不存在");
        }
        if (item.getWorkflowInstanceId()!=null) throw new BizException("WORKFLOW_OWNS_REVIEW","请在该审批实例的当前节点办理");
        if (!"PENDING".equals(item.getStatus())) throw new BizException("OA_ALREADY_REVIEWED","单据已经办理");
        if (Objects.equals(actor.userId(),item.getApplicantUserId())) throw new BizException("FORBIDDEN","申请人不能复核本人申请");
        if (!actor.isSuperAdmin() && (item.getDeptId()==null || !item.getDeptId().equals(departments.resolveDepartmentId(actor.tenantId(),actor.userId()))))
            throw new BizException("FORBIDDEN","该单据不在当前门店");
        oaSettlement.finish(item,approved ? "APPROVED" : "REJECTED",actor.userId());
        return toOaResponse(item);
    }

    // ==================== E04 / E05 可撤回分享单 & 报价对比 ====================

    @Transactional
    public ShareGrantResponse createShareGrant(ShareGrantCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        RealEstateRoleAccess.require(actor,"query");
        RealEstateRoleAccess.require(actor,"share","trade");
        var opportunity=opportunityMapper.lockForNeeds(actor.tenantId(),req.opportunityId());
        securityService.requireOpportunityDetails(opportunity,actor);
        if (!actor.userId().equals(opportunity.getOwnerUserId()) || Integer.valueOf(1).equals(opportunity.getInPool())
                || "SUMMARY_ONLY".equalsIgnoreCase(opportunity.getVisibilityScope()))
            throw new BizException("SHARE_RESTRICTED","当前客户未授权对外分享");
        ReShareGrantEntity share = new ReShareGrantEntity();
        share.setTenantId(actor.tenantId());
        share.setOpportunityId(req.opportunityId());
        share.setCreatorUserId(actor.userId());
        share.setShareToken("SH-" + UUID.randomUUID().toString().replace("-", "").substring(0, 16));
        share.setUnitIdsJson(toJson(req.unitIds()));
        share.setRevoked(0);
        share.setExpiresAt(req.expiresAt() != null ? req.expiresAt() : LocalDateTime.now().plusDays(7));
        share.setCreatedAt(LocalDateTime.now());
        shareMapper.insert(share);
        return toShareResponse(share);
    }

    @Transactional
    public ShareGrantResponse submitShareFeedback(String token, ShareFeedbackRequest req) {
        ReShareGrantEntity share = shareMapper.selectOne(new LambdaQueryWrapper<ReShareGrantEntity>()
                .eq(ReShareGrantEntity::getShareToken, token.trim())
                .last("FOR UPDATE"));
        if (share == null || Integer.valueOf(1).equals(share.getRevoked())
                || share.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new BizException("SHARE_REVOKED", "该选房分享链接已撤回或已失效");
        }
        var actor = requirePrincipal();
        RealEstateRoleAccess.require(actor,"share","trade");
        if (!Objects.equals(share.getTenantId(),actor.tenantId())) throw new BizException("SHARE_NOT_FOUND","分享单不存在");
        var current=opportunityMapper.selectById(share.getOpportunityId());
        securityService.requireOpportunityDetails(current,actor);
        if (!actor.userId().equals(share.getCreatorUserId()) || !actor.userId().equals(current.getOwnerUserId())
                || Integer.valueOf(1).equals(current.getInPool()) || "SUMMARY_ONLY".equalsIgnoreCase(current.getVisibilityScope()))
            throw new BizException("SHARE_RESTRICTED","分享授权已变化，需由当前顾问重新核对");
        if (share.getRecipientPhoneLast4() != null || share.getShareToken().startsWith("PUB-"))
            throw new BizException("GUEST_FEEDBACK_REQUIRED","此清单由受邀人从分享页面提交意见");
        share.setMemberFeedbackJson(req.memberFeedbackJson());
        shareMapper.updateById(share);
        return toShareResponse(share);
    }

    @Transactional
    public ShareRevocation revokeShareGrant(Long shareId) {
        AuthPrincipal actor = requirePrincipal();
        RealEstateRoleAccess.require(actor, "query");
        RealEstateRoleAccess.require(actor, "share", "trade");
        // The publisher can still stop distribution after handover. Never load the invitation or feedback here.
        var share = shareMapper.selectOne(new LambdaQueryWrapper<ReShareGrantEntity>()
                .select(ReShareGrantEntity::getId, ReShareGrantEntity::getTenantId,
                        ReShareGrantEntity::getRevoked, ReShareGrantEntity::getSelectionChannel)
                .eq(ReShareGrantEntity::getTenantId, actor.tenantId())
                .eq(ReShareGrantEntity::getCreatorUserId, actor.userId())
                .eq(ReShareGrantEntity::getId, shareId)
                .last("FOR UPDATE"));
        if (share == null) throw new BizException("SHARE_NOT_FOUND", "分享单不存在或无权撤回");
        if (!Integer.valueOf(1).equals(share.getRevoked())) {
            int updated = shareMapper.update(null, new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<ReShareGrantEntity>()
                    .eq(ReShareGrantEntity::getTenantId, actor.tenantId())
                    .eq(ReShareGrantEntity::getCreatorUserId, actor.userId())
                    .eq(ReShareGrantEntity::getId, shareId)
                    .set(ReShareGrantEntity::getRevoked, 1));
            if (updated != 1) throw new BizException("SHARE_REVOKE_FAILED", "撤回未完成，请刷新后重试");
            if (share.getSelectionChannel() != null) channelFeedback.cancel(share);
        }
        return new ShareRevocation(true);
    }

    public QuoteCompareResponse compareQuotes(Long quoteIdA, Long quoteIdB) {
        AuthPrincipal actor = requirePrincipal();
        ReQuoteEntity a = quoteMapper.selectById(quoteIdA);
        ReQuoteEntity b = quoteMapper.selectById(quoteIdB);
        if (a == null || b == null || !actor.tenantId().equals(a.getTenantId()) || !actor.tenantId().equals(b.getTenantId())) {
            throw new BizException("QUOTE_NOT_FOUND", "待对比报价单不存在");
        }
        if (!Objects.equals(a.getOpportunityId(),b.getOpportunityId()) || !Objects.equals(a.getCurrency(),b.getCurrency()))
            throw new BizException("INCOMPARABLE_QUOTES","请选择同一购房机会、同币种的报价");
        securityService.requireOpportunityDetails(opportunityMapper.selectById(a.getOpportunityId()),actor);
        BigDecimal benefitA=Objects.requireNonNullElse(a.getDiscountAmount(),BigDecimal.ZERO).add(RealEstateCustomerBenefits.parking(objectMapper,a.getBenefitsJson()));
        BigDecimal benefitB=Objects.requireNonNullElse(b.getDiscountAmount(),BigDecimal.ZERO).add(RealEstateCustomerBenefits.parking(objectMapper,b.getBenefitsJson()));
        BigDecimal diff = a.getPayableTotalPrice().subtract(b.getPayableTotalPrice());
        String rec = diff.compareTo(BigDecimal.ZERO) <= 0
                ? "方案 A（#" + quoteIdA + "）实付更优，节省 " + diff.abs()
                : "方案 B（#" + quoteIdB + "）实付更优，节省 " + diff.abs();
        return new QuoteCompareResponse(quoteIdA, quoteIdB, a.getPayableTotalPrice(), b.getPayableTotalPrice(), diff,benefitA,benefitB,benefitA.subtract(benefitB).abs(), rec);
    }

    // ==================== E06 AI 经理经营问答（严守隐私隔离） ====================

    public AiManagerInsightResponse analyzePortfolioWithPrivacy(AiManagerInsightRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        List<ReOpportunityEntity> allOpps = opportunityMapper.selectList(new LambdaQueryWrapper<ReOpportunityEntity>()
                .eq(ReOpportunityEntity::getTenantId, tenantId)
                .eq(ReOpportunityEntity::getDeleted, 0)
                .last("LIMIT 200"));

        List<String> sampledCodes = new ArrayList<>();
        int publicCount = 0;
        int summaryOnlyCount = 0;
        for (ReOpportunityEntity o : allOpps) {
            if (securityService.isSummaryRestrictedFor(o, actor.userId())) {
                summaryOnlyCount++;
            } else {
                publicCount++;
                if (sampledCodes.size() < 10) {
                    sampledCodes.add(o.getOpportunityCode());
                }
            }
        }

        String summaryPrompt = "当前公开样本=" + publicCount + "组，仅摘要脱敏机会=" + summaryOnlyCount + "组。问题=" + req.question();
        String answer = "基于 " + publicCount + " 组已授权公开样本分析（" + summaryOnlyCount
                + " 组 SUMMARY_ONLY 机会私密细节已自动隔离）：建议优先跟进近期高频复看与报价有效期内商机。";
        AiGatewayFacade gw = aiGatewayProvider != null ? aiGatewayProvider.getIfAvailable() : null;
        if (gw != null) {
            try {
                var out = gw.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "REAL_ESTATE_MANAGER_INSIGHT",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", "仅基于公开汇总样本回答经营问题，禁止臆测被隐藏的个人姓名或电话。"),
                                new AiGatewayFacade.ChatMessage("user", summaryPrompt)
                        ), 0.2));
                if (out != null && out.reply() != null && !out.reply().isBlank()) {
                    answer = out.reply().trim();
                }
            } catch (Exception ignored) {
                // 安全降级
            }
        }
        return new AiManagerInsightResponse(answer, publicCount, summaryOnlyCount, sampledCodes);
    }

    // ==================== F01 / F02 / F03 集团政策继承、多法人凭证与总部去重报表 ====================

    @Transactional
    public GroupPolicyResponse saveGroupPolicy(GroupPolicyCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        String key=req.policyKey().trim().toUpperCase(Locale.ROOT);
        String level=req.scopeLevel().trim().toUpperCase(Locale.ROOT);
        LocalDate from=req.effectiveFrom()==null?LocalDate.now():req.effectiveFrom();
        if(!POLICY_PRIORITY.contains(level) || !key.matches("[A-Z0-9_]{1,64}") || (req.effectiveUntil()!=null && req.effectiveUntil().isBefore(from)))
            throw new BizException("POLICY_SCOPE","政策范围、标识或有效期有误");
        try {
            var content=objectMapper.readTree(req.policyJson());
            if(!content.isObject())throw new IllegalArgumentException();
            if ("FILING_PROTECTION_DAYS".equals(key) && (!content.path("days").isIntegralNumber() || content.path("days").asInt()<1 || content.path("days").asInt()>365)) {
                throw new BizException("POLICY_FILING_DAYS","报备保护期须为 1 至 365 天");
            }
        }
        catch(BizException ex){throw ex;}
        catch(Exception ex){throw new BizException("POLICY_CONTENT","政策内容须为有效的 JSON 对象");}
        boolean exception=!"HEADQUARTERS".equals(level);
        if(exception && (req.orgNodeId()==null || !policyMapper.validNode(actor.tenantId(),level,req.orgNodeId()) || req.reason()==null || req.reason().isBlank()))
            throw new BizException("POLICY_EXCEPTION","请选择本企业的适用范围，并填写例外申请依据");
        policyMapper.lockKey(actor.tenantId(),key);
        if(req.parentPolicyId()!=null){
            var parent=policyMapper.lockPolicy(actor.tenantId(),req.parentPolicyId());
            if(parent==null || !key.equals(parent.getPolicyKey()) || !"PUBLISHED".equals(parent.getApprovalStatus())
                    || POLICY_PRIORITY.indexOf(parent.getScopeLevel())<=POLICY_PRIORITY.indexOf(level))
                throw new BizException("POLICY_PARENT","上级依据不是本政策已发布的上级版本");
            if("CITY_REGION".equals(parent.getScopeLevel()) && "STORE".equals(level)
                    && !policyMapper.containsNode(actor.tenantId(),parent.getOrgNodeId(),req.orgNodeId()))
                throw new BizException("POLICY_PARENT","该门店不在所选区域的组织树中");
        }
        Long org=exception?req.orgNodeId():null;
        var same=new LambdaQueryWrapper<ReGroupPolicyEntity>().eq(ReGroupPolicyEntity::getTenantId,actor.tenantId()).eq(ReGroupPolicyEntity::getPolicyKey,key)
                .eq(ReGroupPolicyEntity::getScopeLevel,level).eq(ReGroupPolicyEntity::getEffectiveFrom,from)
                .in(ReGroupPolicyEntity::getApprovalStatus,List.of("PUBLISHED","PENDING"));
        if(org==null)same.isNull(ReGroupPolicyEntity::getOrgNodeId);else same.eq(ReGroupPolicyEntity::getOrgNodeId,org);
        if(policyMapper.selectCount(same)>0)throw new BizException("POLICY_OVERLAP","同一范围和生效日已有政策，请先处理现有版本");
        var p=new ReGroupPolicyEntity();p.setTenantId(actor.tenantId());p.setScopeLevel(level);p.setOrgNodeId(org);p.setParentPolicyId(req.parentPolicyId());
        p.setPolicyKey(key);p.setPolicyJson(req.policyJson());p.setEffectiveFrom(from);p.setEffectiveUntil(req.effectiveUntil());p.setReason(req.reason());
        p.setApprovalStatus(exception?"PENDING":"PUBLISHED");p.setVersion(1);p.setCreatedBy(actor.userId());p.setCreatedAt(LocalDateTime.now());
        if(!exception){p.setReviewedBy(actor.userId());p.setReviewedAt(LocalDateTime.now());}
        policyMapper.insert(p);return toPolicyResponse(p);
    }
    public List<Map<String,Object>> policyNodes(String level,String name){
        if(!List.of("STORE","CITY_REGION","PROJECT").contains(level))throw new BizException("POLICY_SCOPE","请选择项目或组织范围");
        return policyMapper.scopes(requirePrincipal().tenantId(),level,name==null?"":name.trim());
    }
    public List<GroupPolicyResponse> policyHistory(Long before,int size){
        int limit=Math.min(200,Math.max(1,size));
        return policyMapper.selectList(new LambdaQueryWrapper<ReGroupPolicyEntity>().eq(ReGroupPolicyEntity::getTenantId,requirePrincipal().tenantId())
                .lt(before!=null,ReGroupPolicyEntity::getId,before).orderByDesc(ReGroupPolicyEntity::getId).last("LIMIT "+limit)).stream().map(this::toPolicyResponse).toList();
    }
    @Transactional public GroupPolicyResponse reviewPolicy(long id,boolean approve){
        var actor=requirePrincipal();var policy=policyMapper.lockPolicy(actor.tenantId(),id);
        if(policy==null || !"PENDING".equals(policy.getApprovalStatus()))throw new BizException("POLICY_CLOSED","例外申请已处理或不存在");
        if(actor.userId().equals(policy.getCreatedBy()))throw new BizException("POLICY_PEER","例外申请须由另一位授权人员核准");
        policy.setApprovalStatus(approve?"PUBLISHED":"REJECTED");policy.setReviewedBy(actor.userId());policy.setReviewedAt(LocalDateTime.now());
        policyMapper.updateById(policy);return toPolicyResponse(policy);
    }
    public GroupPolicyResponse resolveEffectivePolicy(String key,Long city,Long store){return resolveEffectivePolicy(key,city,store,null,LocalDate.now());}
    public GroupPolicyResponse resolveEffectivePolicy(String key,Long city,Long store,Long project,LocalDate asOf){
        return applicablePolicy(key,city,store,project,asOf)
            .orElseThrow(()->new BizException("POLICY_NOT_FOUND","所选业务日期与范围没有已生效的政策"));
    }
    Optional<GroupPolicyResponse> applicablePolicy(String key,Long city,Long store,Long project,LocalDate asOf){
        var actor=requirePrincipal();LocalDate date=asOf==null ? LocalDate.now() : asOf;
        var candidates=policyMapper.selectList(new LambdaQueryWrapper<ReGroupPolicyEntity>().eq(ReGroupPolicyEntity::getTenantId,actor.tenantId())
            .eq(ReGroupPolicyEntity::getPolicyKey,key.trim().toUpperCase(Locale.ROOT)).eq(ReGroupPolicyEntity::getApprovalStatus,"PUBLISHED")
            .le(ReGroupPolicyEntity::getEffectiveFrom,date).and(w->w.isNull(ReGroupPolicyEntity::getEffectiveUntil).or().ge(ReGroupPolicyEntity::getEffectiveUntil,date))
            .orderByDesc(ReGroupPolicyEntity::getEffectiveFrom,ReGroupPolicyEntity::getId));
        for(String level:POLICY_PRIORITY){
            var applicable=candidates.stream().filter(c->level.equals(c.getScopeLevel())).filter(c->switch(level){
                case "PROJECT" -> Objects.equals(project,c.getOrgNodeId()) && project!=null;
                case "STORE" -> Objects.equals(store,c.getOrgNodeId()) && store!=null;
                case "CITY_REGION" -> store==null?Objects.equals(city,c.getOrgNodeId()) && city!=null:policyMapper.containsNode(actor.tenantId(),c.getOrgNodeId(),store);
                default -> true;
            }).toList();
            if(!applicable.isEmpty()){
                var top=applicable.get(0);
                if(applicable.size()>1 && Objects.equals(top.getEffectiveFrom(),applicable.get(1).getEffectiveFrom()))throw new BizException("POLICY_OVERLAP","存在同期冲突的有效政策，请核准唯一版本");
                return Optional.of(toPolicyResponse(top));
            }
        }
        return Optional.empty();
    }

    @Transactional
    public List<LegalEntityLedgerResponse> generateLegalEntityBatches(LegalEntityBatchRequest req) {
        return accounting.generate(req).stream().map(this::toLegalResponse).toList();
    }

    /**
     * F03 总部去重汇总报表：同一笔成交单在总部口径下仅计 1 次，同时展示各合作门店按拆单比例的分店份额。
     */
    public GroupConsolidatedReportResponse getGroupConsolidatedReport() {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        var scope=operations.scope(actor);
        var totals = orderMapper.signedTotals(tenantId,scope);
        Map<String, BigDecimal> legalEntities = new LinkedHashMap<>();
        totals.forEach(total -> legalEntities.put(total.legalEntity(), total.amount()));
        var allocations = orderMapper.storeAllocations(tenantId,scope);
        var unknown = allocations.stream().filter(row -> row.deptId() == null).findFirst();
        return new GroupConsolidatedReportResponse(
                Math.toIntExact(totals.stream().mapToLong(ReOrderMapper.SignedTotal::orderCount).sum()),
                totals.stream().map(ReOrderMapper.SignedTotal::amount).reduce(BigDecimal.ZERO, BigDecimal::add),
                orderMapper.confirmedReceipts(tenantId,scope), orderMapper.netCommissions(tenantId,scope), legalEntities,
                allocations.stream().filter(row -> row.deptId() != null).toList(),
                unknown.map(StoreShareRow::coopOrderCount).orElse(0), unknown.map(StoreShareRow::allocatedGmv).orElse(BigDecimal.ZERO));
    }

    private CrossStoreCoopResponse toCoopResponse(ReCrossStoreCoopEntity c) {
        return new CrossStoreCoopResponse(
                c.getId(), c.getOpportunityId(), c.getOrderId(), c.getInitiatorDeptId(),
                c.getInitiatorUserId(), c.getPartnerDeptId(), c.getPartnerUserId(),
                c.getPartnerSplitPct(), c.getCoopStatus(), c.getDisputeReason(),
                c.getAdjudicationNote(), c.getExpireAt(), coopActions(requirePrincipal(), c));
    }

    private StoreOaResponse toOaResponse(ReStoreOaItemEntity i) {
        return new StoreOaResponse(
                i.getId(), i.getDeptId(), i.getApplicantUserId(), i.getOaKind(),
                i.getTitle(), i.getPayloadJson(), i.getAmount(), i.getStatus(), i.getReviewerUserId(),i.getProjectId(),i.getWorkflowInstanceId(),i.getExpenseId());
    }

    private ShareGrantResponse toShareResponse(ReShareGrantEntity s) {
        return toShareResponse(s,false);
    }

    private ShareGrantResponse toShareResponse(ReShareGrantEntity s, boolean canImportFeedback) {
        List<Long> unitIds;
        try {
            unitIds = objectMapper.readValue(s.getUnitIdsJson(), new TypeReference<>() {});
        } catch (JsonProcessingException e) {
            unitIds = List.of();
        }
        return new ShareGrantResponse(
                s.getId(), s.getOpportunityId(), s.getShareToken(), unitIds,
                RealEstateShareFeedback.staffView(objectMapper,s), Integer.valueOf(1).equals(s.getRevoked()), s.getExpiresAt(),
                s.getSelectionChannel(),s.getSelectionRevision(),canImportFeedback);
    }

    public List<ShareGrantResponse> listShareGrants(Long opportunityId) {
        AuthPrincipal actor = requirePrincipal();
        RealEstateRoleAccess.require(actor,"query");
        RealEstateRoleAccess.require(actor,"share","trade");
        if (opportunityId!=null)
            securityService.requireOpportunityDetails(opportunityMapper.selectById(opportunityId),actor);
        // Filter ownership before loading feedback, for SH-, PUB- and channel cards alike.
        // A past publisher can revoke by ID without receiving the invitation or guest data.
        var rows=shareMapper.currentPublished(actor.tenantId(),actor.userId(),opportunityId);
        var eligible=rows.stream().anyMatch(s->s.getSelectionChannel()!=null)
                ? channelFeedback.importable(actor,rows):Set.<Long>of();
        return rows.stream().map(s->toShareResponse(s,eligible.contains(s.getId()))).toList();
    }

    public List<CrossStoreCoopResponse> listCrossStoreCoops() {
        AuthPrincipal actor = requirePrincipal();
        Long dept = departments.resolveDepartmentId(actor.tenantId(), actor.userId());
        var query = new LambdaQueryWrapper<ReCrossStoreCoopEntity>().eq(ReCrossStoreCoopEntity::getTenantId, actor.tenantId());
        if (!actor.isSuperAdmin()) query.and(scope -> {
            scope.eq(ReCrossStoreCoopEntity::getInitiatorUserId,actor.userId()).or().eq(ReCrossStoreCoopEntity::getPartnerUserId,actor.userId());
            if (dept!=null && RealEstateRoleAccess.has(actor,"team")) {
                scope.or().eq(ReCrossStoreCoopEntity::getPartnerDeptId,dept).or().eq(ReCrossStoreCoopEntity::getInitiatorDeptId,dept);
            }
        });
        return coopMapper.selectList(query
                        .orderByDesc(ReCrossStoreCoopEntity::getId)
                        .last("LIMIT 100"))
                .stream().map(this::toCoopResponse).toList();
    }

    public List<StoreOaResponse> listStoreOaItems() {
        AuthPrincipal actor = requirePrincipal();
        var scope=new LambdaQueryWrapper<ReStoreOaItemEntity>().eq(ReStoreOaItemEntity::getTenantId,actor.tenantId());
        if (!actor.isSuperAdmin()) {
            Long dept=departments.resolveDepartmentId(actor.tenantId(),actor.userId());
            scope.and(q -> {
                q.eq(ReStoreOaItemEntity::getApplicantUserId,actor.userId());
                if (dept!=null && RealEstateRoleAccess.has(actor,"oa_review")) q.or().eq(ReStoreOaItemEntity::getDeptId,dept);
            });
        }
        return oaMapper.selectList(scope.orderByDesc(ReStoreOaItemEntity::getId)
                        .last("LIMIT 100"))
                .stream().map(this::toOaResponse).toList();
    }

    private GroupPolicyResponse toPolicyResponse(ReGroupPolicyEntity p) {
        return new GroupPolicyResponse(
                p.getId(), p.getScopeLevel(), p.getOrgNodeId(), p.getParentPolicyId(),
                p.getPolicyKey(), p.getPolicyJson(), p.getEffectiveFrom(), p.getVersion(),p.getEffectiveUntil(),p.getApprovalStatus(),p.getReason(),p.getReviewedBy());
    }

    private LegalEntityLedgerResponse toLegalResponse(ReLegalEntityLedgerEntity l) {
        return new LegalEntityLedgerResponse(
                l.getId(), l.getBatchNo(), l.getLegalEntityName(), l.getSettlementMonth(),
                l.getTotalCommissionAmount(), l.getTotalReceiptAmount(), l.getReconcileStatus(), l.getRetryCount(),
                l.getAppliedPoliciesJson(),l.getTotalsByCurrencyJson(),l.getVoucherKey());
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new BizException("JSON_SERIALIZE_ERROR", "序列化失败");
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
