package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.CurrentDepartmentResolver;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReCockpitDtos.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReCockpitMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 动态多级组织指挥台、目标拆解与五大经营统计大屏服务。
 * 严格遵循当前登录人组织树 DataScope 隔离，绝不硬编码组织层数或固定角色名。
 */
@Service
public class RealEstateManagementCockpitService {

    private static final DateTimeFormatter MONTH_FMT = DateTimeFormatter.ofPattern("yyyy-MM");
    private static final Map<String, String> REASON_LABELS = Map.of(
            "PRICE_HIGH", "总价偏高 / 超预算",
            "LAYOUT_UNFIT", "户型格局不满意",
            "FLOOR_LIGHT", "楼层 / 采光不合适",
            "LOCATION_COMMUTE", "地段 / 通勤不便",
            "DELIVERY_TIME", "交付时间不匹配",
            "ADVERSE_CONCERN", "介意周边不利因素"
    );

    private final ReCockpitMapper mapper;
    private final RealEstateOperationsService operations;
    private final CurrentDepartmentResolver departments;
    private final RealEstateSecurityService securityService;
    private final ObjectMapper json;

    public RealEstateManagementCockpitService(
            ReCockpitMapper mapper,
            RealEstateOperationsService operations,
            CurrentDepartmentResolver departments,
            RealEstateSecurityService securityService,
            ObjectMapper json) {
        this.mapper = mapper;
        this.operations = operations;
        this.departments = departments;
        this.securityService = securityService;
        this.json = json;
    }

