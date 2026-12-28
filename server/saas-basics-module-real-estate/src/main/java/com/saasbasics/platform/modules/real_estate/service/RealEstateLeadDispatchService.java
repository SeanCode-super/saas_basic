package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityCreateRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityDetailResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReSubtreeGovernanceDtos.PeerUserOption;
import com.saasbasics.platform.modules.real_estate.entity.ReNotificationRouteEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReLeadDispatchMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReNotificationRouteMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReSubtreeGovernanceMapper;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 独立「客资管理」服务（权限：biz_real_estate:lead_dispatch）：
 * 支持拥有该权限的普通人员（电销/客服/助理）与管理人员统一进行公司客资下发、
 * 全链路跟进进度追踪、改派流转与一键催办。
 */
@Service
public class RealEstateLeadDispatchService {
    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private RealEstateTeamProgress teamProgress;

    private static final DateTimeFormatter DAY_FMT = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final DateTimeFormatter DT_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private final RealEstateOpportunityService opportunityService;
    private final ReSubtreeGovernanceMapper subtreeMapper;
    private final ReLeadDispatchMapper dispatchMapper;
    private final ReNotificationRouteMapper notificationMapper;
    private final RealEstateSecurityService securityService;
    private final com.saasbasics.platform.modules.real_estate.mapper.ReFilingMapper filingMapper;

    public RealEstateLeadDispatchService(
            RealEstateOpportunityService opportunityService,
            ReSubtreeGovernanceMapper subtreeMapper,
            ReLeadDispatchMapper dispatchMapper,
            ReNotificationRouteMapper notificationMapper,
            RealEstateSecurityService securityService,
            com.saasbasics.platform.modules.real_estate.mapper.ReFilingMapper filingMapper) {
        this.opportunityService = opportunityService;
        this.subtreeMapper = subtreeMapper;
        this.dispatchMapper = dispatchMapper;
        this.notificationMapper = notificationMapper;
        this.securityService = securityService;
        this.filingMapper = filingMapper;
    }

    public record LeadDispatchRequest(
            @NotNull Long targetUserId,
            @NotBlank String customerSalutation,
            String customerMobile,
            String title,
            String originalSource,
            BigDecimal budgetMin,
            BigDecimal budgetMax,
            String nextAction,
            String dispatchNote
    ) {}

    public record LeadReassignRequest(
            @NotNull Long targetUserId,
            String reason
    ) {}

    public record LeadNudgeRequest(
            String message
    ) {}

    public record LeadDispatchReceipt(
            Long opportunityId,
            String targetUserName,
            String message
    ) {}

    public record LeadDispatchRow(
            Long opportunityId,
            String title,
            String sourceChannel,
            String dispatchNote,
            BigDecimal budgetMin,
            BigDecimal budgetMax,
            String stage,
            int intentLevel,
            String nextAction,
            String nextActionDueAt,
            boolean overdue,
            Long ownerUserId,
            String ownerUserName,
            String ownerDeptName,
            Long dispatcherUserId,
            String dispatcherUserName,
            String dispatchedAt,
            int reassignCount,
            int followUpCount,
            String lastFollowUpAt,
            String lastFollowUpSummary,
            int visitCount
    ) {}

    public record LeadDispatchLedgerResponse(
            int totalDispatched,
            int todayDispatched,
            int uncontactedCount,
            int activeFollowingCount,
            int overdueCount,
            int dealCount,
            int lostCount,
            List<LeadDispatchRow> items
    ) {}

    public record LeadDispatchPagedResponse(
            int totalDispatched,
            int todayDispatched,
            int uncontactedCount,
            int activeFollowingCount,
            int overdueCount,
            int dealCount,
            int lostCount,
            int total,
            int page,
            int size,
            List<LeadDispatchRow> items
    ) {}

    public record LeadDispatchHistoryItem(
            Long id,
            Long dispatcherUserId,
            String dispatcherUserName,
            Long targetUserId,
            String targetUserName,
            String targetDeptName,
            String sourceChannel,
            String dispatchNote,
            String dispatchType,
            String dispatchedAt
    ) {}

