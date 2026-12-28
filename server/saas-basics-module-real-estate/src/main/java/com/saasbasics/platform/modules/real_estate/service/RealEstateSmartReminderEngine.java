package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.entity.ReNotificationRouteEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReNotificationRouteMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReSmartReminderMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReSubtreeGovernanceMapper;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 房产智能计划与跟进提醒引擎：
 * 1. 每分钟自动扫描即将开始的带看（30分钟内）、今日到期/历史逾期个人计划、逾期未跟进客户，幂等写入提醒中心；
 * 2. 提供「今日行动中心」汇总接口，将历史逾期计划与逾期客户自动置顶，杜绝计划“人间蒸发”；
 * 3. 提供全菜单业务待办徽标与顶部业务通知中心聚合数据。
 */
@Service
public class RealEstateSmartReminderEngine {

    private static final Logger log = LoggerFactory.getLogger(RealEstateSmartReminderEngine.class);
    private static final DateTimeFormatter DAY_VER_FMT = DateTimeFormatter.ofPattern("yyyyMMdd");

    private final com.saasbasics.platform.common.auth.WorkspacePublisherGuard workspaceAccess;
    private final ReSmartReminderMapper reminderMapper;
    private final ReNotificationRouteMapper notificationMapper;
    private final ReSubtreeGovernanceMapper subtreeMapper;
    private final RealEstateOperationsService operations;
    private final ObjectProvider<RealEstatePoolAndTransferService> poolServiceProvider;
    private final ObjectProvider<RealEstateAiConversionService> aiConversionProvider;

    @org.springframework.beans.factory.annotation.Autowired
    public RealEstateSmartReminderEngine(
            ReSmartReminderMapper reminderMapper,
            ReNotificationRouteMapper notificationMapper,
            ReSubtreeGovernanceMapper subtreeMapper,
            RealEstateOperationsService operations,
            ObjectProvider<RealEstatePoolAndTransferService> poolServiceProvider,
            ObjectProvider<RealEstateAiConversionService> aiConversionProvider,
            com.saasbasics.platform.common.auth.WorkspacePublisherGuard workspaceAccess) {
        this.workspaceAccess = workspaceAccess;
        this.reminderMapper = reminderMapper;
        this.notificationMapper = notificationMapper;
        this.subtreeMapper = subtreeMapper;
        this.operations = operations;
        this.poolServiceProvider = poolServiceProvider;
        this.aiConversionProvider = aiConversionProvider;
    }

    public RealEstateSmartReminderEngine(
            ReSmartReminderMapper reminderMapper,
            ReNotificationRouteMapper notificationMapper,
            ReSubtreeGovernanceMapper subtreeMapper,
            RealEstateOperationsService operations) {
        this(reminderMapper, notificationMapper, subtreeMapper, operations, null, null, null);
    }

    public record ActionCenterResponse(
            List<Map<String, Object>> overduePlans,
            List<Map<String, Object>> overdueOpportunities,
            List<Map<String, Object>> upcomingVisits,
            List<Map<String, Object>> followQueue,
            int newlyGeneratedReminders
    ) {}

    public record BusinessReminderItem(
            String id,
            String category,
            String title,
            String summary,
            String timeText,
            String routePath,
            boolean critical,
            Long opportunityId
    ) {
        public BusinessReminderItem(
                String id, String category, String title, String summary,
                String timeText, String routePath, boolean critical) {
            this(id, category, title, summary, timeText, routePath, critical, null);
        }
    }

    public record MenuBadgesResponse(
            Map<String, Integer> badges,
            List<BusinessReminderItem> items,
            int totalCount
    ) {}

