package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReCockpitDtos.ScopeGovernanceSaveRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReSubtreeGovernanceDtos.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReCockpitMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReSubtreeGovernanceMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 任意层级穿透式管理服务（Fractal Subtree Governance）：
 * 支持任意级别管理者查看并调整管辖子树内的下级团队与个人多时段业绩、在跟商机、跟进勤奋度、目标、调岗、权限授权及子组织架构。
 * 严格校验子树边界与授权天花板（Delegate Ceiling），所有跨级调整写入不可篡改审计链。
 */
@Service
public class RealEstateSubtreeGovernanceService {
    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private RealEstateTeamProgress teamProgress;

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ISO_LOCAL_DATE;

    private final ReSubtreeGovernanceMapper mapper;
    private final ReCockpitMapper cockpitMapper;
    private final RealEstateOperationsService operations;
    private final RealEstateManagementCockpitService cockpitService;
    private final RealEstateSecurityService securityService;

    public RealEstateSubtreeGovernanceService(
            ReSubtreeGovernanceMapper mapper,
            ReCockpitMapper cockpitMapper,
            RealEstateOperationsService operations,
            RealEstateManagementCockpitService cockpitService,
            RealEstateSecurityService securityService) {
        this.mapper = mapper;
        this.cockpitMapper = cockpitMapper;
        this.operations = operations;
        this.cockpitService = cockpitService;
        this.securityService = securityService;
    }

