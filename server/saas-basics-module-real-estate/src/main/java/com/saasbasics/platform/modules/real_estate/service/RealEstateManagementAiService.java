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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.PreparedStatement;
import java.sql.Statement;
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

    private final JdbcTemplate jdbcTemplate;
    private final RealEstateOperationsService operationsService;
    private final RealEstateManagementCockpitService cockpitService;
    private final RealEstateKnowledgeRagBridge knowledgeRagBridge;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateManagementAiService(
            JdbcTemplate jdbcTemplate,
            RealEstateOperationsService operationsService,
            RealEstateManagementCockpitService cockpitService,
            RealEstateKnowledgeRagBridge knowledgeRagBridge,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.operationsService = operationsService;
        this.cockpitService = cockpitService;
        this.knowledgeRagBridge = knowledgeRagBridge;
        this.aiGatewayProvider = aiGatewayProvider;
        this.objectMapper = objectMapper;
    }

    private AuthPrincipal requireActor() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null) {
            throw new BizException("UNAUTHORIZED", "请先登录");
        }
        return p;
    }

    private boolean isCompanyAdmin(AuthPrincipal p) {
        if ("SUPER_ADMIN".equalsIgnoreCase(p.userType()) || "TENANT_ADMIN".equalsIgnoreCase(p.userType())
                || "admin".equalsIgnoreCase(p.username())) {
            return true;
        }
        List<String> perms = p.permissions();
        return perms != null && perms.stream().anyMatch(x ->
                "*".equals(x) || "*:*:*".equals(x) || "biz_real_estate:governance".equals(x));
    }

    private record ScopeFilter(boolean all, List<Long> deptIds, String scopeLabel) {}

    private ScopeFilter resolveScopeFilter(AuthPrincipal actor, Long requestedDeptId) {
        RealEstateOperationsService.Scope sc = operationsService.scope(actor);
        boolean all = sc.all() || isCompanyAdmin(actor);
        List<Long> allowedDepts = sc.departments() != null ? sc.departments() : List.of();
        if (requestedDeptId != null && requestedDeptId > 0) {
            if (!all && !allowedDepts.contains(requestedDeptId)) {
                throw new BizException("FORBIDDEN", "无权查看非管辖组织的管理 AI 分析");
            }
            List<Long> subtree = collectSubtreeDeptIds(actor.tenantId(), requestedDeptId);
            String name = resolveDeptName(actor.tenantId(), requestedDeptId);
            return new ScopeFilter(false, subtree, name);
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
        List<Map<String, Object>> allDepts = jdbcTemplate.queryForList(
                "SELECT id, parent_id FROM iam_department WHERE tenant_id = ? AND deleted = 0",
                tenantId
        );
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
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT dept_name FROM iam_department WHERE tenant_id = ? AND id = ? AND deleted = 0 LIMIT 1",
                tenantId, deptId
        );
        return rows.isEmpty() ? ("部门 #" + deptId) : str(rows.get(0).get("dept_name"), "部门 #" + deptId);
    }

    private void appendScopeClause(StringBuilder sql, List<Object> args, ScopeFilter sf, String deptAlias, String userAlias, AuthPrincipal actor) {
        if (sf.all()) return;
        if (sf.deptIds().size() == 1 && sf.deptIds().get(0) == -1L) {
            sql.append(" AND ").append(userAlias).append(" = ? ");
            args.add(actor.userId());
            return;
        }
        sql.append(" AND (").append(deptAlias).append(" IN (");
        for (int i = 0; i < sf.deptIds().size(); i++) {
            if (i > 0) sql.append(",");
            sql.append("?");
            args.add(sf.deptIds().get(i));
        }
        sql.append(") OR ").append(userAlias).append(" = ?) ");
        args.add(actor.userId());
    }

    // ==================== 1. 丢单与转化卡点 AI 归因分析 ====================

    public LossAttributionResponse analyzeLossAttribution(Long deptId, String rawMonth) {
        AuthPrincipal actor = requireActor();
        String month = (rawMonth != null && rawMonth.matches("\\d{4}-\\d{2}"))
                ? rawMonth : LocalDate.now().format(DateTimeFormatter.ofPattern("yyyy-MM"));
        ScopeFilter sf = resolveScopeFilter(actor, deptId);

        StringBuilder oppSql = new StringBuilder(
                "SELECT o.id, o.title, o.stage, o.intent_level, o.budget_max, o.blockers_text, " +
                        "o.competing_projects_json, o.owner_user_name, o.updated_at, " +
                        "(SELECT COUNT(*) FROM biz_re_visit_appointment v WHERE v.tenant_id = o.tenant_id AND v.opportunity_id = o.id AND v.status = 'COMPLETED') AS visit_cnt, " +
                        "(SELECT MAX(f.occurred_at) FROM biz_re_follow_up f WHERE f.tenant_id = o.tenant_id AND f.opportunity_id = o.id) AS last_fu_at " +
                        "FROM biz_re_opportunity o WHERE o.tenant_id = ? AND o.deleted = 0 "
        );
        List<Object> args = new ArrayList<>();
        args.add(actor.tenantId());
        appendScopeClause(oppSql, args, sf, "o.dept_id", "o.owner_user_id", actor);
        oppSql.append(" ORDER BY o.updated_at DESC LIMIT 300");

        List<Map<String, Object>> opps = jdbcTemplate.queryForList(oppSql.toString(), args.toArray());

        Map<String, DriverAccumulator> buckets = new LinkedHashMap<>();
        buckets.put("PRICE_BUDGET", new DriverAccumulator("PRICE_BUDGET", "价格总价偏高 / 首付月供抗性",
                "客户普遍将总价与周边竞品直接对比，顾问未能有效用30年月供摊薄与高得房率折算化解。",
                "统一案场《30年月供算账+得房率实得面积对比卡》，重点培训15%最低首付+组合贷方案。"));
        buckets.put("COMPETITOR_INTERCEPT", new DriverAccumulator("COMPETITOR_INTERCEPT", "竞品楼盘分流与渠道截胡",
                "多组意向客户同时对比周边竞品，未及时锁定15天报备与差异化产品价值锚点。",
                "对有竞品对比记录的客户48小时内强制发起经理协助复访，发送《两盘优劣实话对比卡》。"));
        buckets.put("SLOW_FOLLOW_UP", new DriverAccumulator("SLOW_FOLLOW_UP", "带看后跟进断档 / 响应延迟",
                "客户带看或建档后超7天无有效推进，黄金72小时转化窗口冷却导致自然流失。",
                "启用每日早会超期客户点名机制，对带看后48小时未写深度跟进的顾问自动派发主管督办。"));
        buckets.put("PRODUCT_OBJECTION", new DriverAccumulator("PRODUCT_OBJECTION", "户型/楼层/噪音/学区顾虑未闭环",
                "客户对临路噪音、朝向采光或学区划片存在顾虑，顾问仅口头解释缺乏实景视频与官方依据。",
                "案场标准化沉淀三玻两腔隔音实测视频、官方划片文件与中庭安静备选房源清单。"));
        buckets.put("FAMILY_DECISION", new DriverAccumulator("FAMILY_DECISION", "关键决策人（配偶/父母）未触达",
                "单人看房后「回家商量」失联，缺乏面向家庭决策人的可视化算价与户型对比材料。",
                "强制落地「家庭一页决策算价海报+公开户型分享页」转发动作，通过访客雷达捕捉家属打开时机二次邀约。"));

        int stalledOrLost = 0;
        int visitedNotSub = 0;
        BigDecimal atRiskGmv = BigDecimal.ZERO;
        LocalDateTime sevenDaysAgo = LocalDateTime.now().minusDays(7);

        for (Map<String, Object> o : opps) {
            String stage = str(o.get("stage"), "NEW").toUpperCase(Locale.ROOT);
            boolean signed = "SIGNED".equals(stage) || "DEAL".equals(stage) || "SUBSCRIBED".equals(stage);
            int visits = asInt(o.get("visit_cnt"), 0);
            LocalDateTime lastFu = asDateTime(o.get("last_fu_at"));
            LocalDateTime updatedAt = asDateTime(o.get("updated_at"));
            boolean isLost = "LOST".equals(stage) || "CLOSED".equals(stage) || "INVALID".equals(stage);
            boolean isStalled = !signed && ((lastFu != null && lastFu.isBefore(sevenDaysAgo))
                    || (lastFu == null && updatedAt != null && updatedAt.isBefore(sevenDaysAgo)));

            if (visits > 0 && !signed) visitedNotSub++;
            if (!isLost && !isStalled && (visits == 0 || signed)) continue;

            stalledOrLost++;
            BigDecimal estPrice = asDecimal(o.get("budget_max"));
            if (estPrice == null || estPrice.compareTo(BigDecimal.ZERO) <= 0) {
                estPrice = BigDecimal.valueOf(2_200_000L);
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
            if (isStalled || !matched) {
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

        List<RagCitationItem> ragCitations = knowledgeRagBridge.retrieve(
                actor.tenantId(), actor.userId(),
                "竞品价格抗性拆解 销冠逼定 丢单复盘 首付政策", 3
        );

        String topLabel = topDrivers.isEmpty() ? "当前无明显流失堆积" : topDrivers.get(0).label();
        String executiveDiagnosis = topDrivers.isEmpty()
                ? sf.scopeLabel() + "当前在跟客户推进节奏整体健康，未发现大面积停滞或丢单堆积，建议继续紧盯高意向带看转认购。"
                : String.format("在 %s 共扫描 %d 组客户，识别出 %d 组停滞/流失风险客户（其中已带看未转认购 %d 组，潜在风险货值约 %s）。首要卡点集中在【%s】（占比 %.1f%%），建议管理层聚焦话术统一与带看后48小时强督办。",
                sf.scopeLabel(), opps.size(), stalledOrLost, visitedNotSub, formatWan(atRiskGmv), topLabel, topDrivers.get(0).sharePct());

        List<String> mgmtActions = List.of(
                "明日早会抽查 Top3 停滞高意向客户录音与微信记录，现场演练「30年月供算账+得房率对比」反杀话术",
                "对所有「已带看未认购」客户强制在 48 小时内发送公开户型算价海报，依据访客雷达打开热力安排店长助谈",
                "针对超 7 天零有效跟进客户执行 24 小时倒计时提醒，到期仍无推进自动释放公海激活团队流转"
        );
        String aiSource = ragCitations.isEmpty() ? "RULE_ANALYTICS" : "RAG_RULE_ANALYTICS";

        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null && gateway.hasUsableModel() && !topDrivers.isEmpty()) {
            try {
                String ragCtx = knowledgeRagBridge.formatPromptContext(ragCitations);
                String driverText = topDrivers.stream()
                        .map(d -> d.label() + "：" + d.count() + "组(" + d.sharePct() + "%)，潜在货值" + formatWan(d.estimatedLostGmv()))
                        .reduce((a, b) -> a + "\n" + b).orElse("");
                String sys = """
你是房企营销总专属的「AI 经营归因参谋」。基于真实丢单与卡点统计数据及企业知识库依据，输出严格合法 JSON（不要 Markdown 代码块）：
{
  "executiveDiagnosis": "80~140字的犀利管理层诊断结论，直指核心症结与货值损失风险",
  "managementActions": ["本周可落地管理动作1", "本周可落地管理动作2", "本周可落地管理动作3"]
}
""";
                String usr = "统计周期：" + month + " | 组织范围：" + sf.scopeLabel()
                        + "\n扫描商机数：" + opps.size() + " | 停滞/流失数：" + stalledOrLost
                        + " | 已带看未转认购：" + visitedNotSub + " | 风险货值：" + formatWan(atRiskGmv)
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
                atRiskGmv, executiveDiagnosis, topDrivers, mgmtActions, ragCitations, aiSource, LocalDateTime.now()
        );
    }

    // ==================== 2. 异常风控与疑似飞单/撞单/注水雷达 ====================

    public RiskRadarResponse scanRiskRadar(Long deptId) {
        AuthPrincipal actor = requireActor();
        ScopeFilter sf = resolveScopeFilter(actor, deptId);
        List<RiskAlertItem> alerts = new ArrayList<>();

        // Rule A: 疑似飞单/私单高危预警（带看 >= 2 次且高意向，但超 14 天无跟进或标记 LOST/INVALID）
        StringBuilder flySql = new StringBuilder(
                "SELECT o.id, o.title, o.owner_user_name, o.stage, o.intent_level, " +
                        "COUNT(v.id) AS visit_cnt, " +
                        "(SELECT MAX(f.occurred_at) FROM biz_re_follow_up f WHERE f.tenant_id = o.tenant_id AND f.opportunity_id = o.id) AS last_fu " +
                        "FROM biz_re_opportunity o " +
                        "JOIN biz_re_visit_appointment v ON v.tenant_id = o.tenant_id AND v.opportunity_id = o.id AND v.status = 'COMPLETED' " +
                        "WHERE o.tenant_id = ? AND o.deleted = 0 AND o.stage NOT IN ('SUBSCRIBED','SIGNED','DEAL') "
        );
        List<Object> flyArgs = new ArrayList<>();
        flyArgs.add(actor.tenantId());
        appendScopeClause(flySql, flyArgs, sf, "o.dept_id", "o.owner_user_id", actor);
        flySql.append(" GROUP BY o.id, o.title, o.owner_user_name, o.stage, o.intent_level HAVING COUNT(v.id) >= 2 LIMIT 10");

        LocalDateTime fourteenDaysAgo = LocalDateTime.now().minusDays(14);
        for (Map<String, Object> r : jdbcTemplate.queryForList(flySql.toString(), flyArgs.toArray())) {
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
        StringBuilder dupSql = new StringBuilder(
                "SELECT fm.mobile_hash, MAX(fm.mobile_masked) AS mobile_masked, " +
                        "COUNT(DISTINCT o.id) AS opp_cnt, COUNT(DISTINCT o.owner_user_id) AS owner_cnt, " +
                        "GROUP_CONCAT(DISTINCT COALESCE(o.owner_user_name, '顾问') SEPARATOR ' / ') AS owners, " +
                        "MIN(o.id) AS sample_opp_id " +
                        "FROM biz_re_opportunity o " +
                        "JOIN biz_re_family_member fm ON fm.tenant_id = o.tenant_id AND fm.family_id = o.family_id AND fm.deleted = 0 " +
                        "WHERE o.tenant_id = ? AND o.deleted = 0 AND o.in_pool = 0 " +
                        "AND o.stage NOT IN ('SIGNED','DEAL','LOST','CLOSED') " +
                        "AND fm.mobile_hash IS NOT NULL AND fm.mobile_hash <> '' "
        );
        List<Object> dupArgs = new ArrayList<>();
        dupArgs.add(actor.tenantId());
        appendScopeClause(dupSql, dupArgs, sf, "o.dept_id", "o.owner_user_id", actor);
        dupSql.append(" GROUP BY fm.mobile_hash HAVING COUNT(DISTINCT o.owner_user_id) >= 2 LIMIT 10");

        for (Map<String, Object> r : jdbcTemplate.queryForList(dupSql.toString(), dupArgs.toArray())) {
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
        StringBuilder spamSql = new StringBuilder(
                "SELECT f.operator_user_id, MAX(f.operator_user_name) AS advisor_name, COUNT(*) AS short_cnt " +
                        "FROM biz_re_follow_up f " +
                        "JOIN biz_re_opportunity o ON o.id = f.opportunity_id AND o.tenant_id = f.tenant_id " +
                        "WHERE f.tenant_id = ? AND f.occurred_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) " +
                        "AND CHAR_LENGTH(TRIM(COALESCE(f.quote_or_summary, ''))) <= 8 "
        );
        List<Object> spamArgs = new ArrayList<>();
        spamArgs.add(actor.tenantId());
        appendScopeClause(spamSql, spamArgs, sf, "o.dept_id", "o.owner_user_id", actor);
        spamSql.append(" GROUP BY f.operator_user_id HAVING COUNT(*) >= 3 LIMIT 8");

        for (Map<String, Object> r : jdbcTemplate.queryForList(spamSql.toString(), spamArgs.toArray())) {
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
        StringBuilder signSql = new StringBuilder(
                "SELECT ord.id, ord.order_no, ord.agreed_total_price, ord.subscribed_at, o.owner_user_name, o.title " +
                        "FROM biz_re_order ord " +
                        "JOIN biz_re_opportunity o ON o.id = ord.opportunity_id AND o.tenant_id = ord.tenant_id " +
                        "WHERE ord.tenant_id = ? AND ord.deleted = 0 AND ord.order_status = 'SUBSCRIBED' " +
                        "AND ord.subscribed_at IS NOT NULL AND ord.subscribed_at < DATE_SUB(NOW(), INTERVAL 7 DAY) "
        );
        List<Object> signArgs = new ArrayList<>();
        signArgs.add(actor.tenantId());
        appendScopeClause(signSql, signArgs, sf, "o.dept_id", "o.owner_user_id", actor);
        signSql.append(" ORDER BY ord.subscribed_at ASC LIMIT 8");

        for (Map<String, Object> r : jdbcTemplate.queryForList(signSql.toString(), signArgs.toArray())) {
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
        StringBuilder paySql = new StringBuilder(
                "SELECT ps.id, ps.order_id, ps.phase_kind, ps.due_date, (ps.due_amount - ps.paid_amount) AS unpaid, " +
                        "ord.order_no, o.owner_user_name " +
                        "FROM biz_re_payment_schedule ps " +
                        "JOIN biz_re_order ord ON ord.id = ps.order_id AND ord.tenant_id = ps.tenant_id AND ord.deleted = 0 " +
                        "JOIN biz_re_opportunity o ON o.id = ord.opportunity_id AND o.tenant_id = ord.tenant_id " +
                        "WHERE ps.tenant_id = ? AND ps.status IN ('PENDING','PARTIAL') AND ps.due_date < CURDATE() " +
                        "AND (ps.due_amount - ps.paid_amount) > 0 "
        );
        List<Object> payArgs = new ArrayList<>();
        payArgs.add(actor.tenantId());
        appendScopeClause(paySql, payArgs, sf, "o.dept_id", "o.owner_user_id", actor);
        paySql.append(" ORDER BY ps.due_date ASC LIMIT 8");

        for (Map<String, Object> r : jdbcTemplate.queryForList(paySql.toString(), payArgs.toArray())) {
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

        List<RagCitationItem> citations = knowledgeRagBridge.retrieve(
                actor.tenantId(), actor.userId(),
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

        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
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
                AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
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
        StringBuilder sql = new StringBuilder(
                "SELECT id, dept_id, dept_name, briefing_type, period_label, title, ai_source, created_by_name, created_at " +
                        "FROM biz_re_mgmt_ai_briefing WHERE tenant_id = ? "
        );
        List<Object> args = new ArrayList<>();
        args.add(actor.tenantId());
        if (deptId != null && deptId > 0) {
            sql.append("AND dept_id = ? ");
            args.add(deptId);
        }
        sql.append("ORDER BY id DESC LIMIT 12");
        List<BriefingHistoryItem> out = new ArrayList<>();
        for (Map<String, Object> r : jdbcTemplate.queryForList(sql.toString(), args.toArray())) {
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
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM biz_re_mgmt_ai_briefing WHERE tenant_id = ? AND id = ? LIMIT 1",
                actor.tenantId(), briefingId
        );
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
        Long deptId = req != null ? req.deptId() : null;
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

        int radarPings = 0;
        try {
            Integer cnt = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_re_share_visit_log WHERE tenant_id = ? AND visited_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)",
                    Integer.class, actor.tenantId()
            );
            radarPings = cnt != null ? cnt : 0;
        } catch (Exception ignored) {}

        String deptName = overview != null && overview.activeDeptName() != null
                ? overview.activeDeptName() : resolveDeptName(actor.tenantId(), deptId);
        String todayStr = LocalDate.now().format(DateTimeFormatter.ofPattern("MM月dd日"));
        String title = todayStr + " · " + deptName + " · " + typeLabel;

        List<RagCitationItem> citations = knowledgeRagBridge.retrieve(
                actor.tenantId(), actor.userId(),
                "早晚会 案场转化 认购转签约 竞品价格抗性 回款风控", 2
        );

        StringBuilder payload = new StringBuilder();
        payload.append("简报类型：").append(typeLabel).append(" | 组织：").append(deptName).append(" | 周期：").append(month).append("\n");
        if (overview != null && overview.kpis() != null) {
            var k = overview.kpis();
            payload.append(String.format("当月签约 GMV：%s（目标达成 %s%%），认购 %d 套 / 签约 %d 套，实收回款 %s，带看 %d 组，在跟活跃客 %d 组（超期 %d 组）。\n",
                    formatWan(k.signedGmv()), k.achievementPct() != null ? k.achievementPct().toPlainString() : "0",
                    k.subscribedOrders(), k.signedOrders(),
                    formatWan(k.cashReceived()), k.periodVisits(), k.activeOpportunities(), k.overdueOpportunities()));
        }
        if (rankings != null && rankings.personalRankings() != null && !rankings.personalRankings().isEmpty()) {
            var top = rankings.personalRankings().get(0);
            payload.append("当月销冠：").append(top.userName()).append("（").append(top.deptName()).append("，签约 ")
                    .append(formatWan(top.signedGmv())).append(" / ").append(top.signedUnits()).append(" 套）。\n");
        }
        payload.append("近24小时公开海报/户型页访客雷达热度：").append(radarPings).append(" 次浏览。\n");
        payload.append("丢单与卡点归因：").append(lossAttr.executiveDiagnosis()).append("\n");
        payload.append("异常风控雷达：").append(riskRadar.summaryHeadline()).append("\n");
        if (!riskRadar.alerts().isEmpty()) {
            payload.append("重点高危预警前3项：\n");
            for (int i = 0; i < Math.min(3, riskRadar.alerts().size()); i++) {
                var a = riskRadar.alerts().get(i);
                payload.append("- [").append(a.severity()).append("] ").append(a.title())
                        .append("（").append(a.advisorName()).append(" · ").append(a.targetLabel()).append("）：")
                        .append(a.evidence()).append("\n");
            }
        }
        String ragBlock = knowledgeRagBridge.formatPromptContext(citations);
        if (!ragBlock.isBlank()) payload.append("\n").append(ragBlock);

        return new BriefingContext(deptId, deptName, type, typeLabel, month, title,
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
        Long id = null;
        try {
            KeyHolder kh = new GeneratedKeyHolder();
            jdbcTemplate.update(con -> {
                PreparedStatement ps = con.prepareStatement(
                        "INSERT INTO biz_re_mgmt_ai_briefing " +
                                "(tenant_id, dept_id, dept_name, briefing_type, period_label, title, content_markdown, metrics_snapshot_json, ai_source, created_by, created_by_name) " +
                                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        Statement.RETURN_GENERATED_KEYS
                );
                ps.setLong(1, actor.tenantId());
                if (ctx.deptId != null) ps.setLong(2, ctx.deptId); else ps.setNull(2, java.sql.Types.BIGINT);
                ps.setString(3, truncate(ctx.deptName, 120));
                ps.setString(4, ctx.briefingType);
                ps.setString(5, ctx.month);
                ps.setString(6, truncate(ctx.title, 190));
                ps.setString(7, markdown);
                ps.setString(8, toJsonSafe(Map.of(
                        "healthScore", ctx.riskRadar.healthScore(),
                        "highAlerts", ctx.riskRadar.highCount(),
                        "stalledOrLost", ctx.lossAttr.stalledOrLostCount(),
                        "radarPings", ctx.todayRadarPings
                )));
                ps.setString(9, truncate(aiSource, 60));
                ps.setLong(10, actor.userId());
                ps.setString(11, actor.username());
                return ps;
            }, kh);
            Number k = kh.getKey();
            if (k != null) id = k.longValue();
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
