package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * D01–D02 实收回款分离（自营房款 vs 代理服务费）、多贡献人分佣/冲回、违约金分成、抵房结算及门店 OA 直接成本服务。
 */
@Service
public class RealEstateFinanceAndOaService {

    private final RealEstatePostingPeriods postingPeriods;
    @org.springframework.beans.factory.annotation.Autowired private RealEstateTierCommissionService tiers;
    @org.springframework.beans.factory.annotation.Autowired @org.springframework.context.annotation.Lazy private RealEstateOperationsService operations;
    private final ReReceiptRecordMapper receiptMapper;
    private final ReCommissionSchemeMapper schemeMapper;
    private final ReCommissionLedgerMapper ledgerMapper;
    private final ReDirectExpenseMapper expenseMapper;
    private final ReOrderMapper orderMapper;
    private final RePaymentScheduleMapper scheduleMapper;
    private final ReContributionEventMapper contributionMapper;
    private final RealEstateSecurityService securityService;

    public RealEstateFinanceAndOaService(
            ReReceiptRecordMapper receiptMapper,
            ReCommissionSchemeMapper schemeMapper,
            ReCommissionLedgerMapper ledgerMapper,
            ReDirectExpenseMapper expenseMapper,
            ReOrderMapper orderMapper,
            RePaymentScheduleMapper scheduleMapper,
            ReContributionEventMapper contributionMapper,
            RealEstateSecurityService securityService,RealEstatePostingPeriods postingPeriods) {
        this.postingPeriods=postingPeriods;
        this.receiptMapper = receiptMapper;
        this.schemeMapper = schemeMapper;
        this.ledgerMapper = ledgerMapper;
        this.expenseMapper = expenseMapper;
        this.orderMapper = orderMapper;
        this.scheduleMapper = scheduleMapper;
        this.contributionMapper = contributionMapper;
        this.securityService = securityService;
    }

    @Transactional
    public CommissionSchemeResponse saveScheme(CommissionSchemeCreateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        BigDecimal dev = req.developerSplitPct() != null ? req.developerSplitPct() : new BigDecimal("30.00");
        BigDecimal visit = req.visitSplitPct() != null ? req.visitSplitPct() : new BigDecimal("30.00");
        BigDecimal closer = req.closerSplitPct() != null ? req.closerSplitPct() : new BigDecimal("40.00");
        if (dev.add(visit).add(closer).compareTo(new BigDecimal("100.00")) != 0) {
            throw new BizException("INVALID_SPLIT_SUM", "开发、带看、成交分佣权重之和必须等于 100%");
        }
        ReCommissionSchemeEntity scheme = new ReCommissionSchemeEntity();
        scheme.setTenantId(tenantId);
        scheme.setProjectId(req.projectId());
        String product=req.productType()==null?"ANY":req.productType().trim().toUpperCase(Locale.ROOT);
        if(product.isEmpty() || product.length()>24 || !product.matches("[A-Z][A-Z0-9_]*"))
            throw new BizException("INVALID_PRODUCT","请选择正确的适用业态");
        scheme.setProductType(product);
        scheme.setSchemeName(req.schemeName().trim());
        scheme.setCommissionRatePct(req.commissionRatePct());
        scheme.setDeveloperSplitPct(dev);
        scheme.setVisitSplitPct(visit);
        scheme.setCloserSplitPct(closer);
        scheme.setCollectionTriggerPct(req.collectionTriggerPct() != null ? req.collectionTriggerPct() : new BigDecimal("30.00"));
        scheme.setPenaltySplitPct(req.penaltySplitPct() != null ? req.penaltySplitPct() : BigDecimal.ZERO);
        scheme.setBarterSettleMode(req.barterSettleMode() != null
                ? req.barterSettleMode().trim().toUpperCase(Locale.ROOT) : "CASH_ONLY");
        scheme.setActive(1);
        scheme.setCreatedAt(LocalDateTime.now());
        schemeMapper.insert(scheme);
        return toSchemeResponse(scheme);
    }

