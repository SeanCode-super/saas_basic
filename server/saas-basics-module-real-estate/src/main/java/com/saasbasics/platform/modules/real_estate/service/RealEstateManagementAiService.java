package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.RagCitationItem;
import com.saasbasics.platform.modules.real_estate.dto.ReCockpitDtos.CockpitOverviewResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReCockpitDtos.FinanceRiskResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReCockpitDtos.SalesRankingsResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReManagementAiDtos.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import com.saasbasics.platform.modules.real_estate.mapper.ReManagementAiMapper;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * 管理侧（项目总 / 店长 / 区域总 / 营销总）「AI 经营参谋」核心服务：
 * 1) 丢单与转化卡点 AI 归因分析（结合真实商机卡点、竞品拦截、带看未转认购、超期跟进 + RAG + LLM）
 * 2) 异常风控与作弊预警雷达（飞单/私单、撞单/高频释放抢回、蓄客注水刷跟进、认购转签/回款逾期）
 * 3) 早晚会/周会 1 分钟 AI 经营简报（支持 SSE 实时流式生成、企微/钉钉群播报稿与历史归档）
 */
@Service
public class RealEstateManagementAiService {

    private static final Logger log = LoggerFactory.getLogger(RealEstateManagementAiService.class);
    private final ExecutorService sseExecutor = Executors.newCachedThreadPool();

    private final ReManagementAiMapper management;
    private final RealEstateOperationsService operationsService;
    private final RealEstateManagementCockpitService cockpitService;
    private final RealEstateKnowledgeRagBridge knowledgeRagBridge;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateManagementAiService(
            ReManagementAiMapper management,
            RealEstateOperationsService operationsService,
            RealEstateManagementCockpitService cockpitService,
            RealEstateKnowledgeRagBridge knowledgeRagBridge,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper
    ) {
        this.management = management;
        this.operationsService = operationsService;
        this.cockpitService = cockpitService;
        this.knowledgeRagBridge = knowledgeRagBridge;
        this.aiGatewayProvider = aiGatewayProvider;
        this.objectMapper = objectMapper;
    }

