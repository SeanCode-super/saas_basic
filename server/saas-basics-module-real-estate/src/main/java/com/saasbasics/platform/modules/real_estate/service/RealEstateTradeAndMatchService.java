package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.crm.entity.CrmBusinessEntity;
import com.saasbasics.platform.modules.crm.entity.CrmContractEntity;
import com.saasbasics.platform.modules.crm.mapper.CrmContractMapper;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReMatchRequirements;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * C05–C08 报价、认筹开盘选房、成交单全流程（认购/签约/二阶段换房/更名改付款/违约按揭）与 AI 选房匹配服务。
 */
@Service
public class RealEstateTradeAndMatchService {

    private static final List<String> PROHIBITED_AI_CLAIMS = List.of("必涨", "保值", "稳赚", "学区保证", "包租收益");
    private static final Set<String> VALID_MORTGAGE_STAGES = Set.of(
            "SUBMITTED", "BANK_APPROVED", "MORTGAGE_REGISTERED", "BANK_DISBURSED", "REJECTED"
    );

    private final ReLotteryChipMapper lotteryChipMapper;
    private final ReQuoteMapper quoteMapper;
    private final ReOrderMapper orderMapper;
    private final RePaymentScheduleMapper paymentScheduleMapper;
    private final ReUnitMapper unitMapper;
    private final RePreferenceMapper preferenceMapper;
    private final ReUnitHoldRequestMapper holdRequestMapper;
    private final CrmContractMapper crmContractMapper;
    private final RealEstateProjectAndInventoryService inventoryService;
    private final RealEstateSecurityService securityService;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;
    private final RealEstateOperationsService operations;
    private final RealEstateBuyerRoster buyerRoster;
    @org.springframework.beans.factory.annotation.Autowired private RealEstateTierCommissionService tiers;
    @org.springframework.beans.factory.annotation.Autowired(required = false) private ReMatchRejectionMapper matchRejectionMapper;

    public RealEstateTradeAndMatchService(
            ReLotteryChipMapper lotteryChipMapper,
            ReQuoteMapper quoteMapper,
            ReOrderMapper orderMapper,
            RePaymentScheduleMapper paymentScheduleMapper,
            ReUnitMapper unitMapper,
            RePreferenceMapper preferenceMapper,
            ReUnitHoldRequestMapper holdRequestMapper,
            CrmContractMapper crmContractMapper,
            RealEstateProjectAndInventoryService inventoryService,
            RealEstateSecurityService securityService,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper,RealEstateOperationsService operations, RealEstateBuyerRoster buyerRoster) {
        this.buyerRoster=buyerRoster;
        this.operations=operations;
        this.lotteryChipMapper = lotteryChipMapper;
        this.quoteMapper = quoteMapper;
        this.orderMapper = orderMapper;
        this.paymentScheduleMapper = paymentScheduleMapper;
        this.unitMapper = unitMapper;
        this.preferenceMapper = preferenceMapper;
        this.holdRequestMapper = holdRequestMapper;
        this.crmContractMapper = crmContractMapper;
        this.inventoryService = inventoryService;
        this.securityService = securityService;
        this.aiGatewayProvider = aiGatewayProvider;
        this.objectMapper = objectMapper;
    }

    // ==================== C07 认筹排号与集中开盘 ====================

    @Transactional
    public LotteryChipResponse registerLotteryChip(LotteryChipCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        lotteryChipMapper.lockProject(tenantId,req.projectId());
        if(lotteryChipMapper.selectCount(new LambdaQueryWrapper<ReLotteryChipEntity>().eq(ReLotteryChipEntity::getTenantId,tenantId)
                .eq(ReLotteryChipEntity::getProjectId,req.projectId()).eq(ReLotteryChipEntity::getBatchCode,req.batchCode().trim()).isNotNull(ReLotteryChipEntity::getLotteryRank))>0)
            throw new BizException("BATCH_PUBLISHED","顺位已发布，不能增加本批次筹号");
        inventoryService.requireProject(tenantId, req.projectId());
        inventoryService.requireOpportunity(tenantId, req.opportunityId());

        ReLotteryChipEntity chip = new ReLotteryChipEntity();
        chip.setTenantId(tenantId);
        chip.setProjectId(req.projectId());
        chip.setBatchCode(req.batchCode().trim());
        chip.setOpportunityId(req.opportunityId());
        chip.setChipNo(req.chipNo().trim());
        chip.setIntentLayout(req.intentLayout());
        chip.setEarnestAmount(req.earnestAmount() != null ? req.earnestAmount() : BigDecimal.ZERO);
        chip.setEarnestStatus(chip.getEarnestAmount().compareTo(BigDecimal.ZERO) > 0 ? "PAID" : "NONE");
        chip.setSelectionStatus("REGISTERED");
        chip.setVersion(1);
        chip.setCreatedAt(LocalDateTime.now());
        chip.setUpdatedAt(LocalDateTime.now());
        lotteryChipMapper.insert(chip);
        return toChipResponse(chip);
    }