    /**
     * 录入收款与代理服务费开票实收，并触发按实际到账/服务费计算分佣台账（幂等）。
     */
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public ReceiptRecordResponse recordReceipt(ReceiptRecordRequest req, String idempotencyKey) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        orderMapper.lockForSettlement(tenantId,req.orderId());
        ReOrderEntity order = requireOrder(tenantId, req.orderId());
        String kind = req.receiptKind().trim().toUpperCase(Locale.ROOT);
        if ("COMPANY_HOUSING_CASH".equals(kind)) kind="HOUSING_CASH";
        if (!Set.of("HOUSING_CASH","AGENCY_SERVICE_FEE","DEVELOPER_ESCROW").contains(kind)) throw new BizException("RECEIPT_KIND","请选择实际收款性质");
        if (req.amount()==null || req.amount().signum()<=0) throw new BizException("RECEIPT_AMOUNT","实收金额必须为正数");
        if ("DEVELOPER_ESCROW".equals(kind) && !"AGENCY".equals(order.getSaleMode())) throw new BizException("RECEIPT_KIND","仅代理业务可登记开发商收款备案");
        String channel = req.settlementChannel() != null ? req.settlementChannel().trim().toUpperCase(Locale.ROOT) : "CASH";
        String payer=req.payerName()==null || req.payerName().isBlank()?null:req.payerName().trim();
        String account=accountRef(req.payerAccountRef());
        if (account!=null && payer==null) throw new BizException("PAYER_NAME","请选择实际付款人");
        String key = idempotencyKey == null ? null : idempotencyKey.trim();
        var existing = new LambdaQueryWrapper<ReReceiptRecordEntity>().eq(ReReceiptRecordEntity::getTenantId,tenantId)
                .and(q -> {
                    q.nested(same -> same.eq(ReReceiptRecordEntity::getOrderId,order.getId()).eq(ReReceiptRecordEntity::getVoucherNo,req.voucherNo().trim()));
                    if (key != null && !key.isEmpty()) q.or().eq(ReReceiptRecordEntity::getIdempotencyKey,key);
                });
        ReReceiptRecordEntity dup=receiptMapper.selectOne(existing.last("LIMIT 1"));
        if (dup!=null) {
            if (!Objects.equals(dup.getOrderId(),req.orderId()) || req.amount().compareTo(dup.getAmount())!=0 ||
                    !Objects.equals(req.voucherNo().trim(),dup.getVoucherNo()) || !Objects.equals(kind,dup.getReceiptKind()) ||
                    !Objects.equals(channel,dup.getSettlementChannel()) || !Objects.equals(req.scheduleId(),dup.getScheduleId()) ||
                    (payer!=null && !payer.equals(dup.getPayerName())) || (account!=null && !account.equals(dup.getPayerAccountRef())))
                throw new BizException("RECEIPT_RETRY_CONFLICT","原回执已记账，请核对成交单、流水、金额、性质和关联期次");
            return toReceiptResponse(dup);
        }
        if ("AGENCY".equals(order.getSaleMode()) && "HOUSING_CASH".equals(kind)) {
            throw new BizException("AGENCY_CANNOT_BOOK_HOUSING_CASH",
                    "外联代理项目代收房款归开发商监管户，公司账仅允许登记 AGENCY_SERVICE_FEE（代理服务费实收）");
        }

        if (!Set.of("SUBSCRIBED", "SIGNED").contains(order.getOrderStatus()))
            throw new BizException("RECEIPT_ORDER_STATUS", "仅认购或已签约的成交单可登记收款");
        if (req.amount().stripTrailingZeros().scale() > 2)
            throw new BizException("RECEIPT_AMOUNT", "收款金额最多保留两位小数");
        List<Allocation> allocations = planReceipt(order, req, kind);
        LocalDateTime now = req.receivedAt() != null ? req.receivedAt() : LocalDateTime.now();
        ReReceiptRecordEntity receipt = new ReReceiptRecordEntity();
        receipt.setTenantId(tenantId);
        receipt.setOrderId(order.getId());
        receipt.setProjectId(order.getProjectId());
        receipt.setScheduleId(req.scheduleId());
        receipt.setReceiptKind(kind);
        receipt.setSaleMode(order.getSaleMode());
        receipt.setPayerName(payer);receipt.setPayerAccountRef(account);
        receipt.setReceivingLegalEntity("DEVELOPER_ESCROW".equals(kind)?orderMapper.projectDeveloper(tenantId,order.getProjectId()):order.getReceivingLegalEntity());
        receipt.setSettlementChannel(channel);
        receipt.setAmount(req.amount());
        receipt.setCurrency(order.getCurrency());
        receipt.setVoucherNo(req.voucherNo().trim());
        receipt.setReceivedAt(now);
        if (!"DEVELOPER_ESCROW".equals(kind)) receipt.setAccountingMonth(postingPeriods.forPosting(tenantId,order.getReceivingLegalEntity(),YearMonth.from(now).toString()));
        receipt.setStatus("CONFIRMED");
        receipt.setIdempotencyKey(key);
        receipt.setCreatedAt(now);
        receipt.setCreatedBy(actor.userId());
        receiptMapper.insert(receipt);

