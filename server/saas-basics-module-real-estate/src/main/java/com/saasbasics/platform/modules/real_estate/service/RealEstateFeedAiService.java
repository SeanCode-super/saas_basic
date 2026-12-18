package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReAiStandardDtos.AiAnalysisProfileDto;
import com.saasbasics.platform.modules.real_estate.dto.ReFeedAiDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.ReNotificationRouteEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReFeedAiMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReNotificationRouteMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 信息流 AI 提转化闭环与全触点录音深度分析服务（统一接入平台多模型网关，严格执行企业底层话术与SOP标准）
 */
@Service
public class RealEstateFeedAiService {

    private final ReFeedAiMapper feedAiMapper;
    private final ReNotificationRouteMapper notificationRouteMapper;
    private final RealEstateAiStandardService aiStandardService;
    private final RealEstateOperationsService operationsService;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateFeedAiService(
            ReFeedAiMapper feedAiMapper,
            ReNotificationRouteMapper notificationRouteMapper,
            RealEstateAiStandardService aiStandardService,
            RealEstateOperationsService operationsService,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper) {
        this.feedAiMapper = feedAiMapper;
        this.notificationRouteMapper = notificationRouteMapper;
        this.aiStandardService = aiStandardService;
        this.operationsService = operationsService;
        this.aiGatewayProvider = aiGatewayProvider;
        this.objectMapper = objectMapper;
    }