    private AuthPrincipal actor() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null) {
            throw new BizException("UNAUTHENTICATED", "请先登录");
        }
        return p;
    }

    public OrgTreeResponse orgTree() {
        AuthPrincipal a = actor();
        var scope = operations.scope(a);
        Long ownDept = departments.resolveDepartmentId(a.tenantId(), a.userId());
        List<Map<String, Object>> raw = mapper.listVisibleDepartments(a.tenantId(), scope.all(), scope.departments());
        Map<Long, Integer> directCounts = new HashMap<>();
        Map<Long, List<Long>> childrenMap = new HashMap<>();
        for (Map<String, Object> r : raw) {
            Long id = asLong(r.get("id"));
            Long pid = asLong(r.get("parentId"));
            directCounts.put(id, asInt(r.get("memberCount")));
            childrenMap.computeIfAbsent(pid, k -> new ArrayList<>()).add(id);
        }
        Map<Long, Integer> subtreeCounts = new HashMap<>();
        List<OrgNodeItem> nodes = raw.stream()
                .map(r -> {
                    Long id = asLong(r.get("id"));
                    return new OrgNodeItem(
                            id,
                            asLong(r.get("parentId")),
                            String.valueOf(r.getOrDefault("deptName", "")),
                            String.valueOf(r.getOrDefault("deptType", "DEPARTMENT")),
                            computeSubtreeHeadcount(id, directCounts, childrenMap, subtreeCounts, new HashSet<>()),
                            asInt(r.get("childCount"))
                    );
                })
                .toList();
        Set<Long> visibleIds = new HashSet<>();
        for (OrgNodeItem n : nodes) visibleIds.add(n.id());
        List<Long> roots = nodes.stream()
                .filter(n -> n.parentId() == null || n.parentId() <= 0 || !visibleIds.contains(n.parentId()))
                .map(OrgNodeItem::id)
                .toList();
        return new OrgTreeResponse(scope.all(), ownDept, roots, nodes);
    }

    private int computeSubtreeHeadcount(
            Long id,
            Map<Long, Integer> directCounts,
            Map<Long, List<Long>> childrenMap,
            Map<Long, Integer> memo,
            Set<Long> visiting) {
        if (id == null) return 0;
        Integer cached = memo.get(id);
        if (cached != null) return cached;
        if (!visiting.add(id)) return 0;
        int total = directCounts.getOrDefault(id, 0);
        for (Long childId : childrenMap.getOrDefault(id, List.of())) {
            total += computeSubtreeHeadcount(childId, directCounts, childrenMap, memo, visiting);
        }
        visiting.remove(id);
        memo.put(id, total);
        return total;
    }

    private List<ReCockpitMapper.CohortRow> cohort(AuthPrincipal a, boolean all, List<Long> depts,
            Long selectedDept, String month, boolean details) {
        var start = java.time.YearMonth.parse(month).atDay(1).atStartOfDay();
        return mapper.cohort(a.tenantId(),all,depts,a.userId(),RealEstateRoleAccess.managesOpportunities(a),
                selectedDept != null,start,start.plusMonths(1),details);
    }

    @Transactional(readOnly=true)
    public FunnelPage funnel(Long deptId,String month,String stage,String status,Long ownerId,int page) {
        var a = actor();
        RealEstateRoleAccess.require(a,"query");
        if (month == null || !month.matches("[0-9]{4}-(0[1-9]|1[0-2])"))
            throw new BizException("INVALID_MONTH","请选择建档月份");
        var scope = operations.scope(a);
        List<Long> depts = scope.departments();
        if (deptId != null) {
            if (!scope.all() && !depts.contains(deptId)) throw new BizException("FORBIDDEN","无权查看该部门");
            depts = mapper.listSubtreeDeptIds(a.tenantId(),deptId).stream()
                    .filter(id -> scope.all() || scope.departments().contains(id)).toList();
        }
        var rows = cohort(a,scope.all() && deptId == null,depts,deptId,month,true);
        return RealEstateFunnel.page(rows,stage,status,ownerId,page);
    }

    public CockpitOverviewResponse overview(Long requestedDeptId, String rawMonth) {
        AuthPrincipal a = actor();
        String month = (rawMonth == null || !rawMonth.matches("[0-9]{4}-(0[1-9]|1[0-2])"))
                ? LocalDate.now().format(MONTH_FMT) : rawMonth;
        var scope = operations.scope(a);
        OrgTreeResponse tree = orgTree();
        Map<Long, OrgNodeItem> nodeMap = new LinkedHashMap<>();
        for (OrgNodeItem n : tree.nodes()) nodeMap.put(n.id(), n);

        boolean queryAll = scope.all() && requestedDeptId == null;
        List<Long> effectiveDepts;
        Long activeDeptId = requestedDeptId;
        String activeDeptName = "集团经营总览";

        if (requestedDeptId != null) {
            if (!scope.all() && !nodeMap.containsKey(requestedDeptId)) {
                throw new BizException("FORBIDDEN", "无权查看所选组织节点的数据");
            }
            List<Long> subtree = mapper.listSubtreeDeptIds(a.tenantId(), requestedDeptId);
            if (!scope.all()) {
                Set<Long> allowedSet = new HashSet<>(scope.departments());
                subtree = subtree.stream().filter(allowedSet::contains).toList();
            }
            effectiveDepts = subtree.isEmpty() ? List.of(-1L) : subtree;
            OrgNodeItem target = nodeMap.get(requestedDeptId);
            activeDeptName = target != null ? target.deptName() : ("组织 #" + requestedDeptId);
        } else {
            effectiveDepts = scope.all() ? List.of() : scope.departments();
            if (!scope.all()) {
                Long rootId = tree.rootDeptIds().isEmpty() ? tree.currentUserDeptId() : tree.rootDeptIds().getFirst();
                activeDeptId = rootId;
                OrgNodeItem root = rootId != null ? nodeMap.get(rootId) : null;
                activeDeptName = root != null ? root.deptName() : "本人管辖范围";
            }
        }

        // 1. Headline KPIs + Target
        Map<String, Object> kpiRow = mapper.queryHeadlineKpis(a.tenantId(), queryAll, effectiveDepts, a.userId(), month);
        Map<String, Object> targetRow = mapper.queryOrgTargetSum(a.tenantId(), queryAll, effectiveDepts, month);
        BigDecimal signedGmv = asDecimal(kpiRow.get("signedGmv"));
        BigDecimal targetAmt = asDecimal(targetRow.get("signedAmount"));
        int targetUnits = asInt(targetRow.get("signedUnits"));
        HeadlineKpis kpis = new HeadlineKpis(
                asLongVal(kpiRow.get("activeOpportunities")),
                asLongVal(kpiRow.get("overdueOpportunities")),
                asLongVal(kpiRow.get("periodVisits")),
                asLongVal(kpiRow.get("subscribedOrders")),
                asLongVal(kpiRow.get("signedOrders")),
                signedGmv,
                asDecimal(kpiRow.get("cashReceived")),
                asDecimal(kpiRow.get("agencyFeeReceived")),
                asDecimal(kpiRow.get("accruedCommission")),
                asDecimal(kpiRow.get("clawbackCommission")),
                targetAmt,
                targetUnits,
                pct(signedGmv, targetAmt)
        );

        var funnel = RealEstateFunnel.summary(cohort(a, queryAll, effectiveDepts, requestedDeptId, month, false));

        // 3. Direct Child-Node PK Rollup (arbitrary depth!)
        List<OrgNodeItem> directChildren;
        if (requestedDeptId != null) {
            directChildren = tree.nodes().stream()
                    .filter(n -> Objects.equals(n.parentId(), requestedDeptId))
                    .toList();
        } else if (scope.all()) {
            directChildren = tree.nodes().stream()
                    .filter(n -> tree.rootDeptIds().contains(n.id()))
                    .toList();
            if (directChildren.size() == 1) {
                Long singleRoot = directChildren.getFirst().id();
                List<OrgNodeItem> sub = tree.nodes().stream().filter(n -> Objects.equals(n.parentId(), singleRoot)).toList();
                if (!sub.isEmpty()) directChildren = sub;
            }
        } else {
            Long rootId = activeDeptId;
            directChildren = rootId == null ? List.of() : tree.nodes().stream()
                    .filter(n -> Objects.equals(n.parentId(), rootId))
                    .toList();
        }

        List<ChildNodeSummary> childSummaries = new ArrayList<>();
        for (OrgNodeItem child : directChildren) {
            List<Long> subIds = mapper.listSubtreeDeptIds(a.tenantId(), child.id());
            if (!scope.all()) {
                Set<Long> allowedSet = new HashSet<>(scope.departments());
                subIds = subIds.stream().filter(allowedSet::contains).toList();
            }
            if (subIds.isEmpty()) subIds = List.of(child.id());
            Map<String, Object> cKpi = mapper.queryHeadlineKpis(a.tenantId(), false, subIds, null, month);
            Map<String, Object> cTgt = mapper.queryOrgTargetSum(a.tenantId(), false, subIds, month);
            BigDecimal cGmv = asDecimal(cKpi.get("signedGmv"));
            BigDecimal cTargetAmt = asDecimal(cTgt.get("signedAmount"));
            childSummaries.add(new ChildNodeSummary(
                    child.id(),
                    child.deptName(),
                    child.childCount(),
                    child.memberCount(),
                    asLongVal(cKpi.get("activeOpportunities")),
                    asLongVal(cKpi.get("overdueOpportunities")),
                    asLongVal(cKpi.get("periodVisits")),
                    asLongVal(cKpi.get("signedOrders")),
                    cGmv,
                    cTargetAmt,
                    asInt(cTgt.get("signedUnits")),
                    pct(cGmv, cTargetAmt)
            ));
        }
        childSummaries.sort((x, y) -> y.signedGmv().compareTo(x.signedGmv()));

        // 4. Member Performance & Quadrant Diagnostics
        List<Map<String, Object>> memberRaw = mapper.queryMemberPerformance(a.tenantId(), queryAll, effectiveDepts, a.userId(), month);
        List<MemberPerformanceRow> memberRankings = memberRaw.stream().map(r -> {
            long visits = asLongVal(r.get("periodVisits"));
            long orders = asLongVal(r.get("signedOrders"));
            long activeOpps = asLongVal(r.get("activeOpportunities"));
            BigDecimal gmv = asDecimal(r.get("signedGmv"));
            BigDecimal tgt = asDecimal(r.get("targetSignedAmount"));
            BigDecimal conv = visits > 0 ? pct(BigDecimal.valueOf(orders), BigDecimal.valueOf(visits)) : BigDecimal.ZERO;
            String quadrant;
            if (orders > 0 && conv.compareTo(new BigDecimal("15")) >= 0) quadrant = "明星标杆";
            else if (visits >= 3 && orders == 0) quadrant = "高带看低转化·需陪访";
            else if (visits == 0 && activeOpps <= 2) quadrant = "低带看缺客源·需派单";
            else quadrant = "稳步跟进";
            return new MemberPerformanceRow(
                    asLong(r.get("userId")),
                    String.valueOf(r.getOrDefault("userName", "")),
                    asLong(r.get("deptId")),
                    String.valueOf(r.getOrDefault("deptName", "")),
                    activeOpps,
                    asLongVal(r.get("overdueOpportunities")),
                    visits,
                    orders,
                    gmv,
                    conv,
                    tgt,
                    pct(gmv, tgt),
                    quadrant
            );
        }).toList();

        // 5. 6-Month Trend
        List<MonthlyTrendPoint> trend = mapper.queryMonthlyTrend(a.tenantId(), queryAll, effectiveDepts, a.userId())
                .stream()
                .map(r -> new MonthlyTrendPoint(
                        String.valueOf(r.get("month")),
                        asDecimal(r.get("signedGmv")),
                        asDecimal(r.get("cashReceived")),
                        asLongVal(r.get("visitCount")),
                        asLongVal(r.get("signedUnits"))
                )).toList();

        // 6. Pending Actions ("调")
        Map<String, Object> pend = mapper.queryPendingActions(a.tenantId(), queryAll, effectiveDepts, a.userId());
        PendingActionCounts pending = new PendingActionCounts(
                asLongVal(pend.get("pendingLeaves")),
                asLongVal(pend.get("pendingQuotes")),
                asLongVal(pend.get("pendingCoops")),
                asLongVal(pend.get("pendingOrphans")),
                asLongVal(pend.get("openDisputes")),
                asLongVal(pend.get("overdueOpportunities"))
        );

        // 7. Recent Deals Ticker
        List<RecentDealTickerItem> recentDeals = mapper.queryRecentDeals(a.tenantId(), queryAll, effectiveDepts, a.userId())
                .stream()
                .map(r -> new RecentDealTickerItem(
                        asLong(r.get("orderId")),
                        String.valueOf(r.getOrDefault("orderNo", "")),
                        String.valueOf(r.getOrDefault("projectName", "")),
                        String.valueOf(r.getOrDefault("unitLabel", "")),
                        String.valueOf(r.getOrDefault("deptName", "")),
                        asDecimal(r.get("amount")),
                        asDateTime(r.get("signedAt"))
                )).toList();

        return new CockpitOverviewResponse(
                month, activeDeptId, activeDeptName, scope.all(), !childSummaries.isEmpty(),
                kpis, funnel, childSummaries, memberRankings, trend, pending, recentDeals
        );
    }

    @Transactional
    public void saveOrgTargets(BatchOrgTargetRequest req) {
        AuthPrincipal a = actor();
        var scope = operations.scope(a);
        Set<Long> allowed = new HashSet<>(scope.departments());
        for (OrgTargetItemRequest item : req.items()) {
            if (!scope.all() && !allowed.contains(item.deptId())) {
                throw new BizException("FORBIDDEN", "无权给管辖范围外的组织节点设定目标");
            }
            mapper.upsertOrgTarget(a.tenantId(), a.userId(), item);
        }
        securityService.recordAudit(a.tenantId(), a, "SAVE_ORG_TARGETS", "RE_ORG_TARGET",
                String.valueOf(req.items().size()), "{\"count\":" + req.items().size() + "}");
    }

    public InventoryDiagnosticsResponse inventoryDiagnostics() {
        AuthPrincipal a = actor();
        List<ProjectSellThroughRow> projects = mapper.queryProjectSellThrough(a.tenantId()).stream()
                .map(r -> {
                    long total = asLongVal(r.get("totalUnits"));
                    long signed = asLongVal(r.get("signedUnits"));
                    return new ProjectSellThroughRow(
                            asLong(r.get("projectId")),
                            String.valueOf(r.getOrDefault("projectName", "")),
                            String.valueOf(r.getOrDefault("city", "")),
                            String.valueOf(r.getOrDefault("saleStatus", "")),
                            total,
                            asLongVal(r.get("forSaleUnits")),
                            asLongVal(r.get("heldUnits")),
                            signed,
                            asDecimal(r.get("totalValue")),
                            asDecimal(r.get("soldValue")),
                            total > 0 ? pct(BigDecimal.valueOf(signed), BigDecimal.valueOf(total)) : BigDecimal.ZERO,
                            asLongVal(r.get("staleUnits"))
                    );
                }).toList();
        List<RejectionReasonStat> reasons = mapper.queryRejectionReasons(a.tenantId()).stream()
                .map(r -> {
                    String code = String.valueOf(r.getOrDefault("reasonCode", "OTHER"));
                    return new RejectionReasonStat(code, REASON_LABELS.getOrDefault(code, code), asLongVal(r.get("cnt")));
                }).toList();
        return new InventoryDiagnosticsResponse(projects, reasons);
    }

    public FinanceRiskResponse financeRisk() {
        AuthPrincipal a = actor();
        var scope = operations.scope(a);
        Map<String, Object> s = mapper.queryFinanceSummary(a.tenantId(), scope.all(), scope.departments(), a.userId());
        List<AgingBucketItem> buckets = mapper.queryAgingBuckets(a.tenantId(), scope.all(), scope.departments(), a.userId())
                .stream()
                .map(r -> new AgingBucketItem(
                        String.valueOf(r.get("bucketLabel")),
                        asLongVal(r.get("scheduleCount")),
                        asDecimal(r.get("unpaidAmount"))
                )).toList();
        List<LegalEntityClosingRow> ledgers = mapper.queryLegalEntityLedgers(a.tenantId())
                .stream()
                .map(r -> new LegalEntityClosingRow(
                        String.valueOf(r.getOrDefault("legalEntity", "")),
                        String.valueOf(r.getOrDefault("periodMonth", "")),
                        asDecimal(r.get("totalReceipt")),
                        asDecimal(r.get("totalCommission")),
                        String.valueOf(r.getOrDefault("status", ""))
                )).toList();
        return new FinanceRiskResponse(
                asDecimal(s.get("selfSaleCash")),
                asDecimal(s.get("developerEscrowCash")),
                asDecimal(s.get("agencyFeeCash")),
                asDecimal(s.get("totalClawback")),
                asDecimal(s.get("pendingDeficit")),
                buckets,
                ledgers
        );
    }

    public SecurityGovernanceResponse securityGovernance() {
        AuthPrincipal a = actor();
        Map<String, Object> s = mapper.querySecuritySummary(a.tenantId());
        List<PhoneRevealUserStat> top = mapper.queryTopPhoneRevealers(a.tenantId()).stream()
                .map(r -> new PhoneRevealUserStat(
                        asLong(r.get("userId")),
                        String.valueOf(r.getOrDefault("userName", "")),
                        asLongVal(r.get("revealCount"))
                )).toList();
        return new SecurityGovernanceResponse(
                asLongVal(s.get("totalPhoneReveals30d")),
                asLongVal(s.get("recordingConsentTotal")),
                asLongVal(s.get("recordingWithdrawnCount")),
                asLongVal(s.get("pendingOfflineConflicts")),
                asLongVal(s.get("totalAuditEvents30d")),
                top
        );
    }

    public List<ScopeGovernanceRow> listScopeGovernance() {
        AuthPrincipal a = actor();
        return mapper.listScopeGovernance(a.tenantId()).stream().map(r -> new ScopeGovernanceRow(
                asLong(r.get("id")),
                String.valueOf(r.get("subjectType")),
                asLong(r.get("subjectId")),
                String.valueOf(r.getOrDefault("subjectLabel", "")),
                parseJson(r.get("projectIdsJson"), new TypeReference<List<Long>>() {}, List.of()),
                parseJson(r.get("legalEntitiesJson"), new TypeReference<List<String>>() {}, List.of()),
                r.get("maxDiscountPct") == null ? null : asDecimal(r.get("maxDiscountPct")),
                asInt(r.get("subtreeAdminFlag")) == 1,
                r.get("remark") == null ? null : String.valueOf(r.get("remark")),
                asDateTime(r.get("updatedAt"))
        )).toList();
    }

    @Transactional
    public void saveScopeGovernance(ScopeGovernanceSaveRequest req) {
        AuthPrincipal a = actor();
        String type = req.subjectType().trim().toUpperCase(Locale.ROOT);
        if (!Set.of("ROLE", "USER").contains(type)) {
            throw new BizException("INVALID_SUBJECT_TYPE", "主体类型仅支持 ROLE 或 USER");
        }
        try {
            String projJson = req.projectIds() == null ? "[]" : json.writeValueAsString(req.projectIds());
            String legalJson = req.legalEntities() == null ? "[]" : json.writeValueAsString(req.legalEntities());
            mapper.upsertScopeGovernance(
                    a.tenantId(), type, req.subjectId(), projJson, legalJson,
                    req.maxDiscountPct(), req.subtreeAdminFlag() ? 1 : 0,
                    req.remark() == null ? null : req.remark().trim(), a.userId()
            );
            securityService.recordAudit(a.tenantId(), a, "SAVE_SCOPE_GOVERNANCE", "RE_SCOPE_GOV",
                    type + ":" + req.subjectId(), "{\"subtreeAdmin\":" + req.subtreeAdminFlag() + "}");
        } catch (Exception e) {
            throw new BizException("SCOPE_GOV_ERROR", "保存治理范围配置失败");
        }
    }

    public SalesRankingsResponse salesRankings(String rawPeriodType, String rawMonth, Long requestedDeptId) {
        AuthPrincipal a = actor();
        String periodType = rawPeriodType == null ? "MONTH" : rawPeriodType.trim().toUpperCase(Locale.ROOT);
        if (!Set.of("MONTH", "QUARTER", "YEAR").contains(periodType)) periodType = "MONTH";
        LocalDate anchor = (rawMonth != null && rawMonth.matches("[0-9]{4}-(0[1-9]|1[0-2])"))
                ? LocalDate.parse(rawMonth + "-01") : LocalDate.now().withDayOfMonth(1);
        LocalDate start;
        LocalDate end;
        String periodLabel;
        String monthPrefix;
        if ("YEAR".equals(periodType)) {
            start = anchor.withDayOfYear(1);
            end = anchor.withMonth(12).withDayOfMonth(31);
            periodLabel = anchor.getYear() + " 年度";
            monthPrefix = String.valueOf(anchor.getYear());
        } else if ("QUARTER".equals(periodType)) {
            int q = (anchor.getMonthValue() - 1) / 3;
            start = LocalDate.of(anchor.getYear(), q * 3 + 1, 1);
            end = start.plusMonths(3).minusDays(1);
            periodLabel = anchor.getYear() + " Q" + (q + 1);
            monthPrefix = String.valueOf(anchor.getYear());
        } else {
            start = anchor;
            end = anchor.plusMonths(1).minusDays(1);
            periodLabel = anchor.format(MONTH_FMT);
            monthPrefix = periodLabel;
        }

        var scope = operations.scope(a);
        OrgTreeResponse tree = orgTree();
        Map<Long, OrgNodeItem> nodeMap = new LinkedHashMap<>();
        for (OrgNodeItem n : tree.nodes()) nodeMap.put(n.id(), n);

        boolean queryAll = scope.all() && requestedDeptId == null;
        List<Long> effectiveDepts;
        String activeDeptName = "集团业绩排行";
        if (requestedDeptId != null) {
            if (!scope.all() && !nodeMap.containsKey(requestedDeptId)) {
                throw new BizException("FORBIDDEN", "无权查看管辖范围外的销售排行");
            }
            List<Long> sub = mapper.listSubtreeDeptIds(a.tenantId(), requestedDeptId);
            if (!scope.all()) {
                Set<Long> allowedSet = new HashSet<>(scope.departments());
                sub = sub.stream().filter(allowedSet::contains).toList();
            }
            effectiveDepts = sub.isEmpty() ? List.of(-1L) : sub;
            activeDeptName = nodeMap.get(requestedDeptId) != null ? nodeMap.get(requestedDeptId).deptName() : ("组织 #" + requestedDeptId);
        } else {
            effectiveDepts = scope.all() ? List.of() : scope.departments();
            if (!scope.all()) {
                Long rootId = tree.rootDeptIds().isEmpty() ? tree.currentUserDeptId() : tree.rootDeptIds().getFirst();
                activeDeptName = rootId != null && nodeMap.get(rootId) != null ? nodeMap.get(rootId).deptName() : "本管辖范围";
            }
        }

        List<Map<String, Object>> pRaw = mapper.queryPersonalRankings(
                a.tenantId(), queryAll, effectiveDepts, a.userId(), start.toString(), end.toString(), monthPrefix);
        List<PersonalRankRow> personal = new ArrayList<>();
        int pRank = 0;
        for (Map<String, Object> r : pRaw) {
            BigDecimal gmv = asDecimal(r.get("signedGmv"));
            long units = asLongVal(r.get("signedUnits"));
            long visits = asLongVal(r.get("visitCount"));
            BigDecimal tgt = asDecimal(r.get("targetAmount"));
            personal.add(new PersonalRankRow(
                    ++pRank,
                    asLong(r.get("userId")),
                    String.valueOf(r.getOrDefault("userName", "")),
                    asLong(r.get("deptId")),
                    String.valueOf(r.getOrDefault("deptName", "")),
                    gmv,
                    units,
                    asDecimal(r.get("cashReceived")),
                    visits,
                    visits > 0 ? pct(BigDecimal.valueOf(units), BigDecimal.valueOf(visits)) : BigDecimal.ZERO,
                    tgt,
                    pct(gmv, tgt)
            ));
        }

        List<Map<String, Object>> tRaw = mapper.queryTeamRankings(
                a.tenantId(), queryAll, effectiveDepts, start.toString(), end.toString(), monthPrefix);
        List<TeamRankRow> teams = new ArrayList<>();
        int tRank = 0;
        for (Map<String, Object> r : tRaw) {
            int members = asInt(r.get("memberCount"));
            BigDecimal gmv = asDecimal(r.get("signedGmv"));
            BigDecimal tgt = asDecimal(r.get("targetAmount"));
            BigDecimal perCapita = members > 0 ? gmv.divide(BigDecimal.valueOf(members), 2, RoundingMode.HALF_UP) : gmv;
            teams.add(new TeamRankRow(
                    ++tRank,
                    asLong(r.get("deptId")),
                    String.valueOf(r.getOrDefault("deptName", "")),
                    members,
                    gmv,
                    asLongVal(r.get("signedUnits")),
                    perCapita,
                    asLongVal(r.get("visitCount")),
                    tgt,
                    pct(gmv, tgt)
            ));
        }

        List<Map<String, Object>> prRaw = mapper.queryProjectRankings(a.tenantId(), start.toString(), end.toString());
        List<ProjectRankRow> projects = new ArrayList<>();
        int prRank = 0;
        for (Map<String, Object> r : prRaw) {
            long totalU = asLongVal(r.get("totalUnits"));
            long totalSigned = asLongVal(r.get("totalSignedUnits"));
            projects.add(new ProjectRankRow(
                    ++prRank,
                    asLong(r.get("projectId")),
                    String.valueOf(r.getOrDefault("projectName", "")),
                    String.valueOf(r.getOrDefault("city", "")),
                    asLongVal(r.get("signedUnits")),
                    asDecimal(r.get("signedGmv")),
                    totalU > 0 ? pct(BigDecimal.valueOf(totalSigned), BigDecimal.valueOf(totalU)) : BigDecimal.ZERO
            ));
        }

        return new SalesRankingsResponse(periodType, periodLabel, requestedDeptId, activeDeptName, personal, teams, projects);
    }

    private <T> T parseJson(Object raw, TypeReference<T> ref, T fallback) {
        if (raw == null) return fallback;
        String s = String.valueOf(raw).trim();
        if (s.isEmpty()) return fallback;
        try {
            return json.readValue(s, ref);
        } catch (Exception ignored) {
            return fallback;
        }
    }

    private static BigDecimal pct(BigDecimal num, BigDecimal den) {
        if (den == null || den.compareTo(BigDecimal.ZERO) <= 0 || num == null) return BigDecimal.ZERO;
        return num.multiply(BigDecimal.valueOf(100)).divide(den, 1, RoundingMode.HALF_UP);
    }

    private static Long asLong(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.longValue();
        try { return Long.parseLong(String.valueOf(v)); } catch (Exception e) { return null; }
    }

    private static long asLongVal(Object v) {
        Long l = asLong(v);
        return l == null ? 0L : l;
    }

    private static int asInt(Object v) {
        Long l = asLong(v);
        return l == null ? 0 : l.intValue();
    }

    private static BigDecimal asDecimal(Object v) {
        if (v == null) return BigDecimal.ZERO;
        if (v instanceof BigDecimal bd) return bd;
        try { return new BigDecimal(String.valueOf(v)); } catch (Exception e) { return BigDecimal.ZERO; }
    }

    private static LocalDateTime asDateTime(Object v) {
        if (v == null) return null;
        if (v instanceof LocalDateTime ldt) return ldt;
        if (v instanceof Timestamp ts) return ts.toLocalDateTime();
        return null;
    }
}