        for (Allocation part : allocations) {
            var phase = part.phase();
            BigDecimal total = part.credited().add(part.amount());
            if ("DEVELOPER_ESCROW".equals(kind)) phase.setExternalReportedAmount(total);
            else phase.setPaidAmount(total);
            if (total.compareTo(phase.getDueAmount()) == 0) phase.setStatus("PAID");
            phase.setVersion(phase.getVersion() + 1);
            phase.setUpdatedAt(LocalDateTime.now());
            if (scheduleMapper.updateById(phase) != 1)
                throw new BizException("SCHEDULE_CONFLICT", "付款计划已变更，请刷新后核对");
            if ("PAID".equals(phase.getStatus())) {
                orderMapper.completePaidScheduleTasks(tenantId, order.getId(), phase.getId(), actor.userId());
            }
            securityService.recordAudit(tenantId, actor, "RECEIPT_ALLOCATED", "RECEIPT", String.valueOf(receipt.getId()),
                    "{\"scheduleId\":" + phase.getId() + ",\"amount\":" + part.amount().toPlainString() + "}");
        }

        if (!"DEVELOPER_ESCROW".equals(kind)) {
            accrueCommissionsForReceipt(order,receipt);
            tiers.synchronize(order,receipt.getAccountingMonth());
        }
        return toReceiptResponse(receipt);
    }

    private record Allocation(RePaymentScheduleEntity phase, BigDecimal credited, BigDecimal amount) {}

    // recordReceipt 已持有成交单结算锁。先验证整笔金额，再一次性写入回单、逐期冲抵和佣金。
    private List<Allocation> planReceipt(ReOrderEntity order, ReceiptRecordRequest request, String kind) {
        if ("AGENCY_SERVICE_FEE".equals(kind)) {
            if (request.scheduleId() != null)
                throw new BizException("SCHEDULE_MISMATCH", "代理服务费不能冲抵购房款");
            return List.of();
        }
        List<RePaymentScheduleEntity> phases = scheduleMapper.selectList(new LambdaQueryWrapper<RePaymentScheduleEntity>()
                .eq(RePaymentScheduleEntity::getTenantId, order.getTenantId())
                .eq(RePaymentScheduleEntity::getOrderId, order.getId())
                .eq(request.scheduleId() != null, RePaymentScheduleEntity::getId, request.scheduleId())
                .in(RePaymentScheduleEntity::getStatus, "PENDING", "PARTIAL")
                .orderByAsc(RePaymentScheduleEntity::getPhaseNo, RePaymentScheduleEntity::getId));
        if (phases.isEmpty()) throw new BizException("SCHEDULE_MISMATCH", "未找到本单待收期次，请刷新并核对付款计划");
        BigDecimal remaining = request.amount();
        List<Allocation> parts = new ArrayList<>();
        for (var phase : phases) {
            BigDecimal credited = "DEVELOPER_ESCROW".equals(kind) ? phase.getExternalReportedAmount() : phase.getPaidAmount();
            BigDecimal applied = phase.getDueAmount().subtract(credited).min(remaining);
            if (applied.signum() <= 0) continue;
            parts.add(new Allocation(phase, credited, applied));
            remaining = remaining.subtract(applied);
            if (remaining.signum() == 0) return parts;
        }
        throw new BizException("SCHEDULE_EXCEEDED", request.scheduleId() == null
                ? "到账超过本单剩余应收金额，请核对回单" : "到账超过本期剩余应收金额，请核对期次");
    }

    /**
     * 退款/退房或跨期负差冲回：生成负数 CLAWBACK 分佣冲回明细，若含没收违约金且制度允许则同步拆分。
     */
    @Transactional
    public List<CommissionLedgerResponse> clawbackOrderCommissions(CommissionClawbackRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        orderMapper.lockForSettlement(tenantId,req.orderId());
        ReOrderEntity order = requireOrder(tenantId, req.orderId());
        String month = req.settlementMonth() != null && !req.settlementMonth().isBlank()
                ? req.settlementMonth().trim() : YearMonth.now().toString();

        month=postingPeriods.forPosting(tenantId,order.getReceivingLegalEntity(),month);
        List<ReCommissionLedgerEntity> positiveLedgers = ledgerMapper.selectList(
                new LambdaQueryWrapper<ReCommissionLedgerEntity>()
                        .eq(ReCommissionLedgerEntity::getTenantId, tenantId)
                        .eq(ReCommissionLedgerEntity::getOrderId, order.getId())
                        .eq(ReCommissionLedgerEntity::getLedgerType, "ACCRUAL"));

        List<CommissionLedgerResponse> results = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();
        for (ReCommissionLedgerEntity src : positiveLedgers) {
            BigDecimal left=src.getCommissionAmount().subtract(reversed(tenantId,src.getId()));
            if (left.signum()>0) results.add(toLedgerResponse(reverse(src,left,src.getBaseAmount(),month,null,req.reason(),now)));
        }

        if (req.forfeitedPenaltyAmount() != null && req.forfeitedPenaltyAmount().compareTo(BigDecimal.ZERO) > 0 &&
                ledgerMapper.selectCount(new LambdaQueryWrapper<ReCommissionLedgerEntity>().eq(ReCommissionLedgerEntity::getTenantId,tenantId)
                        .eq(ReCommissionLedgerEntity::getOrderId,order.getId()).eq(ReCommissionLedgerEntity::getLedgerType,"PENALTY_SPLIT"))==0) {
            ReCommissionSchemeEntity scheme = schemeFor(order);
            if (scheme != null && scheme.getPenaltySplitPct() != null
                    && scheme.getPenaltySplitPct().compareTo(BigDecimal.ZERO) > 0) {
                BigDecimal bonus = req.forfeitedPenaltyAmount()
                        .multiply(scheme.getPenaltySplitPct())
                        .divide(new BigDecimal("100"), 2, RoundingMode.HALF_UP);
                ReCommissionLedgerEntity penaltyRow = new ReCommissionLedgerEntity();
                penaltyRow.setTenantId(tenantId);
                penaltyRow.setOrderId(order.getId());
                penaltyRow.setProjectId(order.getProjectId());
                penaltyRow.setBeneficiaryUserId(order.getOwnerUserId());
                penaltyRow.setContributionRole("CLOSER");
                penaltyRow.setLedgerType("PENALTY_SPLIT");penaltyRow.setCommissionSchemeId(scheme.getId());
                penaltyRow.setBaseAmount(req.forfeitedPenaltyAmount());
                penaltyRow.setSplitPct(scheme.getPenaltySplitPct());
                penaltyRow.setCommissionAmount(bonus);
                penaltyRow.setCurrency(order.getCurrency());
                penaltyRow.setSettlementMonth(month);
                penaltyRow.setSettlementStatus("ACCRUED");
                penaltyRow.setNote("客户违约没收款项按规则分成");
                penaltyRow.setCreatedAt(now);
                ledgerMapper.insert(penaltyRow);
                results.add(toLedgerResponse(penaltyRow));
            }
        }

        tiers.synchronize(order,month);
        securityService.recordAudit(tenantId, actor, "COMMISSION_CLAWBACK", "RE_ORDER",
                String.valueOf(order.getId()), "{\"reason\":\"" + req.reason() + "\"}");
        return results;
    }

    static String accountRef(String raw) {
        if(raw==null || raw.isBlank()) return null;
        String value=raw.trim();
        if(!value.matches("[A-Za-z0-9_.:-]{4,128}") || value.matches("[0-9]{9,}"))
            throw new BizException("ACCOUNT_REFERENCE","请用银行账户代号或付款渠道标识，请勿录入完整银行卡号");
        return value;
    }
    private BigDecimal reversed(Long tenant,Long source) {
        return Objects.requireNonNullElse(ledgerMapper.reversed(tenant,source),BigDecimal.ZERO);
    }

    void reverseSettledRefund(ReFinanceDocumentEntity doc) {
        Long tenant=doc.getTenantId();
        orderMapper.lockForSettlement(tenant,doc.getOrderId());
        ReReceiptRecordEntity receipt=receiptMapper.selectById(doc.getSourceReceiptId());
        BigDecimal cumulative=ledgerMapper.settledRefunds(tenant,receipt.getId()).add(doc.getAmount());
        String period=doc.getAccountingMonth();
        var shares=ledgerMapper.selectList(new LambdaQueryWrapper<ReCommissionLedgerEntity>()
                .eq(ReCommissionLedgerEntity::getTenantId,tenant).eq(ReCommissionLedgerEntity::getSourceReceiptId,receipt.getId())
                .eq(ReCommissionLedgerEntity::getLedgerType,"ACCRUAL"));
        for (var src:shares) {
            BigDecimal target=src.getCommissionAmount().multiply(cumulative).divide(receipt.getAmount(),2,RoundingMode.HALF_UP);
            BigDecimal additional=target.min(src.getCommissionAmount()).subtract(reversed(tenant,src.getId()));
            if (additional.signum()>0) reverse(src,additional,doc.getAmount(),period,doc.getId(),"退款流水 "+doc.getPaymentVoucher(),doc.getPaidAt());
        }
        tiers.synchronize(requireOrder(tenant,doc.getOrderId()),period);
    }

    private ReCommissionLedgerEntity reverse(ReCommissionLedgerEntity src,BigDecimal amount,BigDecimal base,String month,Long refund,String reason,LocalDateTime now) {
        ReCommissionLedgerEntity reversal=new ReCommissionLedgerEntity();
        reversal.setTenantId(src.getTenantId());reversal.setOrderId(src.getOrderId());reversal.setProjectId(src.getProjectId());
        reversal.setBeneficiaryUserId(src.getBeneficiaryUserId());reversal.setContributionRole(src.getContributionRole());
        reversal.setLedgerType("CLAWBACK");reversal.setBaseAmount(base.negate());reversal.setCurrency(src.getCurrency());
        reversal.setSplitPct(src.getSplitPct());reversal.setCommissionAmount(amount.negate());
        reversal.setSettlementMonth(month);reversal.setSourceReceiptId(src.getSourceReceiptId());
        reversal.setSourceLedgerId(src.getId());reversal.setCommissionSchemeId(src.getCommissionSchemeId());reversal.setRefundDocumentId(refund);reversal.setSettlementStatus("DEDUCTED");
        reversal.setNote("原账期 "+src.getSettlementMonth()+"，"+reason);reversal.setCreatedAt(now);
        ledgerMapper.insert(reversal);
        if ("PAID".equals(src.getSettlementStatus()) && src.getPaidCommissionAmount()!=null) {
            BigDecimal after=src.getCommissionAmount().subtract(reversed(src.getTenantId(),src.getId()));
            BigDecimal debt=src.getPaidCommissionAmount().subtract(after).min(amount).max(BigDecimal.ZERO);
            if(debt.signum()>0) ledgerMapper.recordRefundDeficit(reversal,debt);
        }
        return reversal;
    }

    public List<CommissionLedgerResponse> listLedgers(Long orderId, Long beneficiaryUserId) {
        return listLedgers(orderId,beneficiaryUserId,null,null,null,false,150);
    }
    public List<CommissionLedgerResponse> listLedgers(Long orderId,Long beneficiaryUserId,Long recordId,Long projectId,Long beforeId,boolean adjustmentsOnly,int size) {
        AuthPrincipal actor = requirePrincipal();
        RealEstateRoleAccess.require(actor,"commission_self","commission_review","commission_adjust");
        boolean canManageAll = RealEstateRoleAccess.has(actor, "commission_review", "commission_adjust");
        if (!canManageAll && beneficiaryUserId != null && !Objects.equals(beneficiaryUserId, actor.userId())) {
            throw new BizException("FORBIDDEN", "仅财务或主管可查看其他顾问的佣金明细");
        }
        Long effectiveBeneficiary = canManageAll ? beneficiaryUserId : actor.userId();
        var scope=operations.scope(actor);
        return ledgerMapper.visible(actor.tenantId(),orderId,effectiveBeneficiary,canManageAll,recordId==null ? null : List.of(recordId),scope,projectId,beforeId,adjustmentsOnly,Math.max(1,Math.min(150,size)))
                .stream().map(this::toLedgerResponse).toList();
    }

    public String commissionCsv(List<Long> requestedIds) {
        var actor=requirePrincipal();RealEstateRoleAccess.require(actor,"commission_self","commission_review","commission_adjust");
        if(requestedIds==null || requestedIds.isEmpty() || requestedIds.size()>150 || requestedIds.stream().anyMatch(Objects::isNull))
            throw new BizException("EXPORT_RANGE","每次可导出当前列表中 1 至 150 条明细");
        var ids=requestedIds.stream().distinct().toList();
        boolean team=RealEstateRoleAccess.has(actor,"commission_review","commission_adjust");
        var rows=ledgerMapper.visible(actor.tenantId(),null,team?null:actor.userId(),team,ids,operations.scope(actor),null,null,false,150);
        if(rows.size()!=ids.size()) throw new BizException("EXPORT_SCOPE","部分明细已不在本岗位范围，请刷新列表");
        var file=new StringBuilder("\uFEFF明细号,成交单号,受益人编号,贡献角色,台账类型,佣金金额,币种,账期,状态,备注\r\n");
        for(var r:rows) {
            file.append(String.join(",",String.valueOf(r.getId()),String.valueOf(r.getOrderId()),String.valueOf(r.getBeneficiaryUserId()),
                    RealEstateAccountingService.csv(r.getContributionRole()),RealEstateAccountingService.csv(r.getLedgerType()),
                    r.getCommissionAmount().toPlainString(),RealEstateAccountingService.csv(r.getCurrency()),
                    RealEstateAccountingService.csv(r.getSettlementMonth()),RealEstateAccountingService.csv(r.getSettlementStatus()),
                    RealEstateAccountingService.csv(r.getNote()))).append("\r\n");
        }
        securityService.recordAudit(actor.tenantId(),actor,"EXPORT_COMMISSION_LEDGER","RE_LEDGER_EXPORT",UUID.randomUUID().toString(),
                "{\"ledgerIds\":"+ids+"}");
        return file.toString();
    }

    @Transactional
    public DirectExpenseResponse submitDirectExpense(DirectExpenseRequest req) {
        AuthPrincipal actor = requirePrincipal();
        ReDirectExpenseEntity exp = new ReDirectExpenseEntity();
        exp.setTenantId(actor.tenantId());
        exp.setProjectId(req.projectId());
        exp.setOrderId(req.orderId());
        exp.setApplicantUserId(actor.userId());
        exp.setExpenseCategory(req.expenseCategory().trim().toUpperCase(Locale.ROOT));
        exp.setAmount(req.amount());
        exp.setCurrency("CNY");
        exp.setDescription(req.description().trim());
        exp.setExpenseDate(req.expenseDate() != null ? req.expenseDate() : LocalDate.now());
        exp.setApprovalStatus("PENDING");
        exp.setCreatedAt(LocalDateTime.now());
        expenseMapper.insert(exp);
        return toExpenseResponse(exp);
    }

    @Transactional
    public DirectExpenseResponse approveDirectExpense(Long expenseId, boolean approved) {
        AuthPrincipal actor = requirePrincipal();
        ReDirectExpenseEntity exp = expenseMapper.selectOne(new LambdaQueryWrapper<ReDirectExpenseEntity>().eq(ReDirectExpenseEntity::getTenantId,actor.tenantId()).eq(ReDirectExpenseEntity::getId,expenseId).last("FOR UPDATE"));
        if (exp == null || !actor.tenantId().equals(exp.getTenantId())) {
            throw new BizException("EXPENSE_NOT_FOUND", "直接费用单不存在");
        }
        if (!"PENDING".equals(exp.getApprovalStatus()) || actor.userId().equals(exp.getApplicantUserId())) throw new BizException("EXPENSE_REVIEW","仅其他复核人可办理待审核费用");
        exp.setApprovalStatus(approved ? "APPROVED" : "REJECTED");
        exp.setApprovedBy(actor.userId());
        exp.setApprovedAt(LocalDateTime.now());
        expenseMapper.updateById(exp);
        return toExpenseResponse(exp);
    }

    public List<DirectExpenseResponse> listDirectExpenses(Long projectId) {
        AuthPrincipal actor = requirePrincipal();
        RealEstateRoleAccess.require(actor,"oa","cashier","cash_review");
        LambdaQueryWrapper<ReDirectExpenseEntity> qw = new LambdaQueryWrapper<ReDirectExpenseEntity>()
                .eq(ReDirectExpenseEntity::getTenantId, actor.tenantId());
        if (!RealEstateRoleAccess.has(actor, "cash_review", "cashier")) qw.eq(ReDirectExpenseEntity::getApplicantUserId, actor.userId());
        if (projectId != null) {
            qw.eq(ReDirectExpenseEntity::getProjectId, projectId);
        }
        return expenseMapper.selectList(qw.orderByDesc(ReDirectExpenseEntity::getId).last("LIMIT 100"))
                .stream().map(this::toExpenseResponse).toList();
    }

    /**
     * 老板/财务经营账：严格拆分认购额、签约额、房款实收、代理费实收、应计与冲回提成、直接费用与净贡献。
     */
    public FinanceOverviewResponse getFinanceOverview(Long projectId) {return getFinanceOverview(projectId,"CNY");}
    public FinanceOverviewResponse getFinanceOverview(Long projectId,String currency) {
        var actor=requirePrincipal();String code=Objects.toString(currency,"CNY").toUpperCase(Locale.ROOT);
        if(!code.matches("[A-Z]{3}")) throw new BizException("INVALID_CURRENCY","请选择三位币种代码");
        return orderMapper.financialSummary(actor.tenantId(),projectId,code,operations.scope(actor));
    }

    private void accrueCommissionsForReceipt(ReOrderEntity order, ReReceiptRecordEntity receipt) {
        ReCommissionSchemeEntity scheme = schemeFor(order);
        if (scheme == null) {
            return;
        }
        if (Set.of("BARTER","OFFSET").contains(receipt.getSettlementChannel()) && "CASH_ONLY".equals(scheme.getBarterSettleMode())) {
            return;
        }
        BigDecimal baseCommissionPool = receipt.getAmount().multiply(scheme.getCommissionRatePct())
                        .divide(new BigDecimal("100"), 2, RoundingMode.HALF_UP);

        Map<String, BigDecimal> weights = new LinkedHashMap<>();
        weights.put("DEVELOPER", scheme.getDeveloperSplitPct());
        weights.put("VISIT_HOST", scheme.getVisitSplitPct());
        weights.put("CLOSER", scheme.getCloserSplitPct());

        Map<String, Long> contributors = resolveContributors(order);
        String month = receipt.getAccountingMonth();
        LocalDateTime now = LocalDateTime.now();

        BigDecimal allocated = BigDecimal.ZERO;
        String lastRole = weights.entrySet().stream().filter(e -> e.getValue().signum()>0)
                .reduce((first,last)->last).orElseThrow().getKey();
        for (Map.Entry<String, BigDecimal> entry : weights.entrySet()) {
            BigDecimal weight = entry.getValue();
            if (weight.compareTo(BigDecimal.ZERO) <= 0) {
                continue;
            }
            Long userId = contributors.getOrDefault(entry.getKey(), order.getOwnerUserId());
            BigDecimal share = lastRole.equals(entry.getKey()) ? baseCommissionPool.subtract(allocated) : baseCommissionPool.multiply(weight)
                    .divide(new BigDecimal("100"), 2, RoundingMode.HALF_UP);
            allocated=allocated.add(share);
            ReCommissionLedgerEntity row = new ReCommissionLedgerEntity();
            row.setTenantId(order.getTenantId());
            row.setOrderId(order.getId());
            row.setProjectId(order.getProjectId());
            row.setBeneficiaryUserId(userId);
            row.setContributionRole(entry.getKey());
            row.setLedgerType("ACCRUAL");row.setCommissionSchemeId(scheme.getId());
            row.setBaseAmount(receipt.getAmount());
            row.setSplitPct(weight);
            row.setCommissionAmount(share);
            row.setCurrency(order.getCurrency());
            row.setSettlementMonth(month);
            row.setSettlementStatus("ACCRUED");
            row.setSourceReceiptId(receipt.getId());
            row.setNote(receipt.getSettlementChannel() + " 实收触发分佣");
            row.setCreatedAt(now);
            ledgerMapper.insert(row);
        }
    }

    private Map<String, Long> resolveContributors(ReOrderEntity order) {
        Map<String, Long> map = new HashMap<>();
        map.put("CLOSER", order.getOwnerUserId());
        List<ReContributionEventEntity> events = contributionMapper.selectList(
                new LambdaQueryWrapper<ReContributionEventEntity>()
                        .eq(ReContributionEventEntity::getTenantId, order.getTenantId())
                        .eq(ReContributionEventEntity::getOpportunityId, order.getOpportunityId())
                        .orderByAsc(ReContributionEventEntity::getId));
        for (ReContributionEventEntity ev : events) {
            if ("DEVELOPER".equals(ev.getRoleType()) || "FIRST_DEVELOPER".equals(ev.getRoleType())) {
                map.putIfAbsent("DEVELOPER", ev.getContributorUserId());
            } else if ("VISIT_HOST".equals(ev.getRoleType()) || "LEAVE_DELEGATE".equals(ev.getRoleType())) {
                map.put("VISIT_HOST", ev.getContributorUserId());
            }
        }
        return map;
    }

    private ReCommissionSchemeEntity schemeFor(ReOrderEntity order) {
        if(order.getCommissionSchemeId()!=null) return schemeMapper.selectById(order.getCommissionSchemeId());
        var scheme=schemeMapper.forUnit(order.getTenantId(),order.getProjectId(),order.getUnitId());
        if(scheme!=null && scheme.getId()!=null) {
            orderMapper.bindCommissionScheme(order.getTenantId(),order.getId(),scheme.getId());
            order.setCommissionSchemeId(scheme.getId());
        }
        return scheme;
    }

    private ReOrderEntity requireOrder(Long tenantId, Long orderId) {
        ReOrderEntity o = orderMapper.selectById(orderId);
        if (o == null || Integer.valueOf(1).equals(o.getDeleted()) || !tenantId.equals(o.getTenantId())) {
            throw new BizException("ORDER_NOT_FOUND", "成交单不存在");
        }
        var actor=requirePrincipal();
        if(!Objects.equals(o.getOwnerUserId(),actor.userId()) && !actor.isSuperAdmin()) {
            var scope=operations.scope(actor);
            if(!scope.all() && (o.getOwnerDeptId()==null || !scope.departments().contains(o.getOwnerDeptId())))
                throw new BizException("ORDER_NOT_FOUND","当前岗位无法办理此门店的单据");
        }
        return o;
    }

    private CommissionSchemeResponse toSchemeResponse(ReCommissionSchemeEntity s) {
        return new CommissionSchemeResponse(
                s.getId(), s.getProjectId(), s.getSchemeName(), s.getCommissionRatePct(),
                s.getDeveloperSplitPct(), s.getVisitSplitPct(), s.getCloserSplitPct(),
                s.getCollectionTriggerPct(), s.getPenaltySplitPct(), s.getBarterSettleMode(),
                Integer.valueOf(1).equals(s.getActive()),s.getProductType());
    }

    private ReceiptRecordResponse toReceiptResponse(ReReceiptRecordEntity r) {
        return new ReceiptRecordResponse(
                r.getId(), r.getOrderId(), r.getProjectId(), r.getScheduleId(), r.getReceiptKind(),
                r.getSaleMode(), r.getReceivingLegalEntity(), r.getSettlementChannel(),
                r.getAmount(), r.getCurrency(), r.getVoucherNo(), r.getReceivedAt(), r.getStatus());
    }

    private CommissionLedgerResponse toLedgerResponse(ReCommissionLedgerEntity l) {
        return new CommissionLedgerResponse(
                l.getId(), l.getOrderId(), l.getProjectId(), l.getBeneficiaryUserId(), l.getContributionRole(),
                l.getLedgerType(), l.getBaseAmount(), l.getSplitPct(), l.getCommissionAmount(),
                l.getCurrency(), l.getSettlementMonth(), l.getSettlementStatus(), l.getNote());
    }

    private DirectExpenseResponse toExpenseResponse(ReDirectExpenseEntity e) {
        return new DirectExpenseResponse(
                e.getId(), e.getProjectId(), e.getOrderId(), e.getApplicantUserId(),
                e.getExpenseCategory(), e.getAmount(), e.getCurrency(), e.getDescription(),
                e.getExpenseDate(), e.getApprovalStatus(), e.getApprovedBy());
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal p = AuthContext.get();
        if (p == null) {
            throw new BizException("UNAUTHORIZED", "未登录或上下文缺失");
        }
        return p;
    }
}