    @Scheduled(fixedDelayString = "${saas.real-estate.smart-reminder-ms:60000}", initialDelayString = "15000")
    public void scheduledScanAllTenants() {
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.SYSTEM_TASK_OR_ANNOTATION_IGNORE,
                "re-smart-reminder-engine")) {
            int created = scanAndDispatch(null, null);
            if (created > 0) {
                log.info("re-smart-reminder-engine dispatched {} new reminders", created);
            }
        } catch (Exception ex) {
            log.warn("re-smart-reminder-engine scan skipped: {}", ex.getMessage());
        }
    }

    public ActionCenterResponse getActionCenter(boolean team) {
        AuthPrincipal a = AuthContext.get();
        if (a == null || a.tenantId() == null) {
            throw new BizException("UNAUTHENTICATED", "请先登录");
        }
        int created = scanAndDispatch(a.tenantId(), a.userId());
        List<Map<String, Object>> overduePlans = reminderMapper.listUserOverduePlans(a.tenantId(), a.userId());
        List<Map<String, Object>> overdueOpps = reminderMapper.listUserOverdueOpportunities(a.tenantId(), a.userId());
        List<Map<String, Object>> upcomingVisits = reminderMapper.listUserUpcomingVisits(a.tenantId(), a.userId());
        boolean teamView = team && RealEstateRoleAccess.managesOpportunities(a)
                && (RealEstateRoleAccess.has(a, "manage") || RealEstateRoleAccess.has(a, "assign"));
        var scope = teamView ? operations.scope(a) : null;
        var calls = reminderMapper.listFollowQueue(a.tenantId(), a.userId(), teamView,
                teamView && scope.all(), teamView ? scope.departments() : List.of());
        return new ActionCenterResponse(overduePlans, overdueOpps, upcomingVisits, calls, created);
    }

    public MenuBadgesResponse getMenuBadgesAndReminders() {
        AuthPrincipal a = AuthContext.get();
        if (a == null || a.tenantId() == null) {
            throw new BizException("UNAUTHENTICATED", "请先登录");
        }
        scanAndDispatch(a.tenantId(), a.userId());

        List<Map<String, Object>> overduePlans = reminderMapper.listUserOverduePlans(a.tenantId(), a.userId());
        List<Map<String, Object>> overdueOpps = reminderMapper.listUserOverdueOpportunities(a.tenantId(), a.userId());
        List<Map<String, Object>> upcomingVisits = reminderMapper.listUserUpcomingVisits(a.tenantId(), a.userId());
        long pendingAssignments = reminderMapper.countUserPendingAssignments(a.tenantId(), a.userId());

        boolean isManager = RealEstateRoleAccess.has(a, "manage")
                || RealEstateRoleAccess.has(a, "governance")
                || RealEstateRoleAccess.has(a, "assign")
                || RealEstateRoleAccess.has(a, "oa_review");
        boolean canFinance = RealEstateRoleAccess.has(a, "cashier") || RealEstateRoleAccess.has(a, "cash_review") || isManager;
        var scope = operations.scope(a);
        List<Long> depts = scope.all() ? List.of() : (scope.departments().isEmpty() ? List.of(-1L) : scope.departments());

        List<Map<String, Object>> pendingBizApprovals = isManager
                ? subtreeMapper.listPendingApprovals(a.tenantId(), scope.all(), depts, null)
                : List.of();
        long pendingOaItems = isManager ? reminderMapper.countPendingStoreOaItems(a.tenantId(), a.userId()) : 0L;
        long totalApprovals = pendingBizApprovals.size() + pendingOaItems;

        long overdueReceivables = canFinance
                ? reminderMapper.countOverduePaymentSchedules(a.tenantId(), scope.all(), depts, isManager ? null : a.userId())
                : 0L;

        Map<String, Integer> badges = new LinkedHashMap<>();
        List<Map<String,Object>> duePromises = RealEstateRoleAccess.has(a,"query")
                ? reminderMapper.listDueCustomerPromises(a.tenantId(),a.userId()) : List.of();
        int todayCount = overduePlans.size() + overdueOpps.size() + upcomingVisits.size()
                + duePromises.size() + (int) pendingAssignments;
        if (todayCount > 0) badges.put("/apps/real_estate/work/today", todayCount);
        if (!overdueOpps.isEmpty()) badges.put("/apps/real_estate/customers/opportunities", overdueOpps.size());
        if (!upcomingVisits.isEmpty()) badges.put("/apps/real_estate/visits/schedule", upcomingVisits.size());
        if (totalApprovals > 0) badges.put("/apps/real_estate/oa/approvals", (int) totalApprovals);
        if (isManager && (totalApprovals > 0 || !overdueOpps.isEmpty())) {
            badges.put("/apps/real_estate/team/roster", (int) totalApprovals + overdueOpps.size());
        }
        if (overdueReceivables > 0) badges.put("/apps/real_estate/funds/receipts", (int) overdueReceivables);

        List<BusinessReminderItem> items = new ArrayList<>();
        for (var promise : duePromises) {
            Long oppId = asLong(promise.get("opportunityId"));
            boolean overdue = asLongVal(promise.get("overdue")) == 1;
            items.add(new BusinessReminderItem("PROMISE-" + promise.get("id"), "FOLLOWUP",
                    (overdue ? "承诺已到期 · " : "承诺即将到期 · ") + str(promise.get("customerName")),
                    str(promise.get("title")), str(promise.get("dueAt")),
                    "/apps/real_estate/customers/opportunities/" + oppId, overdue, oppId));
        }
        for (Map<String, Object> v : upcomingVisits) {
            items.add(new BusinessReminderItem(
                    "VISIT-" + v.get("id"),
                    "VISIT",
                    "临近带看 · " + str(v.get("opportunityTitle")),
                    str(v.get("projectCode")) + " · " + str(v.get("scheduledStartAt")) + "（" + str(v.get("minutesUntilStart")) + "分钟后）",
                    str(v.get("scheduledStartAt")),
                    "/apps/real_estate/visits/schedule",
                    true
            ));
        }
        for (Map<String, Object> p : overduePlans) {
            items.add(new BusinessReminderItem(
                    "PLAN-" + p.get("id"),
                    "FOLLOWUP",
                    "计划已逾期 " + str(p.get("overdueDays")) + " 天 · " + str(p.get("title")),
                    "原定日期 " + str(p.get("planDate")) + "，请及时完成或顺延",
                    str(p.get("planDate")),
                    "/apps/real_estate/work/today",
                    true
            ));
        }
        for (Map<String, Object> o : overdueOpps) {
            items.add(new BusinessReminderItem(
                    "OPP-" + o.get("id"),
                    "FOLLOWUP",
                    "客户跟进逾期 · " + str(o.get("title")),
                    "待办：" + str(o.get("nextAction")) + "（已超 " + str(o.get("overdueHours")) + " 小时）",
                    str(o.get("nextActionDueAt")),
                    "/apps/real_estate/customers/opportunities/" + o.get("id"),
                    true
            ));
        }
        if (pendingAssignments > 0) {
            items.add(new BusinessReminderItem(
                    "ASSIGN-PENDING",
                    "FOLLOWUP",
                    "有 " + pendingAssignments + " 位新派单客户待接收",
                    "请前往「今日工作」及时确认接收并跟进，避免超时退回公海",
                    "刚刚",
                    "/apps/real_estate/work/today",
                    true
            ));
        }
        for (Map<String, Object> ap : pendingBizApprovals) {
            items.add(new BusinessReminderItem(
                    "APPROVAL-" + ap.get("itemType") + "-" + ap.get("itemId"),
                    "APPROVAL",
                    "待审批 · " + str(ap.get("title")),
                    "申请人：" + str(ap.get("applicantName")) + " · " + str(ap.get("summary")),
                    str(ap.get("createdAt")),
                    "/apps/real_estate/oa/approvals",
                    true
            ));
        }
        if (pendingOaItems > 0) {
            items.add(new BusinessReminderItem(
                    "OA-PENDING",
                    "APPROVAL",
                    "有 " + pendingOaItems + " 条门店 OA 申请待您审批",
                    "包含门店报销 / 采购付款 / 案场用印 / 公出申请",
                    "待处理",
                    "/apps/real_estate/oa/approvals",
                    true
            ));
        }
        if (overdueReceivables > 0) {
            items.add(new BusinessReminderItem(
                    "FIN-OVERDUE",
                    "FINANCE",
                    "有 " + overdueReceivables + " 笔成交款项已逾期未回款",
                    "请前往「资金佣金 → 收付核销」或「组织指挥台」核查催收",
                    "逾期预警",
                    "/apps/real_estate/funds/receipts",
                    true
            ));
        }

        // 公海实时待抢客资提醒（任何销售投入公海后，所有可领成员立即可见并一键抢入）
        RealEstatePoolAndTransferService poolSvc = poolServiceProvider != null ? poolServiceProvider.getIfAvailable() : null;
        if (poolSvc != null && (a.isSuperAdmin() || RealEstateRoleAccess.has(a, "pool"))) {
            try {
                long poolCount = poolSvc.countPoolOpportunities();
                if (poolCount > 0) {
                    badges.put("/apps/real_estate/customers/pool", (int) poolCount);
                    var poolCards = poolSvc.listPoolOpportunities(null, 1, 10).stream()
                            .filter(pc -> !Boolean.FALSE.equals(pc.claimableByMe()))
                            .toList();
                    DateTimeFormatter poolTimeFmt = DateTimeFormatter.ofPattern("MM-dd HH:mm");
                    for (var pc : poolCards) {
                        String originCh = pc.originChannel() != null ? pc.originChannel().toUpperCase() : "";
                        String origSrc = pc.originalSource() != null ? pc.originalSource() : "";
                        String originTag = (originCh.startsWith("COMPANY") || origSrc.contains("公司") || origSrc.contains("派单"))
                                ? "公司资源" : ("REFERRAL".equals(originCh) ? "转介绍" : "自拓资源");
                        StringBuilder sum = new StringBuilder();
                        sum.append("[").append(originTag).append("]");
                        if (pc.budgetBand() != null && !pc.budgetBand().isBlank()) {
                            sum.append(" 预算 ").append(pc.budgetBand().trim());
                        }
                        if (pc.dropReason() != null && !pc.dropReason().isBlank()) {
                            sum.append(" · ").append(pc.dropReason().trim());
                        } else {
                            sum.append(" · 点击「立即抢入」归入名下");
                        }
                        String timeTxt = pc.droppedAt() != null ? pc.droppedAt().format(poolTimeFmt) : "刚刚入海";
                        String displayTitle = (pc.title() != null && !pc.title().isBlank()) ? pc.title() : pc.opportunityCode();
                        items.add(0, new BusinessReminderItem(
                                "POOL-" + pc.opportunityId(),
                                "POOL",
                                "公海新客可抢 · " + displayTitle,
                                sum.toString(),
                                timeTxt,
                                "/apps/real_estate/customers/pool",
                                true,
                                pc.opportunityId()
                        ));
                    }
                }
            } catch (Exception ex) {
                log.debug("pool reminders skipped: {}", ex.getMessage());
            }
        }

        // AI 防飞单 / 私单红线高危预警置顶展示
        RealEstateAiConversionService aiConv = aiConversionProvider != null ? aiConversionProvider.getIfAvailable() : null;
        if (aiConv != null) {
            try {
                List<Map<String, Object>> riskAlerts = aiConv.listUnreadBypassAlerts(a.tenantId(), a.userId());
                if (!riskAlerts.isEmpty()) {
                    badges.put("/apps/real_estate/settings/privacy", riskAlerts.size());
                    for (Map<String, Object> ra : riskAlerts) {
                        Long oppId = asLong(ra.get("opportunityId"));
                        items.add(0, new BusinessReminderItem(
                                "RISK-" + ra.get("id"),
                                "RISK",
                                str(ra.get("title")),
                                str(ra.get("summary")),
                                str(ra.get("timeText")),
                                oppId != null ? "/apps/real_estate/customers/opportunities/" + oppId : "/apps/real_estate/settings/privacy",
                                true,
                                oppId
                        ));
                    }
                }
            } catch (Exception ex) {
                log.debug("bypass alerts skipped: {}", ex.getMessage());
            }
        }

        int unreadNotifs = (int) reminderMapper.countUnreadBizNotifications(a.tenantId(), a.userId());
        int totalCount = Math.max(items.size(), unreadNotifs);
        return new MenuBadgesResponse(badges, items, totalCount);
    }

    private boolean recipientActive(long tenant, long user, Map<Long, Boolean> scoped) {
        if (!scoped.computeIfAbsent(tenant, notificationMapper::requiresWorkspaceCheck)) return true;
        return workspaceAccess != null && workspaceAccess.activePublisher(tenant, user);
    }

    private int scanAndDispatch(Long tenantId, Long userId) {
        Map<Long, Boolean> scoped = new java.util.HashMap<>();
        int dayVersion = Integer.parseInt(LocalDate.now().format(DAY_VER_FMT));
        LocalDateTime now = LocalDateTime.now();
        int inserted = 0;

        for (Map<String, Object> v : reminderMapper.findUpcomingVisitsToRemind(tenantId, userId)) {
            Long tid = asLong(v.get("tenantId"));
            Long uid = asLong(v.get("targetUserId"));
            Long oppId = asLong(v.get("opportunityId"));
            if (tid == null || uid == null || !recipientActive(tid,uid,scoped)) continue;
            ReNotificationRouteEntity n = new ReNotificationRouteEntity();
            n.setTenantId(tid);
            n.setEventType("VISIT_UPCOMING");
            n.setTargetUserId(uid);
            n.setOpportunityId(oppId);
            n.setBizVersion(dayVersion);
            n.setTitle("带看即将开始 · " + str(v.get("oppTitle")));
            n.setSanitizedBody("预约时间 " + str(v.get("startTimeText")) + "，项目 " + str(v.get("projectCode")) + "，请提前做好接待准备。");
            n.setCriticalFlag(1);
            n.setReadFlag(0);
            n.setEscalated(0);
            n.setCreatedAt(now);
            inserted += notificationMapper.insertOnce(n);
        }

        for (Map<String, Object> p : reminderMapper.findDuePlansToRemind(tenantId, userId)) {
            Long tid = asLong(p.get("tenantId"));
            Long uid = asLong(p.get("targetUserId"));
            Long oppId = asLong(p.get("opportunityId"));
            if (tid == null || uid == null || !recipientActive(tid,uid,scoped)) continue;
            boolean overdue = asLongVal(p.get("isOverdue")) == 1;
            ReNotificationRouteEntity n = new ReNotificationRouteEntity();
            n.setTenantId(tid);
            n.setEventType(overdue ? "PLAN_OVERDUE" : "PLAN_DUE_TODAY");
            n.setTargetUserId(uid);
            n.setOpportunityId(oppId != null ? oppId : asLong(p.get("id")));
            n.setBizVersion(dayVersion);
            n.setTitle((overdue ? "计划已逾期 · " : "今日待办计划 · ") + str(p.get("title")));
            n.setSanitizedBody("计划日期：" + str(p.get("planDate")) + (overdue ? "，已逾期未完成，请立即处理或顺延。" : "，请今日完成。"));
            n.setCriticalFlag(overdue ? 1 : 0);
            n.setReadFlag(0);
            n.setEscalated(0);
            n.setCreatedAt(now);
            inserted += notificationMapper.insertOnce(n);
        }

        for (Map<String, Object> o : reminderMapper.findOverdueOppsToRemind(tenantId, userId)) {
            Long tid = asLong(o.get("tenantId"));
            Long uid = asLong(o.get("targetUserId"));
            Long oppId = asLong(o.get("id"));
            if (tid == null || uid == null || oppId == null || !recipientActive(tid,uid,scoped)) continue;
            ReNotificationRouteEntity n = new ReNotificationRouteEntity();
            n.setTenantId(tid);
            n.setEventType("FOLLOWUP_OVERDUE");
            n.setTargetUserId(uid);
            n.setOpportunityId(oppId);
            n.setBizVersion(dayVersion);
            n.setTitle("客户跟进已逾期 · " + str(o.get("title")));
            n.setSanitizedBody("原定联系时间 " + str(o.get("dueAtText")) + "，计划事项：" + str(o.get("nextAction")));
            n.setCriticalFlag(1);
            n.setReadFlag(0);
            n.setEscalated(0);
            n.setCreatedAt(now);
            inserted += notificationMapper.insertOnce(n);
        }
        return inserted;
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

    private String str(Object v) {
        return v == null ? "" : String.valueOf(v);
    }
}
