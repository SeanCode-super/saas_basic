package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.dto.EstateHomeTask;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateOperationsService {
    private static final Map<String,String> PAGE_PERMISSIONS=Map.ofEntries(
        Map.entry("team/roster","team"),Map.entry("team/pipeline","team"),Map.entry("team/coaching","team"),Map.entry("team/transfers","team"),
        Map.entry("customers/assignments","query"),Map.entry("visits/invitations","visit"),Map.entry("visits/records","visit"),
        Map.entry("matching/waitlist","query"),Map.entry("funds/expenses","cash_review"),Map.entry("aftersales/mortgages","service"),Map.entry("commissions/schemes","commission_rules"),Map.entry("settings/policies","governance"),Map.entry("funds/reconciliation","cash_review"),Map.entry("funds/accounts","cashier"),Map.entry("funds/receipts","cashier"),
        Map.entry("funds/invoices","fund_documents"),Map.entry("funds/partners","fund_documents"),Map.entry("commissions/contributions","commission_review"),
        Map.entry("commissions/payments","commission_review"),Map.entry("analytics/inventory","analytics"),Map.entry("analytics/conversion","analytics"),
        Map.entry("analytics/targets","analytics"),Map.entry("analytics/revenue","analytics"),Map.entry("analytics/ownership","governance"),
        Map.entry("oa/notices","oa"),Map.entry("oa/training","oa"),Map.entry("settings/privacy","governance"),Map.entry("settings/access","governance"),
        Map.entry("settings/integrations","governance"),Map.entry("settings/imports","governance"),Map.entry("settings/offline","governance"));
    @org.springframework.beans.factory.annotation.Autowired private RealEstatePostingPeriods postingPeriods;
    private final RealEstateFinanceAndOaService finance;
    @org.springframework.beans.factory.annotation.Autowired private com.saasbasics.platform.common.auth.DataPermissionProvider dataPermissionProvider;
    private final ReOperationsMapper operations;
    private final CurrentDepartmentResolver departments;
    private final ReOpportunityMapper opportunities;
    private final ReOrderMapper orders;
    private final ReReceiptRecordMapper receipts;
    private final ReWorkPlanMapper plans;
    private final ReHomePlanMapper homePlans;
    private final ReFinanceDocumentMapper documents;
    private final ReCommissionLedgerMapper commissions;
    private final RealEstateSecurityService audit;

    public RealEstateOperationsService(RealEstateFinanceAndOaService finance,ReOperationsMapper operations,CurrentDepartmentResolver departments,
            ReOpportunityMapper opportunities,ReOrderMapper orders,ReReceiptRecordMapper receipts,ReWorkPlanMapper plans,
            ReHomePlanMapper homePlans,ReFinanceDocumentMapper documents,ReCommissionLedgerMapper commissions,RealEstateSecurityService audit) {
        this.finance=finance;this.operations=operations;this.departments=departments;this.opportunities=opportunities;this.orders=orders;
        this.receipts=receipts;this.plans=plans;this.homePlans=homePlans;this.documents=documents;this.commissions=commissions;this.audit=audit;
    }
    private AuthPrincipal actor() {
        var actor=AuthContext.get();
        if(actor==null || actor.tenantId()==null) throw new BizException("UNAUTHENTICATED","请先登录");
        return actor;
    }
    private boolean company(AuthPrincipal actor) {
        return actor.isSuperAdmin() || operations.companyScope(actor.tenantId(),actor.userId());
    }
    private Long dept(AuthPrincipal actor) {return departments.resolveDepartmentId(actor.tenantId(),actor.userId());}
    public record Scope(boolean all,Long userId,List<Long> departments) {}
    public Scope scope(AuthPrincipal actor) {
        boolean all=company(actor);
        var own=all ? null : dept(actor);
        List<Long> ids=all || own==null ? List.of() : operations.visibleDepartments(actor.tenantId(),actor.userId(),own);
        if(!all && dataPermissionProvider!=null){
            var spec=dataPermissionProvider.resolveDataPermissionForUser(actor.tenantId(),actor.userId(),"real_estate:opportunity");
            if(spec!=null) {
                var allowed=new java.util.LinkedHashSet<Long>(ids);
                if(spec.isAllowAll() && spec.getDenyClauses().isEmpty()) all=true;
                for(var clause:spec.getAllowClauses()) {allowed.addAll(clause.getDepartmentIds());allowed.addAll(clause.getOrgUnitIds());}
                for(var clause:spec.getDenyClauses()) {allowed.removeAll(clause.getDepartmentIds());allowed.removeAll(clause.getOrgUnitIds());}
                ids=List.copyOf(allowed);
            }
        }
        return new Scope(all,actor.userId(),ids.isEmpty()? List.of(-1L) : ids);
    }
    public List<EstateHomeTask> homeTasks() {
        var user = actor();
        var scope = scope(user);
        var result = new ArrayList<EstateHomeTask>();
        var kinds = Map.of("FOLLOW","followup", "VISIT","visit", "ASSIGN","pool", "OVERDUE","team",
                "COACH","team", "PAYMENT","cashier", "COMMISSION","commission_review");
        for (var kind : List.of("PAYMENT","COMMISSION","OVERDUE","COACH","ASSIGN","VISIT","FOLLOW")) {
            if (RealEstateRoleAccess.has(user, kinds.get(kind))) {
                result.addAll(operations.homeTasks(kind,user.tenantId(),user.userId(),scope.departments(),scope.all()));
            }
        }
        return result;
    }

    public PageData rows(String handle,Long recordId,Long owner,int page,int size) {
        return rows(handle,recordId,owner,page,size,null);
    }
    public PageData rows(String handle,Long recordId,Long owner,int page,int size,Long projectId) {
        var actor=actor();var action=PAGE_PERMISSIONS.get(handle);
        if(action==null) throw new BizException("PAGE_NOT_FOUND","没有这项工作页面");
        if ("fund_documents".equals(action)) RealEstateRoleAccess.require(actor,"fund_documents","cashier","cash_review");
        else RealEstateRoleAccess.require(actor,action);
        int limit=Math.min(100,Math.max(1,size));
        if(page<1 || page>2000) throw new BizException("PAGE_RANGE","请缩小筛选范围");
        var scope=scope(actor);
        var data=operations.rows(handle,actor.tenantId(),actor.userId(),scope.departments(),scope.all(),
                RealEstateRoleAccess.managesOpportunities(actor),recordId,owner,projectId,(page-1)*limit,limit+1);
        if ("analytics/revenue".equals(handle)) {
            for(var row:data) {
                var received=money(row,"housingCash").add(money(row,"agencyFee"));
                row.put("netReceived",received.subtract(money(row,"refunded")));
                row.put("netContribution",received.subtract(money(row,"refunded")).subtract(money(row,"spent")).subtract(money(row,"commission")));
            }
        }
        boolean more = data.size() > limit;
        long total;
        if (page == 1 && !more) {
            total = data.size();
        } else {
            var allRows = operations.rows(handle,actor.tenantId(),actor.userId(),scope.departments(),scope.all(),
                    RealEstateRoleAccess.managesOpportunities(actor),recordId,owner,projectId,0,5000);
            total = allRows.size();
        }
        return new PageData(data.stream().limit(limit).toList(), more, total);
    }
    @Transactional
    public void setBudget(Budget budget) {
        var actor=actor();RealEstateRoleAccess.require(actor,"cash_review");
        if (operations.saveBudget(actor.tenantId(),actor.userId(),budget)==0) throw new BizException("UNKNOWN_PROJECT","未找到该项目");
        audit.recordAudit(actor.tenantId(),actor,"UPDATE_EXPENSE_BUDGET","RE_PROJECT",String.valueOf(budget.projectId()),budget.month()+" "+budget.amount());
    }
    private static BigDecimal money(Map<String,Object> row,String key) {
        return new BigDecimal(String.valueOf(row.getOrDefault(key,0)));
    }
    public Map<String,Object> phonePolicy() {
        var actor=actor();
        RealEstateRoleAccess.require(actor,"governance");
        return operations.phonePolicy(actor.tenantId());
    }
    @Transactional
    public void savePhonePolicy(int daily,int hourly) {
        var actor=actor();
        RealEstateRoleAccess.require(actor,"governance");
        if (daily<1 || hourly<1 || hourly>daily) throw new BizException("PHONE_LIMIT","每小时的限额须为正数且不超过每日限额");
        operations.setPhonePolicy(actor.tenantId(),actor.userId(),daily,hourly);
        audit.recordAudit(actor.tenantId(),actor,"UPDATE_PHONE_QUOTA","RE_TENANT_CONFIG",String.valueOf(actor.tenantId()),"{\"daily\":"+daily+",\"hourly\":"+hourly+"}");
    }
    public List<Member> selectableMembers(String keyword,boolean partners) {
        var actor=actor();
        RealEstateRoleAccess.require(actor,"team","oa","visit","oa_review","assign","governance");
        boolean crossStore=partners && RealEstateRoleAccess.has(actor,"team");
        boolean officeWide=RealEstateRoleAccess.has(actor,"team","oa_review","governance") && company(actor);
        return operations.members(actor.tenantId(),actor.userId(),dept(actor),crossStore || officeWide,keyword,null);
    }
    Member member(AuthPrincipal actor,Long userId) {
        return operations.members(actor.tenantId(),actor.userId(),dept(actor),company(actor),null,userId).stream().findFirst()
                .orElseThrow(()->new BizException("STAFF_NOT_AVAILABLE","员工不在可管理的门店范围内"));
    }
    @Transactional
    public void target(Target target) {
        var actor=actor();var owner=member(actor,target.ownerUserId());
        operations.saveTarget(actor.tenantId(),owner.deptId(),actor.userId(),target);
    }
    @Transactional
    public Long coach(Coaching request) {
        var actor=actor(); var owner=member(actor,request.ownerUserId());
        if(request.opportunityId()!=null) {
            var visible=scope(actor);
            var p=opportunities.lockForNeeds(actor.tenantId(),request.opportunityId());
            if(p==null || !actor.tenantId().equals(p.getTenantId()) || !owner.id().equals(p.getOwnerUserId())
                    || !visible.all() && (p.getDeptId()==null || !visible.departments().contains(p.getDeptId()))
                    || !Integer.valueOf(0).equals(p.getDeleted()) || !Integer.valueOf(0).equals(p.getInPool())
                    || audit.isSummaryRestrictedFor(p,actor.userId()))
                throw new BizException("OPPORTUNITY_NOT_AVAILABLE","该员工未负责所选购房机会");
        }
        return createPlan(actor,owner.id(),request.opportunityId(),request.title(),request.dueDate(),"COACHING");
    }
    private Long createPlan(AuthPrincipal actor,Long owner,Long opportunityId,String title,java.time.LocalDate date,String kind) {
        var plan=new ReWorkPlanEntity();var now=LocalDateTime.now();
        plan.setTenantId(actor.tenantId());plan.setOwnerUserId(owner);plan.setOpportunityId(opportunityId);
        plan.setTaskType(kind);plan.setTitle(title);plan.setPlanDate(date);plan.setAllDay(1);plan.setPriority("NORMAL");plan.setReminderActive(0);
        plan.setStatus("TODO");plan.setCreatedAt(now);plan.setUpdatedAt(now);plan.setCreatedBy(actor.userId());plan.setUpdatedBy(actor.userId());plan.setVersion(1);plan.setDeleted(0);
        plans.insert(plan);return plan.getId();
    }
    @Transactional
    public Long publish(Notice request) {
        var actor=actor();String kind=request.kind();
        if(!Set.of("NOTICE","TRAINING").contains(kind)) throw new BizException("NOTICE_KIND","请选择公告或培训");
        var audience=new LinkedHashSet<>(request.recipients());
        var recipients=audience.stream().map(id->member(actor,id)).toList();
        Long assignedDept=dept(actor)!=null ? dept(actor) : recipients.get(0).deptId();
        Map<String,Object> row=new HashMap<>(Map.of("tenant",actor.tenantId(),"dept",assignedDept,"actor",actor.userId(),"kind",kind,
                "title",request.title(),"body",request.body(),"due",request.dueDate()));
        operations.publishNotice(row);
        Long noticeId=((Number)row.get("id")).longValue();
        for(var recipient : recipients) {
            operations.sendNotice(actor.tenantId(),noticeId,recipient.id());
            if("TRAINING".equals(kind)) createPlan(actor,recipient.id(),null,request.title(),request.dueDate(),"TRAINING");
        }
        return noticeId;
    }
    public void acknowledge(Long id) {
        var actor=actor();
        if(operations.acknowledge(actor.tenantId(),id,actor.userId())==0)
            throw new BizException("NOTICE_NOT_FOUND","本次签收未分配给当前员工");
    }
    public List<ReOperationsMapper.HoldDeadline> replacementHolds(long opportunity) {
        var actor=actor(); return operations.knownHolds(actor.tenantId(),opportunity,actor.userId());
    }
    @Transactional
    public Long saveHomePlan(HomePlan request) {
        if (RealEstateCustomerPromises.reserved(request.kind()) || "INTERNAL_REVIEW".equalsIgnoreCase(request.kind()))
            throw new BizException("PLAN_TYPE","请选择候补或置换计划");
        var actor=actor();var p=opportunities.selectById(request.opportunityId());
        if(p==null || !actor.tenantId().equals(p.getTenantId()) || !actor.userId().equals(p.getOwnerUserId()) || !Integer.valueOf(0).equals(p.getDeleted()))
            throw new BizException("OPPORTUNITY_NOT_AVAILABLE","请选本人负责的购房机会");
        if(!Set.of("WAITLIST","REPLACEMENT").contains(request.kind())) throw new BizException("PLAN_KIND","不支持的购房计划");
        var item=new ReHomePlanEntity();item.setTenantId(actor.tenantId());item.setOwnerUserId(actor.userId());
        item.setOpportunityId(p.getId());item.setPlanKind(request.kind());item.setTitle(request.title());item.setDueDate(request.dueDate());item.setStatus("OPEN");
        if ("REPLACEMENT".equals(request.kind())) {
            String certainty = request.fundsDateCertainty() == null || request.fundsDateCertainty().isBlank()
                    ? "ESTIMATED" : request.fundsDateCertainty().trim().toUpperCase(Locale.ROOT);
            if (!Set.of("CONFIRMED", "ESTIMATED", "UNKNOWN").contains(certainty)) {
                throw new BizException("INVALID_CERTAINTY", "日期确定度仅支持合同确定、客户预计或未知");
            }
            if (!"UNKNOWN".equals(certainty) && (request.oldHomeFundsDate()==null || request.timelineEvidence()==null || request.timelineEvidence().isBlank()))
                throw new BizException("MISSING_FUNDS_BASIS","请填写旧房款预计到账日期和核对依据");
            item.setFundsDateCertainty(certainty);
            item.setOldHomeFundsDate("UNKNOWN".equals(certainty) ? null : request.oldHomeFundsDate());
            item.setTimelineEvidence(request.timelineEvidence() == null ? "客户旧房到账日期暂未确定" : request.timelineEvidence().trim());
            if (request.holdRequestId()!=null) {
                var hold = replacementHolds(p.getId()).stream().filter(h->h.id().equals(request.holdRequestId())).findFirst()
                        .orElseThrow(()->new BizException("HOLD_EXPIRED","所选锁房已过期或不属于该客户"));
                item.setHoldRequestId(hold.id());item.setDeadlineSnapshot(hold.deadline());
            }
        } else {
            item.setFundsDateCertainty("ESTIMATED");
        }
        item.setTargetProjectId(request.targetProjectId());
        item.setTargetUnitId(request.targetUnitId());
        item.setTargetUnitLabel(request.targetUnitLabel() == null || request.targetUnitLabel().isBlank() ? null : request.targetUnitLabel().trim());
        item.setCreatedAt(LocalDateTime.now());homePlans.insert(item);
        createPlan(actor,actor.userId(),p.getId(),request.title(),request.dueDate(),request.kind());
        return item.getId();
    }
    ReOrderEntity order(AuthPrincipal actor,Long id) {
        var order=orders.selectById(id);
        var scope=scope(actor);
        if(order==null || !actor.tenantId().equals(order.getTenantId()) || !Integer.valueOf(0).equals(order.getDeleted())
                || !(scope.all() || actor.userId().equals(order.getOwnerUserId()) || (order.getOwnerDeptId()!=null && scope.departments().contains(order.getOwnerDeptId()))))
            throw new BizException("ORDER_NOT_FOUND","单据不在当前业务范围");
        return order;
    }
    @Transactional
    public void closeHomePlan(long id,String result,String note) {
        var actor=actor();
        if (!Set.of("COMPLETED","WITHDRAWN").contains(result) || note==null || note.isBlank()) throw new BizException("PLAN_RESULT","请选择办理结果并填写说明");
        var done=homePlans.update(null,new com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper<ReHomePlanEntity>()
                .eq(ReHomePlanEntity::getTenantId,actor.tenantId()).eq(ReHomePlanEntity::getId,id)
                .eq(ReHomePlanEntity::getOwnerUserId,actor.userId()).eq(ReHomePlanEntity::getStatus,"OPEN").set(ReHomePlanEntity::getStatus,result));
        if(done!=1) throw new BizException("PLAN_CLOSED","该计划已处理或不在本人名下");
        audit.recordAudit(actor.tenantId(),actor,"CLOSE_HOME_PLAN_"+result,"RE_HOME_PLAN",String.valueOf(id),note);
    }
    @Transactional
    public void keepServerVersion(long id) {
        var actor=actor();
        if(operations.resolveOffline(actor.tenantId(),id,actor.userId(),"KEPT_SERVER")!=1) throw new BizException("CONFLICT_CLOSED","冲突已处理或不存在");
        audit.recordAudit(actor.tenantId(),actor,"KEEP_SERVER_VERSION","RE_OFFLINE_DRAFT",String.valueOf(id),null);
    }
    @Transactional
    public Long financeDocument(FinanceDocument req) {
        var actor=actor();orders.lockForSettlement(actor.tenantId(),req.orderId());var order=order(actor,req.orderId());
        if(!Set.of("INVOICE","REFUND","PARTNER_PAYABLE","AGENCY_RECEIVABLE","OFFSET").contains(req.kind())) throw new BizException("FINANCE_KIND","凭证类型不支持");
        if(order.getReceivingLegalEntity()==null || order.getReceivingLegalEntity().isBlank()) throw new BizException("LEGAL_ENTITY_REQUIRED","请先核对成交单收款法人");
        if(Set.of("AGENCY_RECEIVABLE","OFFSET").contains(req.kind()) && !"AGENCY".equals(order.getSaleMode())) throw new BizException("AGENCY_REQUIRED","该成交单不是代理业务");
        var row=new ReFinanceDocumentEntity();
        if("REFUND".equals(req.kind())) {
            if(req.sourceReceiptId()==null) throw new BizException("RECEIPT_REQUIRED","退款必须引用原收款凭证");
            var rec=receipts.selectOne(new LambdaQueryWrapper<ReReceiptRecordEntity>().eq(ReReceiptRecordEntity::getTenantId,actor.tenantId())
                    .eq(ReReceiptRecordEntity::getOrderId,order.getId()).eq(ReReceiptRecordEntity::getId,req.sourceReceiptId()).last("FOR UPDATE"));
            if(rec==null || !"CONFIRMED".equals(rec.getStatus()) || "DEVELOPER_ESCROW".equals(rec.getReceiptKind()) || Set.of("OFFSET","BARTER").contains(Objects.toString(rec.getSettlementChannel(),"")) || req.amount().add(operations.reservedRefund(actor.tenantId(),rec.getId())).compareTo(rec.getAmount())>0)
                throw new BizException("REFUND_EXCEEDED","退款累计金额超过该原始凭证的可退余额");
            String route=req.refundRoute()==null?"ORIGINAL":req.refundRoute().trim().toUpperCase(Locale.ROOT);
            String recipient=RealEstateFinanceAndOaService.accountRef(req.recipientAccountRef());
            if ("ORIGINAL".equals(route)) {
                if (rec.getPayerName()!=null && !rec.getPayerName().equals(req.counterparty().trim()))
                    throw new BizException("REFUND_PAYEE","原路退款须填写实际代付人；改收款人请提交授权书");
                if (recipient!=null && !recipient.equals(rec.getPayerAccountRef()))
                    throw new BizException("REFUND_ACCOUNT","原路退款账户与原回单不一致");
                row.setRefundAccountRef(rec.getPayerAccountRef());row.setRefundRoute(rec.getPayerAccountRef()==null?"ORIGINAL_VOUCHER":"ORIGINAL");
            } else if("AUTHORIZED".equals(route) && recipient!=null && req.authorizationRef()!=null && !req.authorizationRef().isBlank()) {
                row.setRefundRoute(route);row.setRefundAccountRef(recipient);row.setRefundAuthorizationRef(req.authorizationRef().trim());
            } else throw new BizException("REFUND_AUTHORIZATION","改收款账户须填写授权凭据编号和收款账户标识");
        }
        row.setTenantId(actor.tenantId());row.setOrderId(order.getId());row.setProjectId(order.getProjectId());row.setLegalEntity(order.getReceivingLegalEntity());
        row.setDocumentKind(req.kind());row.setDocumentNo(req.reference().trim());row.setCounterparty(req.counterparty());row.setAmount(req.amount());
        row.setCurrency(order.getCurrency());row.setDueDate(req.date());row.setSourceReceiptId(req.sourceReceiptId());row.setStatus("PENDING");
        row.setEvidence(req.evidence());row.setCreatedBy(actor.userId());row.setCreatedAt(LocalDateTime.now());
        documents.insert(row);return row.getId();
    }
    @Transactional
    public void reviewDocument(Long id,boolean approve) {
        var actor=actor();var doc=operations.lockDocument(actor.tenantId(),id);
        if(doc==null) throw new BizException("NOT_FOUND","未找到所选凭证");
        order(actor,doc.getOrderId());
        if(actor.userId().equals(doc.getCreatedBy())) throw new BizException("FORBIDDEN","登记人不能复核本人凭证");
        if(!"PENDING".equals(doc.getStatus())) throw new BizException("FINANCE_FINAL","凭证已经复核");
        doc.setStatus(approve ? "CONFIRMED" : "REJECTED");doc.setReviewedBy(actor.userId());documents.updateById(doc);
        audit.recordAudit(actor.tenantId(),actor,"FINANCE_REVIEW","RE_FINANCE_DOC",id.toString(),null);
    }
    @Transactional
    public void settleDocument(Long id,Payment payment) {
        var actor=actor();RealEstateRoleAccess.require(actor,"cashier");
        var doc=operations.lockDocument(actor.tenantId(),id);
        if(doc==null) throw new BizException("NOT_FOUND","未找到所选凭证");
        orders.lockForSettlement(actor.tenantId(),doc.getOrderId());
        order(actor,doc.getOrderId());
        String voucher=payment.voucher().trim();
        if("SETTLED".equals(doc.getStatus()) && voucher.equals(doc.getPaymentVoucher())) return;
        if (!"CONFIRMED".equals(doc.getStatus()) || "INVOICE".equals(doc.getDocumentKind())) throw new BizException("NOT_SETTLEABLE","仅经复核的待收付款或抵扣凭证可登记结算");
        doc.setStatus("SETTLED");doc.setPaymentVoucher(voucher);doc.setPaidAt(LocalDateTime.now());doc.setPaidBy(actor.userId());
        if(Set.of("AGENCY_RECEIVABLE","OFFSET").contains(doc.getDocumentKind())) {
            // A serviced agency receivable must post exactly once through the same receipt and commission calculation used by direct cash entry.
            finance.recordReceipt(new com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.ReceiptRecordRequest(
                    doc.getOrderId(),null,"AGENCY_SERVICE_FEE","OFFSET".equals(doc.getDocumentKind())?"BARTER":"BANK_TRANSFER",doc.getAmount(),voucher,doc.getPaidAt(),doc.getCounterparty(),null),"document-"+doc.getId());
        }
        doc.setAccountingMonth(postingPeriods.forPosting(actor.tenantId(),doc.getLegalEntity(),java.time.YearMonth.from(doc.getPaidAt()).toString()));
        if ("REFUND".equals(doc.getDocumentKind())) finance.reverseSettledRefund(doc);
        documents.updateById(doc);
        audit.recordAudit(actor.tenantId(),actor,"SETTLE_"+doc.getDocumentKind(),"RE_FINANCE_DOC",id.toString(),null);
    }
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public void pay(Long id,Payment payment) {
        var actor=actor();var ledger=commissions.selectById(id);
        if(ledger==null || !actor.tenantId().equals(ledger.getTenantId())) throw new BizException("NOT_FOUND","佣金明细不存在");
        order(actor,ledger.getOrderId());
        orders.lockForSettlement(actor.tenantId(),ledger.getOrderId());
        ledger=commissions.lockForPayment(actor.tenantId(),id);
        BigDecimal payable=ledger.getCommissionAmount().subtract(commissions.reversed(actor.tenantId(),id));
        if(payable.signum()<=0 || operations.payLedger(actor.tenantId(),id,actor.userId(),payment.voucher().trim(),payable)!=1)
            throw new BizException("COMMISSION_NOT_PAYABLE","明细存在异议、未达到发放条件或已发放");
    }
    @Transactional
    public void assignStore(Long orderId,StoreAssignment req) {
        var actor=actor();
        if(!company(actor) && !Objects.equals(dept(actor),req.deptId()))throw new BizException("FORBIDDEN","请选择可管理的门店");
        if(operations.assignStore(actor.tenantId(),orderId,req.deptId())!=1)
            throw new BizException("STORE_ALREADY_ASSIGNED","门店已经归属或目标门店无效");
        audit.recordAudit(actor.tenantId(),actor,"ORDER_STORE_CONFIRMED","RE_ORDER",orderId.toString(),req.evidence());
    }
}