    private AuthPrincipal actor() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null) {
            throw new BizException("UNAUTHENTICATED", "请先登录");
        }
        return p;
    }

    private record DateWindow(String periodType, String label, LocalDate start, LocalDate end, String monthPrefix, String granularity) {}

    private DateWindow resolveWindow(String rawPeriodType, String rawStart, String rawEnd) {
        String pt = rawPeriodType == null ? "MONTH" : rawPeriodType.trim().toUpperCase(Locale.ROOT);
        LocalDate today = LocalDate.now();
        return switch (pt) {
            case "DAY" -> new DateWindow("DAY", "今日 (" + today + ")", today, today, today.toString().substring(0, 7), "DAY");
            case "WEEK" -> {
                LocalDate mon = today.with(DayOfWeek.MONDAY);
                yield new DateWindow("WEEK", "本周 (" + mon + " ~ " + today + ")", mon, today, today.toString().substring(0, 7), "DAY");
            }
            case "QUARTER" -> {
                int q = (today.getMonthValue() - 1) / 3;
                LocalDate qStart = LocalDate.of(today.getYear(), q * 3 + 1, 1);
                LocalDate qEnd = qStart.plusMonths(3).minusDays(1);
                yield new DateWindow("QUARTER", today.getYear() + " Q" + (q + 1), qStart, qEnd, String.valueOf(today.getYear()), "MONTH");
            }
            case "YEAR" -> {
                LocalDate yStart = LocalDate.of(today.getYear(), 1, 1);
                LocalDate yEnd = LocalDate.of(today.getYear(), 12, 31);
                yield new DateWindow("YEAR", today.getYear() + " 全年", yStart, yEnd, String.valueOf(today.getYear()), "MONTH");
            }
            case "CUSTOM" -> {
                LocalDate s = parseDate(rawStart, today.withDayOfMonth(1));
                LocalDate e = parseDate(rawEnd, today);
                if (e.isBefore(s)) e = s;
                String gran = (e.toEpochDay() - s.toEpochDay()) > 62 ? "MONTH" : "DAY";
                yield new DateWindow("CUSTOM", s + " ~ " + e, s, e, s.toString().substring(0, 7), gran);
            }
            default -> {
                LocalDate mStart = today.withDayOfMonth(1);
                LocalDate mEnd = mStart.plusMonths(1).minusDays(1);
                yield new DateWindow("MONTH", mStart.toString().substring(0, 7) + " 本月", mStart, mEnd, mStart.toString().substring(0, 7), "DAY");
            }
        };
    }

    private LocalDate parseDate(String raw, LocalDate fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        try { return LocalDate.parse(raw.trim(), DATE_FMT); } catch (Exception ignored) { return fallback; }
    }

    private record EffectiveTarget(String type, Long targetId, String targetName, String deptName, boolean queryAll, List<Long> depts, Long targetUserId) {}

    private EffectiveTarget resolveAuthorizedTarget(AuthPrincipal a, Long deptId, Long userId) {
        var scope = operations.scope(a);
        if (userId != null) {
            Map<String, Object> u = mapper.findUserWithDept(a.tenantId(), userId);
            if (u == null) throw new BizException("USER_NOT_FOUND", "员工不存在");
            Long uDeptId = asLong(u.get("deptId"));
            if (!scope.all() && !Objects.equals(a.userId(), userId) && (uDeptId == null || !scope.departments().contains(uDeptId))) {
                throw new BizException("FORBIDDEN", "无权越界查看或管理管辖子树外的员工");
            }
            return new EffectiveTarget("USER", userId, str(u.get("userName")), str(u.get("deptName")), false, List.of(), userId);
        }
        if (deptId != null) {
            if (!scope.all() && !scope.departments().contains(deptId)) {
                throw new BizException("FORBIDDEN", "无权越界查看或管理管辖子树外的组织");
            }
            Map<String, Object> d = mapper.findDeptById(a.tenantId(), deptId);
            if (d == null) throw new BizException("DEPT_NOT_FOUND", "组织节点不存在");
            List<Long> sub = cockpitMapper.listSubtreeDeptIds(a.tenantId(), deptId);
            if (!scope.all()) {
                Set<Long> allowed = new HashSet<>(scope.departments());
                sub = sub.stream().filter(allowed::contains).toList();
            }
            if (sub.isEmpty()) sub = List.of(deptId);
            return new EffectiveTarget("DEPT", deptId, str(d.get("deptName")), str(d.get("deptName")), false, sub, null);
        }
        List<Long> effectiveDepts = scope.all() ? List.of() : scope.departments();
        return new EffectiveTarget("DEPT", 0L, scope.all() ? "集团经营总览" : "我的管辖团队", scope.all() ? "全集团" : "本管辖子树",
                scope.all(), effectiveDepts.isEmpty() ? List.of(-1L) : effectiveDepts, null);
    }

    public PerformanceDossierResponse getPerformanceDossier(Long deptId, Long userId, String periodType, String startDate, String endDate) {
        AuthPrincipal a = actor();
        EffectiveTarget target = resolveAuthorizedTarget(a, deptId, userId);
        DateWindow win = resolveWindow(periodType, startDate, endDate);

        Map<String, Object> row = mapper.queryPeriodKpis(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                win.start().toString(), win.end().toString(), win.monthPrefix());
        BigDecimal signedGmv = asDec(row.get("signedGmv"));
        long signedOrders = asLongVal(row.get("signedOrders"));
        long periodVisits = asLongVal(row.get("periodVisits"));
        BigDecimal targetAmount = asDec(row.get("targetAmount"));
        BigDecimal conv = periodVisits > 0 ? pct(BigDecimal.valueOf(signedOrders), BigDecimal.valueOf(periodVisits)) : BigDecimal.ZERO;
        BigDecimal ach = pct(signedGmv, targetAmount);

        PeriodKpis kpis = new PeriodKpis(
                signedGmv, signedOrders, asLongVal(row.get("subscribedOrders")), asDec(row.get("cashReceived")),
                periodVisits, asLongVal(row.get("newOpportunities")), asLongVal(row.get("followUpCount")),
                asLongVal(row.get("effectiveFollowUps")), asLongVal(row.get("activeOpportunities")),
                asLongVal(row.get("overdueOpportunities")), conv, targetAmount, ach);

        // 环比周期自动计算
        DateWindow prevWin = resolvePreviousWindow(win);
        Map<String, Object> prevRow = mapper.queryPeriodKpis(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                prevWin.start().toString(), prevWin.end().toString(), prevWin.monthPrefix());
        BigDecimal prevGmv = asDec(prevRow.get("signedGmv"));
        long prevOrders = asLongVal(prevRow.get("signedOrders"));
        BigDecimal prevCash = asDec(prevRow.get("cashReceived"));
        long prevVisits = asLongVal(prevRow.get("periodVisits"));
        long prevFollowUps = asLongVal(prevRow.get("followUpCount"));
        PeriodComparison comparison = new PeriodComparison(
                prevWin.label(),
                prevGmv, deltaPct(signedGmv, prevGmv),
                prevOrders, signedOrders - prevOrders,
                prevCash, deltaPct(asDec(row.get("cashReceived")), prevCash),
                prevVisits, deltaPct(BigDecimal.valueOf(periodVisits), BigDecimal.valueOf(prevVisits)),
                prevFollowUps, deltaPct(BigDecimal.valueOf(asLongVal(row.get("followUpCount"))), BigDecimal.valueOf(prevFollowUps))
        );

        List<PeriodTrendPoint> trend = mapper.queryPeriodTrend(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                win.start().toString(), win.end().toString(), win.granularity())
                .stream()
                .map(r -> new PeriodTrendPoint(
                        str(r.get("bucket")), asDec(r.get("signedGmv")), asLongVal(r.get("signedOrders")),
                        asLongVal(r.get("visitCount")), asLongVal(r.get("followUpCount"))))
                .toList();

        List<PeriodDealRow> deals = mapper.queryPeriodDeals(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                win.start().toString(), win.end().toString())
                .stream()
                .map(r -> new PeriodDealRow(
                        asLong(r.get("orderId")), str(r.get("orderNo")), str(r.get("projectName")),
                        str(r.get("unitLabel")), str(r.get("ownerName")), asDec(r.get("amount")), asDt(r.get("signedAt"))))
                .toList();

        return new PerformanceDossierResponse(
                target.type(), target.targetId(), target.targetName(), target.deptName(),
                win.periodType(), win.label(), win.start().toString(), win.end().toString(),
                kpis, comparison, trend, deals);
    }

    public List<SubordinateOpportunityRow> listSubordinateOpportunities(Long deptId, Long userId, boolean overdueOnly) {
        AuthPrincipal a = actor();
        EffectiveTarget target = resolveAuthorizedTarget(a, deptId, userId);
        return mapper.listSubordinateOpportunities(a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(), overdueOnly)
                .stream()
                .map(r -> new SubordinateOpportunityRow(
                        asLong(r.get("id")), str(r.get("opportunityCode")), str(r.get("title")),
                        asLong(r.get("ownerUserId")), str(r.get("ownerUserName")), str(r.get("deptName")),
                        str(r.get("stage")), r.get("intentLevel") == null ? null : ((Number) r.get("intentLevel")).intValue(),
                        r.get("budgetMin") == null ? null : asDec(r.get("budgetMin")),
                        r.get("budgetMax") == null ? null : asDec(r.get("budgetMax")),
                        asDt(r.get("nextActionDueAt")), asLongVal(r.get("isOverdue")) == 1, str(r.get("nextAction"))))
                .toList();
    }

    public List<SubordinateActivityRow> listSubordinateActivities(Long deptId, Long userId, String periodType, String startDate, String endDate) {
        AuthPrincipal a = actor();
        EffectiveTarget target = resolveAuthorizedTarget(a, deptId, userId);
        DateWindow win = resolveWindow(periodType, startDate, endDate);
        return mapper.listSubordinateActivities(a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                win.start().toString(), win.end().toString())
                .stream()
                .map(r -> new SubordinateActivityRow(
                        asLong(r.get("id")), str(r.get("kind")), asDt(r.get("occurredAt")),
                        str(r.get("operatorName")), str(r.get("opportunityTitle")), str(r.get("channel")),
                        str(r.get("summary")), asLongVal(r.get("effective")) == 1, str(r.get("nextAction"))))
                .toList();
    }

    public List<PeerUserOption> listSubtreePeers() {
        AuthPrincipal a = actor();
        var scope = operations.scope(a);
        List<Long> depts = scope.all() ? List.of() : (scope.departments().isEmpty() ? List.of(-1L) : scope.departments());
        return mapper.listSubtreePeers(a.tenantId(), scope.all(), depts)
                .stream()
                .map(r -> new PeerUserOption(asLong(r.get("userId")), str(r.get("userName")), asLong(r.get("deptId")), str(r.get("deptName"))))
                .toList();
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public ActionReceiptResponse batchReassign(BatchReassignRequest req) {
        if (teamProgress!=null && teamProgress.dispatch(actor(),req.opportunityIds(),req.targetUserId(),req.reason()))
            return new ActionReceiptResponse((int)req.opportunityIds().stream().distinct().count(),"已同步客户归属和待办，请从经营复盘核对");
        AuthPrincipal a = actor();
        EffectiveTarget targetUser = resolveAuthorizedTarget(a, null, req.targetUserId());
        Map<String, Object> u = mapper.findUserWithDept(a.tenantId(), req.targetUserId());
        Long targetDeptId = asLong(u.get("deptId"));
        int count = mapper.batchReassignOpportunities(a.tenantId(), req.opportunityIds(), req.targetUserId(), targetUser.targetName(), targetDeptId, a.userId());
        securityService.recordAudit(a.tenantId(), a, "SUBTREE_REASSIGN_OPPS", "RE_OPPORTUNITY",
                String.valueOf(req.targetUserId()),
                "{\"count\":" + count + ",\"reason\":\"" + sanitize(req.reason()) + "\"}");
        return new ActionReceiptResponse(count, "已将 " + count + " 条商机穿透改派给 " + targetUser.targetName());
    }

    @Transactional
    public ActionReceiptResponse batchDropToPool(BatchDropPoolRequest req) {
        if (teamProgress!=null) teamProgress.disallowLegacyTeam(actor());
        AuthPrincipal a = actor();
        int count = mapper.batchDropOpportunitiesToPool(a.tenantId(), req.opportunityIds(), a.userId());
        securityService.recordAudit(a.tenantId(), a, "SUBTREE_DROP_POOL", "RE_OPPORTUNITY",
                String.valueOf(count), "{\"reason\":\"" + sanitize(req.reason()) + "\"}");
        return new ActionReceiptResponse(count, "已将 " + count + " 条商机退回公海池重新抢单");
    }

    @Transactional
    public ActionReceiptResponse savePersonalTarget(SavePersonalTargetRequest req) {
        AuthPrincipal a = actor();
        resolveAuthorizedTarget(a, null, req.ownerUserId());
        Map<String, Object> u = mapper.findUserWithDept(a.tenantId(), req.ownerUserId());
        Long deptId = asLong(u.get("deptId"));
        mapper.upsertPersonalTarget(a.tenantId(), req.ownerUserId(), deptId, req.periodMonth().trim(),
                req.signedAmount(), req.signedUnits() != null ? req.signedUnits() : 0,
                req.visitTarget() != null ? req.visitTarget() : 0, a.userId());
        securityService.recordAudit(a.tenantId(), a, "SUBTREE_SET_PERSONAL_TARGET", "RE_TEAM_TARGET",
                req.ownerUserId() + ":" + req.periodMonth(), "{\"amount\":" + req.signedAmount() + "}");
        return new ActionReceiptResponse(1, "已更新个人月度目标");
    }

    @Transactional
    public ActionReceiptResponse transferEmployeeDept(TransferDeptRequest req) {
        if (teamProgress!=null) teamProgress.disallowLegacyTeam(actor());
        AuthPrincipal a = actor();
        resolveAuthorizedTarget(a, null, req.userId());
        EffectiveTarget targetDept = resolveAuthorizedTarget(a, req.targetDeptId(), null);
        int updated = mapper.updateEmployeeDept(a.tenantId(), req.userId(), req.targetDeptId());
        securityService.recordAudit(a.tenantId(), a, "SUBTREE_TRANSFER_DEPT", "IAM_EMPLOYEE",
                String.valueOf(req.userId()),
                "{\"targetDeptId\":" + req.targetDeptId() + ",\"reason\":\"" + sanitize(req.reason()) + "\"}");
        return new ActionReceiptResponse(updated, "已将员工归属部门调整至「" + targetDept.targetName() + "」");
    }

    @Transactional
    public ActionReceiptResponse delegateScopeWithCeiling(DelegateScopeRequest req) {
        if (teamProgress!=null) teamProgress.disallowLegacyTeam(actor());
        AuthPrincipal a = actor();
        var scope = operations.scope(a);
        if ("USER".equalsIgnoreCase(req.subjectType())) {
            resolveAuthorizedTarget(a, null, req.subjectId());
        }
        // 权限天花板校验（非全租户超管时，授权折扣不得超过自身上限）
        if (!scope.all() && req.maxDiscountPct() != null) {
            BigDecimal myCeiling = mapper.findUserMaxDiscountCeiling(a.tenantId(), a.userId());
            if (myCeiling != null && req.maxDiscountPct().compareTo(myCeiling) > 0) {
                throw new BizException("CEILING_EXCEEDED",
                        "授权折扣上限（" + req.maxDiscountPct() + "%）不得超过您自身的审批天花板（" + myCeiling + "%）");
            }
        }
        cockpitService.saveScopeGovernance(new ScopeGovernanceSaveRequest(
                req.subjectType(), req.subjectId(), req.projectIds(), req.legalEntities(),
                req.maxDiscountPct(), req.subtreeAdminFlag(), req.remark()));
        return new ActionReceiptResponse(1, "已完成子树内四维权限与折扣天花板下放");
    }

    @Transactional
    public ActionReceiptResponse createSubDepartment(CreateSubDeptRequest req) {
        if (teamProgress!=null) teamProgress.disallowLegacyTeam(actor());
        AuthPrincipal a = actor();
        EffectiveTarget parent = resolveAuthorizedTarget(a, req.parentDeptId(), null);
        String name = req.deptName().trim();
        String code = "DEPT_" + Long.toString(System.currentTimeMillis(), 36).toUpperCase(Locale.ROOT);
        int inserted = mapper.insertSubDepartment(a.tenantId(), req.parentDeptId(), code, name);
        securityService.recordAudit(a.tenantId(), a, "SUBTREE_CREATE_DEPT", "IAM_DEPARTMENT",
                String.valueOf(req.parentDeptId()), "{\"deptName\":\"" + sanitize(name) + "\"}");
        return new ActionReceiptResponse(inserted, "已在「" + parent.targetName() + "」下新建子组织「" + name + "」");
    }

    public List<PendingApprovalItem> listPendingApprovals(Long deptId, Long userId) {
        AuthPrincipal a = actor();
        EffectiveTarget target = resolveAuthorizedTarget(a, deptId, userId);
        return mapper.listPendingApprovals(a.tenantId(), target.queryAll(), target.depts(), target.targetUserId())
                .stream()
                .map(r -> new PendingApprovalItem(
                        str(r.get("itemType")), asLong(r.get("itemId")), str(r.get("title")),
                        str(r.get("applicantName")), str(r.get("deptName")), str(r.get("summary")),
                        asDec(r.get("amount")), str(r.get("status")), asDt(r.get("createdAt"))))
                .toList();
    }

    @Transactional
    public ActionReceiptResponse decideApproval(ApprovalDecisionRequest req) {
        AuthPrincipal a = actor();
        String type = req.itemType().trim().toUpperCase(Locale.ROOT);
        int affected = switch (type) {
            case "QUOTE" -> mapper.decideQuoteApproval(a.tenantId(), req.itemId(), req.approved() ? "APPROVED" : "REJECTED");
            case "LEAVE" -> mapper.decideLeaveApproval(a.tenantId(), req.itemId(), req.approved() ? "APPROVED" : "REJECTED", a.userId());
            case "COOP" -> mapper.decideCoopApproval(a.tenantId(), req.itemId(), req.approved() ? "CONFIRMED" : "REJECTED",
                    req.comment() != null ? req.comment().trim() : (req.approved() ? "上级穿透直批通过" : "上级穿透直批驳回"), a.userId());
            default -> throw new BizException("INVALID_APPROVAL_TYPE", "不支持的审批类型：" + type);
        };
        if (affected <= 0) {
            throw new BizException("APPROVAL_ALREADY_HANDLED", "该审批单已处理或不存在");
        }
        securityService.recordAudit(a.tenantId(), a, "SUBTREE_APPROVAL_" + type, "RE_" + type,
                String.valueOf(req.itemId()),
                "{\"approved\":" + req.approved() + ",\"comment\":\"" + sanitize(req.comment()) + "\"}");
        return new ActionReceiptResponse(affected, req.approved() ? "已审批通过" : "已驳回申请");
    }

    @Transactional
    public OffboardHandoverReceipt offboardHandover(OffboardHandoverRequest req) {
        if (teamProgress!=null) teamProgress.disallowLegacyTeam(actor());
        AuthPrincipal a = actor();
        if (Objects.equals(req.userId(), req.successorUserId())) {
            throw new BizException("SAME_USER", "交接人与接任人不能为同一人");
        }
        if (req.disableAccount() && Objects.equals(req.userId(), a.userId())) {
            throw new BizException("CANNOT_DISABLE_SELF", "不能停用当前登录管理员自身账号");
        }
        EffectiveTarget fromUser = resolveAuthorizedTarget(a, null, req.userId());
        EffectiveTarget toUser = resolveAuthorizedTarget(a, null, req.successorUserId());
        Map<String, Object> toInfo = mapper.findUserWithDept(a.tenantId(), req.successorUserId());
        Long toDeptId = toInfo != null ? asLong(toInfo.get("deptId")) : null;

        int opps = mapper.reassignAllUserOpportunities(a.tenantId(), req.userId(), req.successorUserId(), toUser.targetName(), toDeptId, a.userId());
        int visits = mapper.reassignAllUserVisits(a.tenantId(), req.userId(), req.successorUserId());
        int plans = mapper.reassignAllUserWorkPlans(a.tenantId(), req.userId(), req.successorUserId());
        boolean disabled = false;
        if (req.disableAccount()) {
            disabled = mapper.disableUserAccount(a.tenantId(), req.userId()) > 0;
        }
        securityService.recordAudit(a.tenantId(), a, "SUBTREE_OFFBOARD_HANDOVER", "IAM_USER",
                String.valueOf(req.userId()),
                "{\"successor\":" + req.successorUserId() + ",\"opps\":" + opps + ",\"visits\":" + visits
                        + ",\"plans\":" + plans + ",\"disabled\":" + disabled + ",\"reason\":\"" + sanitize(req.reason()) + "\"}");
        String msg = String.format("已将「%s」名下 %d 条商机、%d 条待带看、%d 条工作计划全部交接给「%s」%s",
                fromUser.targetName(), opps, visits, plans, toUser.targetName(), disabled ? "，并已冻结停用原账号" : "");
        return new OffboardHandoverReceipt(opps, visits, plans, disabled, msg);
    }

    public FinanceLedgerResponse getFinanceLedger(Long deptId, Long userId, String periodType, String startDate, String endDate) {
        AuthPrincipal a = actor();
        EffectiveTarget target = resolveAuthorizedTarget(a, deptId, userId);
        DateWindow win = resolveWindow(periodType, startDate, endDate);
        Map<String, Object> sum = mapper.queryFinanceLedgerSummary(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                win.start().toString(), win.end().toString());
        List<SubtreeReceiptRow> receipts = mapper.listSubtreeReceipts(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                win.start().toString(), win.end().toString())
                .stream()
                .map(r -> new SubtreeReceiptRow(
                        asLong(r.get("id")), str(r.get("orderNo")), str(r.get("projectName")), str(r.get("ownerName")),
                        str(r.get("receiptKind")), asDec(r.get("amount")), str(r.get("voucherNo")), asDt(r.get("receivedAt"))))
                .toList();
        List<OverdueScheduleRow> overdue = mapper.listSubtreeOverdueSchedules(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId())
                .stream()
                .map(r -> new OverdueScheduleRow(
                        asLong(r.get("id")), str(r.get("orderNo")), str(r.get("projectName")), str(r.get("ownerName")),
                        str(r.get("phaseKind")), asDec(r.get("dueAmount")), asDec(r.get("paidAmount")),
                        asDec(r.get("unpaidAmount")), str(r.get("dueDate")), asLongVal(r.get("overdueDays"))))
                .toList();
        List<SubtreeCommissionRow> comms = mapper.listSubtreeCommissions(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                win.start().toString(), win.end().toString())
                .stream()
                .map(r -> new SubtreeCommissionRow(
                        asLong(r.get("id")), str(r.get("orderNo")), str(r.get("projectName")),
                        str(r.get("beneficiaryName")), str(r.get("contributionRole")), str(r.get("ledgerType")),
                        asDec(r.get("commissionAmount")), str(r.get("settlementMonth")),
                        str(r.get("settlementStatus")), asDt(r.get("createdAt"))))
                .toList();
        return new FinanceLedgerResponse(
                asDec(sum.get("confirmedCash")), asDec(sum.get("overdueReceivable")),
                asLongVal(sum.get("overdueScheduleCount")), asDec(sum.get("accruedCommission")),
                asDec(sum.get("paidCommission")), asDec(sum.get("clawbackCommission")),
                receipts, overdue, comms);
    }

    public RiskAuditResponse getRiskAudit(Long deptId, Long userId, String periodType, String startDate, String endDate) {
        AuthPrincipal a = actor();
        EffectiveTarget target = resolveAuthorizedTarget(a, deptId, userId);
        DateWindow win = resolveWindow(periodType, startDate, endDate);
        Map<String, Object> sum = mapper.queryRiskAuditSummary(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                win.start().toString(), win.end().toString());
        List<RiskAuditEventRow> events = mapper.listSubtreeAuditEvents(
                a.tenantId(), target.queryAll(), target.depts(), target.targetUserId(),
                win.start().toString(), win.end().toString())
                .stream()
                .map(r -> {
                    String action = str(r.get("actionType"));
                    String risk = classifyRiskLevel(action);
                    return new RiskAuditEventRow(
                            asLong(r.get("id")), str(r.get("actorUserName")), action, translateActionLabel(action),
                            risk, str(r.get("targetType")), str(r.get("targetId")),
                            str(r.get("detailJson")), asDt(r.get("createdAt")));
                })
                .toList();
        long highRisk = events.stream().filter(e -> "HIGH".equals(e.riskLevel())).count();
        return new RiskAuditResponse(
                asLongVal(sum.get("totalEvents")), asLongVal(sum.get("phoneRevealCount")),
                asLongVal(sum.get("poolDropCount")), asLongVal(sum.get("priceChangeCount")),
                highRisk, events);
    }

    private DateWindow resolvePreviousWindow(DateWindow win) {
        return switch (win.periodType()) {
            case "DAY" -> {
                LocalDate d = win.start().minusDays(1);
                yield new DateWindow("DAY", "昨日 (" + d + ")", d, d, d.toString().substring(0, 7), "DAY");
            }
            case "WEEK" -> {
                LocalDate s = win.start().minusWeeks(1);
                LocalDate e = win.end().minusWeeks(1);
                yield new DateWindow("WEEK", "上周 (" + s + " ~ " + e + ")", s, e, s.toString().substring(0, 7), "DAY");
            }
            case "QUARTER" -> {
                LocalDate s = win.start().minusMonths(3);
                LocalDate e = win.start().minusDays(1);
                yield new DateWindow("QUARTER", "上季 (" + s + " ~ " + e + ")", s, e, String.valueOf(s.getYear()), "MONTH");
            }
            case "YEAR" -> {
                LocalDate s = win.start().minusYears(1);
                LocalDate e = win.end().minusYears(1);
                yield new DateWindow("YEAR", s.getYear() + " 去年", s, e, String.valueOf(s.getYear()), "MONTH");
            }
            case "CUSTOM" -> {
                long days = Math.max(1, win.end().toEpochDay() - win.start().toEpochDay() + 1);
                LocalDate e = win.start().minusDays(1);
                LocalDate s = e.minusDays(days - 1);
                yield new DateWindow("CUSTOM", "上个周期 (" + s + " ~ " + e + ")", s, e, s.toString().substring(0, 7), win.granularity());
            }
            default -> {
                LocalDate s = win.start().minusMonths(1);
                LocalDate e = win.start().minusDays(1);
                yield new DateWindow("MONTH", s.toString().substring(0, 7) + " 上月", s, e, s.toString().substring(0, 7), "DAY");
            }
        };
    }

    private BigDecimal deltaPct(BigDecimal curr, BigDecimal prev) {
        BigDecimal c = curr == null ? BigDecimal.ZERO : curr;
        BigDecimal p = prev == null ? BigDecimal.ZERO : prev;
        if (p.signum() == 0) {
            return c.signum() == 0 ? BigDecimal.ZERO : BigDecimal.valueOf(100);
        }
        return c.subtract(p).multiply(BigDecimal.valueOf(100)).divide(p, 1, RoundingMode.HALF_UP);
    }

    private String classifyRiskLevel(String action) {
        String up = action.toUpperCase(Locale.ROOT);
        if (up.contains("PHONE") || up.contains("REVEAL") || up.contains("EXPORT")
                || up.contains("OFFBOARD") || up.contains("PRICE") || up.contains("DELETE")) {
            return "HIGH";
        }
        if (up.contains("POOL") || up.contains("REASSIGN") || up.contains("DISCOUNT") || up.contains("SCOPE")) {
            return "MEDIUM";
        }
        return "INFO";
    }

    private String translateActionLabel(String action) {
        String up = action.toUpperCase(Locale.ROOT);
        if (up.contains("PHONE") || up.contains("REVEAL")) return "明文查号/敏感读取";
        if (up.contains("OFFBOARD")) return "离职全量交接/停用";
        if (up.contains("REASSIGN")) return "商机穿透改派";
        if (up.contains("POOL")) return "强制退回公海";
        if (up.contains("APPROVAL_QUOTE")) return "特批折扣直批";
        if (up.contains("APPROVAL_LEAVE")) return "请假代班直批";
        if (up.contains("APPROVAL_COOP")) return "跨店联卖直批";
        if (up.contains("TRANSFER_DEPT")) return "子树内调岗";
        if (up.contains("TARGET")) return "业绩目标调整";
        if (up.contains("CREATE_DEPT")) return "新建下级组织";
        if (up.contains("SCOPE")) return "四维权限下放";
        if (up.contains("PRICE")) return "房源调价/变价";
        return action;
    }

    private BigDecimal pct(BigDecimal num, BigDecimal den) {
        if (num == null || den == null || den.signum() <= 0) return BigDecimal.ZERO;
        return num.multiply(BigDecimal.valueOf(100)).divide(den, 1, RoundingMode.HALF_UP);
    }

    private BigDecimal asDec(Object v) {
        if (v == null) return BigDecimal.ZERO;
        if (v instanceof BigDecimal b) return b;
        try { return new BigDecimal(String.valueOf(v)); } catch (Exception ignored) { return BigDecimal.ZERO; }
    }

    private Long asLong(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.longValue();
        try { return Long.parseLong(String.valueOf(v)); } catch (Exception ignored) { return null; }
    }

    private long asLongVal(Object v) {
        Long l = asLong(v);
        return l != null ? l : 0L;
    }

    private LocalDateTime asDt(Object v) {
        if (v instanceof LocalDateTime dt) return dt;
        if (v instanceof Timestamp ts) return ts.toLocalDateTime();
        return null;
    }

    private String str(Object v) {
        return v == null ? "" : String.valueOf(v);
    }

    private String sanitize(String s) {
        return s == null ? "" : s.replace("\"", "'").trim();
    }
}