    public record OpportunityTimelineEvent(
            String eventId,
            String eventType,
            String status,
            String statusLabel,
            String badgeType,
            String title,
            String summary,
            String operatorName,
            String occurredAt,
            String projectName,
            String extraTag
    ) {}

    public List<OpportunityTimelineEvent> getOpportunityTimeline(Long opportunityId) {
        AuthPrincipal a = requireActor();
        Long tenantId = a.tenantId();
        boolean managed=teamProgress!=null && teamProgress.checkDetail(a,opportunityId);
        Map<String, Object> opp = dispatchMapper.findOpportunityBasic(tenantId, opportunityId);
        if (opp == null) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "客户档案不存在");
        }

        List<OpportunityTimelineEvent> events = new ArrayList<>();

        // 1. 建档记录（始终依据永久原始渠道 originChannel 判定，避免公海抢入后丢失原始来源）
        LocalDateTime createdAt = asDateTime(opp.get("createdAt"));
        String sourceType = str(opp.get("sourceType")).toUpperCase();
        String originChannel = str(opp.get("originChannel")).toUpperCase();
        String originalSource = str(opp.get("originalSource"));
        boolean isCompany = originChannel.startsWith("COMPANY")
                || (originChannel.isBlank() && (sourceType.startsWith("COMPANY") || "MARKETING_LEAD".equals(sourceType)))
                || originalSource.contains("公司") || originalSource.contains("派单");
        boolean isReferral = "REFERRAL".equals(originChannel)
                || originalSource.contains("转介绍") || originalSource.contains("老带新");
        String originBadge = isCompany ? "公司资源" : (isReferral ? "转介绍" : "自拓资源");
        String currentAcqTag = "POOL_CLAIMED".equals(sourceType) ? "（当前：公海抢入）"
                : ("COLLEAGUE_TRANSFER".equals(sourceType) ? "（当前：同事转交）" : "");
        events.add(new OpportunityTimelineEvent(
                "create-" + opportunityId,
                "CREATE",
                "CREATED",
                isCompany ? "公司客资建档" : (isReferral ? "老带新建档" : "顾问自拓建档"),
                isCompany ? "primary" : "success",
                "客户建档 · " + str(opp.get("title")),
                "原始来源：" + (originalSource.isBlank() ? originBadge : originalSource)
                        + "，当前负责：" + normalizeName(str(opp.get("ownerUserName"))) + currentAcqTag,
                normalizeName(str(opp.get("creatorUserName"))),
                formatDt(createdAt),
                "",
                originBadge
        ));

        // 1.5 公海投海 / 公海抢入 / 同事转交完整流转记录
        for (Map<String, Object> aRec : dispatchMapper.listOpportunityAssignments(tenantId, opportunityId)) {
            String act = str(aRec.get("actionType")).toUpperCase();
            String poolName = str(aRec.get("poolName"));
            String fromName = normalizeName(str(aRec.get("fromUserName")));
            String toName = normalizeName(str(aRec.get("toUserName")));
            String opName = normalizeName(str(aRec.get("operatorName")));
            String reason = str(aRec.get("reason"));
            String timeStr = formatDt(asDateTime(aRec.get("eventTime")));
            if ("DROP_TO_POOL".equals(act)) {
                events.add(new OpportunityTimelineEvent(
                        "pool-drop-" + str(aRec.get("id")),
                        "POOL_DROP",
                        "DROP_TO_POOL",
                        "投入公海",
                        "warning",
                        "投入公海 · " + (poolName.isBlank() ? "公共客资池" : poolName),
                        "原负责人：" + fromName + (reason.isBlank() ? " · 主动释放至公海" : " · 原因：" + reason),
                        opName.isBlank() || "-".equals(opName) ? fromName : opName,
                        timeStr,
                        "",
                        "待公海抢入"
                ));
            } else if ("CLAIM".equals(act)) {
                String protectUntil = formatDt(asDateTime(aRec.get("protectionUntil")));
                StringBuilder claimSum = new StringBuilder();
                claimSum.append("从「").append(poolName.isBlank() ? "公共客资池" : poolName).append("」抢入接手");
                claimSum.append(" · 原始来源：").append(originBadge);
                if (!protectUntil.isBlank()) {
                    claimSum.append(" · 保护期至 ").append(protectUntil);
                }
                events.add(new OpportunityTimelineEvent(
                        "pool-claim-" + str(aRec.get("id")),
                        "POOL_CLAIM",
                        "CLAIMED",
                        "公海抢入",
                        "success",
                        "公海抢入 · " + toName + " 抢入跟进",
                        claimSum.toString(),
                        toName,
                        timeStr,
                        "",
                        originBadge + " · 公海抢入"
                ));
            } else if ("TRANSFER".equals(act) || "ASSIGN".equals(act)) {
                String st = str(aRec.get("status")).toUpperCase();
                String stText = switch (st) {
                    case "ACCEPTED" -> "已接收";
                    case "REJECTED" -> "已婉拒";
                    default -> "待接收";
                };
                events.add(new OpportunityTimelineEvent(
                        "assign-" + str(aRec.get("id")),
                        "TRANSFER",
                        st,
                        "ASSIGN".equals(act) ? "经理派单" : "同事转交",
                        "ACCEPTED".equals(st) ? "primary" : ("REJECTED".equals(st) ? "danger" : "warning"),
                        ("ASSIGN".equals(act) ? "派单给 " : "转交给 ") + toName + "（" + stText + "）",
                        "原负责人：" + fromName + (reason.isBlank() ? "" : " · 说明：" + reason),
                        opName,
                        timeStr,
                        "",
                        stText
                ));
            }
        }

        // 2. 客资下发与改派流转记录
        for (Map<String, Object> h : dispatchMapper.listDispatchHistory(tenantId, opportunityId)) {
            boolean isReassign = "REASSIGN".equalsIgnoreCase(str(h.get("dispatchType")));
            events.add(new OpportunityTimelineEvent(
                    "dispatch-" + str(h.get("id")),
                    isReassign ? "REASSIGN" : "DISPATCH",
                    isReassign ? "REASSIGN" : "INITIAL",
                    isReassign ? "客资改派" : "公司资源下发",
                    isReassign ? "warning" : "primary",
                    (isReassign ? "客资改派给 " : "下发给 ") + normalizeName(str(h.get("targetUserName"))),
                    str(h.get("dispatchNote")).isBlank()
                            ? "接收部门：" + str(h.get("targetDeptName"))
                            : "说明：" + str(h.get("dispatchNote")),
                    normalizeName(str(h.get("dispatcherUserName"))),
                    formatDt(asDateTime(h.get("dispatchedAt"))),
                    "",
                    str(h.get("sourceChannel"))
            ));
        }

        // 3. 带看与到访记录（含客户未到 / 已完成 / 已预约 / 已取消）
        for (Map<String, Object> v : dispatchMapper.listOpportunityVisits(tenantId, opportunityId)) {
            String status = str(v.get("status")).toUpperCase();
            String statusLabel = switch (status) {
                case "COMPLETED" -> "带看已完成";
                case "NO_SHOW" -> "客户未到";
                case "CANCELLED" -> "已取消";
                case "RESCHEDULED" -> "已改期";
                default -> "已预约带看";
            };
            String badgeType = switch (status) {
                case "COMPLETED" -> "success";
                case "NO_SHOW" -> "danger";
                case "CANCELLED" -> "info";
                case "RESCHEDULED" -> "warning";
                default -> "primary";
            };
            String modeLabel = "ONLINE".equalsIgnoreCase(str(v.get("visitMode"))) ? "线上看房" : "现场带看";
            String projectName = str(v.get("projectName"));
            String startText = formatDt(asDateTime(v.get("scheduledStartAt")));
            StringBuilder summary = new StringBuilder();
            summary.append("预约时间：").append(startText.isBlank() ? "-" : startText);
            if (!str(v.get("rescheduleReason")).isBlank()) {
                summary.append(" · 备注：").append(str(v.get("rescheduleReason")));
            }
            if (!str(v.get("nextPromise")).isBlank()) {
                summary.append(" · 后续约定：").append(str(v.get("nextPromise")));
            }
            events.add(new OpportunityTimelineEvent(
                    "visit-" + str(v.get("id")),
                    "VISIT",
                    status,
                    statusLabel,
                    badgeType,
                    modeLabel + " · " + projectName,
                    summary.toString(),
                    normalizeName(str(v.get("operatorName"))),
                    formatDt(asDateTime(v.get("scheduledStartAt")) != null ? asDateTime(v.get("scheduledStartAt")) : asDateTime(v.get("eventTime"))),
                    projectName,
                    modeLabel
            ));
        }

        // 4. 跟进记录
        for (Map<String, Object> f : dispatchMapper.listOpportunityFollowUps(tenantId, opportunityId)) {
            String ch = switch (str(f.get("channel")).toUpperCase()) {
                case "PHONE" -> "电话跟进";
                case "WECHAT" -> "微信沟通";
                case "VISIT", "ON_SITE" -> "现场接待";
                default -> "客户跟进";
            };
            String nextAct = str(f.get("nextAction"));
            String summary = str(f.get("summary"));
            if (!nextAct.isBlank()) {
                summary = (summary.isBlank() ? "" : summary + " · ") + "下一步：" + nextAct;
            }
            events.add(new OpportunityTimelineEvent(
                    "followup-" + str(f.get("id")),
                    "FOLLOWUP",
                    "RECORDED",
                    ch,
                    "primary",
                    ch + "记录",
                    summary.isBlank() ? "已录入一次跟进记录" : summary,
                    normalizeName(str(f.get("operatorName"))),
                    formatDt(asDateTime(f.get("eventTime"))),
                    "",
                    ""
            ));
        }

        // 5. 认购与签约订单
        var orders=managed?List.<Map<String,Object>>of():dispatchMapper.listOpportunityOrders(tenantId, opportunityId);
        for (Map<String, Object> ord : orders) {
            String st = str(ord.get("orderStatus")).toUpperCase();
            String stLabel = switch (st) {
                case "SIGNED" -> "正式签约";
                case "SUBSCRIBED" -> "认购锁房";
                case "CANCELLED" -> "已退房取消";
                default -> "交易单";
            };
            String badgeType = "SIGNED".equals(st) ? "success" : "CANCELLED".equals(st) ? "info" : "warning";
            String proj = str(ord.get("projectName"));
            String unit = str(ord.get("unitLabel"));
            events.add(new OpportunityTimelineEvent(
                    "order-" + str(ord.get("id")),
                    "ORDER",
                    st,
                    stLabel,
                    badgeType,
                    stLabel + " · " + proj + (unit.isBlank() ? "" : " " + unit),
                    "成交单号：" + str(ord.get("orderNo")),
                    normalizeName(str(ord.get("operatorName"))),
                    formatDt(asDateTime(ord.get("eventTime"))),
                    proj,
                    unit
            ));
        }

        // 6. 楼盘报备与保护期记录
        for (Map<String, Object> fl : filingMapper.listByOpportunity(tenantId, opportunityId)) {
            String rawSt = str(fl.get("filingStatus")).toUpperCase();
            LocalDateTime exp = asDateTime(fl.get("expiresAt"));
            boolean expired = exp != null && !exp.isAfter(LocalDateTime.now()) && !"VISITED".equals(rawSt);
            String stLabel = "VISITED".equals(rawSt) ? "已到访确客" : expired ? "报备已过期" : "楼盘报备";
            String badgeType = "VISITED".equals(rawSt) ? "success" : expired ? "danger" : "warning";
            String proj = str(fl.get("projectName"));
            String contact = str(fl.get("filingContactName"));
            StringBuilder sum = new StringBuilder();
            sum.append("保护期 ").append(asInt(fl.get("protectionDays"))).append(" 天（至 ").append(formatDt(exp)).append("）");
            if (!contact.isBlank()) {
                sum.append(" · 对接人：").append(contact);
            }
            events.add(new OpportunityTimelineEvent(
                    "filing-" + str(fl.get("id")),
                    "FILING",
                    rawSt,
                    stLabel,
                    badgeType,
                    "报备楼盘 · " + proj,
                    sum.toString(),
                    normalizeName(str(fl.get("advisorName"))),
                    formatDt(asDateTime(fl.get("createdAt"))),
                    proj,
                    stLabel
            ));
        }

        events.sort((x, y) -> y.occurredAt().compareTo(x.occurredAt()));
        return events;
    }

    public List<PeerUserOption> listDispatchTargets() {
        AuthPrincipal a = requireActor();
        var eligible=teamProgress!=null && teamProgress.managedTeam(a)?teamProgress.targets(a):null;
        return subtreeMapper.listSubtreePeers(a.tenantId(), true, List.of())
                .stream()
                .filter(r->eligible==null || eligible.contains(asLong(r.get("userId"))))
                .map(r -> new PeerUserOption(
                        asLong(r.get("userId")),
                        normalizeName(str(r.get("userName"))),
                        asLong(r.get("deptId")),
                        str(r.get("deptName"))))
                .toList();
    }

    public LeadDispatchLedgerResponse getDispatchLedger() {
        AuthPrincipal a = requireActor();
        boolean managed=teamProgress!=null && teamProgress.managedTeam(a);
        if (managed) teamProgress.targets(a);
        List<Map<String, Object>> raw = dispatchMapper.listDispatchedLeads(a.tenantId(),managed);
        LocalDate today = LocalDate.now();
        LocalDateTime now = LocalDateTime.now();

        int todayDispatched = 0;
        int uncontactedCount = 0;
        int activeFollowingCount = 0;
        int overdueCount = 0;
        int dealCount = 0;
        int lostCount = 0;

        List<LeadDispatchRow> items = new ArrayList<>(raw.size());
        for (Map<String, Object> r : raw) {
            String stage = str(r.get("stage"));
            int followUpCount = asInt(r.get("followUpCount"));
            LocalDateTime dispatchedLdt = asDateTime(r.get("dispatchedAt"));
            LocalDateTime dueLdt = asDateTime(r.get("nextActionDueAt"));
            boolean isTerminal = "DEAL".equals(stage) || "LOST".equals(stage);
            boolean overdue = !isTerminal && dueLdt != null && dueLdt.isBefore(now);

            if (dispatchedLdt != null && dispatchedLdt.toLocalDate().equals(today)) {
                todayDispatched++;
            }
            if ("DEAL".equals(stage)) {
                dealCount++;
            } else if ("LOST".equals(stage)) {
                lostCount++;
            } else if (followUpCount == 0 && "NEW".equals(stage)) {
                uncontactedCount++;
            } else {
                activeFollowingCount++;
            }
            if (overdue) {
                overdueCount++;
            }

            items.add(new LeadDispatchRow(
                    asLong(r.get("opportunityId")),
                    str(r.get("title")),
                    str(r.get("sourceChannel")),
                    str(r.get("dispatchNote")),
                    asDecimal(r.get("budgetMin")),
                    asDecimal(r.get("budgetMax")),
                    stage,
                    asInt(r.get("intentLevel")),
                    str(r.get("nextAction")),
                    formatDt(dueLdt),
                    overdue,
                    asLong(r.get("ownerUserId")),
                    normalizeName(str(r.get("ownerUserName"))),
                    str(r.get("ownerDeptName")),
                    asLong(r.get("dispatcherUserId")),
                    normalizeName(str(r.get("dispatcherUserName"))),
                    formatDt(dispatchedLdt),
                    asInt(r.get("reassignCount")),
                    followUpCount,
                    formatDt(asDateTime(r.get("lastFollowUpAt"))),
                    str(r.get("lastFollowUpSummary")),
                    asInt(r.get("visitCount"))
            ));
        }

        return new LeadDispatchLedgerResponse(
                items.size(),
                todayDispatched,
                uncontactedCount,
                activeFollowingCount,
                overdueCount,
                dealCount,
                lostCount,
                items
        );
    }

    public LeadDispatchPagedResponse getDispatchLedgerPaged(
            String statusFilter, Long ownerUserId, String keyword, int page, int size) {
        LeadDispatchLedgerResponse full = getDispatchLedger();
        String sf = statusFilter != null ? statusFilter.trim().toUpperCase() : "ALL";
        String kw = keyword != null ? keyword.trim().toLowerCase() : "";

        List<LeadDispatchRow> filtered = full.items().stream()
                .filter(r -> ownerUserId == null || Objects.equals(r.ownerUserId(), ownerUserId))
                .filter(r -> {
                    if (kw.isEmpty()) return true;
                    String hay = (r.title() + " " + r.sourceChannel() + " " + r.ownerUserName() + " " + r.dispatchNote()).toLowerCase();
                    return hay.contains(kw);
                })
                .filter(r -> switch (sf) {
                    case "UNCONTACTED" -> r.followUpCount() == 0 && "NEW".equals(r.stage());
                    case "FOLLOWING" -> !"DEAL".equals(r.stage()) && !"LOST".equals(r.stage()) && !(r.followUpCount() == 0 && "NEW".equals(r.stage()));
                    case "OVERDUE" -> r.overdue();
                    case "DEAL" -> "DEAL".equals(r.stage());
                    default -> true;
                })
                .toList();

        int safeSize = Math.min(100, Math.max(1, size));
        int safePage = Math.max(1, page);
        int from = Math.min(filtered.size(), (safePage - 1) * safeSize);
        int to = Math.min(filtered.size(), from + safeSize);

        return new LeadDispatchPagedResponse(
                full.totalDispatched(),
                full.todayDispatched(),
                full.uncontactedCount(),
                full.activeFollowingCount(),
                full.overdueCount(),
                full.dealCount(),
                full.lostCount(),
                filtered.size(),
                safePage,
                safeSize,
                filtered.subList(from, to)
        );
    }

    public List<LeadDispatchHistoryItem> listDispatchHistory(Long opportunityId) {
        AuthPrincipal a = requireActor();
        if (teamProgress!=null) teamProgress.checkDetail(a,opportunityId);
        return dispatchMapper.listDispatchHistory(a.tenantId(), opportunityId)
                .stream()
                .map(r -> new LeadDispatchHistoryItem(
                        asLong(r.get("id")),
                        asLong(r.get("dispatcherUserId")),
                        normalizeName(str(r.get("dispatcherUserName"))),
                        asLong(r.get("targetUserId")),
                        normalizeName(str(r.get("targetUserName"))),
                        str(r.get("targetDeptName")),
                        str(r.get("sourceChannel")),
                        str(r.get("dispatchNote")),
                        str(r.get("dispatchType")),
                        formatDt(asDateTime(r.get("dispatchedAt")))
                ))
                .toList();
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public LeadDispatchReceipt dispatchCompanyLead(LeadDispatchRequest req) {
        AuthPrincipal a = requireActor();
        if (teamProgress!=null) teamProgress.checkTeamAction(a,req.targetUserId(),true);
        Map<String, Object> target = subtreeMapper.findUserWithDept(a.tenantId(), req.targetUserId());
        if (target == null) {
            throw new BizException("USER_NOT_FOUND", "接收客户资源的销售人员不存在");
        }
        String targetName = normalizeName(str(target.get("userName")));
        Long targetDeptId = asLong(target.get("deptId"));
        String targetDeptName = str(target.get("deptName"));
        String dispatcherName = resolveActorDisplayName(a);

        String salutation = req.customerSalutation().trim();
        String planTitle = (req.title() != null && !req.title().isBlank())
                ? req.title().trim()
                : salutation + " · 公司下发购房需求";
        String origin = (req.originalSource() != null && !req.originalSource().isBlank())
                ? req.originalSource().trim()
                : "公司资源下发";
        String nextAct = (req.nextAction() != null && !req.nextAction().isBlank())
                ? req.nextAction().trim()
                : "24小时内首次联系确认客户购房意向";
        String note = (req.dispatchNote() != null && !req.dispatchNote().isBlank())
                ? req.dispatchNote().trim()
                : nextAct;

        ReOpportunityCreateRequest createReq = new ReOpportunityCreateRequest(
                null,
                null,
                salutation,
                null,
                req.customerMobile() != null && !req.customerMobile().isBlank() ? req.customerMobile().trim() : null,
                "PHONE",
                null,
                planTitle,
                "COMPANY_ASSIGNED",
                origin,
                null,
                null,
                null,
                null,
                "CNY",
                req.budgetMin(),
                req.budgetMax(),
                null,
                null,
                null,
                null,
                null,
                null,
                false,
                null,
                null,
                null,
                nextAct,
                LocalDateTime.now().plusHours(24),
                null,
                "v1.0",
                "ORAL_CONFIRMED",
                List.of(),
                List.of(),
                List.of()
        );

        ReOpportunityDetailResponse created = opportunityService.createOpportunity(createReq, null);
        if (teamProgress==null || !teamProgress.dispatch(a,List.of(created.id()),req.targetUserId(),req.dispatchNote())) {
            subtreeMapper.batchReassignOpportunities(
                    a.tenantId(),
                    List.of(created.id()),
                    req.targetUserId(),
                    targetName,
                    targetDeptId,
                    a.userId()
            );
        }

        LocalDateTime now = LocalDateTime.now();
        dispatchMapper.insertDispatchRecord(
                a.tenantId(),
                created.id(),
                a.userId(),
                dispatcherName,
                req.targetUserId(),
                targetName,
                targetDeptId,
                targetDeptName,
                origin,
                note,
                "INITIAL",
                now
        );

        sendNotification(
                a.tenantId(),
                "LEAD_DISPATCHED",
                req.targetUserId(),
                created.id(),
                "收到公司下发新客户 · " + planTitle,
                "下发人：" + dispatcherName + "，来源：" + origin + "，请在 24 小时内首次联系跟进。",
                1
        );

        securityService.recordAudit(
                a.tenantId(), a, "LEAD_DISPATCH", "RE_OPPORTUNITY",
                String.valueOf(created.id()),
                "{\"targetUserId\":" + req.targetUserId() + ",\"origin\":\"" + origin.replace("\"", "'") + "\"}"
        );

        return new LeadDispatchReceipt(created.id(), targetName, "已将公司客户资源「" + planTitle + "」下发给 " + targetName);
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public LeadDispatchReceipt reassignDispatchedLead(Long opportunityId, LeadReassignRequest req) {
        AuthPrincipal a = requireActor();
        if (teamProgress!=null) {
            teamProgress.checkTeamAction(a,req.targetUserId(),true);
            teamProgress.checkDetail(a,opportunityId);
        }
        Map<String, Object> opp = dispatchMapper.findOpportunityBasic(a.tenantId(), opportunityId);
        if (opp == null) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "客户资源不存在");
        }
        Map<String, Object> target = subtreeMapper.findUserWithDept(a.tenantId(), req.targetUserId());
        if (target == null) {
            throw new BizException("USER_NOT_FOUND", "目标销售人员不存在");
        }
        String title = str(opp.get("title"));
        String origin = str(opp.get("originalSource"));
        String targetName = normalizeName(str(target.get("userName")));
        Long targetDeptId = asLong(target.get("deptId"));
        String targetDeptName = str(target.get("deptName"));
        String dispatcherName = resolveActorDisplayName(a);
        String reason = (req.reason() != null && !req.reason().isBlank()) ? req.reason().trim() : "客资管理改派跟进";

        if (teamProgress==null || !teamProgress.dispatch(a,List.of(opportunityId),req.targetUserId(),reason)) {
            subtreeMapper.batchReassignOpportunities(
                    a.tenantId(),
                    List.of(opportunityId),
                    req.targetUserId(),
                    targetName,
                    targetDeptId,
                    a.userId()
            );
        }

        dispatchMapper.insertDispatchRecord(
                a.tenantId(),
                opportunityId,
                a.userId(),
                dispatcherName,
                req.targetUserId(),
                targetName,
                targetDeptId,
                targetDeptName,
                origin,
                reason,
                "REASSIGN",
                LocalDateTime.now()
        );

        sendNotification(
                a.tenantId(),
                "LEAD_DISPATCHED",
                req.targetUserId(),
                opportunityId,
                "收到改派公司客户 · " + title,
                "操作人：" + dispatcherName + "，改派说明：" + reason + "，请及时接手跟进。",
                1
        );

        securityService.recordAudit(
                a.tenantId(), a, "LEAD_REASSIGN", "RE_OPPORTUNITY",
                String.valueOf(opportunityId),
                "{\"targetUserId\":" + req.targetUserId() + ",\"reason\":\"" + reason.replace("\"", "'") + "\"}"
        );

        return new LeadDispatchReceipt(opportunityId, targetName, "已将「" + title + "」改派给 " + targetName);
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public LeadDispatchReceipt nudgeDispatchedLead(Long opportunityId, LeadNudgeRequest req) {
        AuthPrincipal a = requireActor();
        if (teamProgress!=null) {
            teamProgress.checkTeamAction(a,null,true);
            teamProgress.checkDetail(a,opportunityId);
        }
        Map<String, Object> opp = dispatchMapper.findOpportunityBasic(a.tenantId(), opportunityId);
        if (opp == null) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "客户资源不存在");
        }
        Long ownerId = asLong(opp.get("ownerUserId"));
        String ownerName = normalizeName(str(opp.get("ownerUserName")));
        String title = str(opp.get("title"));
        String dispatcherName = resolveActorDisplayName(a);
        String msg = (req != null && req.message() != null && !req.message().isBlank())
                ? req.message().trim()
                : "请尽快联系跟进该下发客资并更新跟进记录";

        sendNotification(
                a.tenantId(),
                "LEAD_NUDGE",
                ownerId,
                opportunityId,
                "客资跟进催办 · " + title,
                "催办人：" + dispatcherName + "，说明：" + msg,
                1
        );

        return new LeadDispatchReceipt(opportunityId, ownerName, "已向 " + ownerName + " 发送实时跟进催办提醒");
    }

    private void sendNotification(
            Long tenantId, String eventType, Long targetUserId, Long opportunityId,
            String title, String body, int critical) {
        if (targetUserId == null) return;
        ReNotificationRouteEntity notif = new ReNotificationRouteEntity();
        notif.setTenantId(tenantId);
        notif.setEventType(eventType);
        notif.setTargetUserId(targetUserId);
        notif.setOpportunityId(opportunityId);
        // 使用秒级时间戳作为 bizVersion 避免同一天多次改派/催办被去重吞掉
        notif.setBizVersion((int) (System.currentTimeMillis() / 1000 % Integer.MAX_VALUE));
        notif.setTitle(title);
        notif.setSanitizedBody(body);
        notif.setCriticalFlag(critical);
        notif.setReadFlag(0);
        notif.setEscalated(0);
        notif.setCreatedAt(LocalDateTime.now());
        notificationMapper.insertOnce(notif);
    }

    private String resolveActorDisplayName(AuthPrincipal a) {
        Map<String, Object> actor = subtreeMapper.findUserWithDept(a.tenantId(), a.userId());
        if (actor != null) {
            String name = normalizeName(str(actor.get("userName")));
            if (!name.isBlank()) return name;
        }
        return normalizeName(a.username());
    }

    private String normalizeName(String raw) {
        if (raw == null || raw.isBlank()) return "-";
        return "admin".equalsIgnoreCase(raw.trim()) ? "平台管理员" : raw.trim();
    }

    private AuthPrincipal requireActor() {
        AuthPrincipal a = AuthContext.get();
        if (a == null || a.tenantId() == null) {
            throw new BizException("UNAUTHENTICATED", "请先登录");
        }
        return a;
    }

    private Long asLong(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.longValue();
        try { return Long.parseLong(String.valueOf(v)); } catch (Exception ignored) { return null; }
    }

    private int asInt(Object v) {
        if (v == null) return 0;
        if (v instanceof Number n) return n.intValue();
        try { return Integer.parseInt(String.valueOf(v)); } catch (Exception ignored) { return 0; }
    }

    private BigDecimal asDecimal(Object v) {
        if (v == null) return null;
        if (v instanceof BigDecimal bd) return bd;
        try { return new BigDecimal(String.valueOf(v)); } catch (Exception ignored) { return null; }
    }

    private LocalDateTime asDateTime(Object v) {
        if (v == null) return null;
        if (v instanceof LocalDateTime ldt) return ldt;
        if (v instanceof Timestamp ts) return ts.toLocalDateTime();
        try {
            return LocalDateTime.parse(String.valueOf(v).replace(" ", "T"));
        } catch (Exception ignored) {
            return null;
        }
    }

    private String formatDt(LocalDateTime dt) {
        return dt == null ? "" : dt.format(DT_FMT);
    }

    private String str(Object v) {
        return v == null ? "" : String.valueOf(v);
    }
}