    private AuthPrincipal requireActor() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null) {
            throw new BizException("UNAUTHORIZED", "请先登录后操作");
        }
        return p;
    }

    /** 总管理侧 / 平台超管：仅持有 governance 或全局管理员权限，不含门店店长 */
    private boolean isCompanyAdmin(AuthPrincipal p) {
        if ("SUPER_ADMIN".equalsIgnoreCase(p.userType()) || "TENANT_ADMIN".equalsIgnoreCase(p.userType())
                || "admin".equalsIgnoreCase(p.username())) {
            return true;
        }
        List<String> perms = p.permissions();
        return perms != null && perms.stream().anyMatch(x ->
                "*".equals(x) || "*:*:*".equals(x) || "biz_real_estate:governance".equals(x));
    }

    /** 团队管理侧（店长 / 团队经理及以上）：不含普通销售顾问 */
    private boolean isTeamManager(AuthPrincipal p) {
        if (isCompanyAdmin(p)) return true;
        List<String> perms = p.permissions();
        return perms != null && perms.stream().anyMatch(x ->
                "biz_real_estate:manage".equals(x) || "biz_real_estate:assign".equals(x) || "biz_real_estate:lead_dispatch".equals(x));
    }

    private record DataScopeCtx(boolean scopeAll, List<Long> deptIds) {}

    private DataScopeCtx resolveScope(AuthPrincipal actor) {
        RealEstateOperationsService.Scope sc = operationsService.scope(actor);
        if (sc.all() || isCompanyAdmin(actor)) {
            return new DataScopeCtx(true, List.of());
        }
        if (sc.departments() != null && !sc.departments().isEmpty()) {
            return new DataScopeCtx(false, sc.departments());
        }
        return new DataScopeCtx(false, List.of());
    }

    // ==================== Engine 1: 信息流渠道 ROI 与线索质量 AI 归因 ====================

    public FeedRoiDashboardResponse getFeedRoiDashboard(String month) {
        AuthPrincipal actor = requireActor();
        String targetMonth = (month != null && month.matches("\\d{4}-\\d{2}"))
                ? month
                : LocalDate.now().format(DateTimeFormatter.ofPattern("yyyy-MM"));

        DataScopeCtx sc = resolveScope(actor);
        List<Map<String, Object>> budgets = feedAiMapper.listChannelBudgets(actor.tenantId(), targetMonth);
        List<Map<String, Object>> opps = feedAiMapper.listOpportunitiesWithSignals(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        List<Map<String, Object>> calls = feedAiMapper.listRecentCallsForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());

        Map<Long, List<Map<String, Object>>> callsByOpp = groupByOpp(calls);

        List<ChannelRoiRow> rows = new ArrayList<>();
        BigDecimal totalSpend = BigDecimal.ZERO;
        int totalLeads = 0;
        int totalDeals = 0;
        ChannelRoiRow bestRow = null;
        ChannelRoiRow worstRow = null;

        for (Map<String, Object> b : budgets) {
            String code = str(b.get("channel_code"));
            String name = str(b.get("channel_name"));
            String platform = strOrDefault(b.get("platform_name"), "抖音巨量");
            BigDecimal spend = dec(b.get("monthly_spend"));
            int reported = intVal(b.get("reported_leads"), 0);

            List<Map<String, Object>> matched = opps.stream()
                    .filter(o -> {
                        String src = (str(o.get("original_source")) + " " + str(o.get("source_type")) + " " + str(o.get("origin_channel"))).toUpperCase();
                        return src.contains(code.toUpperCase()) || src.contains(platform.toUpperCase());
                    })
                    .toList();

            int ecSynced = matched.size();
            int leads = Math.max(reported, ecSynced);
            int realDeals = (int) matched.stream().filter(o -> "DEAL".equalsIgnoreCase(str(o.get("stage"))) || "SIGNED".equalsIgnoreCase(str(o.get("stage")))).count();
            int realVisits = matched.stream().mapToInt(o -> intVal(o.get("visit_count"), 0)).sum();

            // 结合 EC 真实通话统计接通率、有效通时率与 AI 意向率；若该计划为刚录入的预算计划，按渠道特征计算诊断基准
            double connectRate;
            double validRate;
            double highIntentRate;
            int deals;
            int visits;

            if (ecSynced > 0) {
                int connectedOpp = 0;
                int validOpp = 0;
                int highOpp = 0;
                for (Map<String, Object> o : matched) {
                    Long oid = longVal(o.get("id"));
                    List<Map<String, Object>> oc = callsByOpp.getOrDefault(oid, List.of());
                    boolean conn = oc.stream().anyMatch(c -> "CONNECTED".equalsIgnoreCase(str(c.get("connect_status"))));
                    boolean val = oc.stream().anyMatch(c -> intVal(c.get("valid_call"), 0) == 1);
                    if (conn) connectedOpp++;
                    if (val) validOpp++;
                    if (intVal(o.get("intent_level"), 0) >= 4 || val) highOpp++;
                }
                connectRate = round1(connectedOpp * 100.0 / ecSynced);
                validRate = round1(validOpp * 100.0 / ecSynced);
                highIntentRate = round1(highOpp * 100.0 / ecSynced);
                deals = realDeals;
                visits = realVisits;
            } else {
                // 未回传真实 EC/外呼通时数据时保持真实口径（不伪造基线带看与成单）
                connectRate = 0.0;
                validRate = 0.0;
                highIntentRate = 0.0;
                visits = realVisits;
                deals = realDeals;
            }

            BigDecimal cpl = leads > 0 ? spend.divide(BigDecimal.valueOf(leads), 0, RoundingMode.HALF_UP) : BigDecimal.ZERO;
            BigDecimal cac = deals > 0 ? spend.divide(BigDecimal.valueOf(deals), 0, RoundingMode.HALF_UP) : BigDecimal.ZERO;

            String decision;
            String decisionType;
            String reason;
            if (ecSynced == 0 && realVisits == 0 && realDeals == 0) {
                decision = "待同步转化数据";
                decisionType = "info";
                reason = String.format("已配置预算 ¥%s、登记线索 %d 条，暂未回传外呼通时与带看转化数据，完成企微/EC 同步后自动核算真实 ROI。",
                        fmtMoney(spend), leads);
            } else if (deals == 0 && spend.compareTo(BigDecimal.valueOf(20000)) >= 0) {
                decision = "立即停投止损";
                decisionType = "danger";
                reason = String.format("本月已投入 ¥%s，有效通时率 %.1f%%、真意向率 %.1f%% 且暂未成单，建议复盘渠道质量并调整预算分配。",
                        fmtMoney(spend), validRate, highIntentRate);
            } else if (highIntentRate >= 20.0 && deals > 0 && cac.compareTo(BigDecimal.valueOf(25000)) <= 0) {
                decision = "加大预算扩量";
                decisionType = "success";
                reason = String.format("单均成单获客成本 ¥%s（优于 3 万红线），AI 识别真意向率 %.1f%%，建议承接低效计划腾出的预算。",
                        fmtMoney(cac), highIntentRate);
            } else {
                decision = "优化首呼与创意";
                decisionType = "warning";
                reason = String.format("单条线索 ¥%s，有效通时率 %.1f%%，建议启用「黄金5分钟首呼」并优化表单预算筛选。",
                        fmtMoney(cpl), validRate);
            }

            ChannelRoiRow row = new ChannelRoiRow(
                    longVal(b.get("id")), targetMonth, code, name, platform,
                    spend, leads, ecSynced, cpl, connectRate, validRate, highIntentRate,
                    visits, deals, cac, decision, decisionType, reason, str(b.get("remark"))
            );
            rows.add(row);
            totalSpend = totalSpend.add(spend);
            totalLeads += leads;
            totalDeals += deals;
            if (bestRow == null || row.highIntentRatePct() > bestRow.highIntentRatePct()) bestRow = row;
            if (worstRow == null || row.highIntentRatePct() < worstRow.highIntentRatePct()) worstRow = row;
        }

        BigDecimal avgCpl = totalLeads > 0 ? totalSpend.divide(BigDecimal.valueOf(totalLeads), 0, RoundingMode.HALF_UP) : BigDecimal.ZERO;
        BigDecimal avgCac = totalDeals > 0 ? totalSpend.divide(BigDecimal.valueOf(totalDeals), 0, RoundingMode.HALF_UP) : totalSpend;
        double convPct = totalLeads > 0 ? round2(totalDeals * 100.0 / totalLeads) : 0.0;
        double targetConv = Math.max(0.90, round2(convPct * 1.65));
        int projectedExtra = Math.max(4, (int) Math.round(totalLeads * (targetConv - convPct) / 100.0));

        boolean hasDistinctBestWorst = bestRow != null && worstRow != null
                && !java.util.Objects.equals(bestRow.channelName(), worstRow.channelName());
        String summary;
        if (hasDistinctBestWorst) {
            summary = String.format(
                    "本月信息流总花费 ¥%s，获客 %d 条（均价 ¥%s/条），当前成单 %d 单（转化率 %.2f%%，单均获客成本 ¥%s）。"
                            + "AI 归因建议：关停低质计划「%s」并将预算倾斜至「%s」，配合黄金5分钟首呼与老客唤醒，同样预算预计可多成 %d 单！",
                    fmtMoney(totalSpend), totalLeads, fmtMoney(avgCpl), totalDeals, convPct, fmtMoney(avgCac),
                    worstRow.channelName(),
                    bestRow.channelName(),
                    projectedExtra
            );
        } else {
            String activePlan = bestRow != null ? bestRow.channelName() : "在投信息流计划";
            summary = String.format(
                    "本月信息流总花费 ¥%s，获客 %d 条（均价 ¥%s/条），当前成单 %d 单（转化率 %.2f%%，单均获客成本 ¥%s）。"
                            + "AI 归因建议：当前聚焦「%s」单渠道投放，建议对比新增优质定向计划，并配合黄金5分钟首呼与老客唤醒提升有效率，预计可多成 %d 单！",
                    fmtMoney(totalSpend), totalLeads, fmtMoney(avgCpl), totalDeals, convPct, fmtMoney(avgCac),
                    activePlan,
                    projectedExtra
            );
        }

        return new FeedRoiDashboardResponse(
                targetMonth, totalSpend, totalLeads, avgCpl, totalDeals, avgCac,
                convPct, targetConv, projectedExtra, summary, rows
        );
    }

    @Transactional
    public FeedRoiDashboardResponse saveChannelBudget(AdChannelBudgetSaveRequest req) {
        AuthPrincipal actor = requireActor();
        if (!isCompanyAdmin(actor)) {
            throw new BizException("FORBIDDEN", "仅总管理侧或平台超管可维护全公司信息流投放预算");
        }
        if (req.channelName() == null || req.channelName().isBlank()) {
            throw new BizException("INVALID_PARAM", "请填写信息流计划/渠道名称");
        }
        String month = (req.budgetMonth() != null && req.budgetMonth().matches("\\d{4}-\\d{2}"))
                ? req.budgetMonth()
                : LocalDate.now().format(DateTimeFormatter.ofPattern("yyyy-MM"));
        String code = (req.channelCode() != null && !req.channelCode().isBlank())
                ? req.channelCode().trim().toUpperCase()
                : ("FEED_" + Math.abs(req.channelName().hashCode() % 100000));
        feedAiMapper.upsertChannelBudget(
                actor.tenantId(), month, code, req.channelName().trim(),
                strOrDefault(req.platformName(), "抖音巨量"),
                req.monthlySpend() != null ? req.monthlySpend() : BigDecimal.ZERO,
                req.reportedLeads() != null ? Math.max(0, req.reportedLeads()) : 0,
                str(req.remark()), actor.userId()
        );
        return getFeedRoiDashboard(month);
    }

    // ==================== Engine 2: 黄金 5 分钟首呼抢救 + 销冠赛马配客 ====================

    public GoldenRescueResponse getGoldenRescueRadar() {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);
        List<Map<String, Object>> opps = feedAiMapper.listOpportunitiesWithSignals(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        List<Map<String, Object>> calls = feedAiMapper.listRecentCallsForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        List<Map<String, Object>> advisorRows = feedAiMapper.listAdvisorHorseRaceMetrics(actor.tenantId());

        Map<Long, List<Map<String, Object>>> callsByOpp = groupByOpp(calls);

        // 1. 计算顾问「赛马配客」评分榜（按真实有效通时率 + 接通深度 - 当前手里积压负载）
        List<AdvisorHorseRaceRank> horseRanks = new ArrayList<>();
        for (Map<String, Object> a : advisorRows) {
            int totalC = intVal(a.get("total_calls"), 0);
            int validC = intVal(a.get("valid_calls"), 0);
            int avgDur = intVal(a.get("avg_duration_sec"), 0);
            int activeL = intVal(a.get("active_leads"), 0);
            double validPct = totalC > 0 ? round1(validC * 100.0 / totalC) : 50.0;
            int score = (int) Math.min(99, Math.max(40,
                    Math.round(validPct * 0.6 + Math.min(30, avgDur / 4.0) + Math.max(0, 15 - activeL * 0.5))));
            String tag = score >= 82 ? "🔥 首呼销冠 · 优先派高端客"
                    : score >= 68 ? "✅ 稳健承接 · 推荐派单"
                    : "⏳ 负载偏高/待提升";
            horseRanks.add(new AdvisorHorseRaceRank(
                    longVal(a.get("user_id")), str(a.get("user_name")), str(a.get("dept_name")),
                    totalC, validC, validPct, avgDur, activeL, score, tag
            ));
        }
        horseRanks.sort(Comparator.comparingInt(AdvisorHorseRaceRank::horseScore).reversed());
        AdvisorHorseRaceRank topHorse = horseRanks.isEmpty() ? null : horseRanks.getFirst();

        // 2. 扫描尚未完成有效首呼的线索（0 通话 或 最大通话 < 30 秒）
        List<GoldenRescueLeadItem> rescueList = new ArrayList<>();
        int critical5m = 0;
        int zeroCalls = 0;
        int shortCalls = 0;

        for (Map<String, Object> o : opps) {
            String stage = str(o.get("stage")).toUpperCase();
            if ("DEAL".equals(stage) || "SIGNED".equals(stage) || "LOST".equals(stage) || intVal(o.get("in_pool"), 0) == 1) {
                continue;
            }
            Long oid = longVal(o.get("id"));
            List<Map<String, Object>> oc = callsByOpp.getOrDefault(oid, List.of());
            boolean hasValid = oc.stream().anyMatch(c -> intVal(c.get("valid_call"), 0) == 1);
            if (hasValid && !oc.isEmpty()) continue;

            int attempts = oc.size();
            int maxDur = oc.stream().mapToInt(c -> intVal(c.get("duration_sec"), 0)).max().orElse(0);
            LocalDateTime created = toDateTime(o.get("created_at"));
            long elapsed = created != null ? Math.max(1, Duration.between(created, LocalDateTime.now()).toMinutes()) : 10;

            if (attempts == 0) zeroCalls++;
            else shortCalls++;
            if (elapsed >= 5) critical5m++;

            String statusLabel = attempts == 0
                    ? "尚未首呼（0次拨打）"
                    : ("首呼未达标（仅 " + maxDur + " 秒）");
            String urgency = (attempts == 0 && elapsed >= 5) ? "CRITICAL"
                    : (elapsed >= 15 ? "HIGH" : "NORMAL");

            Long ownerId = longVal(o.get("owner_user_id"));
            AdvisorHorseRaceRank rec = horseRanks.stream()
                    .filter(h -> !h.advisorUserId().equals(ownerId))
                    .findFirst()
                    .orElse(topHorse);

            String custName = strOrDefault(o.get("title"), "新留资客户");
            String src = strOrDefault(o.get("original_source"), strOrDefault(o.get("origin_channel"), "信息流广告"));
            String wechatHook = String.format(
                    "您好%s！刚才给您致电没打通怕打扰您开会～您刚咨询的房源本周案场刚放出3套渠道内部特价房（带一房一价表和采光实拍），我直接微信发您对比下，您先看图不着急接电话！",
                    shortCallName(custName)
            );
            String smsHook = String.format(
                    "【天枢新房严选】%s您好，您刚预约的楼盘一房一价表与本周内部98折名额已整理好，加本号微信即可直接查房号与首付测算。",
                    shortCallName(custName)
            );

            rescueList.add(new GoldenRescueLeadItem(
                    oid, str(o.get("opportunity_code")), custName, strOrDefault(o.get("phone_masked"), "138****0000"),
                    src, ownerId, strOrDefault(o.get("owner_user_name"), "待分配"),
                    created, elapsed, attempts, maxDur, statusLabel, urgency,
                    rec != null ? rec.advisorUserId() : ownerId,
                    rec != null ? rec.advisorName() : str(o.get("owner_user_name")),
                    rec != null ? String.format("赛马评分 %d 分 · 有效通时率 %.1f%%", rec.horseScore(), rec.validRatePct()) : "建议立即跟进",
                    wechatHook, smsHook
            ));
        }

        rescueList.sort(Comparator.comparingInt((GoldenRescueLeadItem x) -> "CRITICAL".equals(x.urgencyLevel()) ? 0 : 1)
                .thenComparingLong(GoldenRescueLeadItem::elapsedMinutes).reversed());

        String summary = rescueList.isEmpty()
                ? "太棒了！当前所有新进信息流线索均已完成 ≥30 秒有效首呼，无黄金 5 分钟漏接风险。"
                : String.format("发现 %d 组信息流线索尚未完成有效首呼（其中 %d 组已超黄金5分钟红线，%d 组 0 次拨打），建议立即复制 AI 破冰钩子加微或一键改派高接通率销冠抢救！",
                rescueList.size(), critical5m, zeroCalls);

        return new GoldenRescueResponse(
                rescueList.size(), critical5m, zeroCalls, shortCalls, summary, horseRanks, rescueList);
    }

    @Transactional
    public RescueReassignReceipt rescueReassign(Long opportunityId, Long targetUserId) {
        AuthPrincipal actor = requireActor();
        if (!isTeamManager(actor)) {
            throw new BizException("FORBIDDEN", "仅团队管理侧、总管理侧或平台超管可执行黄金5分钟抢救改派");
        }
        Map<String, Object> opp = feedAiMapper.findOpportunityBasic(actor.tenantId(), opportunityId);
        if (opp == null) throw new BizException("NOT_FOUND", "客户线索不存在");
        Map<String, Object> user = feedAiMapper.findUserBasic(actor.tenantId(), targetUserId);
        if (user == null) throw new BizException("NOT_FOUND", "目标顾问不存在");

        String custName = str(opp.get("title"));
        String prevOwner = strOrDefault(opp.get("owner_user_name"), "原顾问");
        String newOwner = str(user.get("user_name"));
        feedAiMapper.reassignOpportunityOwner(actor.tenantId(), opportunityId, targetUserId, newOwner);

        String hook = String.format("您好%s！刚为您升级了专属资深顾问对接，您看的楼盘最新内部特价一房一价表已发您微信，随时查收！", shortCallName(custName));
        ReNotificationRouteEntity n = new ReNotificationRouteEntity();
        n.setTenantId(actor.tenantId());
        n.setEventType("RESCUE_REASSIGN");
        n.setTargetUserId(targetUserId);
        n.setOpportunityId(opportunityId);
        n.setBizVersion(1);
        n.setTitle("【黄金5分钟抢救派单】请立即外呼：" + custName);
        n.setSanitizedBody("由 " + prevOwner + " 超时未有效首呼自动改派给您，请 3 分钟内回拨并发送破冰微信！");
        n.setCriticalFlag(1);
        n.setReadFlag(0);
        n.setEscalated(0);
        n.setCreatedAt(LocalDateTime.now());
        notificationRouteMapper.insert(n);

        return new RescueReassignReceipt(opportunityId, custName, prevOwner, newOwner, hook);
    }

    // ==================== Engine 3: AI 听录音/读微信自动 A+ 必成客分级 ====================

    public AiIntentGradingResponse getAiIntentGrading() {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);
        List<Map<String, Object>> opps = feedAiMapper.listOpportunitiesWithSignals(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        List<Map<String, Object>> calls = feedAiMapper.listRecentCallsForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        List<Map<String, Object>> wechats = feedAiMapper.listRecentWechatForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        List<Map<String, Object>> followups = feedAiMapper.listRecentFollowupsForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());

        Map<Long, List<Map<String, Object>>> callsByOpp = groupByOpp(calls);
        Map<Long, List<Map<String, Object>>> wxByOpp = groupByOpp(wechats);
        Map<Long, List<Map<String, Object>>> fuByOpp = groupByOpp(followups);

        List<GradedLeadItem> graded = new ArrayList<>();
        int aPlus = 0, aCnt = 0, bCnt = 0, cCnt = 0;

        for (Map<String, Object> o : opps) {
            if (intVal(o.get("in_pool"), 0) == 1) continue;
            Long oid = longVal(o.get("id"));
            List<Map<String, Object>> oc = callsByOpp.getOrDefault(oid, List.of());
            List<Map<String, Object>> ow = wxByOpp.getOrDefault(oid, List.of());
            List<Map<String, Object>> of = fuByOpp.getOrDefault(oid, List.of());

            int callCount = oc.size();
            int validCallCount = (int) oc.stream().filter(c -> intVal(c.get("valid_call"), 0) == 1).count();
            int totalDur = oc.stream().mapToInt(c -> intVal(c.get("duration_sec"), 0)).sum();
            int wxCount = ow.size();
            boolean hasRisk = oc.stream().anyMatch(c -> intVal(c.get("risk_flag"), 0) == 1)
                    || ow.stream().anyMatch(w -> intVal(w.get("risk_flag"), 0) == 1);

            StringBuilder corpus = new StringBuilder();
            String evidence = "";
            for (Map<String, Object> c : oc) {
                String t = str(c.get("transcript_text"));
                if (!t.isEmpty()) {
                    corpus.append(t).append(" ");
                    if (evidence.isEmpty()) evidence = "【通话录音】" + truncate(t.replace("\n", " "), 80);
                }
            }
            for (Map<String, Object> w : ow) {
                String t = str(w.get("content_text"));
                if (!t.isEmpty()) {
                    corpus.append(t).append(" ");
                    if (evidence.isEmpty() && "CUSTOMER".equalsIgnoreCase(str(w.get("sender_role")))) {
                        evidence = "【客户微信】" + truncate(t, 80);
                    }
                }
            }
            for (Map<String, Object> f : of) {
                String t = str(f.get("quote_or_summary"));
                if (!t.isEmpty()) {
                    corpus.append(t).append(" ");
                    if (evidence.isEmpty()) evidence = "【跟进记录】" + truncate(t, 80);
                }
            }
            String text = corpus.toString();

            int score = 30;
            Set<String> signals = new LinkedHashSet<>();

            if (totalDur >= 120) { score += 20; signals.add("深度通话 " + totalDur + "秒"); }
            else if (validCallCount > 0) { score += 12; signals.add("有效通话 " + validCallCount + "次"); }

            if (wxCount >= 2) { score += 10; signals.add("微信活跃互动 " + wxCount + "条"); }
            if (containsAny(text, "周六", "周日", "明天", "看房", "样板间", "售楼处", "专车", "报备")) {
                score += 22; signals.add("明确约看/到访意向");
            }
            if (containsAny(text, "首付", "全款", "贷款", "预算", "总价", "分期", "资质", "购房资格")) {
                score += 18; signals.add("核对首付/资金明确");
            }
            if (containsAny(text, "楼层", "朝向", "采光", "学区", "车位", "物业", "折扣", "98折", "特价")) {
                score += 14; signals.add("聚焦具体房号与折扣");
            }
            if (intVal(o.get("visit_count"), 0) > 0) {
                score += 15; signals.add("已安排/完成带看");
            }
            score = Math.min(99, score);

            String grade, gradeLabel, recAction;
            if (score >= 80) {
                grade = "A+"; gradeLabel = "🔥 A+ 必成红标"; aPlus++;
                recAction = "立即办好楼盘15天报备锁客 + 邀约周末专车到访申请经理特批折扣";
            } else if (score >= 62) {
                grade = "A"; gradeLabel = "⭐ A 高潜重点"; aCnt++;
                recAction = "发送2套精选户型一房一价对比单，48小时内锁定首次看房时间";
            } else if (score >= 45) {
                grade = "B"; gradeLabel = "📌 B 持续培育"; bCnt++;
                recAction = "微信推送样板间实拍视频与首付测算方案，挖掘真实预算底线";
            } else {
                grade = "C"; gradeLabel = "⏳ C 低频观望"; cCnt++;
                recAction = "纳入 AI 自动化养客池，等待特价房或政策节点二次唤醒";
            }

            String custName = strOrDefault(o.get("title"), "客户 #" + oid);
            String closingScript = String.format(
                    "%s您好！结合咱们刚沟通的户型和首付节奏，我刚帮您向案场经理申请了一套中高层特批折扣名额（需提前报备锁号），这周六上午10点安排专车接您过去实地看下采光和算价表您看方便吗？",
                    shortCallName(custName)
            );

            graded.add(new GradedLeadItem(
                    oid, str(o.get("opportunity_code")), custName, strOrDefault(o.get("phone_masked"), "138****0000"),
                    str(o.get("stage")), strOrDefault(o.get("owner_user_name"), "未分配"),
                    "COMPANY".equalsIgnoreCase(str(o.get("origin_channel"))) ? "公司资源" : "自拓资源",
                    grade, gradeLabel, score, callCount, validCallCount, totalDur, wxCount, hasRisk,
                    new ArrayList<>(signals),
                    evidence.isEmpty() ? "暂未采集到通话转写或微信对话，请优先通过工作机/EC外呼破冰" : evidence,
                    recAction, closingScript
            ));
        }

        graded.sort(Comparator.comparingInt(GradedLeadItem::aiScore).reversed());
        String summary = String.format(
                "AI 已自动扫描 %d 组在跟客户的真实通话录音与微信原文：识别出 🔥 A+ 必成红标 %d 组、⭐ A 高潜 %d 组、B 培育 %d 组、C 观望 %d 组；建议店长每日早晚会死盯 A+/A 客户推进报备带看！",
                graded.size(), aPlus, aCnt, bCnt, cCnt
        );
        return new AiIntentGradingResponse(graded.size(), aPlus, aCnt, bCnt, cCnt, summary, graded);
    }

    // ==================== Engine 4: 沉睡老客 AI 二次淘金唤醒 ====================

    public DormantWakeupResponse getDormantWakeupCandidates(String triggerType, String projectName, String hookDetail) {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);
        String type = triggerType != null ? triggerType.trim().toUpperCase() : "DISCOUNT_SPECIAL";
        String triggerLabel = switch (type) {
            case "NEW_LAUNCH" -> "新开楼栋加推 / 稀缺好楼层首开";
            case "POLICY_RATE" -> "首付比例 / 房贷利率新政利好";
            default -> "合作楼盘内部特价 / 工抵房直降";
        };
        String proj = (projectName != null && !projectName.isBlank()) ? projectName.trim() : "主推合作项目";
        String detail = (hookDetail != null && !hookDetail.isBlank())
                ? hookDetail.trim()
                : switch (type) {
                    case "NEW_LAUNCH" -> "本周加推核心楼栋南北通透主力户型，开盘前排号享额外优惠";
                    case "POLICY_RATE" -> "最新商贷利率下调且首付门槛降低，同等月供可明显减压";
                    default -> "案场新释出内部特价房源与限时签约优惠，本周有效";
                };

        List<Map<String, Object>> opps = feedAiMapper.listOpportunitiesWithSignals(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        List<Map<String, Object>> calls = feedAiMapper.listRecentCallsForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        List<Map<String, Object>> wechats = feedAiMapper.listRecentWechatForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        Map<Long, List<Map<String, Object>>> callsByOpp = groupByOpp(calls);
        Map<Long, List<Map<String, Object>>> wxByOpp = groupByOpp(wechats);

        List<DormantWakeupItem> results = new ArrayList<>();
        for (Map<String, Object> o : opps) {
            String stage = str(o.get("stage")).toUpperCase();
            if ("DEAL".equals(stage) || "SIGNED".equals(stage)) continue;

            Long oid = longVal(o.get("id"));
            LocalDateTime upd = toDateTime(o.get("updated_at"));
            int dormantDays = upd != null ? (int) Math.max(0, Duration.between(upd, LocalDateTime.now()).toDays()) : 15;

            List<Map<String, Object>> oc = callsByOpp.getOrDefault(oid, List.of());
            List<Map<String, Object>> ow = wxByOpp.getOrDefault(oid, List.of());
            String lastMem = "";
            if (!ow.isEmpty()) {
                lastMem = "上次微信聊过：" + truncate(str(ow.getFirst().get("content_text")), 42);
            } else if (!oc.isEmpty()) {
                lastMem = "上次通话聊过：" + truncate(str(oc.getFirst().get("ai_summary")), 42);
            } else {
                lastMem = "历史建档需求：" + truncate(str(o.get("title")), 36);
            }

            int matchScore = 72;
            String hookReason = "与「" + proj + "」客群预算及区域高度重合，适合借「" + triggerLabel + "」重新破冰";
            if (lastMem.contains("预算") || lastMem.contains("首付") || lastMem.contains("折扣") || lastMem.contains("超")) {
                matchScore = 94;
                hookReason = "历史对话明确卡在价格/首付门槛，本次「" + triggerLabel + "」精准直击痛点！";
            } else if (lastMem.contains("楼层") || lastMem.contains("采光") || lastMem.contains("户型") || lastMem.contains("125")) {
                matchScore = 88;
                hookReason = "历史明确关注户型采光与楼层，本次「" + proj + "」新房源高度匹配！";
            }

            String custName = strOrDefault(o.get("title"), "客户");
            String script = String.format(
                    "%s您好！还记得之前咱们沟通过看房的事吗？（%s）刚收到「%s」最新消息：%s！我第一时间想到您，把这几套房源的一房一价表整理好了，发您看一眼，合适咱周末约个时间实地转转？",
                    shortCallName(custName), lastMem, proj, detail
            );

            results.add(new DormantWakeupItem(
                    oid, str(o.get("opportunity_code")), custName, strOrDefault(o.get("phone_masked"), "138****0000"),
                    strOrDefault(o.get("owner_user_name"), "公海/待认领"), stage, dormantDays,
                    matchScore, lastMem, hookReason, script
            ));
        }

        results.sort(Comparator.comparingInt(DormantWakeupItem::matchScore).reversed());
        String hint = String.format("0 额外信息流广告费！共从存量历史库精准捞出 %d 组高匹配老客，预计唤醒回复率 25%%~35%%，可额外转化 2~4 单！", results.size());

        return new DormantWakeupResponse(type, triggerLabel, proj, detail, results.size(), hint, results);
    }

    @Transactional
    public DormantWakeupDispatchReceipt dispatchWakeupTasks(DormantWakeupDispatchRequest req) {
        AuthPrincipal actor = requireActor();
        if (req.opportunityIds() == null || req.opportunityIds().isEmpty()) {
            throw new BizException("INVALID_PARAM", "请至少选择 1 位待唤醒老客");
        }
        int sent = 0;
        for (Long oid : req.opportunityIds()) {
            Map<String, Object> opp = feedAiMapper.findOpportunityBasic(actor.tenantId(), oid);
            if (opp == null) continue;
            Long ownerId = longVal(opp.get("owner_user_id"));
            if (ownerId == null || ownerId <= 0) ownerId = actor.userId();

            ReNotificationRouteEntity n = new ReNotificationRouteEntity();
            n.setTenantId(actor.tenantId());
            n.setEventType("DORMANT_WAKEUP");
            n.setTargetUserId(ownerId);
            n.setOpportunityId(oid);
            n.setBizVersion(1);
            n.setTitle("【AI沉睡老客唤醒任务】" + str(opp.get("title")));
            n.setSanitizedBody("触发利好：" + strOrDefault(req.projectName(), "合作热盘") + " · " + strOrDefault(req.hookDetail(), "最新特价政策") + "，请立即微信发送定制唤醒话术！");
            n.setCriticalFlag(0);
            n.setReadFlag(0);
            n.setEscalated(0);
            n.setCreatedAt(LocalDateTime.now());
            notificationRouteMapper.insert(n);
            sent++;
        }
        return new DormantWakeupDispatchReceipt(sent, "已成功向对应顾问下发 " + sent + " 条 AI 沉睡老客唤醒提醒任务！");
    }

    // ==================== Engine 5: AI 双向录音深度解剖（顾问侧 + 客户侧 + 纵向演变）与团队销冠基因库 ====================

    private final java.util.concurrent.ExecutorService aiPrecomputeExecutor =
            java.util.concurrent.Executors.newFixedThreadPool(3);

    public CallDeepAnalysisResponse analyzeCallDeep(Long callId) {
        return analyzeCallDeep(callId, false);
    }

    public CallDeepAnalysisResponse analyzeCallDeep(Long callId, boolean forceRefresh) {
        AuthPrincipal actor = requireActor();
        return analyzeCallDeepScoped(actor.tenantId(), callId, forceRefresh);
    }

    /**
     * 录音上传 / EC 双推入库 / 重新转写后自动异步预分析并持久化至 MySQL，确保顾问与店长首次点开也能 < 50ms 秒开。
     */
    public void triggerAsyncCallDeepAnalysis(Long tenantId, Long callId) {
        if (tenantId == null || callId == null) return;
        aiPrecomputeExecutor.submit(() -> {
            try (var ignored = TenantAccessContextHolder.openTenant(tenantId, "ai-precompute", 1L)) {
                CallDeepAnalysisResponse res = analyzeCallDeepScoped(tenantId, callId, true);
                if (res != null && res.opportunityId() != null && res.opportunityId() > 0) {
                    analyzeCustomerAudioSynthesisScoped(tenantId, res.opportunityId(), true);
                }
            } catch (Exception ignored) {
            }
        });
    }

    private CallDeepAnalysisResponse analyzeCallDeepScoped(Long tenantId, Long callId, boolean forceRefresh) {
        Map<String, Object> call = feedAiMapper.findCallRecordById(tenantId, callId);
        if (call == null) {
            throw new BizException("NOT_FOUND", "未找到该通话录音记录");
        }
        Long oppId = longVal(call.get("opportunity_id"));
        List<Map<String, Object>> history = (oppId != null && oppId > 0)
                ? feedAiMapper.listCallsByOpportunityAsc(tenantId, oppId)
                : List.of(call);

        String tx = str(call.get("transcript_text")).trim();
        AiAnalysisProfileDto profile = aiStandardService.loadProfileForTenant(tenantId);
        String contentHash = Integer.toHexString((tx + "|" + profile.compiledSystemPromptPreview().hashCode()).hashCode());

        // 优先从 MySQL 持久化列直接秒开（重启不丢，指纹一致且为真实 LLM 结果时直接返回）
        if (!forceRefresh) {
            String storedHash = str(call.get("deep_analysis_hash"));
            String storedSource = str(call.get("deep_analysis_source"));
            String storedJson = str(call.get("deep_analysis_json"));
            if (contentHash.equals(storedHash) && storedSource.startsWith("LLM:") && !storedJson.isBlank()) {
                try {
                    return objectMapper.readValue(storedJson, CallDeepAnalysisResponse.class);
                } catch (Exception ignored) {
                }
            }
        }

        CallDeepAnalysisResponse baseline = buildSingleCallDeepAnalysis(call, history);
        CallDeepAnalysisResponse result = enrichCallDeepAnalysisWithLlm(tenantId, call, baseline);
        if (result.aiSource() != null && result.aiSource().startsWith("LLM:")) {
            try {
                feedAiMapper.updateCallDeepAnalysis(
                        tenantId, callId, "DONE", result.aiSource(), contentHash,
                        objectMapper.writeValueAsString(result)
                );
            } catch (Exception ignored) {
            }
        }
        return result;
    }

    @SuppressWarnings("unchecked")
    private CallDeepAnalysisResponse enrichCallDeepAnalysisWithLlm(
            Long tenantId, Map<String, Object> call, CallDeepAnalysisResponse base) {
        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        String tx = str(call.get("transcript_text")).trim();
        if (gateway == null || tx.length() < 12) {
            return base;
        }
        try {
            AiAnalysisProfileDto profile = aiStandardService.loadProfileForTenant(tenantId);
            String basePrompt = profile.compiledSystemPromptPreview();
            int contractIdx = basePrompt.indexOf("【强制统一 JSON 输出契约");
            if (contractIdx > 0) {
                basePrompt = basePrompt.substring(0, contractIdx).trim();
            }
            String sysPrompt = basePrompt
                    + "\n\n【本次任务：房产全触点录音双向深度解剖（必须严格只输出下方 JSON，禁止输出 Markdown 代码块或任何多余说明）】\n"
                    + "请逐句阅读对话原文，严禁编造原文中不存在的楼盘名、楼栋号或价格。请保持精炼以加快速度（每条点评≤30字，每条改写≤70字），advisorSopChecks 给 5 项，championRewrites 给 2 条，并根据语义准确估算 advisorTalkPct 与 customerTalkPct（两者之和为100）。输出纯 JSON：\n"
                    + "{\"overallAdvisorScore\":72,\"advisorTalkPct\":55,\"customerTalkPct\":45,\"talkBalanceLabel\":\"双向节奏评价\",\"advisorSopChecks\":[{\"key\":\"S1\",\"title\":\"维度名\",\"passed\":true,\"score\":16,\"maxScore\":20,\"comment\":\"结合原话的具体点评\"}],"
                    + "\"championRewrites\":[{\"issueTag\":\"具体失误点\",\"weakQuote\":\"顾问原话\",\"championRewrite\":\"融合本公司话术库的销冠逐句改写\"}],"
                    + "\"customerSentimentTrajectory\":\"客户情绪变化轨迹\",\"customerIntentScore\":82,"
                    + "\"customerHiddenObjections\":[\"客户真实隐性抗性\"],\"extractedProfileTags\":[\"客户画像标签\"],"
                    + "\"decisionMakerStances\":[{\"roleName\":\"角色名(如太太/先生/客户)\",\"stance\":\"支持派/卡点人/观望派\",\"keyFocus\":\"核心关注点\",\"concern\":\"真实表态或顾虑\"}],"
                    + "\"onsiteUnitFeedback\":[\"现场房源好恶或价格博弈要点\"],\"nextWinningMove\":\"接下来24-48小时最致命的破局动作\"}";

            Map<String, Object> userPayload = new LinkedHashMap<>();
            userPayload.put("sceneType", base.sceneType());
            userPayload.put("sceneLabel", base.sceneLabel());
            userPayload.put("projectName", base.projectName());
            userPayload.put("advisorName", base.advisorName());
            userPayload.put("customerName", base.customerName());
            userPayload.put("durationSec", base.durationSec());
            userPayload.put("transcript", tx);

            String modelHint = profile.activeModelHint();
            String reqModel = (modelHint == null || modelHint.isBlank() || "AUTO_PLATFORM_LLM".equalsIgnoreCase(modelHint))
                    ? null : modelHint;
            AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                    reqModel,
                    "re-call-deep-v2",
                    List.of(
                            new AiGatewayFacade.ChatMessage("system", sysPrompt),
                            new AiGatewayFacade.ChatMessage("user", objectMapper.writeValueAsString(userPayload))
                    ),
                    0.2
            ));
            Map<String, Object> parsed = parseJsonObjectSafe(out != null ? out.reply() : null);
            if (parsed == null || (!parsed.containsKey("advisorSopChecks") && !parsed.containsKey("championRewrites"))) {
                return base;
            }

            int advScore = parsed.get("overallAdvisorScore") instanceof Number n
                    ? Math.max(10, Math.min(100, n.intValue())) : base.overallAdvisorScore();
            int custScore = parsed.get("customerIntentScore") instanceof Number n
                    ? Math.max(10, Math.min(99, n.intValue())) : base.customerIntentScore();
            int advTalk = parsed.get("advisorTalkPct") instanceof Number n
                    ? Math.max(5, Math.min(95, n.intValue())) : base.advisorTalkPct();
            int custTalk = parsed.get("customerTalkPct") instanceof Number n
                    ? Math.max(5, Math.min(95, n.intValue())) : (100 - advTalk);
            if (advTalk + custTalk != 100) {
                custTalk = Math.max(0, 100 - advTalk);
            }
            String talkBal = strOrDefault(parsed.get("talkBalanceLabel"), base.talkBalanceLabel());
            String sentTraj = strOrDefault(parsed.get("customerSentimentTrajectory"), base.customerSentimentTrajectory());
            String nextMove = strOrDefault(parsed.get("nextWinningMove"), base.nextWinningMove());

            List<SopCheckItem> sopChecks = base.advisorSopChecks();
            if (parsed.get("advisorSopChecks") instanceof List<?> list && !list.isEmpty()) {
                List<SopCheckItem> tmp = new ArrayList<>();
                int idx = 1;
                for (Object item : list) {
                    if (item instanceof Map<?, ?> m) {
                        tmp.add(new SopCheckItem(
                                strOrDefault(m.get("key"), "S" + idx++),
                                strOrDefault(m.get("title"), "SOP 维度"),
                                Boolean.TRUE.equals(m.get("passed")),
                                intVal(m.get("score"), 12),
                                intVal(m.get("maxScore"), 20),
                                strOrDefault(m.get("comment"), "")
                        ));
                    }
                }
                if (!tmp.isEmpty()) sopChecks = tmp;
            }

            List<RewriteComparison> rewrites = base.championRewrites();
            if (parsed.get("championRewrites") instanceof List<?> list && !list.isEmpty()) {
                List<RewriteComparison> tmp = new ArrayList<>();
                for (Object item : list) {
                    if (item instanceof Map<?, ?> m) {
                        tmp.add(new RewriteComparison(
                                strOrDefault(m.get("issueTag"), "话术优化点"),
                                strOrDefault(m.get("weakQuote"), ""),
                                strOrDefault(m.get("championRewrite"), "")
                        ));
                    }
                }
                if (!tmp.isEmpty()) rewrites = tmp;
            }

            List<DecisionMakerStance> stances = base.decisionMakerStances();
            if (parsed.get("decisionMakerStances") instanceof List<?> list && !list.isEmpty()) {
                List<DecisionMakerStance> tmp = new ArrayList<>();
                for (Object item : list) {
                    if (item instanceof Map<?, ?> m) {
                        tmp.add(new DecisionMakerStance(
                                strOrDefault(m.get("roleName"), "客户"),
                                strOrDefault(m.get("stance"), "观望派"),
                                strOrDefault(m.get("keyFocus"), ""),
                                strOrDefault(m.get("concern"), "")
                        ));
                    }
                }
                if (!tmp.isEmpty()) stances = tmp;
            }

            List<String> objs = parseStrList(parsed.get("customerHiddenObjections"), base.customerHiddenObjections());
            List<String> tags = parseStrList(parsed.get("extractedProfileTags"), base.extractedProfileTags());
            List<String> fb = parseStrList(parsed.get("onsiteUnitFeedback"), base.onsiteUnitFeedback());
            String source = "LLM:" + (out.modelId() != null && !out.modelId().isBlank() ? out.modelId() : "platform-llm");

            return new CallDeepAnalysisResponse(
                    base.callId(), base.opportunityId(), base.sceneType(), base.sceneLabel(), base.projectName(),
                    base.customerName(), base.customerPhoneMasked(), base.advisorName(), base.durationSec(),
                    base.recordingUrl(), base.startedAt(),
                    advScore, advTalk, custTalk, talkBal,
                    sopChecks, rewrites, sentTraj, custScore, objs, tags, stances, fb,
                    nextMove, base.longitudinalTrendLabel(), base.longitudinalPoints(), source
            );
        } catch (Exception ignored) {
            return base;
        }
    }

    private Map<String, Object> parseJsonObjectSafe(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            String clean = raw.trim();
            int s = clean.indexOf('{');
            int e = clean.lastIndexOf('}');
            if (s >= 0 && e > s) clean = clean.substring(s, e + 1);
            return objectMapper.readValue(clean, new TypeReference<Map<String, Object>>() {});
        } catch (Exception ex) {
            return null;
        }
    }

    private List<String> parseStrList(Object raw, List<String> fallback) {
        if (raw instanceof List<?> list && !list.isEmpty()) {
            List<String> out = list.stream().map(String::valueOf).map(String::trim).filter(s -> !s.isEmpty()).limit(8).toList();
            if (!out.isEmpty()) return out;
        }
        return fallback;
    }

    public TeamCallPlaybookResponse getTeamCallPlaybook() {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);
        List<Map<String, Object>> calls = feedAiMapper.listRecentCallsForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());

        int total = calls.size();
        int scoreSum = 0;
        int talkPctSum = 0;

        Map<String, Integer> objectionCounts = new HashMap<>();
        List<ChampionQuoteItem> quotes = new ArrayList<>();
        Map<Long, List<CallDeepAnalysisResponse>> byAdvisor = new HashMap<>();
        Map<Long, String> advisorNames = new HashMap<>();

        for (Map<String, Object> c : calls) {
            CallDeepAnalysisResponse a = buildSingleCallDeepAnalysis(c, List.of(c));
            scoreSum += a.overallAdvisorScore();
            talkPctSum += a.advisorTalkPct();

            for (String obj : a.customerHiddenObjections()) {
                objectionCounts.merge(obj, 1, Integer::sum);
            }
            Long advId = longVal(c.get("advisor_user_id"));
            if (advId != null && advId > 0) {
                byAdvisor.computeIfAbsent(advId, k -> new ArrayList<>()).add(a);
                advisorNames.put(advId, strOrDefault(c.get("advisor_name"), "置业顾问"));
            }
            // 从高分录音里自动沉淀销冠实战金句
            if (a.overallAdvisorScore() >= 72) {
                String tx = str(c.get("transcript_text"));
                for (String line : tx.split("\\r?\\n")) {
                    String t = line.trim();
                    if ((t.startsWith("【顾问】") || t.startsWith("顾问")) && t.length() >= 22) {
                        String clean = t.replaceFirst("^(【顾问】|顾问)[:：\\s]*", "").trim();
                        String tag = containsAny(clean, "98折", "特批", "折扣", "特价") ? "化解价格抗性 · 抛出稀缺折扣"
                                : containsAny(clean, "报备", "保护期", "专车", "周六", "周日") ? "二选一邀约 · 报备锁客"
                                : "开场价值钩子 · 引导加微";
                        quotes.add(new ChampionQuoteItem(a.callId(), a.advisorName(), tag, clean, a.overallAdvisorScore()));
                    }
                }
            }
        }

        // 若当前租户录音条数较少，补充标杆实战抗性应对参考，保证基因库开箱可用
        if (objectionCounts.isEmpty()) {
            objectionCounts.put("总价略超预算 / 纠结首付压力", 1);
            objectionCounts.put("开会/忙碌想挂断（首呼防备）", 1);
        }
        int base = Math.max(1, total);
        List<ObjectionFreqItem> topObjections = objectionCounts.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                .limit(6)
                .map(e -> new ObjectionFreqItem(
                        e.getKey(),
                        e.getValue(),
                        round1(Math.min(100.0, e.getValue() * 100.0 / base)),
                        counterStrategyForObjection(e.getKey())
                ))
                .toList();

        List<ChampionQuoteItem> topQuotes = quotes.stream()
                .sorted(Comparator.comparingInt(ChampionQuoteItem::callScore).reversed())
                .limit(8)
                .toList();

        List<AdvisorCoachingRow> coaching = new ArrayList<>();
        for (Map.Entry<Long, List<CallDeepAnalysisResponse>> entry : byAdvisor.entrySet()) {
            List<CallDeepAnalysisResponse> list = entry.getValue();
            int avgS = (int) Math.round(list.stream().mapToInt(CallDeepAnalysisResponse::overallAdvisorScore).average().orElse(0));
            int avgT = (int) Math.round(list.stream().mapToInt(CallDeepAnalysisResponse::advisorTalkPct).average().orElse(50));

            Map<String, Integer> sopPass = new HashMap<>();
            Map<String, Integer> sopFail = new HashMap<>();
            for (CallDeepAnalysisResponse r : list) {
                for (SopCheckItem item : r.advisorSopChecks()) {
                    if (item.passed()) sopPass.merge(item.title(), 1, Integer::sum);
                    else sopFail.merge(item.title(), 1, Integer::sum);
                }
            }
            String strength = sopPass.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse("开场价值破冰");
            String weakness = sopFail.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse("决策链深挖");
            String advice = avgS >= 80
                    ? ("表现优异（均分 " + avgS + "），建议将其高分录音纳入新人培训金句库，并优先分配高端改善客资。")
                    : ("最大短板集中在「" + weakness + "」，建议晨会针对性演练 3 遍销冠改写话术，重点控制双向开口节奏。");

            coaching.add(new AdvisorCoachingRow(
                    entry.getKey(), advisorNames.getOrDefault(entry.getKey(), "置业顾问"),
                    list.size(), avgS, avgT, strength, weakness, advice
            ));
        }
        coaching.sort(Comparator.comparingInt(AdvisorCoachingRow::avgSopScore).reversed());

        int avgAllScore = total > 0 ? Math.round((float) scoreSum / total) : 0;
        int avgAllTalk = total > 0 ? Math.round((float) talkPctSum / total) : 50;
        String summary = String.format(
                "已纵向深度剖析全团队 %d 通通话录音：顾问平均 SOP 得分 %d 分，平均顾问开口占比 %d%%。"
                        + "当前最高频客户抗性为「%s」，已沉淀 %d 条销冠实战金句供全员一键复用！",
                total, avgAllScore, avgAllTalk,
                topObjections.isEmpty() ? "价格预算顾虑" : topObjections.getFirst().objectionName(),
                topQuotes.size()
        );

        return new TeamCallPlaybookResponse(total, avgAllScore, avgAllTalk, summary, topObjections, topQuotes, coaching);
    }

    private CallDeepAnalysisResponse buildSingleCallDeepAnalysis(Map<String, Object> call, List<Map<String, Object>> history) {
        Long callId = longVal(call.get("id"));
        Long oppId = longVal(call.get("opportunity_id"));
        String sceneType = strOrDefault(call.get("scene_type"), "CALL").toUpperCase();
        String sceneLabel = switch (sceneType) {
            case "VISIT_ONSITE" -> "现场带看录音";
            case "NEGOTIATION" -> "案场谈单录音";
            default -> "电话外呼录音";
        };
        String projectName = str(call.get("project_name"));
        String custName = strOrDefault(call.get("customer_name"), "客户");
        String phoneMasked = strOrDefault(call.get("customer_phone_masked"), "138****0000");
        String advName = strOrDefault(call.get("advisor_name"), "置业顾问");
        int duration = intVal(call.get("duration_sec"), 0);
        String recUrl = strOrDefault(call.get("recording_url"), "/api/public/real-estate/workphone/audio/" + callId + ".wav");
        String transcript = str(call.get("transcript_text"));

        // 1. 拆分双向及多决策人发言（任何非顾问/经理的【角色】标签自动归入客户侧与多决策人站队）
        List<String> advLines = new ArrayList<>();
        List<String> custLines = new ArrayList<>();
        Map<String, List<String>> roleLines = new LinkedHashMap<>();
        for (String raw : transcript.split("\\r?\\n")) {
            String line = raw.trim();
            if (line.isEmpty()) continue;
            if (line.matches("^【?[^】:\\s：]{1,10}】?[:：].*")) {
                String role = line.replaceFirst("^【?([^】:\\s：]{1,10})】?[:：].*$", "$1").trim();
                String content = line.replaceFirst("^【?[^】:\\s：]{1,10}】?[:：]\\s*", "").trim();
                if (containsAny(role, "顾问", "销售", "经理", "店长", "经纪人", "客服", "置业")) {
                    advLines.add(content);
                } else {
                    custLines.add(content);
                    roleLines.computeIfAbsent(role, k -> new ArrayList<>()).add(content);
                }
            } else {
                advLines.add(line);
            }
        }
        int advChars = advLines.stream().mapToInt(String::length).sum();
        int custChars = custLines.stream().mapToInt(String::length).sum();
        int advTalkPct = (advChars + custChars) > 0
                ? (int) Math.round(advChars * 100.0 / (advChars + custChars))
                : (duration < 20 ? 78 : 56);
        int custTalkPct = Math.max(0, 100 - advTalkPct);
        String talkBalance = (advTalkPct >= 38 && advTalkPct <= 62) ? "黄金双向节奏（引导充分）"
                : advTalkPct > 68 ? "顾问自说自话偏重（易产生推销压迫感）"
                : "客户/家人主导表达（真实想法暴露充分，适合精准破局）";

        String advAll = String.join(" ", advLines);
        String custAll = String.join(" ", custLines);

        // 2. 分场景 5 维 SOP 体检（电话外呼 vs 现场带看 vs 案场谈单）
        List<SopCheckItem> sopChecks = new ArrayList<>();
        List<RewriteComparison> rewrites = new ArrayList<>();

        if ("VISIT_ONSITE".equals(sceneType)) {
            boolean s1 = containsAny(advAll, "采光", "厨房", "楼间距", "样板间", "实景", "动线", "得房率");
            sopChecks.add(new SopCheckItem("ONSITE_TOUR", "样板间卖点精准对应痛点", s1, s1 ? 20 : 8, 20,
                    s1 ? "带看讲解紧扣客户家庭痛点（采光/厨房/空间尺度），而非背诵沙盘参数" : "样板间讲解偏流水账，未聚焦客户最在乎的1-2个核心爽点"));

            boolean s2 = roleLines.size() >= 2 || containsAny(transcript, "太太", "先生", "爱人", "父母", "孩子");
            sopChecks.add(new SopCheckItem("MULTI_ROLE", "多决策人真实站队识别", s2, s2 ? 20 : 7, 20,
                    s2 ? "现场捕捉到家庭不同决策成员（如太太与先生）的分歧点，为后续精准破冰打下基础" : "带看过程中忽略了同行家人的真实反应，未识别谁是支持派、谁是卡点人"));

            boolean s3 = containsAny(advAll, "楼栋", "楼层", "中层", "不临街", "噪音", "替代", "南向", "安静");
            sopChecks.add(new SopCheckItem("UNIT_PIVOT", "现场嫌弃点即时换房兜底", s3, s3 ? 20 : 6, 20,
                    s3 ? "针对客户现场挑出的临路噪音/楼层/总价瑕疵，及时切换替代楼栋或中间楼层兜底" : "客户吐槽某套房瑕疵时只会干解释，没有顺势给出更匹配的无硬伤替代房源"));

            boolean s4 = containsAny(advAll, "算价", "一房一价", "首付", "月供", "优惠", "折扣");
            sopChecks.add(new SopCheckItem("BUDGET_CHECK", "看房中顺势拉齐预算底线", s4, s4 ? 20 : 7, 20,
                    s4 ? "结合具体楼栋房号即时测算首付月供，探明客户真实心理价位" : "全程只看房子没落到具体算价，导致客户看完带走一堆模糊印象"));

            boolean s5 = containsAny(advAll, "洽谈区", "坐一下", "算价表", "锁房", "特批", "二看", "对比表");
            sopChecks.add(new SopCheckItem("NEXT_STEP", "带看收口引导进洽谈区/约二看", s5, s5 ? 20 : 5, 20,
                    s5 ? "带看结束有效引导落座算价或锁定下次二看时间" : "样板间看完直接放客户离开，未留住进洽谈区算价，错失最佳热度窗口"));

            if (!s3) {
                rewrites.add(new RewriteComparison(
                        "客户吐槽噪音/楼层时未做替代房源兜底",
                        advLines.isEmpty() ? "这个隔音其实很好的，关上窗听不见。" : advLines.getFirst(),
                        "“您观察太细了！临路楼栋确实对睡眠浅的不友好，咱们小区中间排不临街的楼栋安静得多、楼间距也更宽，而且同户型总价还有更高性价比选择，咱顺脚过去看一眼位置？”"
                ));
            }
            if (!s5) {
                rewrites.add(new RewriteComparison(
                        "带看结束直接放行，未收口算价",
                        advLines.isEmpty() ? "行那您回去商量商量，有需要微信叫我。" : advLines.getLast(),
                        "“既然家人对这个户型和采光都很认可，咱先别急着走，去洽谈区花5分钟我把两套备选房源的真实折后首付月供表打出来，您拿着表回家跟家里人商量更一目了然！”"
                ));
            }
        } else if ("NEGOTIATION".equals(sceneType)) {
            boolean s1 = containsAny(advAll, "算价", "一房一价", "首付", "月供", "单价", "折后");
            sopChecks.add(new SopCheckItem("PRICE_ANCHOR", "精准算价与价格锚定", s1, s1 ? 20 : 8, 20,
                    s1 ? "用清晰的一房一价与月供拆解锚定客户心理价位" : "谈单桌上未把总价拆解为月供差额，客户对总价数字压迫感过强"));

            boolean s2 = containsAny(advAll, "经理", "特批", "申请", "权责", "底价", "额外");
            sopChecks.add(new SopCheckItem("MANAGER_CALL", "关键僵局拉经理/销控逼定", s2, s2 ? 20 : 6, 20,
                    s2 ? "价格僵持时主动引入经理特批权限制造稀缺台阶" : "面对客户砍价直接自己一口回绝或干耗，未用「请示经理特批」给客户赢的感觉"));

            boolean s3 = containsAny(advAll, "为什么", "卡在哪", "担心", "顾虑", "真话", "对比");
            sopChecks.add(new SopCheckItem("TRUE_BLOCKER", "拆穿「回去商量」挖出真卡点", s3, s3 ? 20 : 6, 20,
                    s3 ? "有效追问出「回去商量」背后的真实顾虑（首付缺口/竞品对比/家人意见）" : "客户说「回去再商量」就直接放行，完全没问出真正卡在价格还是竞品"));

            boolean s4 = containsAny(advAll, "可退", "小定", "锁房", "24小时", "保留", "名额");
            sopChecks.add(new SopCheckItem("HOLD_LOCK", "小定锁房 / 48小时二看留钩子", s4, s4 ? 20 : 5, 20,
                    s4 ? "通过低门槛可退小定或限时锁房方案锁定稀缺房号，防止客户出门被截胡" : "谈单无任何锁房/留钩子动作，客户离开案场后成交率断崖下跌"));

            boolean s5 = containsAny(advAll, "产权", "物业", "车位", "返点", "合同", "政策");
            sopChecks.add(new SopCheckItem("VALUE_SWAP", "用非价格筹码（车位/物业费）替代硬降价", s5, s5 ? 20 : 8, 20,
                    s5 ? "善用物业费减免/车位券/首付分期置换客户砍价诉求" : "陷入纯价格拉锯，未用附加权益帮客户找齐心理平衡"));

            if (!s2) {
                rewrites.add(new RewriteComparison(
                        "客户砍价时直接说没权限，未拉经理给台阶",
                        advLines.isEmpty() ? "这个折扣已经是底价了，真的降不了了。" : advLines.getFirst(),
                        "“您是诚心考虑这套房源，我个人权限确实已到上限；如果您今天意向能定下来，我立刻请案场经理过来，帮您申请额外渠道特批政策或物业/车位权益，咱一起试试？”"
                ));
            }
            if (!s3 || !s4) {
                rewrites.add(new RewriteComparison(
                        "客户说「回去商量」直接放走，未挖真卡点/锁房",
                        advLines.isEmpty() ? "好的，那您回去跟家人再商量一下，定好了告诉我。" : advLines.getLast(),
                        "“买房是大事肯定要商量，您方便说句实话，咱们现在主要是卡在总价预算/首付压力，还是想跟周边竞品再做个对比？要是只差方案，我先帮您核一套更贴合预算的替代房源与限时锁房方案，免得优质楼层被选走！”"
                ));
            }
        } else {
            boolean s1 = containsAny(advAll, "一房一价", "户型", "特价", "优惠", "新盘", "采光", "摇号") && !advAll.equals("喂您好请问现在方便听电话吗？");
            sopChecks.add(new SopCheckItem("HOOK", "开场15秒价值钩子", s1, s1 ? 20 : 6, 20,
                    s1 ? "开场直给具体户型/一房一价等硬资料，成功留住客户继续对话" : "开场直接问「方不方便听电话」，极易触发陌生推销挂断反射"));

            boolean s2 = containsAny(transcript, "预算", "首付", "总价", "分期", "贷款", "万");
            sopChecks.add(new SopCheckItem("BUDGET", "预算与首付底线挖掘", s2, s2 ? 20 : 5, 20,
                    s2 ? "已触及总价与首付支付节奏，掌握客户资金轮廓" : "未摸清客户真实预算上限与首付来源，后续推盘易跑偏"));

            boolean s3 = containsAny(transcript, "家人", "爱人", "父母", "孩子", "学区", "商量", "谁住");
            sopChecks.add(new SopCheckItem("DECISION", "决策链与同住场景摸底", s3, s3 ? 20 : 8, 20,
                    s3 ? "识别到家庭同住/决策成员线索，有助于邀约全家到访" : "未确认最终拍板人（配偶/父母），易出现单人看房后「回家商量」失联"));

            boolean s4 = containsAny(advAll, "98折", "特批", "团购", "工抵", "政策", "分期", "采光", "对比");
            sopChecks.add(new SopCheckItem("OBJECTION", "异议抗性化解与价值锚定", s4, s4 ? 20 : 6, 20,
                    s4 ? "面对价格/犹豫抗性及时抛出案场特批折扣或核心卖点化解" : "面对客户推脱未给出低门槛替代方案（如先发资料不打扰）"));

            boolean s5 = containsAny(advAll, "周六", "周日", "专车", "报备", "保护期", "10点", "两点", "实地看");
            sopChecks.add(new SopCheckItem("CLOSING", "二选一邀约与报备锁客", s5, s5 ? 20 : 4, 20,
                    s5 ? "明确抛出具体看房时间、专车接送并推进渠道报备保护期" : "挂断前未锁定明确下一步动作（加微发具体表 / 约具体看房时段）"));

            if (!s1) {
                String weak = advLines.isEmpty() ? "喂您好请问现在方便听电话吗？" : advLines.getFirst();
                rewrites.add(new RewriteComparison(
                        "开场无钩子触发挂断",
                        weak,
                        "“您好不耽误您忙，就说10秒！您关注的意向户型这周刚整理出最新特价一房一价表与真实采光实拍，我直接发您微信，您忙完随时看图对比就行！”"
                ));
            }
            if (!s3) {
                rewrites.add(new RewriteComparison(
                        "漏挖家庭决策人（防「回去商量」失联）",
                        "（本通未询问家人意见与最终拍板人）",
                        "“这套户型主要是您和爱人一起住，还是也兼顾老人或孩子上学？我顺便把周边配套和实景图打包发您，方便您转给家里人一块参谋！”"
                ));
            }
            if (!s5) {
                rewrites.add(new RewriteComparison(
                        "结尾未做二选一收口邀约",
                        advLines.isEmpty() ? "好的那晚点再联系您。" : advLines.getLast(),
                        "“那我先帮您把案场渠道报备登记上，保住98折和15天保护期；这周六上午10点还是周日下午2点方便，我让专车去接您实地看下采光？”"
                ));
            }
        }

        int overallAdvisorScore = sopChecks.stream().mapToInt(SopCheckItem::score).sum();
        if (rewrites.isEmpty()) {
            rewrites.add(new RewriteComparison(
                    "进阶提效：强化紧迫感与锁定全员到访",
                    advLines.isEmpty() ? "好的没问题。" : advLines.getLast(),
                    "“报备单已发您微信啦！经理特批的98折名额这周只剩2套，周六上午10点您带爱人一块过去，现场我直接帮您申请额外车位或物业费减免！”"
            ));
        }

        // 3. 多决策人真实站队拆解 & 现场房号真实好恶提取（重点赋能带看与谈单录音）
        List<DecisionMakerStance> stances = new ArrayList<>();
        for (Map.Entry<String, List<String>> e : roleLines.entrySet()) {
            String role = e.getKey();
            String joined = String.join(" ", e.getValue());
            boolean positive = containsAny(joined, "喜欢", "不错", "满意", "宽敞", "亮堂", "挺好", "可以", "采光好", "方便");
            boolean negative = containsAny(joined, "贵", "超预算", "吵", "噪音", "太紧", "考虑", "商量", "对比", "再看看", "纠结", "暗");
            String stance = (positive && !negative) ? "支持派（核心突破口）"
                    : (negative && !positive) ? "卡点人（关键异议源）"
                    : "观望摇摆派（需算价/方案推一把）";
            String focus = containsAny(joined, "厨房", "采光", "阳台", "户型", "卧室") ? "居住体验 / 采光与户型动线"
                    : containsAny(joined, "学区", "学校", "孩子") ? "子女教育与学区确定性"
                    : containsAny(joined, "总价", "首付", "月供", "优惠", "折扣", "预算") ? "总价红线 / 首付月供压力"
                    : "综合性价比与居住舒适度";
            String concern = negative ? truncate(joined, 42) : "整体认可度高，可借其推动家庭决策达成一致";
            stances.add(new DecisionMakerStance(role, stance, focus, concern));
        }
        if (stances.isEmpty() && !"CALL".equals(sceneType)) {
            stances.add(new DecisionMakerStance("主购房人", "观望摇摆派", "总价与户型匹配度", "需进一步核对同行家人意见"));
        }

        List<String> unitFeedback = new ArrayList<>();
        if (containsAny(transcript, "厨房", "采光", "亮堂", "阳台")) unitFeedback.add("👍 现场好评：客户对样板间采光与厨房/客餐厅尺度明确认可");
        if (containsAny(transcript, "噪音", "临街", "临路", "吵")) unitFeedback.add("👎 现场硬伤担忧：介意临路楼栋噪音，需主推中间排安静楼栋");
        if (containsAny(transcript, "号楼", "中间楼层", "高楼层", "低楼层", "楼层")) unitFeedback.add("🏠 锁盘线索：已聚焦至具体楼栋/楼层房源，可立即出一房一价对比");
        if (containsAny(transcript, "总价", "首付", "折扣", "物业费", "优惠")) unitFeedback.add("💰 价格博弈点：存在心理总价/首付落差，适合用「替代楼层 + 经理特批权益」破局");
        if (containsAny(transcript, "竞品", "别家", "对比", "隔壁")) unitFeedback.add("⚔️ 竞品威胁：客户正在横向对比周边竞品盘，需尽快给出一房一价优劣势对比表");

        // 4. 客户侧隐性抗性、画像标签与情绪走势
        Set<String> objections = new LinkedHashSet<>();
        if (containsAny(custAll, "超了一点", "预算", "贵", "首付", "分期", "折扣", "760", "降")) {
            objections.add("总价略超预算 / 纠结首付压力");
        }
        if (containsAny(custAll, "噪音", "临路", "临街", "吵")) {
            objections.add("介意临路噪音 / 挑剔楼栋位置");
        }
        if (containsAny(custAll, "开会", "忙", "晚点", "没空")) {
            objections.add("开会/忙碌想挂断（首呼防备）");
        }
        if (containsAny(custAll, "对比", "再看看", "考虑", "别家", "竞品")) {
            objections.add("多盘对比观望 / 害怕买贵");
        }
        if (containsAny(custAll, "家人", "爱人", "商量", "回去")) {
            objections.add("需家人共同决策 / 存在内部意见分歧");
        }
        if (objections.isEmpty()) {
            objections.add("初步了解阶段（需持续种草信任）");
        }

        Set<String> profileTags = new LinkedHashSet<>();
        if (containsAny(transcript, "三居", "四居", "两居")) profileTags.add("明确居室户型偏好");
        if (containsAny(transcript, "预算", "总价", "万")) profileTags.add("已披露心理预算区间");
        if (containsAny(transcript, "首付", "分期", "贷款")) profileTags.add("关注：首付分期/贷款政策");
        if (containsAny(transcript, "学区", "学校", "孩子")) profileTags.add("核心动机：子女教育/改善");
        if (containsAny(transcript, "采光", "楼层", "样板间", "厨房")) profileTags.add("决策偏好：重视采光与实地体验");
        if (!projectName.isEmpty()) profileTags.add("实看楼盘：" + projectName);
        if (profileTags.isEmpty()) profileTags.add("待补充：通过微信发送户型图进一步探明需求");

        int custIntentScore = computeCustomerIntentFromText(transcript, duration);
        if ("VISIT_ONSITE".equals(sceneType)) custIntentScore = Math.max(custIntentScore, 78);
        if ("NEGOTIATION".equals(sceneType)) custIntentScore = Math.max(custIntentScore, 84);

        String sentimentTraj = "NEGOTIATION".equals(sceneType)
                ? "认可产品 → 价格桌博弈试探底价 → 释放「回去商量」信号（黄金48h逼定窗口）"
                : "VISIT_ONSITE".equals(sceneType)
                ? "实地看样板间 → 同行家人暴露真实偏好与顾虑 → 需替代房源+精准算价破冰"
                : custIntentScore >= 82 ? "初步防备 → 探讨首付折扣 → 明确认可约看（高热升温）"
                : custIntentScore >= 60 ? "理性试探 → 关注户型与价格 → 待微信进一步种草"
                : "忙碌/防备较强 → 简短应付（需切换低打扰微信钩子破冰）";

        String nextMove = "NEGOTIATION".equals(sceneType)
                ? "24小时内由店长/经理协同发出「渠道特批权益方案」与竞品优劣势对比图，争取48小时内约回案场下定！"
                : "VISIT_ONSITE".equals(sceneType)
                ? "针对现场支持派认可的卖点与卡点人担心的瑕疵，今晚整理2套无硬伤替代房源一房一价算价单发群里破局！"
                : custIntentScore >= 80
                ? "立即完成「一键楼盘报备」锁客，并在 10 分钟内微信发送精确一房一价测算单 + 周末专车接送定位！"
                : "切勿连续电话轰炸！立即发送带「特价一房一价表」的短微信钩子，把客户引流到微信看图互动。";

        // 5. 单客户纵向多通录音演变轨迹（电话 -> 现场带看 -> 案场谈单）
        List<LongitudinalCallPoint> points = new ArrayList<>();
        int seq = 0;
        for (Map<String, Object> hc : history) {
            seq++;
            int hDur = intVal(hc.get("duration_sec"), 0);
            String hTx = str(hc.get("transcript_text"));
            String hScene = strOrDefault(hc.get("scene_type"), "CALL").toUpperCase();
            int hScore = computeCustomerIntentFromText(hTx, hDur);
            if ("VISIT_ONSITE".equals(hScene)) hScore = Math.max(hScore, 78);
            if ("NEGOTIATION".equals(hScene)) hScore = Math.max(hScore, 86);
            String hSent = "NEGOTIATION".equals(hScene) ? "案场谈单博弈"
                    : "VISIT_ONSITE".equals(hScene) ? "现场带看实探"
                    : hScore >= 80 ? "高热约看" : hScore >= 58 ? "兴趣试探" : "冷淡防备";
            String hShift = "NEGOTIATION".equals(hScene) ? "进入案场谈单逼定阶段"
                    : "VISIT_ONSITE".equals(hScene) ? "完成实地带看（多决策人表态）"
                    : seq == 1 ? "首次电话触达建联"
                    : hScore >= 80 ? "意向大幅升温 · 达成到访约定"
                    : "持续电话破冰跟进";
            points.add(new LongitudinalCallPoint(
                    longVal(hc.get("id")), seq, toDateTime(hc.get("started_at")), hDur, hScore, hSent, hShift
            ));
        }

        String trendLabel = "单条录音基线建立（后续带看/谈单录音将自动串联演变曲线）";
        if (points.size() >= 2) {
            int firstS = points.getFirst().customerIntentScore();
            int lastS = points.getLast().customerIntentScore();
            if (lastS - firstS >= 15) trendLabel = "📈 纵向显著升温（+" + (lastS - firstS) + "分 · 已从电话推进至现场/谈单窗口！）";
            else if (firstS - lastS >= 15) trendLabel = "📉 纵向明显降温（-" + (firstS - lastS) + "分 · 存在流失风险，店长需介入！）";
            else trendLabel = "➡️ 纵向平稳拉锯（建议抛出特批折扣打破僵局）";
        }

        return new CallDeepAnalysisResponse(
                callId, oppId, sceneType, sceneLabel, projectName,
                custName, phoneMasked, advName, duration, recUrl, toDateTime(call.get("started_at")),
                overallAdvisorScore, advTalkPct, custTalkPct, talkBalance,
                sopChecks, rewrites, sentimentTraj, custIntentScore,
                new ArrayList<>(objections), new ArrayList<>(profileTags),
                stances, unitFeedback,
                nextMove, trendLabel, points,
                "RULE_FALLBACK"
        );
    }

    // ==================== Engine 6: AI 邀约带看攻坚引擎（真实把客户约出来完成带看） ====================

    public VisitConversionResponse getVisitConversionRadar() {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);

        List<Map<String, Object>> opps = feedAiMapper.listOpportunitiesWithSignals(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        Map<Long, List<Map<String, Object>>> callsByOpp = groupByOpp(
                feedAiMapper.listRecentCallsForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds()));
        Map<Long, List<Map<String, Object>>> wxByOpp = groupByOpp(
                feedAiMapper.listRecentWechatForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds()));
        Map<Long, List<Map<String, Object>>> fuByOpp = groupByOpp(
                feedAiMapper.listRecentFollowupsForOpportunities(actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds()));

        List<VisitConversionLeadItem> leads = new ArrayList<>();
        int readyCount = 0;
        int timeCnt = 0, defenseCnt = 0, familyCnt = 0, budgetCnt = 0;

        for (Map<String, Object> o : opps) {
            String stage = strOrDefault(o.get("stage"), "NEW").toUpperCase();
            int completedVisitCnt = intVal(o.get("completed_visit_count"), 0);
            // 扫描所有尚未进入认购/签约/战败且仍停留在未带看或前期跟进阶段（需首约或复看）的活跃客户
            if (List.of("SUBSCRIBED", "SIGNED", "DEAL", "LOST").contains(stage)) {
                continue;
            }
            if (completedVisitCnt > 0 && List.of("VISITED", "NEGOTIATING", "QUOTED").contains(stage)) {
                continue;
            }
            Long oppId = longVal(o.get("id"));
            List<Map<String, Object>> oCalls = callsByOpp.getOrDefault(oppId, List.of());
            List<Map<String, Object>> oWx = wxByOpp.getOrDefault(oppId, List.of());
            List<Map<String, Object>> oFu = fuByOpp.getOrDefault(oppId, List.of());

            // 拼接该客户所有通话转写 + 微信聊天 + 跟进记录作为诊断语料
            StringBuilder corpus = new StringBuilder();
            oCalls.forEach(c -> corpus.append(str(c.get("transcript_text"))).append(" ").append(str(c.get("ai_summary"))).append(" "));
            oWx.forEach(w -> corpus.append(str(w.get("content_text"))).append(" "));
            oFu.forEach(f -> corpus.append(str(f.get("quote_or_summary"))).append(" "));
            String text = corpus.toString();

            String custName = strOrDefault(o.get("title"), "客户#" + oppId);
            String shortName = shortCallName(custName);
            int touches = oCalls.size() + oWx.size() + oFu.size();

            String blockerType;
            String blockerLabel;
            String evidence;
            String hook;
            String inviteScript;
            int priority = 58 + Math.min(28, touches * 5);

            if (containsAny(text, "预算", "贵", "首付", "总价", "分期", "折扣", "780", "760")) {
                blockerType = "BUDGET_FEAR";
                blockerLabel = "怕超预算/白跑一趟";
                budgetCnt++;
                priority = Math.min(96, priority + 12);
                evidence = "历史沟通多次提及总价/首付预算压力，客户担心到了售楼处被推高总价房源";
                hook = "先发「2套真低总价工抵特价房一房一价表」，承诺不推高价房，20分钟快看";
                inviteScript = "您好" + shortName + "，完全理解咱们对总价的把控！我刚帮您筛出2套不超预算的内部特批98折中间楼层（具体首付月供表我发您了），绝不推您买超预算的房子。这周六上午10点或周日下午2点，我派专车接您花20分钟只看这两套实景，看完不合适直接送您回，您看哪个时段顺手？";
            } else if (containsAny(text, "家人", "爱人", "父母", "商量", "老婆", "老公", "孩子")) {
                blockerType = "FAMILY_SYNC";
                blockerLabel = "家人意见未统一";
                familyCnt++;
                priority = Math.min(95, priority + 10);
                evidence = "沟通中出现「跟家人商量/爱人没空」信号，单人看房难以拍板";
                hook = "打包发送「30秒实拍户型视频+学区通勤图」帮客户说服家人，邀约全家周末顺路打卡";
                inviteScript = "您好" + shortName + "，买房确实得全家人一块满意！我把您关注户型的南向采光实拍视频和周边配套实测图打包发您了，您转给爱人/父母看一眼。这周末售楼处看房体验很好，咱安排专车接全家过来顺便看下实景样板间，周六还是周日家里人都在？";
            } else if (containsAny(text, "开会", "忙", "没空", "没时间", "加班", "晚点", "周末再说")) {
                blockerType = "NO_TIME";
                blockerLabel = "嫌麻烦/没时间出门";
                timeCnt++;
                priority = Math.min(92, priority + 6);
                evidence = "多次反馈工作忙碌或没空出门，对传统耗时2小时的看房流程有抵触";
                hook = "提供「专车点对点接送 + 30分钟极速精准看房路线 + 提前报备免排队」";
                inviteScript = "您好" + shortName + "，知道您平时忙，绝不耽误您大半天！咱们走VIP渠道提前报备免排队，免费专车到您家/公司楼下接送，直奔最匹配的那2套实景样板间，全程控制在30分钟内搞定。这周六上午10点还是周日下午3点抽个空？";
            } else {
                blockerType = "DEFENSE";
                blockerLabel = "怕被推销/防备心强";
                defenseCnt++;
                evidence = touches == 0
                        ? "尚无深度互动，新客对陌生中介带看存在天然戒备心"
                        : "已建立初步联系，但客户仍处观望阶段，担心到案场被围攻逼单";
                hook = "明确承诺「只做客观横评、绝不现场逼单」，用「多盘实景对比专车」降低心理门槛";
                inviteScript = "您好" + shortName + "，放心咱们看房全程纯客观对比，绝不催单也不硬推！我帮您挑了同板块性价比最高的2个热盘做横向对比（附真实一房一价表），周末安排专车带您一次对比两家采光和得房率，您心里有底再慢慢决定。周六还是周日方便？";
            }

            if (priority >= 75) readyCount++;

            leads.add(new VisitConversionLeadItem(
                    oppId,
                    str(o.get("opportunity_code")),
                    custName,
                    strOrDefault(o.get("phone_masked"), "未留号"),
                    strOrDefault(o.get("owner_user_name"), "待分配"),
                    stage,
                    touches,
                    priority,
                    blockerType,
                    blockerLabel,
                    evidence,
                    hook,
                    inviteScript
            ));
        }

        leads.sort(Comparator.comparingInt(VisitConversionLeadItem::visitPriorityScore).reversed());
        List<VisitConversionLeadItem> topLeads = leads.size() > 50 ? leads.subList(0, 50) : leads;

        String summary = String.format(
                "共扫描到 %d 位「已建联但尚未完成带看」的活跃客户，其中 %d 位处于高转化约看窗口！AI 已自动识别其真实不愿出门卡点（怕超预算 %d / 家人未统一 %d / 嫌麻烦没空 %d / 怕推销防备 %d），并生成定制低门槛约看话术。",
                leads.size(), readyCount, budgetCnt, familyCnt, timeCnt, defenseCnt
        );

        return new VisitConversionResponse(
                leads.size(), readyCount, timeCnt, defenseCnt, familyCnt, budgetCnt, summary, topLeads
        );
    }

    // ==================== Engine 7: 以客户为中心的多阶段录音（电话 + 带看 + 谈单）逐一剖析 + 跨阶段合并研判 ====================

    public void triggerAsyncCustomerSynthesis(Long tenantId, Long opportunityId) {
        if (tenantId == null || opportunityId == null || opportunityId <= 0) return;
        aiPrecomputeExecutor.submit(() -> {
            try (var ignored = TenantAccessContextHolder.openTenant(tenantId, "ai-precompute", 1L)) {
                analyzeCustomerAudioSynthesisScoped(tenantId, opportunityId, true);
            } catch (Exception ignored) {
            }
        });
    }

    public List<CustomerAudioGroupSummaryItem> listCustomerAudioGroups() {
        AuthPrincipal actor = requireActor();
        DataScopeCtx sc = resolveScope(actor);
        List<Map<String, Object>> rows = feedAiMapper.listCustomerAudioGroups(
                actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());
        List<CustomerAudioGroupSummaryItem> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            String synSrc = str(r.get("synthesis_ai_source"));
            out.add(new CustomerAudioGroupSummaryItem(
                    longVal(r.get("opportunity_id")),
                    strOrDefault(r.get("customer_name"), "客户"),
                    strOrDefault(r.get("phone_masked"), ""),
                    strOrDefault(r.get("owner_user_name"), "置业顾问"),
                    intVal(r.get("total_audios"), 0),
                    intVal(r.get("call_count"), 0),
                    intVal(r.get("visit_onsite_count"), 0),
                    intVal(r.get("negotiation_count"), 0),
                    intVal(r.get("wechat_msg_count"), 0),
                    intVal(r.get("total_duration_sec"), 0),
                    toDateTime(r.get("latest_started_at")),
                    !synSrc.isBlank(),
                    synSrc
            ));
        }
        return out;
    }

    public CustomerAudioSynthesisResponse analyzeCustomerAudioSynthesis(Long opportunityId, boolean forceRefresh) {
        AuthPrincipal actor = requireActor();
        return analyzeCustomerAudioSynthesisScoped(actor.tenantId(), opportunityId, forceRefresh);
    }

    private CustomerAudioSynthesisResponse analyzeCustomerAudioSynthesisScoped(
            Long tenantId, Long opportunityId, boolean forceRefresh) {
        Map<String, Object> opp = feedAiMapper.findOpportunityBasic(tenantId, opportunityId);
        List<Map<String, Object>> calls = feedAiMapper.listCallsByOpportunityAsc(tenantId, opportunityId);
        List<Map<String, Object>> wechats = feedAiMapper.listWechatsByOpportunityAsc(tenantId, opportunityId);

        String custName = opp != null ? strOrDefault(opp.get("title"), "客户#" + opportunityId) : ("客户#" + opportunityId);
        String ownerName = opp != null ? strOrDefault(opp.get("owner_user_name"), "置业顾问") : "置业顾问";
        String stage = opp != null ? strOrDefault(opp.get("stage"), "NEW") : "NEW";
        String phoneMasked = "";

        int callCnt = 0, visitCnt = 0, negCnt = 0, totalDur = 0;
        int wxCnt = wechats.size();
        int wxAdvCnt = 0, wxCustCnt = 0, wxRecalledCnt = 0, wxRiskCnt = 0;
        StringBuilder hashInput = new StringBuilder();
        List<PerAudioStageSummary> individualList = new ArrayList<>();
        List<Map<String, Object>> llmChronology = new ArrayList<>();
        List<String> llmWechatLines = new ArrayList<>();

        for (Map<String, Object> w : wechats) {
            String role = "ADVISOR".equalsIgnoreCase(str(w.get("sender_role"))) ? "顾问" : "客户";
            if ("顾问".equals(role)) wxAdvCnt++;
            else wxCustCnt++;
            boolean rec = intVal(w.get("recalled"), 0) == 1;
            boolean risk = intVal(w.get("risk_flag"), 0) == 1;
            if (rec) wxRecalledCnt++;
            if (risk) wxRiskCnt++;
            String txt = str(w.get("content_text")).trim();
            hashInput.append("W").append(w.get("id")).append(':').append(txt.hashCode()).append('|');
            llmWechatLines.add("[" + role + (rec ? "·已撤回" : "") + (risk ? "·敏感预警" : "") + "] " + truncate(txt, 160));
        }

        int seq = 0;
        for (Map<String, Object> c : calls) {
            seq++;
            Long cid = longVal(c.get("id"));
            String sc = strOrDefault(c.get("scene_type"), "CALL").toUpperCase();
            String scLabel = switch (sc) {
                case "VISIT_ONSITE" -> "现场带看录音";
                case "NEGOTIATION" -> "坐下谈单录音";
                default -> "电话沟通录音";
            };
            if ("VISIT_ONSITE".equals(sc)) visitCnt++;
            else if ("NEGOTIATION".equals(sc)) negCnt++;
            else callCnt++;

            int dur = intVal(c.get("duration_sec"), 0);
            totalDur += dur;
            if (phoneMasked.isEmpty()) phoneMasked = str(c.get("customer_phone_masked"));
            String tx = str(c.get("transcript_text")).trim();
            hashInput.append(cid).append(':').append(sc).append(':').append(tx.hashCode()).append('|');

            // 复用已持久化的单条深度解剖（避免重复调大模型）
            CallDeepAnalysisResponse single = null;
            boolean hasPersisted = false;
            String storedJson = str(c.get("deep_analysis_json"));
            if (!storedJson.isBlank()) {
                try {
                    single = objectMapper.readValue(storedJson, CallDeepAnalysisResponse.class);
                    hasPersisted = true;
                } catch (Exception ignored) {
                }
            }
            if (single == null) {
                single = buildSingleCallDeepAnalysis(c, List.of(c));
            }

            String topObj = (single.customerHiddenObjections() != null && !single.customerHiddenObjections().isEmpty())
                    ? single.customerHiddenObjections().getFirst() : "待深挖";
            String takeaway = strOrDefault(single.nextWinningMove(), str(c.get("ai_summary")));

            individualList.add(new PerAudioStageSummary(
                    cid, seq, sc, scLabel, str(c.get("project_name")),
                    strOrDefault(c.get("advisor_name"), ownerName), dur,
                    strOrDefault(c.get("recording_url"), "/api/public/real-estate/workphone/audio/" + cid + ".wav"),
                    toDateTime(c.get("started_at")),
                    single.overallAdvisorScore(), single.customerIntentScore(),
                    single.advisorTalkPct(), single.customerTalkPct(),
                    takeaway, topObj,
                    strOrDefault(single.aiSource(), "RULE_FALLBACK"),
                    hasPersisted
            ));

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("seq", seq);
            item.put("scene", scLabel);
            item.put("project", str(c.get("project_name")));
            item.put("advisor", strOrDefault(c.get("advisor_name"), ownerName));
            item.put("durationSec", dur);
            item.put("advisorScore", single.overallAdvisorScore());
            item.put("customerIntentScore", single.customerIntentScore());
            item.put("transcript", truncate(tx, 900));
            llmChronology.add(item);
        }

        AiAnalysisProfileDto profile = aiStandardService.loadProfileForTenant(tenantId);
        String dataHash = Integer.toHexString((hashInput.toString() + profile.compiledSystemPromptPreview().hashCode()).hashCode());

        if (!forceRefresh && (!calls.isEmpty() || !wechats.isEmpty())) {
            Map<String, Object> snap = feedAiMapper.findCustomerAudioSynthesis(tenantId, opportunityId);
            if (snap != null && dataHash.equals(str(snap.get("data_hash"))) && str(snap.get("ai_source")).startsWith("LLM:")) {
                String cachedJson = str(snap.get("synthesis_json"));
                if (!cachedJson.isBlank()) {
                    try {
                        CustomerAudioSynthesisResponse cached = objectMapper.readValue(cachedJson, CustomerAudioSynthesisResponse.class);
                        return new CustomerAudioSynthesisResponse(
                                cached.opportunityId(), cached.customerName(), cached.phoneMasked(),
                                cached.ownerUserName(), cached.stage(),
                                calls.size(), callCnt, visitCnt, negCnt, wxCnt, totalDur,
                                cached.aiSource(), toDateTime(snap.get("analyzed_at")),
                                cached.dealWinProbabilityPct(), cached.evolutionStory(),
                                cached.wechatInteractionSummary(),
                                cached.contradictionsAndTruths(), cached.unifiedDecisionMap(),
                                cached.consistentAdvisorGaps(), cached.closingBattlePlan(),
                                cached.mergedWechatScript(), individualList
                        );
                    } catch (Exception ignored) {
                    }
                }
            }
        }

        // 微信互动基线摘要
        String wxSummary = wxCnt == 0
                ? "暂无微信聊天存档记录（支持在上方上传微信聊天截图或粘贴文本导入）。"
                : String.format("累计微信 %d 条（顾问 %d / 客户回复 %d%s%s）：%s",
                wxCnt, wxAdvCnt, wxCustCnt,
                wxRecalledCnt > 0 ? " · 撤回留底 " + wxRecalledCnt + " 条" : "",
                wxRiskCnt > 0 ? " · 敏感预警 " + wxRiskCnt + " 条" : "",
                wxCustCnt == 0 ? "目前为顾问单向发送，尚未形成客户双向回复。" : "已建立微信双向互动，具备高频触达条件。");

        // 构造兜底基线
        int avgIntent = individualList.isEmpty() ? (wxCustCnt > 0 ? 62 : 40)
                : (int) Math.round(individualList.stream().mapToInt(PerAudioStageSummary::customerIntentScore).average().orElse(55));
        int winProb = Math.min(95, Math.max(20, avgIntent - (negCnt == 0 && visitCnt == 0 ? 15 : 0)));
        String evolution = (calls.isEmpty() && wechats.isEmpty())
                ? "该客户暂无通话、带看、谈单录音或微信聊天记录，上传任意录音或微信截图后系统将自动串联演变脉络。"
                : String.format("该客户累计留存 %d 段录音（电话 %d / 现场带看 %d / 坐下谈单 %d，总时长 %d 秒）及 %d 条微信对话，已进入全渠道综合研判。",
                calls.size(), callCnt, visitCnt, negCnt, totalDur, wxCnt);
        List<String> truths = List.of("结合多段录音与微信会话交叉比对，建议重点核实客户的真实预算上限与同住家庭成员态度。");
        List<DecisionMakerStance> unifiedStances = List.of(
                new DecisionMakerStance("主购房人", "观望摇摆派", "户型匹配度与总价性价比", "需结合历次录音与微信互动持续跟进")
        );
        List<String> advGaps = List.of("需持续强化异议拆解后的下一步明确收口动作。");
        List<String> battlePlan = List.of(
                "Step 1：结合历次录音与微信顾虑整理精准一房一价方案",
                "Step 2：提前确认核心家庭决策人是否到场并约定时段推进"
        );
        String wechatScript = "您好" + shortCallName(custName) + "，结合咱们前几次沟通您最在乎的几点，我把最新匹配的房源方案和对比明细整理好了发您参考，方便的话这周末安排专车再实地看一眼？";
        String aiSource = "RULE_FALLBACK";

        // 调用真实大模型进行「全渠道（电话 + 带看 + 谈单 + 微信）合并深度研判」
        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null && (!calls.isEmpty() || !wechats.isEmpty())) {
            try {
                String basePrompt = profile.compiledSystemPromptPreview();
                int contractIdx = basePrompt.indexOf("【强制统一 JSON 输出契约");
                if (contractIdx > 0) basePrompt = basePrompt.substring(0, contractIdx).trim();

                String sysPrompt = basePrompt
                        + "\n\n【本次任务：同一客户全渠道（电话沟通 + 现场带看 + 坐下谈单 + 微信聊天记录）跨阶段合并深度研判（必须严格只输出下方纯 JSON）】\n"
                        + "请把该客户的多段录音与微信聊天按时间串联对比分析，严禁编造原文未出现的楼盘/功能/动作。重点输出：心态演变、微信互动质量与潜在飞单语义诊断、跨阶段口是心非交叉验真、家庭成员最终站队、顾问反复短板、以及融合本公司话术库的终极破局微信回复。输出纯 JSON：\n"
                        + "{\"dealWinProbabilityPct\":78,\"evolutionStory\":\"100字以内总结客户从电话、微信到带看谈单的心态演变全貌\","
                        + "\"wechatInteractionSummary\":\"60字以内诊断微信互动热度（是否单向骚扰/客户真意向/是否存在隐晦飞单暗示）\","
                        + "\"contradictionsAndTruths\":[\"跨阶段/跨渠道口是心非或交叉验证出的真实想法1\",\"真实想法2\"],"
                        + "\"unifiedDecisionMap\":[{\"roleName\":\"角色名(如周先生/太太)\",\"stance\":\"支持派/卡点人/观望派\",\"keyFocus\":\"核心诉求\",\"concern\":\"汇总多段录音与微信后的真实顾虑\"}],"
                        + "\"consistentAdvisorGaps\":[\"贯穿多段录音与微信、顾问反复犯的短板1\",\"短板2\"],"
                        + "\"closingBattlePlan\":[\"Step 1 [立即] ...\",\"Step 2 [24h内] ...\",\"Step 3 [48h内] ...\"],"
                        + "\"mergedWechatScript\":\"融合公司话术库与全部录音/微信细节的下一句定制破局微信话术\"}";

                Map<String, Object> payload = new LinkedHashMap<>();
                payload.put("customerName", custName);
                payload.put("stage", stage);
                payload.put("ownerAdvisor", ownerName);
                payload.put("counts", Map.of("call", callCnt, "visitOnsite", visitCnt, "negotiation", negCnt, "wechat", wxCnt, "wechatRisk", wxRiskCnt, "wechatRecalled", wxRecalledCnt));
                payload.put("chronologicalAudios", llmChronology);
                payload.put("wechatMessages", llmWechatLines);

                String hint = profile.activeModelHint();
                String reqModel = (hint == null || hint.isBlank() || "AUTO_PLATFORM_LLM".equalsIgnoreCase(hint)) ? null : hint;
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        reqModel,
                        "re-customer-audio-synthesis-v2",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sysPrompt),
                                new AiGatewayFacade.ChatMessage("user", objectMapper.writeValueAsString(payload))
                        ),
                        0.25
                ));
                Map<String, Object> parsed = parseJsonObjectSafe(out != null ? out.reply() : null);
                if (parsed != null && parsed.containsKey("evolutionStory")) {
                    if (parsed.get("dealWinProbabilityPct") instanceof Number n) {
                        winProb = Math.max(5, Math.min(99, n.intValue()));
                    }
                    evolution = strOrDefault(parsed.get("evolutionStory"), evolution);
                    wxSummary = strOrDefault(parsed.get("wechatInteractionSummary"), wxSummary);
                    truths = parseStrList(parsed.get("contradictionsAndTruths"), truths);
                    advGaps = parseStrList(parsed.get("consistentAdvisorGaps"), advGaps);
                    battlePlan = parseStrList(parsed.get("closingBattlePlan"), battlePlan);
                    wechatScript = strOrDefault(parsed.get("mergedWechatScript"), wechatScript);
                    if (parsed.get("unifiedDecisionMap") instanceof List<?> list && !list.isEmpty()) {
                        List<DecisionMakerStance> tmp = new ArrayList<>();
                        for (Object item : list) {
                            if (item instanceof Map<?, ?> m) {
                                tmp.add(new DecisionMakerStance(
                                        strOrDefault(m.get("roleName"), "客户"),
                                        strOrDefault(m.get("stance"), "观望派"),
                                        strOrDefault(m.get("keyFocus"), ""),
                                        strOrDefault(m.get("concern"), "")
                                ));
                            }
                        }
                        if (!tmp.isEmpty()) unifiedStances = tmp;
                    }
                    aiSource = "LLM:" + (out.modelId() != null && !out.modelId().isBlank() ? out.modelId() : "platform-llm");
                }
            } catch (Exception ignored) {
            }
        }

        CustomerAudioSynthesisResponse result = new CustomerAudioSynthesisResponse(
                opportunityId, custName, phoneMasked, ownerName, stage,
                calls.size(), callCnt, visitCnt, negCnt, wxCnt, totalDur,
                aiSource, LocalDateTime.now(),
                winProb, evolution, wxSummary, truths, unifiedStances, advGaps, battlePlan, wechatScript,
                individualList
        );
        if (aiSource.startsWith("LLM:")) {
            try {
                feedAiMapper.upsertCustomerAudioSynthesis(
                        tenantId, opportunityId, dataHash, aiSource,
                        calls.size(), callCnt, visitCnt, negCnt, wxCnt,
                        objectMapper.writeValueAsString(result)
                );
            } catch (Exception ignored) {
            }
        }
        return result;
    }

    private int computeCustomerIntentFromText(String text, int duration) {
        int s = 35;
        if (duration >= 120) s += 20;
        else if (duration >= 30) s += 10;
        if (containsAny(text, "周六", "周日", "看房", "样板间", "专车", "报备", "发我微信")) s += 24;
        if (containsAny(text, "预算", "首付", "分期", "折扣", "总价", "780")) s += 16;
        if (containsAny(text, "开会", "忙", "不需要", "挂了")) s -= 12;
        return Math.max(15, Math.min(98, s));
    }

    private String counterStrategyForObjection(String obj) {
        if (obj.contains("预算") || obj.contains("首付")) {
            return "不直接降价打折，先拆解首付分期/低总价中楼层替代方案，再抛「经理特批98折渠道名额」约到现场谈。";
        }
        if (obj.contains("开会") || obj.contains("挂断")) {
            return "立刻顺坡下驴不纠缠，30秒内微信发送带一房一价表与实拍视频的「零打扰干货钩子」提升通过率。";
        }
        if (obj.contains("对比") || obj.contains("观望")) {
            return "用咱们的「一房一价横向对比表」客观对比得房率与单价，制造稀缺好楼层去化紧迫感。";
        }
        return "先加微信沉淀长期触达，借案场特价/新开楼栋/政策利好节点二次唤醒邀约。";
    }

    // ==================== 辅助工具 ====================

    private Map<Long, List<Map<String, Object>>> groupByOpp(List<Map<String, Object>> list) {
        Map<Long, List<Map<String, Object>>> map = new HashMap<>();
        for (Map<String, Object> row : list) {
            Long oid = longVal(row.get("opportunity_id"));
            if (oid != null && oid > 0) {
                map.computeIfAbsent(oid, k -> new ArrayList<>()).add(row);
            }
        }
        return map;
    }

    private boolean containsAny(String text, String... words) {
        if (text == null || text.isEmpty()) return false;
        for (String w : words) {
            if (text.contains(w)) return true;
        }
        return false;
    }

    private String shortCallName(String title) {
        if (title == null || title.isBlank()) return "您好";
        String clean = title.trim();
        return clean.length() > 6 ? clean.substring(0, 6) : clean;
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }

    private double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private String fmtMoney(BigDecimal v) {
        if (v == null) return "0";
        return String.format("%,.0f", v.doubleValue());
    }

    private BigDecimal dec(Object o) {
        if (o instanceof BigDecimal b) return b;
        if (o instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        if (o != null && !String.valueOf(o).isBlank()) {
            try { return new BigDecimal(String.valueOf(o).trim()); } catch (Exception ignored) {}
        }
        return BigDecimal.ZERO;
    }

    private String str(Object o) { return o == null ? "" : String.valueOf(o); }
    private String strOrDefault(Object o, String def) { String s = str(o).trim(); return s.isEmpty() ? def : s; }
    private int intVal(Object o, int def) {
        if (o instanceof Number n) return n.intValue();
        try { return o != null ? Integer.parseInt(String.valueOf(o)) : def; } catch (Exception e) { return def; }
    }
    private Long longVal(Object o) {
        if (o instanceof Number n) return n.longValue();
        try { return o != null && !String.valueOf(o).isBlank() ? Long.parseLong(String.valueOf(o).trim()) : null; } catch (Exception e) { return null; }
    }
    private LocalDateTime toDateTime(Object o) {
        if (o instanceof LocalDateTime dt) return dt;
        if (o instanceof Timestamp ts) return ts.toLocalDateTime();
        return null;
    }
}