    private AuthPrincipal requireActor() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null || p.tenantId() <= 0 || p.userId() == null) {
            throw new BizException("UNAUTHORIZED", "请先登录");
        }
        return p;
    }

    private boolean canUseAi(AuthPrincipal actor) {
        return RealEstateRoleAccess.has(actor, "ai") && management.aiEnabled(actor.tenantId(), actor.userId());
    }

    private AiGatewayFacade authorizedGateway(AuthPrincipal actor) {
        return canUseAi(actor) ? aiGatewayProvider.getIfAvailable() : null;
    }

    private List<RagCitationItem> citations(AuthPrincipal actor, String query, int limit) {
        return canUseAi(actor) ? knowledgeRagBridge.retrieve(actor.tenantId(), actor.userId(), query, limit) : List.of();
    }

    private record ScopeFilter(boolean all, List<Long> deptIds, String scopeLabel, boolean filterByDept) {
        ScopeFilter(boolean all, List<Long> deptIds, String scopeLabel) {
            this(all, deptIds, scopeLabel, false);
        }

        ReManagementAiMapper.Access access(AuthPrincipal actor) {
            return new ReManagementAiMapper.Access(actor.tenantId(), actor.userId(), all,
                    deptIds.stream().filter(id -> id != null && id > 0).toList(), filterByDept);
        }
    }

    private ScopeFilter resolveScopeFilter(AuthPrincipal actor, Long requestedDeptId) {
        RealEstateOperationsService.Scope sc = operationsService.scope(actor);
        boolean all = sc.all();
        List<Long> allowedDepts = sc.departments() != null ? sc.departments() : List.of();
        if (requestedDeptId != null && requestedDeptId > 0) {
            if (!all && !allowedDepts.contains(requestedDeptId)) {
                throw new BizException("FORBIDDEN", "无权查看非管辖组织的管理 AI 分析");
            }
            List<Long> subtree = collectSubtreeDeptIds(actor.tenantId(), requestedDeptId);
            if (!all) subtree.retainAll(allowedDepts);
            String name = resolveDeptName(actor.tenantId(), requestedDeptId);
            return new ScopeFilter(false, subtree, name, true);
        }
        if (all) {
            return new ScopeFilter(true, List.of(), "全公司管辖范围");
        }
        if (!allowedDepts.isEmpty()) {
            return new ScopeFilter(false, allowedDepts, "管辖组织团队（" + allowedDepts.size() + "个部门）");
        }
        return new ScopeFilter(false, List.of(-1L), "个人管辖范围");
    }

    private List<Long> collectSubtreeDeptIds(Long tenantId, Long rootDeptId) {
        var allDepts = management.departments(tenantId);
        Map<Long, List<Long>> children = new HashMap<>();
        for (Map<String, Object> r : allDepts) {
            Long id = asLong(r.get("id"));
            Long pid = asLong(r.get("parent_id"));
            if (id != null && pid != null) {
                children.computeIfAbsent(pid, k -> new ArrayList<>()).add(id);
            }
        }
        List<Long> result = new ArrayList<>();
        Deque<Long> q = new ArrayDeque<>();
        Set<Long> visited = new HashSet<>();
        q.add(rootDeptId);
        visited.add(rootDeptId);
        while (!q.isEmpty()) {
            Long cur = q.poll();
            result.add(cur);
            for (Long ch : children.getOrDefault(cur, List.of())) {
                if (visited.add(ch)) q.add(ch);
            }
        }
        return result;
    }

    private String resolveDeptName(Long tenantId, Long deptId) {
        if (deptId == null) return "全公司管辖范围";
        return str(management.departmentName(tenantId, deptId), "部门 #" + deptId);
    }

    // ==================== 1. 丢单与转化卡点 AI 归因分析 ====================

    public LossAttributionResponse analyzeLossAttribution(Long deptId, String rawMonth) {
        AuthPrincipal actor = requireActor();
        java.time.YearMonth period;
        try { period=rawMonth==null || rawMonth.isBlank()?java.time.YearMonth.now():java.time.YearMonth.parse(rawMonth); }
        catch (java.time.DateTimeException bad) { throw new BizException("INVALID_MONTH","请选择有效的统计月份"); }
        String month=period.toString();
        ScopeFilter sf = resolveScopeFilter(actor, deptId);
        if (period.getYear()<1000 || period.getYear()>9998) throw new BizException("INVALID_MONTH","请选择有效的统计月份");

        List<Map<String, Object>> opps = management.monthlyOpportunities(sf.access(actor),
                period.atDay(1).atStartOfDay(), period.plusMonths(1).atDay(1).atStartOfDay());

        Map<String, DriverAccumulator> buckets = new LinkedHashMap<>();
        buckets.put("PRICE_BUDGET", new DriverAccumulator("PRICE_BUDGET","总价或付款顾虑",
                "记录提及总价、首付或月供，需确认具体卡点。","对照可售房源和客户确认的资金节奏，核实可调整条件。"));
        buckets.put("COMPETITOR_INTERCEPT",new DriverAccumulator("COMPETITOR_INTERCEPT","提及其他项目",
                "客户比较过其他项目，去向仍需核实。","用有日期和来源的竞品资料核对真实取舍。"));
        buckets.put("SLOW_FOLLOW_UP",new DriverAccumulator("SLOW_FOLLOW_UP","七天无有效跟进",
                "近期未登记有效沟通，不能据此判定客户流失。","优先核对约定、暂缓联系及客户已回复的事项。"));
        buckets.put("PRODUCT_OBJECTION",new DriverAccumulator("PRODUCT_OBJECTION","房源条件待核",
                "客户档案中提及户型或周边等条件。","核实必要条件，寻找实际可售的替代房源。"));
        buckets.put("FAMILY_DECISION",new DriverAccumulator("FAMILY_DECISION","家庭意见待核",
                "记录提及家人或共同商量。","询问客户哪些人需要参与决策，是否希望共同复看。"));
        buckets.put("UNCONFIRMED",new DriverAccumulator("UNCONFIRMED","原因待核实",
                "没有充分的归因依据。","复核最近带看和客户原话，避免推断原因。"));
        int unknownBudgetCount=0;
        int stalledOrLost = 0;
        int visitedNotSub = 0;
        BigDecimal atRiskGmv = BigDecimal.ZERO;
        LocalDateTime sevenDaysAgo = LocalDateTime.now().minusDays(7);

        for (Map<String, Object> o : opps) {
            String stage = str(o.get("stage"), "NEW").toUpperCase(Locale.ROOT);
            boolean signed = Set.of("SIGNED","DEAL","WON","SUBSCRIBED").contains(stage)
                    || Boolean.TRUE.equals(o.get("has_order")) || asInt(o.get("has_order"),0)>0;
            if (signed) continue;
            int visits = asInt(o.get("visit_cnt"), 0);
            LocalDateTime lastFu = asDateTime(o.get("last_fu_at"));
            LocalDateTime createdAt = asDateTime(o.get("created_at"));
            boolean isLost = Set.of("LOST","CLOSED","CANCELLED","DROPPED","INVALID").contains(stage);
            boolean isStalled = !isLost && ((lastFu != null && lastFu.isBefore(sevenDaysAgo))
                    || (lastFu == null && createdAt != null && createdAt.isBefore(sevenDaysAgo)));

            if (visits > 0) visitedNotSub++;
            if (!isLost && !isStalled && visits==0) continue;

            stalledOrLost++;
            BigDecimal estPrice = asDecimal(o.get("budget_max"));
            if (estPrice == null || estPrice.signum()<=0 || !"CNY".equals(o.get("budget_currency"))) {
                unknownBudgetCount++;
                estPrice=BigDecimal.ZERO;
            }
            atRiskGmv = atRiskGmv.add(estPrice);

            String title = str(o.get("title"), "客户#" + o.get("id"));
            String blockers = str(o.get("blockers_text"), "");
            String comp = str(o.get("competing_projects_json"), "");
            String combined = (blockers + " " + comp).toLowerCase(Locale.ROOT);

            boolean matched = false;
            if (combined.contains("价") || combined.contains("贵") || combined.contains("首付") || combined.contains("预算") || combined.contains("月供")) {
                buckets.get("PRICE_BUDGET").add(title, estPrice);
                matched = true;
            }
            if ((comp != null && comp.length() > 4 && !"[]".equals(comp)) || combined.contains("竞品") || combined.contains("隔壁")) {
                buckets.get("COMPETITOR_INTERCEPT").add(title, estPrice);
                matched = true;
            }
            if (combined.contains("吵") || combined.contains("噪音") || combined.contains("学区") || combined.contains("户型") || combined.contains("楼层") || combined.contains("采光")) {
                buckets.get("PRODUCT_OBJECTION").add(title, estPrice);
                matched = true;
            }
            if (combined.contains("商量") || combined.contains("老婆") || combined.contains("太太") || combined.contains("父母") || combined.contains("家人")) {
                buckets.get("FAMILY_DECISION").add(title, estPrice);
                matched = true;
            }
            if (!matched && !isStalled) buckets.get("UNCONFIRMED").add(title,estPrice);
            if (isStalled) {
                buckets.get("SLOW_FOLLOW_UP").add(title, estPrice);
            }
        }

        List<DriverAccumulator> sorted = buckets.values().stream()
                .filter(b -> b.count > 0)
                .sorted((a, b) -> Integer.compare(b.count, a.count))
                .toList();
        int totalHits = sorted.stream().mapToInt(b -> b.count).sum();
        List<LossDriverItem> topDrivers = new ArrayList<>();
        for (DriverAccumulator b : sorted) {
            double pct = totalHits > 0 ? Math.round((b.count * 1000.0) / totalHits) / 10.0 : 0.0;
            topDrivers.add(new LossDriverItem(
                    b.category, b.label, b.count, pct, b.gmv,
                    b.samples, b.rootCause, b.playbook
            ));
        }

        List<RagCitationItem> ragCitations = citations(actor,
                "竞品比较 付款计划 客户顾虑 带看复盘", 3
        );

        String topLabel = topDrivers.isEmpty() ? "当前无明显流失堆积" : topDrivers.get(0).label();
        String executiveDiagnosis = topDrivers.isEmpty()?"该月建档的客户目前没有命中待复核条件。":
                "该月建档 "+opps.size()+" 组，当前有 "+stalledOrLost+" 组需复核。最常见的线索为「"+topLabel+"」。请对照客户原话确认。";
        List<String> mgmtActions=sorted.stream().limit(3).map(b->b.playbook).toList();
        String aiSource = ragCitations.isEmpty() ? "RULE_ANALYTICS" : "RAG_RULE_ANALYTICS";

        AiGatewayFacade gateway = authorizedGateway(actor);
        if (gateway != null && gateway.hasUsableModel() && !topDrivers.isEmpty()) {
            try {
                String ragCtx = knowledgeRagBridge.formatPromptContext(ragCitations);
                String driverText = topDrivers.stream()
                        .map(d -> d.label() + "：" + d.count() + "组(" + d.sharePct() + "%)，已知预算合计" + formatWan(d.estimatedLostGmv()))
                        .reduce((a, b) -> a + "\n" + b).orElse("");
                String sys = """
你是房企营销总专属的「AI 经营归因参谋」。基于真实丢单与卡点统计数据及企业知识库依据，输出严格合法 JSON（不要 Markdown 代码块）：
{
  "executiveDiagnosis": "按建档月客户当前进展给出待核实的线索，不把预算当损失，禁止推断顾问责任或政策",
  "managementActions": ["本周可落地管理动作1", "本周可落地管理动作2", "本周可落地管理动作3"]
}
""";
                String usr = "统计周期：" + month + " | 组织范围：当前授权范围"
                        + "\n扫描商机数：" + opps.size() + " | 待复核客户数：" + stalledOrLost
                        + " | 已带看未转认购：" + visitedNotSub + " | 已知预算合计：" + formatWan(atRiskGmv)
                        + "\n归因分布：\n" + driverText + "\n\n" + ragCtx;
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "RE_MGMT_LOSS_ATTR",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", usr)
                        ),
                        0.25
                ));
                Map<String, Object> parsed = parseJsonObject(out != null ? out.reply() : null);
                if (parsed != null && !parsed.isEmpty()) {
                    aiSource = (ragCitations.isEmpty() ? "LLM:" : "RAG+LLM:") + str(out.modelId(), "LLM");
                    executiveDiagnosis = str(parsed.get("executiveDiagnosis"), executiveDiagnosis);
                    List<String> parsedActs = toStringList(parsed.get("managementActions"));
                    if (!parsedActs.isEmpty()) mgmtActions = parsedActs;
                }
            } catch (Exception ex) {
                log.warn("Management loss attribution LLM failed: {}", ex.getMessage());
            }
        }

        return new LossAttributionResponse(
                month, sf.scopeLabel(), opps.size(), stalledOrLost, visitedNotSub,
                atRiskGmv, unknownBudgetCount, executiveDiagnosis, topDrivers, mgmtActions, ragCitations, aiSource, LocalDateTime.now()
        );
    }

    // ==================== 2. 异常风控与疑似飞单/撞单/注水雷达 ====================

    public RiskRadarResponse scanRiskRadar(Long deptId) {
        AuthPrincipal actor = requireActor();
        ScopeFilter sf = resolveScopeFilter(actor, deptId);
        List<RiskAlertItem> alerts = new ArrayList<>();

        // Rule A: 疑似飞单/私单高危预警（带看 >= 2 次且高意向，但超 14 天无跟进或标记 LOST/INVALID）
        LocalDateTime fourteenDaysAgo = LocalDateTime.now().minusDays(14);
        for (Map<String, Object> r : management.stalledVisits(sf.access(actor))) {
            String stage = str(r.get("stage"), "");
            LocalDateTime lastFu = asDateTime(r.get("last_fu"));
            boolean isDropped = "LOST".equalsIgnoreCase(stage) || "INVALID".equalsIgnoreCase(stage) || "CLOSED".equalsIgnoreCase(stage);
            boolean longSilent = lastFu == null || lastFu.isBefore(fourteenDaysAgo);
            if (isDropped || longSilent) {
                alerts.add(new RiskAlertItem(
                        "FLY_DEAL_" + r.get("id"),
                        "FLY_DEAL",
                        "HIGH",
                        "疑似飞单/高意向带看后异常沉默",
                        str(r.get("owner_user_name"), "未指派"),
                        str(r.get("title"), "客户#" + r.get("id")),
                        "已完成实地带看 " + r.get("visit_cnt") + " 次，当前状态「" + stage + "」，"
                                + (lastFu == null ? "缺少跟进记录" : "距上次跟进已超14天"),
                        "建议店长 24 小时内回访客户核实真实未成交原因，排查私下绕单风险",
                        "/apps/real_estate/customers/mine",
                        asLong(r.get("id"))
                ));
            }
        }

        // Rule B: 疑似撞单预警（同一手机哈希存在多条不同顾问名下的活跃商机）
        for (Map<String, Object> r : management.duplicateOwners(sf.access(actor))) {
            alerts.add(new RiskAlertItem(
                    "COLLISION_" + r.get("sample_opp_id"),
                    "COLLISION",
                    "HIGH",
                    "多顾问同客撞单风险",
                    str(r.get("owners"), "多名顾问"),
                    "手机尾号 " + str(r.get("mobile_masked"), "***"),
                    "同一客户手机号在 " + r.get("owner_cnt") + " 位顾问名下存在 " + r.get("opp_cnt") + " 条活跃购房机会",
                    "立即核对首访报备时间戳并启动客户合并或跨店协作分佣裁决，避免案场冲突",
                    "/apps/real_estate/team/cooperation",
                    asLong(r.get("sample_opp_id"))
            ));
        }

        // Rule C: 蓄客注水 / 低质刷跟进预警（近 7 天内存在极短字数 <= 8 字的批量跟进记录 >= 3 条）
        for (Map<String, Object> r : management.shortFollowUps(sf.access(actor))) {
            alerts.add(new RiskAlertItem(
                    "SPAM_FU_" + r.get("operator_user_id"),
                    "LOW_QUALITY_FOLLOWUP",
                    "MEDIUM",
                    "疑似敷衍刷跟进 / 蓄客注水",
                    str(r.get("advisor_name"), "顾问#" + r.get("operator_user_id")),
                    "近 7 天 " + r.get("short_cnt") + " 条极短跟进",
                    "近 7 天连续出现 " + r.get("short_cnt") + " 条不超过 8 字的无实质内容跟进记录",
                    "抽检对应通话/微信记录，要求使用「AI 零打字回写」规范记录客户异议与下一步动作",
                    "/apps/real_estate/team/command",
                    asLong(r.get("operator_user_id"))
            ));
        }

        // Rule D: 认购超时未签约风险（已认购超过 7 天仍未转签）
        for (Map<String, Object> r : management.pendingSignatures(sf.access(actor))) {
            alerts.add(new RiskAlertItem(
                    "SIGN_OVERDUE_" + r.get("id"),
                    "SIGN_OVERDUE",
                    "HIGH",
                    "认购超 7 天未转签约预警",
                    str(r.get("owner_user_name"), "顾问"),
                    str(r.get("order_no"), "订单#" + r.get("id")) + " · " + str(r.get("title"), ""),
                    "认购金额 " + formatWan(asDecimal(r.get("agreed_total_price"))) + "，已超 7 日标准转签周期仍处于认购锁房态",
                    "立即核实客户首付/按揭齐件卡点，确认是否发起经理延期审批或释放房源避免虚占库存",
                    "/apps/real_estate/trade/orders",
                    asLong(r.get("id"))
            ));
        }

        // Rule E: 回款计划逾期未核销预警
        for (Map<String, Object> r : management.overduePayments(sf.access(actor))) {
            alerts.add(new RiskAlertItem(
                    "PAY_OVERDUE_" + r.get("id"),
                    "PAYMENT_OVERDUE",
                    "MEDIUM",
                    "应收回款逾期未到账",
                    str(r.get("owner_user_name"), "顾问"),
                    str(r.get("order_no"), "订单#" + r.get("order_id")) + " (" + str(r.get("phase_kind"), "分期款") + ")",
                    "应收日 " + r.get("due_date") + "，尚欠 " + formatWan(asDecimal(r.get("unpaid"))) + " 未核销",
                    "联动财务与按揭专员催收首付/银行放款，避免影响当月实收回款与结佣进度",
                    "/apps/real_estate/funds/payments",
                    asLong(r.get("order_id"))
            ));
        }

        int high = (int) alerts.stream().filter(a -> "HIGH".equals(a.severity())).count();
        int medium = (int) alerts.stream().filter(a -> "MEDIUM".equals(a.severity())).count();
        int low = (int) alerts.stream().filter(a -> "LOW".equals(a.severity())).count();
        int healthScore = Math.max(35, 100 - high * 14 - medium * 7 - low * 3);

        String headline = alerts.isEmpty()
                ? sf.scopeLabel() + "合规风控扫描通过：未发现飞单、撞单、刷跟进或超期占房异常（风控健康度 100 分）。"
                : String.format("在 %s 检出 %d 项经营风控预警（高危 %d 项、中危 %d 项），综合风控健康度 %d 分，请管理层优先督办高危项。",
                sf.scopeLabel(), alerts.size(), high, medium, healthScore);

        List<RagCitationItem> citations = citations(actor,
                "飞单 撞单 认购转签约 回款逾期 案场合规红线", 2
        );

        return new RiskRadarResponse(sf.scopeLabel(), healthScore, high, medium, low, headline, alerts, citations, LocalDateTime.now());
    }

    // ==================== 3. 早晚会/周会 1 分钟 AI 经营简报（同步 + SSE 流式） ====================

    public ManagementBriefingResponse generateBriefing(BriefingGenerateRequest req) {
        AuthPrincipal actor = requireActor();
        BriefingContext ctx = buildBriefingContext(actor, req);

        String aiSource = ctx.citations.isEmpty() ? "RULE_ENGINE" : "RAG_RULE_ENGINE";
        String markdown = buildDeterministicBriefingMarkdown(ctx);

        AiGatewayFacade gateway = authorizedGateway(actor);
        if (gateway != null && gateway.hasUsableModel()) {
            try {
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "RE_MGMT_BRIEFING",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", buildBriefingSystemPrompt(ctx.typeLabel)),
                                new AiGatewayFacade.ChatMessage("user", ctx.promptPayload)
                        ),
                        0.3
                ));
                if (out != null && out.reply() != null && out.reply().trim().length() > 60) {
                    markdown = out.reply().trim();
                    aiSource = (ctx.citations.isEmpty() ? "LLM:" : "RAG+LLM:") + str(out.modelId(), "LLM");
                }
            } catch (Exception ex) {
                log.warn("Management briefing LLM failed, using deterministic synthesis: {}", ex.getMessage());
            }
        }

        return persistAndBuildBriefingResponse(actor, ctx, markdown, aiSource);
    }

    public SseEmitter streamBriefing(BriefingGenerateRequest req) {
        AuthPrincipal actor = requireActor();
        SseEmitter emitter = new SseEmitter(120_000L);

        sseExecutor.submit(() -> {
            AuthContext.set(actor);
            try (var ignoredTenant = TenantAccessContextHolder.openTenant(actor.tenantId(), actor.tenantCode(), actor.userId())) {
                sendSse(emitter, "status", Map.of("stage", "collect", "message", "正在聚合实时经营指标、业绩排行、丢单归因与风控雷达数据..."));
                BriefingContext ctx = buildBriefingContext(actor, req);
                sendSse(emitter, "citations", Map.of("citations", ctx.citations));
                sendSse(emitter, "status", Map.of("stage", "generating", "message", "正在流式撰写《" + ctx.title + "》..."));

                StringBuilder full = new StringBuilder();
                String aiSource = ctx.citations.isEmpty() ? "RULE_STREAM" : "RAG_RULE_STREAM";
                AiGatewayFacade gateway = authorizedGateway(actor);
                boolean streamedByLlm = false;

                if (gateway != null && gateway.hasUsableModel()) {
                    try {
                        CountDownLatch latch = new CountDownLatch(1);
                        final boolean[] failed = {false};
                        gateway.streamComplete(
                                new AiGatewayFacade.ChatCompletionCommand(
                                        null, "RE_MGMT_BRIEFING_STREAM",
                                        List.of(
                                                new AiGatewayFacade.ChatMessage("system", buildBriefingSystemPrompt(ctx.typeLabel)),
                                                new AiGatewayFacade.ChatMessage("user", ctx.promptPayload)
                                        ),
                                        0.3
                                ),
                                delta -> {
                                    full.append(delta);
                                    sendSseQuietly(emitter, "delta", Map.of("content", delta));
                                },
                                latch::countDown,
                                err -> {
                                    failed[0] = true;
                                    latch.countDown();
                                }
                        );
                        latch.await(45, TimeUnit.SECONDS);
                        streamedByLlm = !failed[0] && full.length() > 40;
                        if (streamedByLlm) {
                            aiSource = ctx.citations.isEmpty() ? "LLM_STREAM" : "RAG+LLM_STREAM";
                        }
                    } catch (Exception llmEx) {
                        log.warn("streamBriefing LLM stream fallback: {}", llmEx.getMessage());
                        streamedByLlm = false;
                    }
                }

                if (!streamedByLlm) {
                    String deterministic = buildDeterministicBriefingMarkdown(ctx);
                    full.setLength(0);
                    full.append(deterministic);
                    for (int i = 0; i < deterministic.length(); i += 18) {
                        String part = deterministic.substring(i, Math.min(deterministic.length(), i + 18));
                        sendSseQuietly(emitter, "delta", Map.of("content", part));
                        try { Thread.sleep(16); } catch (InterruptedException ie) { Thread.currentThread().interrupt(); break; }
                    }
                }

                ManagementBriefingResponse saved = persistAndBuildBriefingResponse(actor, ctx, full.toString().trim(), aiSource);
                sendSse(emitter, "result", saved);
                sendSse(emitter, "done", Map.of("done", true));
                emitter.complete();
            } catch (Exception ex) {
                log.warn("streamBriefing failed: {}", ex.getMessage());
                sendSseQuietly(emitter, "error", Map.of("message", ex.getMessage() != null ? ex.getMessage() : "简报生成中断"));
                try { emitter.complete(); } catch (Exception ignored) {}
            } finally {
                AuthContext.clear();
            }
        });
        return emitter;
    }

    public List<BriefingHistoryItem> listBriefingHistory(Long deptId) {
        AuthPrincipal actor = requireActor();
        var access = resolveScopeFilter(actor, null).access(actor);
        if (deptId != null && deptId > 0 && !access.full() && !access.depts().contains(deptId)) {
            throw new BizException("FORBIDDEN", "无权查看非管辖组织的管理简报");
        }
        List<BriefingHistoryItem> out = new ArrayList<>();
        for (var r : management.history(access, deptId)) {
            out.add(new BriefingHistoryItem(
                    asLong(r.get("id")),
                    asLong(r.get("dept_id")),
                    str(r.get("dept_name"), "全公司管辖范围"),
                    str(r.get("briefing_type"), "MORNING"),
                    str(r.get("period_label"), ""),
                    str(r.get("title"), ""),
                    str(r.get("ai_source"), "RULE_ENGINE"),
                    str(r.get("created_by_name"), "管理员"),
                    asDateTime(r.get("created_at"))
            ));
        }
        return out;
    }

    public ManagementBriefingResponse getBriefingDetail(Long briefingId) {
        AuthPrincipal actor = requireActor();
        if (briefingId == null || briefingId <= 0) throw new BizException("NOT_FOUND", "简报记录不存在");
        var access = resolveScopeFilter(actor, null).access(actor);
        var rows = management.details(access, briefingId);
        if (rows.isEmpty()) {
            throw new BizException("NOT_FOUND", "简报记录不存在");
        }
        Map<String, Object> r = rows.get(0);
        String md = str(r.get("content_markdown"), "");
        return new ManagementBriefingResponse(
                asLong(r.get("id")),
                asLong(r.get("dept_id")),
                str(r.get("dept_name"), "全公司管辖范围"),
                str(r.get("briefing_type"), "MORNING"),
                str(r.get("period_label"), ""),
                str(r.get("title"), ""),
                md,
                toWecomBroadcast(str(r.get("title"), ""), md),
                List.of(), List.of(), List.of(),
                str(r.get("ai_source"), "RULE_ENGINE"),
                str(r.get("created_by_name"), "管理员"),
                asDateTime(r.get("created_at"))
        );
    }

    private record BriefingContext(
            String scopeMarker,
            Long deptId,
            String deptName,
            String briefingType,
            String typeLabel,
            String month,
            String title,
            CockpitOverviewResponse overview,
            SalesRankingsResponse rankings,
            FinanceRiskResponse financeRisk,
            LossAttributionResponse lossAttr,
            RiskRadarResponse riskRadar,
            int todayRadarPings,
            List<RagCitationItem> citations,
            String promptPayload
    ) {}

    private BriefingContext buildBriefingContext(AuthPrincipal actor, BriefingGenerateRequest req) {
        Long deptId = req != null && req.deptId() != null && req.deptId() > 0 ? req.deptId() : null;
        // Store the entitlement set independently of a selected department. A manager
        // retaining the parent store must not reopen reports containing revoked children.
        var audience = resolveScopeFilter(actor, null).access(actor);
        var selection = deptId == null ? audience : resolveScopeFilter(actor, deptId).access(actor);
        String month = (req != null && req.month() != null && req.month().matches("\\d{4}-\\d{2}"))
                ? req.month() : LocalDate.now().format(DateTimeFormatter.ofPattern("yyyy-MM"));
        String type = (req != null && req.briefingType() != null && !req.briefingType().isBlank())
                ? req.briefingType().trim().toUpperCase(Locale.ROOT) : "MORNING";
        String typeLabel = switch (type) {
            case "EVENING" -> "晚会复盘简报";
            case "WEEKLY" -> "老板经营周报";
            default -> "早会 1 分钟冲刺简报";
        };

        CockpitOverviewResponse overview = cockpitService.overview(deptId, month);
        SalesRankingsResponse rankings = cockpitService.salesRankings("MONTH", month, deptId);
        FinanceRiskResponse finance = null;
        try { finance = cockpitService.financeRisk(); } catch (Exception ignored) {}
        LossAttributionResponse lossAttr = analyzeLossAttribution(deptId, month);
        RiskRadarResponse riskRadar = scanRiskRadar(deptId);

        int radarPings = management.recentPings(selection,
                LocalDateTime.now().minusHours(24));

        String deptName = overview != null && overview.activeDeptName() != null
                ? overview.activeDeptName() : resolveDeptName(actor.tenantId(), deptId);
        String todayStr = LocalDate.now().format(DateTimeFormatter.ofPattern("MM月dd日"));
        String title = todayStr + " · " + deptName + " · " + typeLabel;

        List<RagCitationItem> citations = citations(actor,
                "早晚会 案场转化 认购转签约 竞品价格抗性 回款风控", 2
        );

        StringBuilder payload = new StringBuilder();
        payload.append("简报类型：").append(typeLabel).append(" | 组织：当前授权范围").append(" | 周期：").append(month).append("\n");
        if (overview != null && overview.kpis() != null) {
            var k = overview.kpis();
            payload.append(String.format("当月签约 GMV：%s（目标达成 %s%%），认购 %d 套 / 签约 %d 套，实收回款 %s，带看 %d 组，在跟活跃客 %d 组（超期 %d 组）。\n",
                    formatWan(k.signedGmv()), k.achievementPct() != null ? k.achievementPct().toPlainString() : "0",
                    k.subscribedOrders(), k.signedOrders(),
                    formatWan(k.cashReceived()), k.periodVisits(), k.activeOpportunities(), k.overdueOpportunities()));
        }
        if (rankings != null && rankings.personalRankings() != null && !rankings.personalRankings().isEmpty()) {
            var top = rankings.personalRankings().get(0);
            payload.append("当月业绩第一名（签约 ")
                    .append(formatWan(top.signedGmv())).append(" / ").append(top.signedUnits()).append(" 套）。\n");
        }
        payload.append("近24小时公开海报/户型页访客雷达热度：").append(radarPings).append(" 次浏览。\n");
        payload.append("丢单与卡点归因：").append(lossAttr.executiveDiagnosis()).append("\n");
        payload.append("待核查经营预警：").append(riskRadar.alerts().size()).append(" 项。\n");
        if (!riskRadar.alerts().isEmpty()) {
            payload.append("待核查预警前3项：\n");
            for (int i = 0; i < Math.min(3, riskRadar.alerts().size()); i++) {
                var a = riskRadar.alerts().get(i);
                payload.append("- 风险等级 ").append(a.severity())
                        .append("，请在平台内核查原始记录。\n");
            }
        }
        String ragBlock = citations.isEmpty() ? "" : knowledgeRagBridge.formatPromptContext(citations);
        if (!ragBlock.isBlank()) payload.append("\n").append(ragBlock);

        return new BriefingContext(audience.scopeMarker(), deptId, deptName, type, typeLabel, month, title,
                overview, rankings, finance, lossAttr, riskRadar, radarPings, citations, payload.toString());
    }

    private String buildBriefingSystemPrompt(String typeLabel) {
        return "你是顶级房企营销总与门店店长的「AI 经营参谋」。请严格基于给定的真实经营数据撰写一份适合 1 分钟读完的《"
                + typeLabel + "》（Markdown 格式），要求数据准确、零空话、直接点名问题与可执行动作，结构清晰包含：\n"
                + "### 1. 核心业绩快报（目标进度与销冠标杆）\n"
                + "### 2. 今日转化卡点与丢单归因\n"
                + "### 3. 案场风控与合规督办红灯\n"
                + "### 4. 今日/本周必落地 3 项管理指令\n"
                + "总字数控制在 320~550 字之间，如引用合规/话术依据请标注 [1]。";
    }

    private String buildDeterministicBriefingMarkdown(BriefingContext ctx) {
        StringBuilder sb = new StringBuilder();
        sb.append("### 1. 核心业绩快报（").append(ctx.deptName).append(" · ").append(ctx.month).append("）\n");
        if (ctx.overview != null && ctx.overview.kpis() != null) {
            var k = ctx.overview.kpis();
            sb.append(String.format("- **签约进度**：当月签约 GMV **%s**（达成率 **%s%%**），签约 **%d 套** / 认购 **%d 套**，实收回款 **%s**。\n",
                    formatWan(k.signedGmv()), k.achievementPct() != null ? k.achievementPct().toPlainString() : "0",
                    k.signedOrders(), k.subscribedOrders(), formatWan(k.cashReceived())));
            sb.append(String.format("- **客源与带看**：活跃在跟客户 **%d 组**（超期未跟 **%d 组**），累计带看 **%d 组**；近 24 小时推广海报/公开户型页访客雷达触发 **%d 次**高热浏览。\n",
                    k.activeOpportunities(), k.overdueOpportunities(), k.periodVisits(), ctx.todayRadarPings));
        }
        if (ctx.rankings != null && ctx.rankings.personalRankings() != null && !ctx.rankings.personalRankings().isEmpty()) {
            var top = ctx.rankings.personalRankings().get(0);
            sb.append(String.format("- **标杆榜样**：当前销冠 **%s**（%s），签约 **%s**，建议早会分享核心逼定打法。\n",
                    top.userName(), top.deptName(), formatWan(top.signedGmv())));
        }

        sb.append("\n### 2. 转化卡点与丢单归因\n");
        sb.append("- ").append(ctx.lossAttr.executiveDiagnosis()).append("\n");
        if (!ctx.lossAttr.topDrivers().isEmpty()) {
            for (int i = 0; i < Math.min(2, ctx.lossAttr.topDrivers().size()); i++) {
                var d = ctx.lossAttr.topDrivers().get(i);
                sb.append(String.format("- **Top%d 卡点 · %s**（%d 组，占比 %.1f%%）：%s\n",
                        i + 1, d.label(), d.count(), d.sharePct(), d.correctivePlaybook()));
            }
        }

        sb.append("\n### 3. 案场风控与合规督办（健康度 ").append(ctx.riskRadar.healthScore()).append(" 分）\n");
        if (ctx.riskRadar.alerts().isEmpty()) {
            sb.append("- 本周期未检出飞单、撞单、刷跟进或超期占房红灯，团队纪律良好。\n");
        } else {
            for (int i = 0; i < Math.min(3, ctx.riskRadar.alerts().size()); i++) {
                var a = ctx.riskRadar.alerts().get(i);
                sb.append(String.format("- **[%s] %s**（%s · %s）：%s → *动作：%s*\n",
                        "HIGH".equals(a.severity()) ? "高危" : "中危",
                        a.title(), a.advisorName(), a.targetLabel(), a.evidence(), a.suggestedAction()));
            }
        }

        sb.append("\n### 4. 本日必落地管理指令\n");
        sb.append("1. **抢转化**：要求顾问在早会后 1 小时内优先联系近 24 小时访客雷达浏览客户与高意向已带看未认购客户。\n");
        sb.append("2. **清红灯**：对认购超 7 天未转签约与疑似撞单/飞单客户，今日 18:00 前由门店经理逐一复核闭环。\n");
        sb.append("3. **练话术**：结合企业知识库《销冠高成交逼定话术手册》[1]，抽查顾问在 AI 实战对练中的价格与噪音抗性通关分。");
        return sb.toString();
    }

    private ManagementBriefingResponse persistAndBuildBriefingResponse(
            AuthPrincipal actor, BriefingContext ctx, String markdown, String aiSource) {
        var current = resolveScopeFilter(actor, null).access(actor);
        if (!current.scopeMarker().equals(ctx.scopeMarker)) {
            throw new BizException("FORBIDDEN", "管理范围已变更，请重新生成简报");
        }
        Long id = null;
        try {
            var snapshot = toJsonSafe(Map.of(
                    "audience", ctx.scopeMarker,
                    "healthScore", ctx.riskRadar.healthScore(),
                    "highAlerts", ctx.riskRadar.highCount(),
                    "stalledOrLost", ctx.lossAttr.stalledOrLostCount(),
                    "radarPings", ctx.todayRadarPings));
            var data = new ReManagementAiMapper.Briefing(actor.tenantId(), ctx.deptId, truncate(ctx.deptName, 120),
                    ctx.briefingType, ctx.month, truncate(ctx.title, 190), markdown, snapshot, truncate(aiSource, 60),
                    actor.userId(), actor.username());
            var insert = new ReManagementAiMapper.BriefingInsert(data);
            management.insertBriefing(insert);
            id = insert.getId();
        } catch (Exception ex) {
            log.warn("persistManagementBriefing failed: {}", ex.getMessage());
        }

        List<String> highlights = new ArrayList<>();
        if (ctx.overview != null && ctx.overview.kpis() != null) {
            highlights.add("当月签约 GMV " + formatWan(ctx.overview.kpis().signedGmv())
                    + "（达成 " + ctx.overview.kpis().achievementPct() + "%）");
        }
        highlights.add("风控健康度 " + ctx.riskRadar.healthScore() + " 分（高危 " + ctx.riskRadar.highCount() + " 项）");
        highlights.add("24h 访客雷达触发 " + ctx.todayRadarPings + " 次浏览");

        List<String> urgentTodos = ctx.riskRadar.alerts().stream()
                .limit(3)
                .map(a -> a.title() + "（" + a.advisorName() + "）")
                .toList();

        return new ManagementBriefingResponse(
                id, ctx.deptId, ctx.deptName, ctx.briefingType, ctx.month, ctx.title,
                markdown, toWecomBroadcast(ctx.title, markdown),
                highlights, urgentTodos, ctx.citations, aiSource, actor.username(), LocalDateTime.now()
        );
    }

    private String toWecomBroadcast(String title, String markdown) {
        String plain = markdown == null ? "" : markdown
                .replaceAll("###\\s*", "\n【")
                .replaceAll("(?m)^【([^\\n]+)", "【$1】")
                .replace("**", "")
                .replace("*", "")
                .trim();
        return "📊 " + title + "\n" + plain + "\n\n—— 天枢房产 AI 经营参谋自动播报";
    }

    private static class DriverAccumulator {
        final String category;
        final String label;
        final String rootCause;
        final String playbook;
        int count = 0;
        BigDecimal gmv = BigDecimal.ZERO;
        final List<String> samples = new ArrayList<>();

        DriverAccumulator(String category, String label, String rootCause, String playbook) {
            this.category = category;
            this.label = label;
            this.rootCause = rootCause;
            this.playbook = playbook;
        }

        void add(String sampleName, BigDecimal est) {
            count++;
            gmv = gmv.add(est);
            if (samples.size() < 4 && sampleName != null && !sampleName.isBlank()) {
                samples.add(sampleName);
            }
        }
    }

    private void sendSse(SseEmitter emitter, String eventName, Object data) throws Exception {
        emitter.send(SseEmitter.event().name(eventName).data(objectMapper.writeValueAsString(data)));
    }

    private void sendSseQuietly(SseEmitter emitter, String eventName, Object data) {
        try { sendSse(emitter, eventName, data); } catch (Exception ignored) {}
    }

    private Map<String, Object> parseJsonObject(String raw) {
        if (raw == null) return null;
        String cleaned = raw.trim();
        if (cleaned.startsWith("```")) {
            int nl = cleaned.indexOf('\n');
            if (nl > 0) cleaned = cleaned.substring(nl + 1);
            if (cleaned.endsWith("```")) cleaned = cleaned.substring(0, cleaned.length() - 3);
            cleaned = cleaned.trim();
        }
        int s = cleaned.indexOf('{');
        int e = cleaned.lastIndexOf('}');
        if (s < 0 || e <= s) return null;
        try {
            return objectMapper.readValue(cleaned.substring(s, e + 1), new TypeReference<>() {});
        } catch (Exception ex) {
            return null;
        }
    }

    private String toJsonSafe(Object obj) {
        try { return objectMapper.writeValueAsString(obj); } catch (Exception e) { return "{}"; }
    }

    private static String formatWan(BigDecimal val) {
        if (val == null || val.compareTo(BigDecimal.ZERO) <= 0) return "¥0";
        if (val.compareTo(BigDecimal.valueOf(10000)) >= 0) {
            return "¥" + val.divide(BigDecimal.valueOf(10000), 1, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString() + "万";
        }
        return "¥" + val.setScale(0, RoundingMode.HALF_UP).toPlainString();
    }

    private static String str(Object v, String def) {
        if (v == null) return def;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? def : s;
    }

    private static Long asLong(Object v) {
        if (v == null) return null;
        if (v instanceof Number n) return n.longValue();
        try { return Long.parseLong(String.valueOf(v).trim()); } catch (Exception e) { return null; }
    }

    private static int asInt(Object v, int def) {
        if (v == null) return def;
        if (v instanceof Number n) return n.intValue();
        try { return (int) Double.parseDouble(String.valueOf(v).trim()); } catch (Exception e) { return def; }
    }

    private static BigDecimal asDecimal(Object v) {
        if (v == null) return null;
        if (v instanceof BigDecimal b) return b;
        if (v instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        try { return new BigDecimal(String.valueOf(v).trim().replace(",", "")); } catch (Exception e) { return null; }
    }

    private static LocalDateTime asDateTime(Object v) {
        if (v == null) return null;
        if (v instanceof LocalDateTime ldt) return ldt;
        if (v instanceof Timestamp ts) return ts.toLocalDateTime();
        return null;
    }

    private static List<String> toStringList(Object v) {
        if (!(v instanceof List<?> list)) return List.of();
        List<String> out = new ArrayList<>();
        for (Object item : list) {
            if (item != null && !String.valueOf(item).isBlank()) out.add(String.valueOf(item).trim());
        }
        return out;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        String t = s.trim();
        return t.length() <= max ? t : t.substring(0, max);
    }
}