    @Transactional
    public List<LotteryChipResponse> publishLotteryOrder(Long projectId, String batchCode) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        lotteryChipMapper.lockProject(tenantId,projectId);
        List<ReLotteryChipEntity> chips = lotteryChipMapper.selectList(new LambdaQueryWrapper<ReLotteryChipEntity>()
                .eq(ReLotteryChipEntity::getTenantId, tenantId)
                .eq(ReLotteryChipEntity::getProjectId, projectId)
                .eq(ReLotteryChipEntity::getBatchCode, batchCode.trim())
                .orderByAsc(ReLotteryChipEntity::getId));
        if (chips.isEmpty()) {
            throw new BizException("LOTTERY_BATCH_EMPTY", "暂无认筹号可摇号");
        }
        if(chips.stream().anyMatch(chip->chip.getLotteryRank()!=null))
            return chips.stream().sorted(Comparator.comparing(ReLotteryChipEntity::getLotteryRank)).map(this::toChipResponse).toList();
        chips=new ArrayList<>(chips);Collections.shuffle(chips,new java.security.SecureRandom());
        String snapshotSource = chips.stream().map(ReLotteryChipEntity::getChipNo).reduce((a, b) -> a + "," + b).orElse("");
        String snapshotHash = sha256(tenantId + ":" + projectId + ":" + batchCode + ":" + snapshotSource);
        LocalDateTime now = LocalDateTime.now();
        int rank = 1;
        for (ReLotteryChipEntity c : chips) {
            c.setLotteryRank(rank);
            c.setLotterySnapshotHash(snapshotHash);
            c.setSelectionStatus(rank == 1 ? "CALLED" : "REGISTERED");
            c.setCallExpiresAt(rank == 1 ? now.plusMinutes(5) : null);
            c.setVersion((c.getVersion() == null ? 1 : c.getVersion()) + 1);
            c.setUpdatedAt(now);
            lotteryChipMapper.updateById(c);
            rank++;
        }
        return chips.stream().map(this::toChipResponse).toList();
    }

    private static final class ExpiredLotteryCall extends BizException {
        ExpiredLotteryCall(){super("LOTTERY_CALL_EXPIRED","当前叫号已过时自动跳过");}
    }
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED,noRollbackFor=ExpiredLotteryCall.class)
    public LotteryChipResponse selectLotteryUnit(Long chipId, LotterySelectUnitRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        // A not-yet-called participant can check their turn without locking the opening for every other visitor.
        String observed = lotteryChipMapper.selectionStatus(tenantId, chipId);
        if (observed == null) throw new BizException("CHIP_NOT_FOUND", "认筹筹号不存在");
        if (!"CALLED".equals(observed) && !"SELECTED".equals(observed)) {
            throw new BizException("NOT_CALLED", "请按已发布的顺位等候叫号");
        }
        lotteryChipMapper.lockProjectForChip(tenantId,chipId);
        ReLotteryChipEntity chip = lotteryChipMapper.selectById(chipId);
        if (chip == null || !tenantId.equals(chip.getTenantId())) {
            throw new BizException("CHIP_NOT_FOUND", "认筹筹号不存在");
        }
        LocalDateTime now = LocalDateTime.now();
        if ("SELECTED".equals(chip.getSelectionStatus()) && Objects.equals(req.unitId(),chip.getSelectedUnitId())) return toChipResponse(chip);
        if (!"CALLED".equals(chip.getSelectionStatus())) throw new BizException("NOT_CALLED","请按已发布的顺位等候叫号");
        if (chip.getCallExpiresAt()==null || chip.getCallExpiresAt().isBefore(now)) {
            expireCall(tenantId,chipId);throw new ExpiredLotteryCall();
        }
        ReUnitEntity unit = inventoryService.requireUnit(tenantId, req.unitId());
        if(!chip.getProjectId().equals(unit.getProjectId())) throw new BizException("UNIT_PROJECT","请选择本次开盘项目的房号");
        int locked = unitMapper.lockUnitAtomic(tenantId, unit.getId(), unit.getVersion(), "HELD", now);
        if (locked == 0) {
            throw new BizException("UNIT_CONCURRENT_LOCKED", "手慢了，该房源已被其他客户选走");
        }
        int claimed = lotteryChipMapper.claimSelectionSlotAtomic(tenantId, chipId, unit.getId(), chip.getVersion(), now);
        if (claimed == 0) {
            throw new BizException("CHIP_ALREADY_SELECTED", "当前筹号状态已变更，不能重复选房");
        }
        chip.setSelectionStatus("SELECTED");
        chip.setSelectedUnitId(unit.getId());
        chip.setVersion(chip.getVersion() + 1);
        chip.setUpdatedAt(now);
        callNextChip(chip);
        ReUnitHoldRequestEntity hold=new ReUnitHoldRequestEntity();
        hold.setTenantId(tenantId);hold.setProjectId(unit.getProjectId());hold.setUnitId(unit.getId());hold.setOpportunityId(chip.getOpportunityId());
        hold.setApplicantUserId(actor.userId());hold.setRequestMode("LOTTERY");hold.setRequestStatus("CONFIRMED");
        hold.setInventoryVersionAtReq(unit.getVersion());hold.setConfirmedBy(actor.userId());hold.setRequestedUntil(now.plusHours(48));
        hold.setConfirmedUntil(hold.getRequestedUntil());hold.setConfirmEvidence("开盘筹号 "+chip.getChipNo());hold.setVersion(1);
        hold.setCreatedAt(now);hold.setUpdatedAt(now);holdRequestMapper.insert(hold);
        return toChipResponse(chip);
    }

    @Transactional
    public void expireCall(Long tenant,Long chipId) {
        lotteryChipMapper.lockProjectForChip(tenant,chipId);
        var chip=lotteryChipMapper.selectById(chipId);
        if (chip!=null && tenant.equals(chip.getTenantId()) && lotteryChipMapper.expireCall(tenant,chipId,LocalDateTime.now())>0) callNextChip(chip);
    }
    private void callNextChip(ReLotteryChipEntity chip) {
        Long next=lotteryChipMapper.nextRank(chip.getTenantId(),chip.getProjectId(),chip.getBatchCode());
        if(next!=null) lotteryChipMapper.callNext(chip.getTenantId(),next,LocalDateTime.now().plusMinutes(5));
    }

    // ==================== C05 报价单 ====================

    @Transactional
    public QuoteResponse createQuote(QuoteCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        securityService.requireOpportunityDetails(inventoryService.requireOpportunity(tenantId, req.opportunityId()),actor);
        ReUnitEntity unit = inventoryService.requireUnit(tenantId, req.unitId());
        if (req.validUntil()!=null && !req.validUntil().isAfter(LocalDateTime.now()) || req.storeSubsidyCost()!=null && req.storeSubsidyCost().signum()<0)
            throw new BizException("INVALID_QUOTE","请核对报价有效期和内部补贴金额");
        RealEstateCustomerBenefits.validate(objectMapper,req.benefitsJson());
        inventoryService.validateQuoteDiscount(unit, req.discountAmount());

        BigDecimal listPrice = unit.getTotalPrice();
        BigDecimal payable = listPrice.subtract(req.discountAmount());
        if (payable.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BizException("INVALID_PAYABLE_PRICE", "折后总价必须大于 0");
        }

        ReQuoteEntity quote = new ReQuoteEntity();
        quote.setTenantId(tenantId);
        quote.setOpportunityId(req.opportunityId());
        quote.setProjectId(unit.getProjectId());
        quote.setUnitId(unit.getId());
        quote.setCurrency(unit.getCurrency());
        quote.setListTotalPrice(listPrice);
        quote.setDiscountAmount(req.discountAmount());
        quote.setPayableTotalPrice(payable);
        quote.setBenefitsJson(req.benefitsJson());
        quote.setStoreSubsidyCost(req.storeSubsidyCost() != null ? req.storeSubsidyCost() : BigDecimal.ZERO);
        quote.setCostBearer(req.costBearer() != null ? req.costBearer().trim().toUpperCase(Locale.ROOT) : "DEVELOPER");
        quote.setApprovalStatus(req.discountAmount().compareTo(listPrice.multiply(new BigDecimal("0.05"))) > 0
                || RealEstateCustomerBenefits.parking(objectMapper,req.benefitsJson()).signum()>0
                ? "PENDING_APPROVAL" : "APPROVED");
        quote.setValidUntil(req.validUntil() != null ? req.validUntil() : LocalDateTime.now().plusDays(7));
        quote.setPriceVersionAtQuote(unit.getPriceVersion());
        quote.setVersion(1);
        quote.setCreatedAt(LocalDateTime.now());
        quote.setCreatedBy(actor.userId());
        quote.setUpdatedAt(LocalDateTime.now());
        quoteMapper.insert(quote);
        return toQuoteResponse(quote, false);
    }

    @Transactional
    public QuoteResponse approveQuote(Long quoteId, boolean approved) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReQuoteEntity quote = requireQuote(tenantId, quoteId);
        String outcome=approved?"APPROVED":"REJECTED";
        if(approved) {
            var unit=inventoryService.requireUnit(tenantId,quote.getUnitId());
            if (!Objects.equals(unit.getPriceVersion(),quote.getPriceVersionAtQuote()) || !quote.getValidUntil().isAfter(LocalDateTime.now()))
                throw new BizException("STALE_QUOTE","该报价已过期或价格已调整，请重新报价");
            inventoryService.validateQuoteDiscount(unit,quote.getDiscountAmount());
        }
        if(outcome.equals(quote.getApprovalStatus()))return toQuoteResponse(quote,false);
        if(!"PENDING_APPROVAL".equals(quote.getApprovalStatus())) throw new BizException("QUOTE_REVIEWED","报价已复核，不能覆盖原结果");
        if(quoteMapper.update(null,new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<ReQuoteEntity>()
                .eq(ReQuoteEntity::getTenantId,tenantId).eq(ReQuoteEntity::getId,quoteId).eq(ReQuoteEntity::getApprovalStatus,"PENDING_APPROVAL")
                .set(ReQuoteEntity::getApprovalStatus,outcome).set(ReQuoteEntity::getVersion,quote.getVersion()+1))!=1) {
            throw new BizException("QUOTE_REVIEWED","报价已被复核，请刷新");
        }
        quote.setApprovalStatus(outcome);
        quote.setVersion(quote.getVersion() + 1);
        quote.setUpdatedAt(LocalDateTime.now());
        return toQuoteResponse(quote, false);
    }

    // ==================== C08 成交单全流程 ====================

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public SaleBundleResponse subscribeBundle(SaleBundleRequest req) {
        var actor=requirePrincipal();RealEstateRoleAccess.require(actor,"trade");
        var main=req.main();var parking=req.parking();Long tenant=actor.tenantId();
        if(req.requestKey()==null || req.requestKey().isBlank() || req.requestKey().length()>80 || main==null || parking==null ||
                !Objects.equals(main.opportunityId(),parking.opportunityId()) || Objects.equals(main.unitId(),parking.unitId()))
            throw new BizException("INVALID_BUNDLE","请选择同一家庭的住宅报价与独立车位报价");
        String key=req.requestKey().trim();String hash;
        try {
            byte[] content=objectMapper.writer().with(com.fasterxml.jackson.databind.SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
                    .writeValueAsBytes(List.of(main,parking));
            hash=HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(content));
        } catch(java.security.NoSuchAlgorithmException|com.fasterxml.jackson.core.JsonProcessingException ex) {
            throw new IllegalStateException("无法识别组合认购申请",ex);
        }
        for(long id:java.util.stream.LongStream.of(main.unitId(),parking.unitId()).sorted().toArray()) unitMapper.lockRecord(tenant,id);
        var existing=orderMapper.byBundleKey(tenant,key);
        if(existing!=null) {
            if(!hash.equals(existing.requestHash())) throw new BizException("BUNDLE_KEY_REUSED","该请求号已用于其他认购资料");
            requireOrder(tenant,existing.mainOrderId());return bundleResponse(existing);
        }
        var home=inventoryService.requireUnit(tenant,main.unitId());var space=inventoryService.requireUnit(tenant,parking.unitId());
        if(!"RESIDENTIAL".equals(home.getProductType()) || !"PARKING".equals(space.getProductType()) || !home.getProjectId().equals(space.getProjectId()))
            throw new BizException("INVALID_BUNDLE","组合认购需选择同一项目的住宅与车位");
        var mainOrder=subscribeOrder(main);var parkingOrder=subscribeOrder(parking);
        orderMapper.addBundle(tenant,key,hash,main.opportunityId(),mainOrder.id(),parkingOrder.id(),main.quoteId(),parking.quoteId(),actor.userId());
        return bundleResponse(orderMapper.byBundleKey(tenant,key));
    }
    public SaleBundleResponse saleBundle(Long orderId) {
        var actor=requirePrincipal();
        RealEstateRoleAccess.require(actor,"query");
        var order=requireOrder(actor.tenantId(),orderId);
        if(order.getOpportunityId()!=null) {
            securityService.requireOpportunityDetails(inventoryService.requireOpportunity(actor.tenantId(),order.getOpportunityId()),actor);
        }
        var row=orderMapper.byBundleOrder(actor.tenantId(),orderId);
        return row==null?null:bundleResponse(row);
    }
    private SaleBundleResponse bundleResponse(ReOrderMapper.SaleBundle row) {
        return new SaleBundleResponse(row.id(),row.mainOrderId(),row.parkingOrderId(),row.mainQuoteId(),row.parkingQuoteId());
    }

    @Transactional
    public OrderResponse subscribeOrder(OrderSubscribeRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = inventoryService.requireOpportunity(tenantId, req.opportunityId());
        ReUnitEntity unit = inventoryService.requireUnit(tenantId, req.unitId());
        ReProjectEntity project = inventoryService.requireProject(tenantId, unit.getProjectId());
        ReQuoteEntity quote = requireQuote(tenantId, req.quoteId());

        if (!Objects.equals(quote.getOpportunityId(), opp.getId())) {
            throw new BizException("QUOTE_OPPORTUNITY_MISMATCH", "报价单与当前购房机会不匹配");
        }
        if (!Objects.equals(quote.getUnitId(), unit.getId())) {
            throw new BizException("QUOTE_UNIT_MISMATCH", "报价单与目标房源不匹配");
        }

        if (!"APPROVED".equals(quote.getApprovalStatus())) {
            throw new BizException("QUOTE_NOT_APPROVED", "报价单尚未获批");
        }
        if (quote.getValidUntil().isBefore(LocalDateTime.now()) || !Objects.equals(quote.getPriceVersionAtQuote(),unit.getPriceVersion())) {
            throw new BizException("QUOTE_EXPIRED", "房源定价或报价有效期已变化，请重新报批");
        }
        if (Integer.valueOf(1).equals(unit.getExternalConflictFlag())) {
            throw new BizException("UNIT_CONFLICT_BLOCKED", "房源存在外联冲突，冻结转认购");
        }
        if ("AVAILABLE".equals(unit.getUnitStatus())) {
            int locked = unitMapper.lockUnitAtomic(tenantId, unit.getId(), unit.getVersion(), "SUBSCRIBED", LocalDateTime.now());
            if (locked == 0) {
                throw new BizException("UNIT_CONCURRENT_LOCKED", "房源已被占用");
            }
        } else if ("HELD".equals(unit.getUnitStatus())) {
            if(holdRequestMapper.selectCount(new LambdaQueryWrapper<ReUnitHoldRequestEntity>().eq(ReUnitHoldRequestEntity::getTenantId,tenantId)
                    .eq(ReUnitHoldRequestEntity::getUnitId,unit.getId()).eq(ReUnitHoldRequestEntity::getOpportunityId,opp.getId())
                    .eq(ReUnitHoldRequestEntity::getRequestStatus,"CONFIRMED").gt(ReUnitHoldRequestEntity::getConfirmedUntil,LocalDateTime.now()))==0)
                throw new BizException("HOLD_OWNER_MISMATCH","此房号已被其他机会锁定或有效锁已到期");
            int updated = unitMapper.updateUnitStatusWithVersion(tenantId, unit.getId(), unit.getVersion(), "SUBSCRIBED", LocalDateTime.now());
            if (updated == 0) {
                throw new BizException("UNIT_CONCURRENT_LOCKED", "房源锁房状态发生并发变化");
            }
        } else {
            throw new BizException("UNIT_NOT_SUBSCRIBABLE", "房源状态不可认购：" + unit.getUnitStatus());
        }

        LocalDateTime now = LocalDateTime.now();
        ReOrderEntity order = new ReOrderEntity();
        order.setTenantId(tenantId);
        order.setOrderNo("ORD-" + UUID.randomUUID().toString());
        order.setOpportunityId(opp.getId());
        order.setProjectId(project.getId());
        order.setUnitId(unit.getId());
        order.setQuoteId(quote.getId());
        order.setOwnerUserId(opp.getOwnerUserId() != null ? opp.getOwnerUserId() : actor.userId());
        order.setOwnerDeptId(opp.getDeptId() != null && opp.getDeptId() > 0 ? opp.getDeptId() : null);
        order.setSaleMode(project.getSaleMode());
        order.setReceivingLegalEntity(project.getReceivingLegalEntity());
        order.setBuyerInfoJson(buyerRoster.protectInput(order.getOrderNo(),req.buyerInfoJson(),null));
        order.setComplianceMaterialsJson(buyerRoster.protectReview(req.complianceMaterialsJson()));
        order.setComplianceMissingJson(toJson(req.missingMaterials() != null ? req.missingMaterials() : List.of()));
        order.setPaymentMethod(normalizeMethod(req.paymentMethod()));
        order.setAgreedTotalPrice(quote.getPayableTotalPrice());
        order.setCurrency(quote.getCurrency());
        order.setOrderStatus("SUBSCRIBED");
        order.setSignDeadline(req.signDeadline() != null ? req.signDeadline() : LocalDate.now().plusDays(7));
        order.setCustomFieldsJson(req.customFields() != null ? toJson(req.customFields()) : null);
        order.setSubscribedAt(now);
        order.setVersion(1);
        order.setCreatedAt(now);
        order.setCreatedBy(actor.userId());
        order.setUpdatedAt(now);
        order.setDeleted(0);
        orderMapper.insert(order);
        orderMapper.bindOpportunityAgreements(tenantId, opp.getId(), order.getId());

        rebuildPaymentSchedule(order, quote.getPayableTotalPrice(), new BigDecimal("0.30"), order.getPaymentMethod());
        orderMapper.updateLinkedBusinessStage(tenantId, opp.getId(), now);
        return toOrderResponse(order);
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public OrderResponse confirmSigning(Long orderId, List<String> verifiedMaterials) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        orderMapper.lockForSettlement(tenantId,orderId);
        ReOrderEntity order = requireOrder(tenantId, orderId);
        if (!"SUBSCRIBED".equals(order.getOrderStatus())) {
            throw new BizException("ORDER_NOT_SUBSCRIBED", "仅认购中成交单可确认签约");
        }
        ReUnitEntity unit = inventoryService.requireUnit(tenantId, order.getUnitId());
        if (Integer.valueOf(1).equals(unit.getExternalConflictFlag())) {
            throw new BizException("SIGNING_BLOCKED_CONFLICT", "存在外联状态冲突，阻断签约！请先完成案场确认");
        }
        verifySigningMaterials(order, verifiedMaterials, actor);
        ReQuoteEntity quote = requireQuote(tenantId, order.getQuoteId());
        if (order.getPendingAmendmentId()!=null) throw new BizException("AMENDMENT_PENDING","请先处理本单待审核变更");
        if (quote.getValidUntil().isBefore(LocalDateTime.now()) || !Objects.equals(quote.getPriceVersionAtQuote(),unit.getPriceVersion())) {
            throw new BizException("QUOTE_EXPIRED", "房源价格或报价有效期已变化，请重算并重签报价");
        }
        LocalDateTime now = LocalDateTime.now();
        int updated = unitMapper.updateUnitStatusWithVersion(tenantId, unit.getId(), unit.getVersion(), "SIGNED", now);
        if (updated == 0) {
            throw new BizException("UNIT_VERSION_CONFLICT", "房态已被修改");
        }

        ReOpportunityEntity opp = inventoryService.requireOpportunity(tenantId, order.getOpportunityId());
        CrmContractEntity contract = new CrmContractEntity();
        contract.setTenantId(tenantId);
        contract.setContractNo("RE-" + order.getOrderNo());
        contract.setName(unit.getUnitLabel() + " 购房成交单");
        contract.setCustomerId(opp.getPrimaryCustomerId() != null ? opp.getPrimaryCustomerId() : 0L);
        contract.setBusinessId(opp.getCrmBusinessId());
        contract.setTotalPrice(order.getAgreedTotalPrice());
        contract.setStartTime(LocalDate.now());
        contract.setStatus("SIGNED");
        contract.setSignerUserName(actor.username());
        contract.setCreatedAt(now);
        contract.setCreatedBy(actor.userId());
        contract.setUpdatedAt(now);
        contract.setDeleted(0);
        crmContractMapper.insert(contract);

        order.setCrmContractId(contract.getId());
        order.setOrderStatus("SIGNED");
        order.setSignedAt(now);
        order.setMortgageStage("ALL_CASH".equals(order.getPaymentMethod()) ? null : "SUBMITTED");
        order.setVersion(order.getVersion() + 1);
        order.setUpdatedAt(now);
        order.setUpdatedBy(actor.userId());
        orderMapper.updateById(order);

        tiers.synchronize(order,java.time.YearMonth.from(now).toString());
        orderMapper.createHandover(tenantId,order.getId(),actor.userId());
        orderMapper.updateLinkedBusinessStage(tenantId, opp.getId(), now);
        return toOrderResponse(order);
    }

    /**
     * 二阶段换房 1：锁定目标新房，保持原房仍为当前成交单占用状态。
     */
    @Transactional
    public OrderResponse initiateSwap(Long orderId, OrderSwapRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        orderMapper.lockForSettlement(tenantId,orderId);
        ReOrderEntity order = requireOrder(tenantId, orderId);
        ReUnitEntity target = inventoryService.requireUnit(tenantId, req.targetUnitId());
        if(!"SUBSCRIBED".equals(order.getOrderStatus()) || order.getPendingAmendmentId()!=null)
            throw new BizException("SWAP_STATE","仅未签且没有其他待审变更的认购单可申请换房");
        if(!Objects.equals(target.getProjectId(),order.getProjectId())) throw new BizException("SWAP_PROJECT","跨项目需单独核价和办理");
        if (Objects.equals(order.getUnitId(), target.getId())) {
            throw new BizException("SWAP_SAME_UNIT", "目标房源与当前房源相同");
        }
        if(req.targetQuoteId()!=null) {
            var requested=requireQuote(tenantId,req.targetQuoteId());
            if(!Objects.equals(requested.getUnitId(),target.getId()) || !Objects.equals(requested.getOpportunityId(),order.getOpportunityId())
                    || !"APPROVED".equals(requested.getApprovalStatus()) || !requested.getValidUntil().isAfter(LocalDateTime.now())
                    || !Objects.equals(requested.getPriceVersionAtQuote(),target.getPriceVersion()))
                throw new BizException("SWAP_QUOTE_INVALID","请选择当前房号已审批且有效的报价");
        }
        LocalDateTime now = LocalDateTime.now();
        int locked = unitMapper.lockUnitAtomic(tenantId, target.getId(), target.getVersion(), "HELD", now);
        if (locked == 0) {
            throw new BizException("TARGET_UNIT_UNAVAILABLE", "目标新房当前不可锁定");
        }
        ReUnitHoldRequestEntity hold = new ReUnitHoldRequestEntity();
        hold.setTenantId(tenantId);
        hold.setUnitId(target.getId());
        hold.setProjectId(target.getProjectId());
        hold.setOpportunityId(order.getOpportunityId());
        hold.setQuoteVersionId(req.targetQuoteId());
        hold.setApplicantUserId(actor.userId());
        hold.setRequestMode("SWAP_HOLD");
        hold.setRequestStatus("CONFIRMED");
        hold.setRequestedUntil(now.plusHours(48));
        hold.setConfirmedUntil(now.plusHours(48));
        hold.setConfirmedBy(actor.userId());
        hold.setInventoryVersionAtReq(target.getVersion());
        hold.setVersion(1);
        hold.setCreatedAt(now);
        hold.setUpdatedAt(now);
        holdRequestMapper.insert(hold);

        order.setOrderStatus("SWAP_PENDING");
        order.setSwapTargetUnitId(target.getId());
        order.setSwapTargetHoldId(hold.getId());
        order.setVersion(order.getVersion() + 1);
        order.setUpdatedAt(now);
        orderMapper.updateById(order);
        return toOrderResponse(order);
    }

    /**
     * 二阶段换房 2：审批通过则换入新房并释放旧房；驳回则保留旧房并释放新房。
     */
    @Transactional
    public OrderResponse decideSwap(Long orderId, OrderSwapDecisionRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        orderMapper.lockForSettlement(tenantId,orderId);
        ReOrderEntity order = requireOrder(tenantId, orderId);
        if (!"SWAP_PENDING".equals(order.getOrderStatus()) || order.getSwapTargetUnitId() == null) {
            throw new BizException("SWAP_NOT_PENDING", "当前成交单不处于换房审批状态");
        }
        LocalDateTime now = LocalDateTime.now();
        ReUnitEntity oldUnit = inventoryService.requireUnit(tenantId, order.getUnitId());
        ReUnitEntity newUnit = inventoryService.requireUnit(tenantId, order.getSwapTargetUnitId());

        if (req.approved()) {
            int rel = unitMapper.updateUnitStatusWithVersion(tenantId, oldUnit.getId(), oldUnit.getVersion(), "AVAILABLE", now);
            int occ = unitMapper.updateUnitStatusWithVersion(tenantId, newUnit.getId(), newUnit.getVersion(), "SUBSCRIBED", now);
            if (rel == 0 || occ == 0) {
                throw new BizException("UNIT_VERSION_CONFLICT", "换房房态发生并发冲突，已整单回滚");
            }
            ReUnitHoldRequestEntity hold=order.getSwapTargetHoldId()==null?null:holdRequestMapper.selectById(order.getSwapTargetHoldId());
            if (hold==null || !tenantId.equals(hold.getTenantId()) || !Objects.equals(hold.getOpportunityId(),order.getOpportunityId())
                    || !"CONFIRMED".equals(hold.getRequestStatus()) || !hold.getConfirmedUntil().isAfter(now) || Integer.valueOf(1).equals(newUnit.getExternalConflictFlag()))
                throw new BizException("SWAP_HOLD_INVALID","目标锁已过期或库存有冲突，请先核验");
            Long quoteId=hold.getQuoteVersionId();
            if (quoteId==null) quoteId=createQuote(new QuoteCreateRequest(order.getOpportunityId(),newUnit.getId(),BigDecimal.ZERO,null,null,null,null)).id();
            ReQuoteEntity replacement=requireQuote(tenantId,quoteId);
            if (!Objects.equals(replacement.getOpportunityId(),order.getOpportunityId()) || !Objects.equals(replacement.getUnitId(),newUnit.getId())
                    || !now.isBefore(replacement.getValidUntil()) || !"APPROVED".equals(replacement.getApprovalStatus())
                    || !Objects.equals(replacement.getPriceVersionAtQuote(),newUnit.getPriceVersion()))
                throw new BizException("SWAP_QUOTE_INVALID","换房目标报价已经失效");
            order.setQuoteId(replacement.getId());BigDecimal nextTotalPrice=replacement.getPayableTotalPrice();
            hold.setRequestStatus("CONSUMED");hold.setUpdatedAt(now);holdRequestMapper.updateById(hold);
            order.setUnitId(newUnit.getId());
            order.setAgreedTotalPrice(nextTotalPrice);
            order.setOrderStatus("SUBSCRIBED");
            rebuildPaymentSchedule(order, nextTotalPrice, new BigDecimal("0.30"), order.getPaymentMethod());
        } else {
            int relNew = unitMapper.updateUnitStatusWithVersion(tenantId, newUnit.getId(), newUnit.getVersion(), "AVAILABLE", now);
            if (relNew == 0) {
                throw new BizException("UNIT_VERSION_CONFLICT", "释放换房目标房源时发生并发冲突，请重试");
            }
            if (order.getSwapTargetHoldId() != null) {
                ReUnitHoldRequestEntity hold = holdRequestMapper.selectById(order.getSwapTargetHoldId());
                if (hold != null) {
                    hold.setRequestStatus("RELEASED");
                    hold.setUpdatedAt(now);
                    holdRequestMapper.updateById(hold);
                }
            }
            order.setOrderStatus("SUBSCRIBED");
        }
        order.setSwapTargetUnitId(null);
        order.setSwapTargetHoldId(null);
        order.setVersion(order.getVersion() + 1);
        order.setUpdatedAt(now);
        orderMapper.updateById(order);
        orderMapper.updateLinkedBusinessStage(tenantId, order.getOpportunityId(), now);
        securityService.recordAudit(tenantId,actor,"DECIDE_SWAP","RE_ORDER",orderId.toString(),toJson(Map.of("approved",req.approved(),"reason",Objects.toString(req.reason(),""))));
        return toOrderResponse(order);
    }

    @Transactional
    public void expireSwap(Long tenant,Long orderId) {
        orderMapper.lockForSettlement(tenant,orderId);
        var order=orderMapper.selectById(orderId);
        if(order==null || !tenant.equals(order.getTenantId()) || !"SWAP_PENDING".equals(order.getOrderStatus()) || order.getSwapTargetHoldId()==null) return;
        var hold=holdRequestMapper.selectById(order.getSwapTargetHoldId());
        if(hold==null || !tenant.equals(hold.getTenantId()) || !"CONFIRMED".equals(hold.getRequestStatus()) || hold.getConfirmedUntil().isAfter(LocalDateTime.now())) return;
        var unit=inventoryService.requireUnit(tenant,hold.getUnitId());
        if ("HELD".equals(unit.getUnitStatus()) && Objects.equals(unit.getVersion(),hold.getInventoryVersionAtReq()+1)) {
            String state=Integer.valueOf(1).equals(unit.getExternalConflictFlag())?"PENDING_VERIFY":"AVAILABLE";
            if(unitMapper.updateUnitStatusWithVersion(tenant,unit.getId(),unit.getVersion(),state,LocalDateTime.now())!=1)
                throw new BizException("SWAP_HOLD_CHANGED","目标房状态刚刚变化，请重试");
        }
        hold.setRequestStatus("EXPIRED");hold.setUpdatedAt(LocalDateTime.now());holdRequestMapper.updateById(hold);
        order.setSwapTargetUnitId(null);order.setSwapTargetHoldId(null);order.setOrderStatus("SUBSCRIBED");
        order.setVersion(order.getVersion()+1);order.setUpdatedAt(LocalDateTime.now());orderMapper.updateById(order);
    }

    @Transactional
    public OrderResponse modifyBuyerOrPayment(Long orderId, OrderModifyRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        orderMapper.lockForSettlement(tenantId,orderId);
        ReOrderEntity order=requireOrder(tenantId,orderId);
        if (order.getPendingAmendmentId()!=null) throw new BizException("AMENDMENT_PENDING","本单已有待复核变更");
        validateAmendment(order,req);
        var row=new HashMap<String,Object>();
        row.put("tenant",tenantId);row.put("orderId",orderId);row.put("version",order.getVersion()+1);row.put("actor",actor.userId());
        var protectedRequest=new OrderModifyRequest(
                req.buyerInfoJson()==null?null:buyerRoster.protectInput(order.getOrderNo(),req.buyerInfoJson(),order.getBuyerInfoJson()),req.paymentMethod(),req.downPaymentRatio(),
                buyerRoster.protectReview(req.complianceMaterialsJson()),req.missingMaterials(),req.reason(),req.signedAgreement(),req.replacementQuoteId());
        row.put("reason",req.reason().trim());row.put("proposal",toJson(protectedRequest));row.put("previous",buyerRoster.sealPrevious(order.getOrderNo(),toJson(toOrderResponse(order)),order.getBuyerInfoJson(),order.getComplianceMaterialsJson()));
        orderMapper.insertAmendment(row);
        order.setPendingAmendmentId(((Number)row.get("id")).longValue());
        order.setVersion(order.getVersion()+1);order.setUpdatedBy(actor.userId());order.setUpdatedAt(LocalDateTime.now());
        orderMapper.updateById(order);
        return toOrderResponse(order);
    }

    public AmendmentDetails pendingAmendment(Long id) {
        AuthPrincipal actor=requirePrincipal(); ReOrderEntity order=requireOrder(actor.tenantId(),id);
        if (order.getPendingAmendmentId()==null) throw new BizException("AMENDMENT_CLOSED","成交单没有待审核变更");
        if (!actor.userId().equals(order.getOwnerUserId()) && !RealEstateRoleAccess.has(actor,"team"))
            throw new BizException("FORBIDDEN","仅经办人与负责复核的经理可查看变更材料");
        var pending=orderMapper.amendment(actor.tenantId(),id,order.getPendingAmendmentId());
        {
            boolean owner=actor.userId().equals(order.getOwnerUserId());
            try {
                var retained=(com.fasterxml.jackson.databind.node.ObjectNode)objectMapper.readTree(pending.proposalJson());
                if(retained.hasNonNull("buyerInfoJson")) retained.put("buyerInfoJson",owner?buyerRoster.masked(order.getOrderNo(),retained.path("buyerInfoJson").asText()):buyerNames(retained.path("buyerInfoJson").asText()));
                if(!owner) retained.remove("complianceMaterialsJson");
                else if(retained.hasNonNull("complianceMaterialsJson"))retained.put("complianceMaterialsJson",buyerRoster.readReview(retained.path("complianceMaterialsJson").asText()));
                return new AmendmentDetails(pending.id(),pending.requestedBy(),pending.reason(),retained.toString(),pending.status(),pending.orderVersion());
            } catch(JsonProcessingException ex){throw new BizException("AMENDMENT_INVALID","请重新核对原始变更材料");}
        }
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public OrderResponse reviewAmendment(Long orderId,Long amendmentId,AmendmentDecision decision) {
        AuthPrincipal actor=requirePrincipal();
        RealEstateRoleAccess.require(actor,"team");
        orderMapper.lockForSettlement(actor.tenantId(),orderId);
        ReOrderEntity order=requireOrder(actor.tenantId(),orderId);
        var amendment=orderMapper.amendment(actor.tenantId(),orderId,amendmentId);
        String outcome=decision.approved()?"APPROVED":"REJECTED";
        if (amendment==null) throw new BizException("AMENDMENT_MISSING","成交单变更不存在");
        if (outcome.equals(amendment.status())) return toOrderResponse(order);
        if (!Objects.equals(order.getPendingAmendmentId(),amendmentId) || !"PENDING".equals(amendment.status()))
            throw new BizException("AMENDMENT_CLOSED","此变更已处理");
        if (actor.userId().equals(amendment.requestedBy())) throw new BizException("REVIEWER_REQUIRED","变更须由另一位有权经理复核");
        if (decision.evidence()==null || decision.evidence().isBlank()) throw new BizException("EVIDENCE_REQUIRED","请记录复核依据");
        if (decision.approved()) {
            if (!Objects.equals(order.getVersion(),amendment.orderVersion())) throw new BizException("AMENDMENT_STALE","单据已更新，请驳回后按最新资料重新申请");
            com.fasterxml.jackson.databind.JsonNode proposal;
            try {proposal=objectMapper.readTree(amendment.proposalJson());}
            catch(JsonProcessingException e){throw new BizException("AMENDMENT_INVALID","变更申请格式不正确");}
            if (proposal.has("disposition")) {
                applyTermination(order,proposal,actor);
            } else {
            OrderModifyRequest req;
            try { req=objectMapper.readValue(amendment.proposalJson(),OrderModifyRequest.class); }
            catch (JsonProcessingException e) {throw new BizException("AMENDMENT_INVALID","申请资料无效");}
            validateAmendment(order,req);
            boolean buyerChanged=req.buyerInfoJson()!=null && !jsonEquivalent(req.buyerInfoJson(),order.getBuyerInfoJson());
            if (buyerChanged) order.setBuyerInfoJson(buyerRoster.sealLegacy(order.getOrderNo(),req.buyerInfoJson()));
            if (req.complianceMaterialsJson()!=null) order.setComplianceMaterialsJson(buyerRoster.ensureReviewProtection(req.complianceMaterialsJson()));
            else if (buyerChanged) order.setComplianceMaterialsJson("{}");
            if (req.missingMaterials()!=null) order.setComplianceMissingJson(toJson(req.missingMaterials()));
            else if (buyerChanged) order.setComplianceMissingJson(toJson(List.of("新买受人身份与资格材料待核验")));
            if (req.replacementQuoteId()!=null) {
                var quote=requireQuote(actor.tenantId(),req.replacementQuoteId());
                if (!order.getUnitId().equals(quote.getUnitId()) || !order.getOpportunityId().equals(quote.getOpportunityId()) ||
                        !"APPROVED".equals(quote.getApprovalStatus()) || !quote.getValidUntil().isAfter(LocalDateTime.now()))
                    throw new BizException("QUOTE_MISMATCH","新方案须引用当前房号与买受人的有效已批报价");
                order.setQuoteId(quote.getId());order.setAgreedTotalPrice(quote.getPayableTotalPrice());
            }
            if (req.paymentMethod()!=null || req.replacementQuoteId()!=null) {
                String method=req.paymentMethod()==null?order.getPaymentMethod():normalizeMethod(req.paymentMethod());
                order.setPaymentMethod(method);
                if ("ALL_CASH".equals(method)) orderMapper.clearMortgageStage(actor.tenantId(),orderId);
                if ("ALL_CASH".equals(method)) order.setMortgageStage(null);
                else if ("SIGNED".equals(order.getOrderStatus()) && (order.getMortgageStage()==null || "REJECTED".equals(order.getMortgageStage()))) order.setMortgageStage("SUBMITTED");
                rebuildPaymentSchedule(order,order.getAgreedTotalPrice(),ratio(req.downPaymentRatio()),method);
            }
        }
        }
        if(orderMapper.reviewAmendment(actor.tenantId(),amendmentId,actor.userId(),outcome,decision.evidence().trim())!=1)
            throw new BizException("AMENDMENT_CLOSED","该申请刚刚已处理，请刷新");
        order.setPendingAmendmentId(null);order.setVersion(order.getVersion()+1);
        order.setUpdatedAt(LocalDateTime.now());order.setUpdatedBy(actor.userId());orderMapper.updateById(order);
        if("CANCELLED".equals(order.getOrderStatus())) {
            orderMapper.updateLinkedBusinessStage(actor.tenantId(),order.getOpportunityId(),LocalDateTime.now());
            tiers.synchronize(order,java.time.YearMonth.now().toString());
        }
        securityService.recordAudit(actor.tenantId(),actor,"REVIEW_ORDER_AMENDMENT","RE_ORDER",orderId.toString(),toJson(Map.of("amendmentId",amendmentId,"result",outcome)));
        return toOrderResponse(order);
    }

    private boolean jsonEquivalent(String left,String right) {
        try {return Objects.equals(objectMapper.readTree(left),right==null?null:objectMapper.readTree(right));}
        catch(JsonProcessingException e){throw new BizException("AMENDMENT_INVALID","买受人或资料格式有误");}
    }
    private void validateAmendment(ReOrderEntity order,OrderModifyRequest req) {
        if (!Set.of("SUBSCRIBED","SIGNED").contains(order.getOrderStatus())) throw new BizException("ORDER_FINAL","本状态暂不能变更买受人或付款计划");
        if (req.reason()==null || req.reason().isBlank()) throw new BizException("AMENDMENT_REASON","请记录申请原因");
        if (req.paymentMethod()==null && req.buyerInfoJson()==null && req.replacementQuoteId()==null) throw new BizException("AMENDMENT_EMPTY","请选择买受人或付款方案");
        if (req.buyerInfoJson()!=null) {
            try {
                var buyers=objectMapper.readTree(req.buyerInfoJson());
                if (!buyers.isArray() || buyers.isEmpty() || !java.util.stream.StreamSupport.stream(buyers.spliterator(),false).allMatch(buyer->!buyer.path("name").asText("").isBlank()))
                    throw new BizException("BUYERS_REQUIRED","请录入每位买受人的姓名");
                if(req.complianceMaterialsJson()!=null) objectMapper.readTree(req.complianceMaterialsJson());
            } catch(JsonProcessingException e) {throw new BizException("AMENDMENT_INVALID","买受人或合规材料格式有误");}
        }
        if (req.paymentMethod()!=null) normalizeMethod(req.paymentMethod());
        ratio(req.downPaymentRatio());
        if ("SIGNED".equals(order.getOrderStatus())) {
            if (req.signedAgreement()==null || req.signedAgreement().isBlank()) throw new BizException("AGREEMENT_REQUIRED","已签合同变更须关联双方签署的补充协议");
            if ((req.paymentMethod()!=null || req.replacementQuoteId()!=null) && List.of("BANK_APPROVED","MORTGAGE_REGISTERED","BANK_DISBURSED").contains(Objects.toString(order.getMortgageStage(),"")))
                throw new BizException("MORTGAGE_FINAL","按揭已批或放款，须先完成银行方案变更");
        }
    }
    private static BigDecimal ratio(BigDecimal value) {
        if (value==null) return new BigDecimal("0.30");
        BigDecimal decimal=value.compareTo(BigDecimal.ONE)>0?value.movePointLeft(2):value;
        if(decimal.signum()<=0 || decimal.compareTo(BigDecimal.ONE)>0) throw new BizException("INVALID_DOWN_RATIO","首付比例必须大于零且不超过 100%");
        return decimal;
    }
    private static String normalizeMethod(String input) {
        String method=input.trim().toUpperCase(Locale.ROOT);
        if ("FULL".equals(method)) return "ALL_CASH";
        if (!Set.of("ALL_CASH","MORTGAGE","INSTALLMENT","COMBINED_LOAN","COMMERCIAL_LOAN","PROVIDENT_FUND").contains(method))
            throw new BizException("PAYMENT_METHOD","请选择有效付款方式");
        return method;
    }

    @Transactional
    public OrderResponse handleBreach(Long orderId, OrderBreachRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        orderMapper.lockForSettlement(tenantId,orderId);
        ReOrderEntity order = requireOrder(tenantId, orderId);
        if(!Set.of("SUBSCRIBED","SIGNED").contains(order.getOrderStatus()) || order.getPendingAmendmentId()!=null)
            throw new BizException("AMENDMENT_PENDING","本单状态不可提交或已有待办申请");
        if(req.reason()==null || req.reason().isBlank()) throw new BizException("AMENDMENT_REASON","请填写定金处置或延期依据");
        String disposition=req.action().trim().toUpperCase(Locale.ROOT);
        if(!Set.of("MUTUAL_CANCEL","RELEASE_UNIT","CANCELLED","FORFEIT_DEPOSIT","EXTEND").contains(disposition))
            throw new BizException("INVALID_BREACH_ACTION","请选择退订退定、违约没收定金或延期");
        if("SIGNED".equals(order.getOrderStatus()) && (req.signedAgreement()==null || req.signedAgreement().isBlank()))
            throw new BizException("AGREEMENT_REQUIRED","已签合同须关联已签署的解除或补充协议");
        if ("EXTEND".equals(disposition) && (req.newDeadline()==null || !req.newDeadline().isAfter(LocalDate.now())))
            throw new BizException("EXTENSION_DATE","请填写新的签约截止日");
        var proposal=new LinkedHashMap<String,Object>();proposal.put("disposition",disposition);proposal.put("signedAgreement",req.signedAgreement());proposal.put("newDeadline",req.newDeadline());
        var row=new HashMap<String,Object>();row.put("tenant",tenantId);row.put("actor",actor.userId());row.put("orderId",orderId);
        row.put("version",order.getVersion()+1);row.put("proposal",toJson(proposal));row.put("previous",buyerRoster.sealPrevious(order.getOrderNo(),toJson(toOrderResponse(order)),order.getBuyerInfoJson(),order.getComplianceMaterialsJson()));row.put("reason",req.reason());
        orderMapper.insertAmendment(row);order.setPendingAmendmentId(((Number)row.get("id")).longValue());
        order.setVersion(order.getVersion()+1);order.setUpdatedAt(LocalDateTime.now());order.setUpdatedBy(actor.userId());orderMapper.updateById(order);
        return toOrderResponse(order);
    }
    private void applyTermination(ReOrderEntity order,com.fasterxml.jackson.databind.JsonNode proposal,AuthPrincipal actor) {
        String action=proposal.path("disposition").asText();
        if("EXTEND".equals(action)) {order.setSignDeadline(LocalDate.parse(proposal.path("newDeadline").asText()));return;}
        LocalDateTime now=LocalDateTime.now();
        var unit=inventoryService.requireUnit(actor.tenantId(),order.getUnitId());
        String restored=Integer.valueOf(1).equals(unit.getExternalConflictFlag())?"PENDING_VERIFY":"AVAILABLE";
        if(unitMapper.updateUnitStatusWithVersion(actor.tenantId(),unit.getId(),unit.getVersion(),restored,now)!=1)
            throw new BizException("UNIT_VERSION_CONFLICT","房态已变化，请核对后再批");
        order.setOrderStatus("CANCELLED");
    }

    @Transactional
    public OrderResponse updateMortgageStage(Long orderId, OrderMortgageRequest req) {
        AuthPrincipal actor = requirePrincipal();
        RealEstateRoleAccess.require(actor,"trade","service");
        Long tenantId = actor.tenantId();
        orderMapper.lockForSettlement(tenantId,orderId);
        ReOrderEntity order = requireOrder(tenantId, orderId);
        String stage = req.mortgageStage().trim().toUpperCase(Locale.ROOT);
        if (!VALID_MORTGAGE_STAGES.contains(stage)) {
            throw new BizException("INVALID_MORTGAGE_STAGE", "无效的按揭节点状态");
        }
        order.setMortgageStage(stage);
        order.setVersion(order.getVersion() + 1);
        order.setUpdatedAt(LocalDateTime.now());
        orderMapper.updateById(order);
        return toOrderResponse(order);
    }

    public List<OrderResponse> listOrders(Long projectId, String orderStatus) {
        return listOrders(projectId, orderStatus, null);
    }

    public List<OrderResponse> listOrders(Long projectId, String orderStatus, Long recordId) {
        return listOrders(projectId,orderStatus,recordId,null,null,100,null);
    }

    @Transactional(readOnly = true)
    public List<OrderResponse> listOrders(Long projectId,String orderStatus,Long recordId,Long opportunityId,Long beforeId,int size,String orderNo) {
        AuthPrincipal actor = requirePrincipal();
        var criteria = new LambdaQueryWrapper<ReOrderEntity>().eq(ReOrderEntity::getTenantId,actor.tenantId())
                .eq(recordId!=null,ReOrderEntity::getId,recordId).eq(projectId!=null,ReOrderEntity::getProjectId,projectId)
                .eq(opportunityId!=null,ReOrderEntity::getOpportunityId,opportunityId).lt(beforeId!=null,ReOrderEntity::getId,beforeId)
                .eq(orderStatus!=null && !orderStatus.isBlank(),ReOrderEntity::getOrderStatus,orderStatus);
        if(orderNo!=null && !orderNo.isBlank()){
            String prefix=orderNo.trim().replace("\\","\\\\").replace("%","\\%").replace("_","\\_");
            criteria.likeRight(ReOrderEntity::getOrderNo,prefix);
        }
        var scope=operations.scope(actor);
        criteria.eq(ReOrderEntity::getDeleted,0);
        if (!scope.all()) criteria.and(q->{
            q.eq(ReOrderEntity::getOwnerUserId,actor.userId());
            if (departmentalTrade(actor))
                q.or().in(ReOrderEntity::getOwnerDeptId,scope.departments());
        });
        int limit=Math.max(1, Math.min(100,size));
        var orders=orderMapper.selectList(criteria.orderByDesc(ReOrderEntity::getId).last("LIMIT "+limit));
        if(orders.isEmpty())return List.of();
        var unitIds=orders.stream().map(ReOrderEntity::getUnitId).distinct().toList();
        var units=unitMapper.selectList(new LambdaQueryWrapper<ReUnitEntity>()
                .select(ReUnitEntity::getId,ReUnitEntity::getUnitLabel).eq(ReUnitEntity::getTenantId,actor.tenantId())
                .in(ReUnitEntity::getId,unitIds)).stream().collect(java.util.stream.Collectors.toMap(ReUnitEntity::getId,ReUnitEntity::getUnitLabel));
        var schedules=paymentScheduleMapper.selectList(new LambdaQueryWrapper<RePaymentScheduleEntity>()
                .eq(RePaymentScheduleEntity::getTenantId,actor.tenantId()).in(RePaymentScheduleEntity::getOrderId,orders.stream().map(ReOrderEntity::getId).toList())
                .ne(RePaymentScheduleEntity::getStatus,"SUPERSEDED").orderByAsc(RePaymentScheduleEntity::getOrderId,RePaymentScheduleEntity::getPhaseNo))
                .stream().map(this::scheduleResponse).collect(java.util.stream.Collectors.groupingBy(PaymentScheduleResponse::orderId));
        return orders.stream().map(order->toOrderResponse(order,schedules.getOrDefault(order.getId(),List.of()),units.get(order.getUnitId()))).toList();
    }

    // ==================== C06 AI 房源匹配（硬过滤 + 白名单 + 违禁词拦截） ====================

    public void verifyVisitRooms(ReOpportunityEntity opportunity, String projectCode, List<String> selectedLabels) {
        if (selectedLabels == null || selectedLabels.isEmpty()) return;
        var labels = new LinkedHashSet<>(selectedLabels);
        if (projectCode == null || projectCode.isBlank() || labels.size()>30 || labels.contains(null) || labels.contains(""))
            throw new BizException("VISIT_ROOMS_INVALID", "请选定楼盘并核对带看的房号");
        var ids = unitMapper.findVisitRoomIds(opportunity.getTenantId(), projectCode, labels);
        if (ids.size()!=labels.size() || unitMapper.searchCandidateUnits(opportunity.getTenantId(),null,
                matchRequirements(opportunity,null),ids,ids.size()).size()!=ids.size())
            throw new BizException("VISIT_ROOMS_CHANGED","选中的房源已停售、待核验或不符合客户需求，请重新选房");
    }

    public AiMatchUnitResponse matchUnitsForOpportunity(AiMatchUnitRequest req) {
        return matchUnitsForOpportunity(req, null);
    }

    AiMatchUnitResponse matchUnitsForOpportunity(AiMatchUnitRequest req, List<Long> selectedIds) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = inventoryService.requireOpportunity(tenantId, req.opportunityId());
        securityService.requireOpportunityDetails(opp, actor);
        ReMatchRequirements criteria = matchRequirements(opp, req);
        int limit = req.limit() == null ? 5 : Math.clamp(req.limit(), 1, 10);
        Set<Long> rejectedUnitIds = new HashSet<>();
        if (matchRejectionMapper != null) {
            matchRejectionMapper.selectList(new LambdaQueryWrapper<ReMatchRejectionEntity>()
                    .eq(ReMatchRejectionEntity::getTenantId, tenantId)
                    .eq(ReMatchRejectionEntity::getOpportunityId, opp.getId()))
                    .forEach(r -> rejectedUnitIds.add(r.getUnitId()));
        }
        boolean hasExtraFilters = !rejectedUnitIds.isEmpty() || req.minArea() != null || req.maxArea() != null
                || (req.orientation() != null && !req.orientation().isBlank())
                || (req.floorBand() != null && !req.floorBand().isBlank());
        int fetchLimit = hasExtraFilters ? Math.max(limit * 6, 40) : limit;
        List<ReUnitEntity> rawCandidates = unitMapper.searchCandidateUnits(tenantId, req.projectId(), criteria, selectedIds, fetchLimit);
        List<ReUnitEntity> candidates = rawCandidates.stream()
                .filter(u -> !rejectedUnitIds.contains(u.getId()))
                .filter(u -> req.minArea() == null || (u.getAreaSqm() != null && u.getAreaSqm().compareTo(req.minArea()) >= 0))
                .filter(u -> req.maxArea() == null || (u.getAreaSqm() != null && u.getAreaSqm().compareTo(req.maxArea()) <= 0))
                .filter(u -> req.orientation() == null || req.orientation().isBlank()
                        || (u.getOrientation() != null && u.getOrientation().contains(req.orientation().trim())))
                .filter(u -> matchesFloorBand(u.getFloorNo(), req.floorBand()))
                .limit(limit)
                .toList();

        List<AiMatchedUnitItem> items = new ArrayList<>();
        for (ReUnitEntity u : candidates) {
            ReProjectEntity p = inventoryService.requireProject(tenantId, u.getProjectId());
            List<FaqWhitelistItem> faqs = parseFaqs(p.getFaqWhitelistJson());
            List<String> adverse = faqs.stream()
                    .filter(f -> "ADVERSE".equalsIgnoreCase(f.riskCategory()) || "不利因素".equals(f.topic()))
                    .map(FaqWhitelistItem::standardAnswer)
                    .toList();
            List<String> tradeOffs = new ArrayList<>();
            if (u.getFloorNo() != null && u.getFloorNo() <= 3) {
                tradeOffs.add("低楼层采光需实地确认（建议白天复看）");
            }
            if (u.getFiledPrice() != null) {
                tradeOffs.add("住建备案价上限 " + u.getFiledPrice() + " " + u.getCurrency());
            }
            var evidence = new ArrayList<>(criteria.evidence());
            if (p.getProjectName() != null && p.getProjectName().trim().length() >= 2
                    && criteria.demandTitle().contains(p.getProjectName().trim())) {
                evidence.add("需求标题提到" + p.getProjectName() + "，请确认意向项目");
            }
            if (criteria.budgetMin() != null && u.getTotalPrice() != null) {
                if (u.getTotalPrice().compareTo(criteria.budgetMin()) < 0)
                    tradeOffs.add("低于预算下限，请核对地段、面积和配置能否接受");
                else if (criteria.maxPrice() != null) evidence.add("总价在客户预算区间内");
            }
            criteria.preferences().stream().filter(feature -> feature.matches(u,p)).map(ReMatchRequirements.PreferredFeature::label).forEach(evidence::add);
            String reason = evidence.isEmpty() ? sanitizeOrGenerateReason(u, opp) : String.join("；",evidence);
            tradeOffs.addAll(criteria.questions());
            items.add(new AiMatchedUnitItem(
                    inventoryService.toUnitResponse(u), p.getProjectName(), reason, tradeOffs, adverse));
        }

        return new AiMatchUnitResponse(
                opp.getId(),
                items.isEmpty() ? "当前无满足全部硬性条件的可售房源" : "已从实时在售且未冻结房源中匹配 " + items.size() + " 套候选",
                "AI 辅助仅供参考；房源锁定与最终价格以案场实时销控及获批报价单为准，不作升值或学区口头承诺。",
                items);
    }

    private boolean matchesFloorBand(Integer floorNo, String floorBand) {
        if (floorBand == null || floorBand.isBlank()) return true;
        if (floorNo == null) return false;
        return switch (floorBand.trim().toUpperCase(Locale.ROOT)) {
            case "LOW" -> floorNo <= 5;
            case "MID" -> floorNo >= 6 && floorNo <= 15;
            case "HIGH" -> floorNo >= 16;
            default -> true;
        };
    }

    @Transactional
    public MatchRejectionResponse rejectMatchedUnit(Long opportunityId, MatchRejectionRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = inventoryService.requireOpportunity(tenantId, opportunityId);
        securityService.requireOpportunityDetails(opp, actor);
        ReUnitEntity unit = unitMapper.selectById(req.unitId());
        if (unit == null || !tenantId.equals(unit.getTenantId()) || !Integer.valueOf(0).equals(unit.getDeleted())) {
            throw new BizException("UNIT_NOT_FOUND", "房源不存在");
        }
        ReMatchRejectionEntity existing = matchRejectionMapper.selectOne(new LambdaQueryWrapper<ReMatchRejectionEntity>()
                .eq(ReMatchRejectionEntity::getTenantId, tenantId)
                .eq(ReMatchRejectionEntity::getOpportunityId, opp.getId())
                .eq(ReMatchRejectionEntity::getUnitId, unit.getId())
                .last("LIMIT 1"));
        if (existing != null) {
            existing.setReasonCode(req.reasonCode().trim());
            existing.setReasonNote(req.reasonNote() == null ? null : req.reasonNote().trim());
            matchRejectionMapper.updateById(existing);
        } else {
            existing = new ReMatchRejectionEntity();
            existing.setTenantId(tenantId);
            existing.setOpportunityId(opp.getId());
            existing.setUnitId(unit.getId());
            existing.setReasonCode(req.reasonCode().trim());
            existing.setReasonNote(req.reasonNote() == null ? null : req.reasonNote().trim());
            existing.setCreatedBy(actor.userId());
            existing.setCreatedAt(LocalDateTime.now());
            matchRejectionMapper.insert(existing);
        }
        ReProjectEntity project = inventoryService.requireProject(tenantId, unit.getProjectId());
        securityService.recordAudit(tenantId, actor, "REJECT_MATCH_UNIT", "RE_OPPORTUNITY",
                String.valueOf(opp.getId()), "{\"unitId\":" + unit.getId() + ",\"reasonCode\":\"" + existing.getReasonCode() + "\"}");
        return new MatchRejectionResponse(existing.getId(), opp.getId(), unit.getId(), unit.getUnitLabel(),
                project.getProjectName(), existing.getReasonCode(), existing.getReasonNote(), existing.getCreatedAt());
    }

    public List<MatchRejectionResponse> listMatchRejections(Long opportunityId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = inventoryService.requireOpportunity(tenantId, opportunityId);
        securityService.requireOpportunityDetails(opp, actor);
        if (matchRejectionMapper == null) return List.of();
        List<ReMatchRejectionEntity> list = matchRejectionMapper.selectList(new LambdaQueryWrapper<ReMatchRejectionEntity>()
                .eq(ReMatchRejectionEntity::getTenantId, tenantId)
                .eq(ReMatchRejectionEntity::getOpportunityId, opp.getId())
                .orderByDesc(ReMatchRejectionEntity::getId));
        List<MatchRejectionResponse> out = new ArrayList<>();
        for (ReMatchRejectionEntity r : list) {
            ReUnitEntity u = unitMapper.selectById(r.getUnitId());
            String unitLabel = u != null ? u.getUnitLabel() : ("房源 #" + r.getUnitId());
            String projectName = "-";
            if (u != null) {
                try {
                    projectName = inventoryService.requireProject(tenantId, u.getProjectId()).getProjectName();
                } catch (RuntimeException ignored) {}
            }
            out.add(new MatchRejectionResponse(r.getId(), r.getOpportunityId(), r.getUnitId(), unitLabel,
                    projectName, r.getReasonCode(), r.getReasonNote(), r.getCreatedAt()));
        }
        return out;
    }

    @Transactional
    public void restoreMatchRejection(Long opportunityId, Long unitId) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = inventoryService.requireOpportunity(tenantId, opportunityId);
        securityService.requireOpportunityDetails(opp, actor);
        if (matchRejectionMapper == null) return;
        matchRejectionMapper.delete(new LambdaQueryWrapper<ReMatchRejectionEntity>()
                .eq(ReMatchRejectionEntity::getTenantId, tenantId)
                .eq(ReMatchRejectionEntity::getOpportunityId, opp.getId())
                .eq(ReMatchRejectionEntity::getUnitId, unitId));
    }

    List<ReUnitMapper.RecapRoom> recapChoices(ReOpportunityEntity opportunity, Long visitId) {
        return unitMapper.recapChoices(opportunity.getTenantId(), opportunity.getId(), visitId,
                matchRequirements(opportunity, null));
    }

    ReMatchRequirements matchRequirements(ReOpportunityEntity opportunity, AiMatchUnitRequest query) {
        List<RePreferenceEntity> preferences = preferenceMapper.selectList(new LambdaQueryWrapper<RePreferenceEntity>()
                .eq(RePreferenceEntity::getTenantId, opportunity.getTenantId())
                .eq(RePreferenceEntity::getOpportunityId, opportunity.getId()).eq(RePreferenceEntity::getDeleted, 0)
                .orderByAsc(RePreferenceEntity::getId));
        return ReMatchRequirements.from(opportunity, preferences, query == null ? null : query.maxBudget(),
                query == null ? null : query.productType(), query == null ? null : query.layoutKeyword());
    }

    private String sanitizeOrGenerateReason(ReUnitEntity u, ReOpportunityEntity opp) {
        List<String> facts = new ArrayList<>();
        facts.add(opp.getBudgetMax()==null ? "房源目前可售，需核对预算" : "总价在客户确认的预算上限内");
        if(u.getLayoutText()!=null) facts.add("案场登记户型为"+u.getLayoutText());
        if(u.getAreaSqm()!=null) facts.add("建筑面积为"+u.getAreaSqm()+"平方米");
        AiGatewayFacade gateway = aiGatewayProvider == null ? null : aiGatewayProvider.getIfAvailable();
        if (gateway != null && facts.size()>1) {
            try {
                var choice = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(null,"REAL_ESTATE_MATCH",List.of(
                        new AiGatewayFacade.ChatMessage("system","从案场已核准的事实中选一条适合先介绍的内容。只输出从0开始的整数序号。"),
                        new AiGatewayFacade.ChatMessage("user",String.join("；",facts))),0.1));
                if(choice!=null && choice.reply()!=null && choice.reply().trim().matches("[0-9]")) {
                    int index=Integer.parseInt(choice.reply().trim());
                    if(index<facts.size()) return facts.get(index);
                }
            } catch(RuntimeException unavailable) { /* Use the same verified fact when the model is unavailable. */ }
        }
        return facts.getFirst();
    }

    public String assertNoProhibitedClaims(String text) {
        if (text == null) {
            return "";
        }
        for (String banned : PROHIBITED_AI_CLAIMS) {
            if (text.contains(banned)) {
                throw new BizException("AI_PROHIBITED_CLAIM_BLOCKED", "AI 推荐内容包含违禁承诺词：" + banned);
            }
        }
        return text;
    }

    private void rebuildPaymentSchedule(ReOrderEntity order, BigDecimal total, BigDecimal downRatio, String method) {
        var old=paymentScheduleMapper.selectList(new LambdaQueryWrapper<RePaymentScheduleEntity>()
                .eq(RePaymentScheduleEntity::getTenantId,order.getTenantId()).eq(RePaymentScheduleEntity::getOrderId,order.getId())
                .ne(RePaymentScheduleEntity::getStatus,"SUPERSEDED"));
        BigDecimal credited=BigDecimal.ZERO;
        for (var phase:old) {
            BigDecimal collected="AGENCY".equals(order.getSaleMode())?phase.getExternalReportedAmount():phase.getPaidAmount();
            if (collected.signum()>0) {
                phase.setDueAmount(collected); phase.setStatus("PAID"); credited=credited.add(collected);
            } else phase.setStatus("SUPERSEDED");
            phase.setVersion(phase.getVersion()+1);phase.setUpdatedAt(LocalDateTime.now());paymentScheduleMapper.updateById(phase);
        }
        if (credited.compareTo(total)>0) throw new BizException("COLLECTIONS_EXCEED_PRICE","现有已收已备案款高于新总价，请先核对退款");
        BigDecimal balance=total.subtract(credited);

        LocalDate today = LocalDate.now();
        BigDecimal earnest = new BigDecimal("50000.00").min(total);
        BigDecimal deposit=earnest.subtract(credited).max(BigDecimal.ZERO);
        if (deposit.signum()>0) insertSchedule(order,1,"DEPOSIT",deposit,today.plusDays(1));
        BigDecimal outstanding=balance.subtract(deposit);
        if (outstanding.signum()==0) return;
        if ("ALL_CASH".equals(method) || "FULL".equals(method)) {
            insertSchedule(order,2,"BALANCE",outstanding,today.plusDays(7));return;
        }
        BigDecimal down=total.multiply(downRatio).setScale(2,RoundingMode.HALF_UP).subtract(credited).subtract(deposit).max(BigDecimal.ZERO).min(outstanding);
        if (down.signum()>0) insertSchedule(order,2,"DOWN_PAYMENT",down,today.plusDays(7));
        if (outstanding.compareTo(down)>0) insertSchedule(order,3,"INSTALLMENT".equals(method)?"INSTALLMENT":"MORTGAGE",outstanding.subtract(down),today.plusDays(30));
    }

    private void insertSchedule(ReOrderEntity order, int phaseNo, String kind, BigDecimal amount, LocalDate dueDate) {
        RePaymentScheduleEntity s = new RePaymentScheduleEntity();
        s.setTenantId(order.getTenantId());
        s.setOrderId(order.getId());
        s.setProjectId(order.getProjectId());
        s.setPhaseNo(phaseNo);
        s.setPhaseKind(kind);
        s.setDueAmount(amount);
        s.setPaidAmount(BigDecimal.ZERO);
        s.setExternalReportedAmount(BigDecimal.ZERO);
        s.setCurrency(order.getCurrency());
        s.setDueDate(dueDate);
        s.setStatus("PENDING");
        s.setVersion(1);
        s.setCreatedAt(LocalDateTime.now());
        s.setUpdatedAt(LocalDateTime.now());
        paymentScheduleMapper.insert(s);
    }

    private ReQuoteEntity requireQuote(Long tenantId, Long quoteId) {
        ReQuoteEntity q = quoteMapper.selectById(quoteId);
        if (q == null || !tenantId.equals(q.getTenantId())) {
            throw new BizException("QUOTE_NOT_FOUND", "报价单不存在");
        }
        AuthPrincipal actor=requirePrincipal();
        if(!actor.isSuperAdmin() &&
                quoteMapper.visible(tenantId,null,null,quoteId,operations.scope(actor),departmentalTrade(actor),false,null,1).isEmpty())
            throw new BizException("QUOTE_NOT_FOUND","当前岗位无法访问此报价");
        return q;
    }

    public List<QuoteResponse> listQuotes(Long projectId, Long opportunityId) {
        return listQuotes(projectId, opportunityId, null);
    }

    public List<QuoteResponse> listQuotes(Long projectId, Long opportunityId, Long recordId) {
        return listQuotes(projectId,opportunityId,recordId,false,null,150);
    }

    public List<QuoteResponse> listQuotes(Long projectId,Long opportunityId,Long recordId,boolean subscribable,Long beforeId,int size) {
        AuthPrincipal actor = requirePrincipal();
        boolean maskInternalCost = !securityService.isManagerViewer(actor);
        return quoteMapper.visible(actor.tenantId(),projectId,opportunityId,recordId,operations.scope(actor),departmentalTrade(actor),
                        subscribable,beforeId,Math.max(1,Math.min(150,size)))
                .stream().map(q -> toQuoteResponse(q, maskInternalCost)).toList();
    }

    private boolean departmentalTrade(AuthPrincipal actor) {
        return RealEstateRoleAccess.has(actor,"team","unit","lottery","cashier","cash_review","service","commission_review","commission_adjust");
    }

    public List<LotteryChipResponse> listLotteryChips(Long projectId, String batchCode) {
        return listLotteryChips(projectId, batchCode, null);
    }

    public List<LotteryChipResponse> listLotteryChips(Long projectId, String batchCode, Long recordId) {
        AuthPrincipal actor = requirePrincipal();
        LambdaQueryWrapper<ReLotteryChipEntity> qw = new LambdaQueryWrapper<ReLotteryChipEntity>()
                .eq(ReLotteryChipEntity::getTenantId, actor.tenantId())
                .eq(recordId != null, ReLotteryChipEntity::getId,recordId);
        if (projectId != null) {
            qw.eq(ReLotteryChipEntity::getProjectId, projectId);
        }
        if (batchCode != null && !batchCode.isBlank()) {
            qw.eq(ReLotteryChipEntity::getBatchCode, batchCode.trim());
        }
        return lotteryChipMapper.selectList(qw.orderByAsc(ReLotteryChipEntity::getLotteryRank).orderByDesc(ReLotteryChipEntity::getId).last("LIMIT 200"))
                .stream().map(this::toChipResponse).toList();
    }

    private ReOrderEntity requireOrder(Long tenantId, Long orderId) {
        ReOrderEntity o = orderMapper.selectById(orderId);
        if (o == null || Integer.valueOf(1).equals(o.getDeleted()) || !tenantId.equals(o.getTenantId())) {
            throw new BizException("ORDER_NOT_FOUND", "成交单不存在");
        }
        var actor=requirePrincipal();
        if (!actor.isSuperAdmin() && !Objects.equals(o.getOwnerUserId(),actor.userId())) {
            var scope=operations.scope(actor);
            if(!scope.all() && (o.getOwnerDeptId()==null || !scope.departments().contains(o.getOwnerDeptId()) ||
                    !departmentalTrade(actor)))
                throw new BizException("ORDER_NOT_FOUND","当前岗位无法访问此成交单");
        }
        return o;
    }

    private LotteryChipResponse toChipResponse(ReLotteryChipEntity c) {
        return new LotteryChipResponse(
                c.getId(), c.getProjectId(), c.getBatchCode(), c.getOpportunityId(), c.getChipNo(),
                c.getIntentLayout(), c.getEarnestAmount(), c.getEarnestStatus(),
                c.getLotteryRank(), c.getLotterySnapshotHash(), c.getSelectionStatus(),
                c.getSelectedUnitId(), c.getCallExpiresAt());
    }

    private QuoteResponse toQuoteResponse(ReQuoteEntity q, boolean maskInternalCost) {
        return new QuoteResponse(
                q.getId(), q.getOpportunityId(), q.getProjectId(), q.getUnitId(), q.getCurrency(),
                q.getListTotalPrice(), q.getDiscountAmount(), q.getPayableTotalPrice(), q.getBenefitsJson(),
                maskInternalCost ? null : q.getStoreSubsidyCost(),
                maskInternalCost ? null : q.getCostBearer(),
                q.getApprovalStatus(), q.getWorkflowInstanceId(), q.getValidUntil(), q.getPriceVersionAtQuote(),q.getProductType(),q.getUnitLabel(),q.getSubscribable());
    }

    private String buyerNames(String raw) {
        if (raw==null) return null;
        try {
            var source=objectMapper.readTree(raw);
            if (!source.isArray()) return null;
            var output=objectMapper.createArrayNode();
            for(var buyer:source) {
                var item=output.addObject();
                item.put("name",buyer.path("name").asText(""));if(buyer.has("sharePct")) item.set("sharePct",buyer.get("sharePct"));
            }
            return output.toString();
        } catch(JsonProcessingException ex){return null;}
    }

    private OrderResponse toOrderResponse(ReOrderEntity o) {
        List<PaymentScheduleResponse> schedules = paymentScheduleMapper.selectList(
                        new LambdaQueryWrapper<RePaymentScheduleEntity>()
                                .eq(RePaymentScheduleEntity::getTenantId, o.getTenantId())
                                .eq(RePaymentScheduleEntity::getOrderId, o.getId()).ne(RePaymentScheduleEntity::getStatus,"SUPERSEDED")
                                .orderByAsc(RePaymentScheduleEntity::getPhaseNo))
                .stream()
                .map(this::scheduleResponse).toList();
        return toOrderResponse(o,schedules,null);
    }

    private PaymentScheduleResponse scheduleResponse(RePaymentScheduleEntity s){
        return new PaymentScheduleResponse(s.getId(), s.getOrderId(), s.getProjectId(), s.getPhaseNo(), s.getPhaseKind(),
                s.getDueAmount(), s.getPaidAmount(), s.getExternalReportedAmount(), s.getCurrency(), s.getDueDate(), s.getStatus());
    }

    private OrderResponse toOrderResponse(ReOrderEntity o,List<PaymentScheduleResponse> schedules,String unitLabel){
        var actor=requirePrincipal();
        boolean full=actor.isSuperAdmin() || (Objects.equals(o.getOwnerUserId(),actor.userId()) && RealEstateRoleAccess.has(actor,"trade"));
        return new OrderResponse(
                o.getId(), o.getOrderNo(), o.getOpportunityId(), o.getProjectId(), o.getUnitId(),
                o.getQuoteId(), o.getOwnerUserId(), o.getSaleMode(), o.getReceivingLegalEntity(),
                full?buyerRoster.masked(o.getOrderNo(),o.getBuyerInfoJson()):buyerNames(o.getBuyerInfoJson()), full?buyerRoster.readReview(o.getComplianceMaterialsJson()):null, o.getComplianceMissingJson(),
                o.getPaymentMethod(), o.getAgreedTotalPrice(), o.getCurrency(), o.getOrderStatus(),
                o.getSignDeadline(), o.getMortgageStage(), o.getSwapTargetUnitId(), o.getSwapTargetHoldId(),
                o.getCrmContractId(), o.getSubscribedAt(), o.getSignedAt(), o.getCustomFieldsJson(), o.getPendingAmendmentId(), schedules,unitLabel);
    }

    private void verifySigningMaterials(ReOrderEntity order, List<String> verified, AuthPrincipal actor) {
        try {
            List<String> missing = objectMapper.readValue(
                    Objects.toString(order.getComplianceMissingJson(), "[]"), new TypeReference<>() {});
            if (missing == null || !missing.equals(verified == null ? List.of() : verified)) {
                throw new BizException("SIGNING_MATERIALS", "请刷新成交单并逐项核验待补材料后再签约");
            }
            if (missing.isEmpty()) return;
            String current = buyerRoster.readReview(order.getComplianceMaterialsJson());
            List<String> checked = current == null ? new ArrayList<>()
                    : objectMapper.readValue(current, new TypeReference<>() {});
            checked.addAll(missing);
            order.setComplianceMaterialsJson(buyerRoster.protectReview(toJson(checked)));
            order.setComplianceMissingJson("[]");
            securityService.recordAudit(actor.tenantId(), actor, "SIGNING_REVIEW", "RE_ORDER",
                    order.getId().toString(), toJson(Map.of("verifiedCount", missing.size())));
        } catch (JsonProcessingException ex) {
            throw new BizException("SIGNING_MATERIALS", "材料清单格式有误，请先核对买受人资料");
        }
    }

    private List<FaqWhitelistItem> parseFaqs(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (JsonProcessingException e) {
            return List.of();
        }
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new BizException("JSON_SERIALIZE_ERROR", "序列化失败");
        }
    }

    private String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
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
