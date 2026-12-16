package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityCreateRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityDetailResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorAiMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 置业顾问侧「一句话/语音 → Tool-Calling 自主执行 Agent」：
 * 1) plan(instruction, opportunityId): 解析自然语言意图（大模型结构化 Tool-Calling + 中文规则 NLU 兜底），
 *    自动匹配租户内真实客户、可售房源、项目与企业知识库 RAG 政策依据，生成可勾选/可编辑的多步动作草案。
 * 2) execute(planId, actions): 顾问点击「一键确认执行」后，按依赖顺序事务调用真实领域服务落库
 *    （建客 -> 改预算/意向 -> 写跟进 -> 约带看 -> 建待办），并保留全链路审计回执与跳转路径。
 */
@Service
public class RealEstateAdvisorAgentService {

    private static final Logger log = LoggerFactory.getLogger(RealEstateAdvisorAgentService.class);

    private static final Pattern MOBILE_PATTERN = Pattern.compile("(1[3-9]\\d{9})");
    private static final Pattern BUDGET_RANGE_PATTERN = Pattern.compile("(\\d{2,4}(?:\\.\\d)?)\\s*(?:[-~到至])\\s*(\\d{2,4}(?:\\.\\d)?)\\s*万");
    private static final Pattern BUDGET_SINGLE_PATTERN = Pattern.compile("(?:预算|总价|提到|加到|大概|大约|左右|以内|以下)?\\s*(\\d{2,4}(?:\\.\\d)?)\\s*万");
    private static final Pattern AREA_PATTERN = Pattern.compile("(\\d{2,3}(?:\\.\\d)?)\\s*(?:㎡|平|平米|平方)");
    private static final Pattern NAME_PATTERN = Pattern.compile("([\\u4e00-\\u9fa5]{1,3}(?:先生|女士|总|哥|姐|太太|阿姨|叔叔))");
    private static final Pattern HOUR_PATTERN = Pattern.compile("(上午|早上|中午|下午|晚上|傍晚)?\\s*(\\d{1,2})\\s*(?:点|时)(半|30分?)?");

    private final JdbcTemplate jdbcTemplate;
    private final ReAdvisorAiMapper advisorMapper;
    private final RealEstateOperationsService operationsService;
    private final RealEstateOpportunityService opportunityService;
    private final RealEstateFollowUpAndVisitService followUpAndVisitService;
    private final RealEstateKnowledgeRagBridge knowledgeRagBridge;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateAdvisorAgentService(
            JdbcTemplate jdbcTemplate,
            ReAdvisorAiMapper advisorMapper,
            RealEstateOperationsService operationsService,
            RealEstateOpportunityService opportunityService,
            RealEstateFollowUpAndVisitService followUpAndVisitService,
            RealEstateKnowledgeRagBridge knowledgeRagBridge,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.advisorMapper = advisorMapper;
        this.operationsService = operationsService;
        this.opportunityService = opportunityService;
        this.followUpAndVisitService = followUpAndVisitService;
        this.knowledgeRagBridge = knowledgeRagBridge;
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

    private boolean isCompanyAdmin(AuthPrincipal p) {
        if ("SUPER_ADMIN".equalsIgnoreCase(p.userType()) || "TENANT_ADMIN".equalsIgnoreCase(p.userType())
                || "admin".equalsIgnoreCase(p.username())) {
            return true;
        }
        List<String> perms = p.permissions();
        return perms != null && perms.stream().anyMatch(x ->
                "*".equals(x) || "*:*:*".equals(x) || "biz_real_estate:governance".equals(x));
    }

    private List<Map<String, Object>> listScopedOpportunities(AuthPrincipal actor) {
        RealEstateOperationsService.Scope sc = operationsService.scope(actor);
        boolean scopeAll = sc.all() || isCompanyAdmin(actor);
        List<Long> deptIds = (!scopeAll && sc.departments() != null) ? sc.departments() : List.of();
        return advisorMapper.listScopedActiveOpportunities(actor.tenantId(), actor.userId(), scopeAll, deptIds);
    }

    public AgentPlanResponse plan(AgentPlanRequest req) {
        AuthPrincipal actor = requireActor();
        if (req == null || req.instruction() == null || req.instruction().isBlank()) {
            throw new BizException("BAD_REQUEST", "请输入自然语言指令，例如：张先生预算提到220万，周六下午3点看118平三房");
        }
        String instruction = req.instruction().trim();

        // 1. 检索企业房产知识库 RAG 依据
        List<RagCitationItem> ragCitations = knowledgeRagBridge.retrieve(actor.tenantId(), actor.userId(), instruction, 3);

        // 2. 加载顾问可见范围内的活跃客户与项目清单用于精准消歧
        List<Map<String, Object>> scopedOpps = listScopedOpportunities(actor);
        List<Map<String, Object>> activeProjects = jdbcTemplate.queryForList(
                "SELECT id, project_code, project_name, city, district FROM biz_re_project " +
                        "WHERE tenant_id = ? AND deleted = 0 ORDER BY id ASC LIMIT 30",
                actor.tenantId()
        );

        // 3. 解析客户归属（优先显式 opportunityId -> 姓名/手机号匹配 -> 新建客户）
        Map<String, Object> resolvedOpp = null;
        if (req.opportunityId() != null) {
            resolvedOpp = advisorMapper.findOpportunityDetail(actor.tenantId(), req.opportunityId());
        }
        String extractedName = extractName(instruction);
        String extractedMobile = extractMobile(instruction);
        if (resolvedOpp == null) {
            resolvedOpp = matchOpportunityFromInstruction(scopedOpps, instruction, extractedName, extractedMobile);
        }

        Long resolvedOppId = resolvedOpp != null
                ? (asLong(resolvedOpp.get("id")) != null ? asLong(resolvedOpp.get("id")) : asLong(resolvedOpp.get("opportunity_id")))
                : null;
        String resolvedCustomerName = resolvedOpp != null
                ? str(resolvedOpp.get("customer_name"), str(resolvedOpp.get("title"), "客户"))
                : (extractedName != null ? extractedName : "新意向客户");

        // 4. 解析结构化需求参数（预算、面积、居室、项目、日期时间、意图动作）
        BigDecimal[] budgetPair = extractBudgetRangeYuan(instruction);
        BigDecimal budgetMin = budgetPair[0];
        BigDecimal budgetMax = budgetPair[1];
        if (budgetMax == null && resolvedOpp != null) {
            budgetMax = asDecimal(resolvedOpp.get("budget_max"));
        }
        if (budgetMin == null && resolvedOpp != null) {
            budgetMin = asDecimal(resolvedOpp.get("budget_min"));
        }

        BigDecimal targetArea = extractAreaSqm(instruction);
        String targetLayoutKeyword = extractLayoutKeyword(instruction);
        Map<String, Object> matchedProject = matchProjectFromInstruction(activeProjects, instruction);
        LocalDateTime targetDateTime = extractDateTime(instruction);

        boolean wantsCreateCustomer = resolvedOppId == null && (
                instruction.contains("新建") || instruction.contains("录客") || instruction.contains("建档")
                        || extractedMobile != null || extractedName != null
        );
        boolean wantsUpdateBudgetOrReq = (budgetPair[0] != null || budgetPair[1] != null
                || instruction.contains("预算") || instruction.contains("更新") || instruction.contains("调整") || instruction.contains("改成"));
        boolean wantsFollowUp = instruction.contains("跟进") || instruction.contains("刚说") || instruction.contains("微信说")
                || instruction.contains("电话") || instruction.contains("记录") || instruction.contains("担心") || instruction.contains("反馈");
        boolean wantsVisit = instruction.contains("带看") || instruction.contains("看房") || instruction.contains("复看")
                || instruction.contains("约看") || instruction.contains("实地") || instruction.contains("到访")
                || (matchedProject != null && targetDateTime != null);
        boolean wantsPlan = instruction.contains("计划") || instruction.contains("待办") || instruction.contains("提醒")
                || instruction.contains("回访") || instruction.contains("日程") || targetDateTime != null;
        if (!wantsCreateCustomer && !wantsUpdateBudgetOrReq && !wantsFollowUp && !wantsVisit && !wantsPlan) {
            wantsFollowUp = resolvedOppId != null;
            wantsPlan = true;
        }

        // 5. 实时匹配可售房源 Top 3（结合项目、预算、面积、居室）
        List<AgentMatchedUnit> matchedUnits = queryMatchingAvailableUnits(
                actor.tenantId(),
                matchedProject != null ? asLong(matchedProject.get("id")) : null,
                budgetMax,
                targetArea,
                targetLayoutKeyword
        );
        AgentMatchedUnit topUnit = matchedUnits.isEmpty() ? null : matchedUnits.get(0);
        if (matchedProject == null && topUnit != null) {
            for (Map<String, Object> p : activeProjects) {
                if (Objects.equals(asLong(p.get("id")), topUnit.projectId())) {
                    matchedProject = p;
                    break;
                }
            }
        }

        // 6. 尝试使用真实 LLM 优化动作摘要与确认微信话术（无 Key 时规则引擎完整生成）
        String aiSource = ragCitations.isEmpty() ? "RULE_AGENT" : "RAG_RULE_AGENT";
        String intentSummary = buildDefaultIntentSummary(
                resolvedCustomerName, wantsCreateCustomer, budgetPair[1], targetDateTime, matchedProject, topUnit
        );
        String draftWechat = buildDefaultWechatDraft(
                resolvedCustomerName, targetDateTime, matchedProject, topUnit, ragCitations, instruction
        );
        String followUpSummary = buildDefaultFollowUpSummary(instruction, budgetPair[1], matchedProject, topUnit);

        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null && gateway.hasUsableModel()) {
            try {
                String ragCtx = knowledgeRagBridge.formatPromptContext(ragCitations);
                String unitsDesc = matchedUnits.stream()
                        .map(u -> u.projectName() + " " + u.unitLabel() + "（" + u.layoutText() + " " + u.areaSqm() + "㎡，总价" + formatWan(u.totalPrice()) + "）")
                        .reduce((a, b) -> a + "；" + b).orElse("暂无精确匹配房源");
                String sys = """
你是房产置业顾问的「AI 指令编排助手」。根据顾问的一句话指令、已匹配到的真实房源与企业知识库 RAG 依据，输出严格合法 JSON（不要 Markdown 代码块）：
{
  "intentSummary": "一句话概括即将执行的连环动作（40字以内）",
  "followUpSummary": "专业简洁的 CRM 跟进记录摘要（50~110字）",
  "draftWechatReply": "可直接发给客户的微信确认/回应消息（70~140字，自然亲切；引用政策请标[1]）",
  "planTitle": "简明待办日程标题（25字以内）"
}
""";
                String usr = "顾问指令：" + instruction + "\n客户：" + resolvedCustomerName
                        + "\n匹配可售房源：" + unitsDesc
                        + (targetDateTime != null ? "\n识别时间：" + targetDateTime.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")) : "")
                        + (ragCtx.isBlank() ? "" : "\n\n" + ragCtx);
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "RE_ADVISOR_AGENT_PLAN",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", usr)
                        ),
                        0.25
                ));
                Map<String, Object> parsed = parseJsonObject(out != null ? out.reply() : null);
                if (parsed != null && !parsed.isEmpty()) {
                    aiSource = (ragCitations.isEmpty() ? "LLM_AGENT:" : "RAG+LLM_AGENT:") + str(out.modelId(), "LLM");
                    intentSummary = str(parsed.get("intentSummary"), intentSummary);
                    followUpSummary = str(parsed.get("followUpSummary"), followUpSummary);
                    draftWechat = str(parsed.get("draftWechatReply"), draftWechat);
                }
            } catch (Exception ex) {
                log.warn("Advisor agent LLM polish failed, using deterministic agent: {}", ex.getMessage());
            }
        }

        // 7. 组装可执行的多步 Tool-Calling 动作草案
        List<AgentActionProposal> actions = new ArrayList<>();
        int step = 1;

        if (wantsCreateCustomer) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("customerSalutation", resolvedCustomerName);
            p.put("customerMobile", extractedMobile != null ? extractedMobile : "");
            p.put("title", resolvedCustomerName + (targetLayoutKeyword != null ? targetLayoutKeyword : "购房") + "需求");
            if (budgetPair[0] != null) p.put("budgetMin", budgetPair[0]);
            if (budgetPair[1] != null) p.put("budgetMax", budgetPair[1]);
            p.put("nextAction", truncate(followUpSummary, 80));
            actions.add(new AgentActionProposal(
                    "act_" + (step++),
                    "CREATE_OPPORTUNITY",
                    "新建客户档案与购房机会",
                    "为「" + resolvedCustomerName + "」建立专属客户档案"
                            + (extractedMobile != null ? "（手机 " + maskMobile(extractedMobile) + "）" : "")
                            + (budgetPair[1] != null ? "，预算上限 " + formatWan(budgetPair[1]) : ""),
                    true,
                    "MEDIUM",
                    p
            ));
        } else if (resolvedOppId != null && wantsUpdateBudgetOrReq) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("opportunityId", resolvedOppId);
            if (budgetPair[0] != null) p.put("budgetMin", budgetPair[0]);
            if (budgetPair[1] != null) p.put("budgetMax", budgetPair[1]);
            p.put("intentLevel", wantsVisit ? 4 : Math.max(3, asInt(resolvedOpp.get("intent_level"), 3)));
            p.put("nextAction", wantsVisit ? "落实带看复访与算价方案" : truncate(followUpSummary, 60));
            if (targetDateTime != null) {
                p.put("nextActionDueAt", targetDateTime.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
            }
            actions.add(new AgentActionProposal(
                    "act_" + (step++),
                    "UPDATE_OPPORTUNITY",
                    "更新客户预算与需求档案",
                    "同步更新「" + resolvedCustomerName + "」"
                            + (budgetPair[1] != null ? "预算至 " + formatWan(budgetPair[1]) : "最新意向与下一步动作"),
                    true,
                    "LOW",
                    p
            ));
        }

        if (wantsFollowUp && (resolvedOppId != null || wantsCreateCustomer)) {
            Map<String, Object> p = new LinkedHashMap<>();
            if (resolvedOppId != null) p.put("opportunityId", resolvedOppId);
            p.put("channel", instruction.contains("电话") ? "PHONE" : "WECHAT");
            p.put("quoteOrSummary", followUpSummary);
            if (matchedProject != null) p.put("projectCode", str(matchedProject.get("project_code"), ""));
            if (topUnit != null) p.put("unitLabel", topUnit.unitLabel());
            p.put("nextAction", wantsVisit ? "确认带看行程与看房清单" : "跟进客户反馈");
            if (targetDateTime != null) {
                p.put("nextDueAt", targetDateTime.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
            }
            actions.add(new AgentActionProposal(
                    "act_" + (step++),
                    "ADD_FOLLOW_UP",
                    "自动写入 CRM 结构化跟进记录",
                    truncate(followUpSummary, 72),
                    true,
                    "LOW",
                    p
            ));
        }

        if (wantsVisit && (resolvedOppId != null || wantsCreateCustomer)) {
            LocalDateTime visitAt = targetDateTime != null ? targetDateTime : LocalDate.now().plusDays(1).atTime(15, 0);
            Map<String, Object> p = new LinkedHashMap<>();
            if (resolvedOppId != null) p.put("opportunityId", resolvedOppId);
            p.put("visitKind", "PROJECT_TOUR");
            p.put("channel", "WECHAT");
            p.put("candidateTime", visitAt.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
            p.put("projectCode", matchedProject != null ? str(matchedProject.get("project_code"), "") : (topUnit != null ? topUnit.projectCode() : ""));
            p.put("projectName", matchedProject != null ? str(matchedProject.get("project_name"), "") : (topUnit != null ? topUnit.projectName() : "主推在售项目"));
            p.put("location", matchedProject != null ? str(matchedProject.get("project_name"), "项目营销中心") + "营销中心" : "项目营销中心");
            p.put("purpose", "AI 指令安排实地带看" + (topUnit != null ? "（重点看 " + topUnit.unitLabel() + " " + topUnit.layoutText() + "）" : ""));
            p.put("unitLabels", topUnit != null ? List.of(topUnit.unitLabel()) : List.of());
            actions.add(new AgentActionProposal(
                    "act_" + (step++),
                    "CREATE_VISIT_INVITATION",
                    "自动发起带看邀约与选房清单",
                    visitAt.format(DateTimeFormatter.ofPattern("MM月dd日 HH:mm")) + " · "
                            + str(p.get("projectName"), "项目")
                            + (topUnit != null ? "（" + topUnit.unitLabel() + "）" : ""),
                    true,
                    "MEDIUM",
                    p
            ));
        }

        if (wantsPlan) {
            LocalDateTime planAt = targetDateTime != null ? targetDateTime : LocalDate.now().plusDays(1).atTime(10, 0);
            Map<String, Object> p = new LinkedHashMap<>();
            if (resolvedOppId != null) p.put("opportunityId", resolvedOppId);
            p.put("taskType", wantsVisit ? "VISIT" : "FOLLOW_UP");
            p.put("title", (wantsVisit ? "带看确认：" : "重点回访：") + resolvedCustomerName
                    + (matchedProject != null ? " · " + str(matchedProject.get("project_name"), "") : ""));
            p.put("planDate", planAt.toLocalDate().toString());
            p.put("scheduledStartAt", planAt.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
            p.put("priority", "HIGH");
            actions.add(new AgentActionProposal(
                    "act_" + (step++),
                    "CREATE_WORK_PLAN",
                    "自动写入工作待办日程",
                    planAt.format(DateTimeFormatter.ofPattern("MM月dd日 HH:mm")) + " · " + p.get("title"),
                    true,
                    "LOW",
                    p
            ));
        }

        Map<String, Object> msgParam = new LinkedHashMap<>();
        msgParam.put("message", draftWechat);
        actions.add(new AgentActionProposal(
                "act_" + (step++),
                "DRAFT_WECHAT_MESSAGE",
                "生成客户确认微信话术（可一键复制）",
                truncate(draftWechat, 72),
                true,
                "LOW",
                msgParam
        ));

        AgentPlanResponse draftPlan = new AgentPlanResponse(
                null, instruction, intentSummary, resolvedOppId, resolvedCustomerName,
                wantsCreateCustomer, matchedUnits, actions, draftWechat, ragCitations, aiSource
        );
        Long planId = insertAgentPlanLog(actor, resolvedOppId, instruction, draftPlan, aiSource);
        return new AgentPlanResponse(
                planId, instruction, intentSummary, resolvedOppId, resolvedCustomerName,
                wantsCreateCustomer, matchedUnits, actions, draftWechat, ragCitations, aiSource
        );
    }

    @Transactional
    public AgentExecuteResponse execute(AgentExecuteRequest req) {
        AuthPrincipal actor = requireActor();
        if (req == null || req.actions() == null || req.actions().isEmpty()) {
            throw new BizException("BAD_REQUEST", "请至少勾选一项要执行的动作");
        }

        Long activeOppId = req.opportunityId();
        List<AgentActionReceipt> receipts = new ArrayList<>();
        int ok = 0;
        int fail = 0;
        int skip = 0;

        for (AgentActionExecuteItem item : req.actions()) {
            if (!item.selected()) {
                skip++;
                receipts.add(new AgentActionReceipt(item.actionId(), item.toolType(), "SKIPPED", "已取消勾选，跳过执行", null, null));
                continue;
            }
            Map<String, Object> params = item.params() != null ? item.params() : Map.of();
            String type = item.toolType() != null ? item.toolType().trim().toUpperCase(Locale.ROOT) : "";
            try {
                switch (type) {
                    case "CREATE_OPPORTUNITY" -> {
                        String salutation = str(params.get("customerSalutation"), "新意向客户");
                        String mobile = str(params.get("customerMobile"), "");
                        BigDecimal bMin = asDecimal(params.get("budgetMin"));
                        BigDecimal bMax = asDecimal(params.get("budgetMax"));
                        ReOpportunityCreateRequest createReq = new ReOpportunityCreateRequest(
                                null, null, salutation, salutation,
                                mobile.isBlank() ? null : mobile,
                                "WECHAT", null,
                                str(params.get("title"), salutation + "购房计划"),
                                "SELF_DEVELOPED", "AI_AGENT_QUICK_CAPTURE", null,
                                "PUBLIC", "SELF_USE", "MORTGAGE", "CNY",
                                bMin, bMax, null, null, null, null,
                                null, null, false, null, null, null,
                                str(params.get("nextAction"), "跟进购房需求并安排首访"),
                                LocalDateTime.now().plusDays(1),
                                null, "v1", "WECHAT", null, null, null
                        );
                        ReOpportunityDetailResponse created = opportunityService.createOpportunity(
                                createReq, "ai-agent-" + UUID.randomUUID()
                        );
                        activeOppId = created.id();
                        ok++;
                        receipts.add(new AgentActionReceipt(
                                item.actionId(), type, "SUCCESS",
                                "已成功建档客户「" + salutation + "」（机会 #" + activeOppId + "）",
                                activeOppId, "/apps/real_estate/customers/mine"
                        ));
                    }
                    case "UPDATE_OPPORTUNITY" -> {
                        Long oppId = asLong(params.get("opportunityId"));
                        if (oppId == null) oppId = activeOppId;
                        if (oppId == null) throw new BizException("BAD_REQUEST", "未关联到可更新的客户机会");
                        requireScopedOpportunityId(actor, oppId);
                        BigDecimal bMin = asDecimal(params.get("budgetMin"));
                        BigDecimal bMax = asDecimal(params.get("budgetMax"));
                        Integer intent = params.get("intentLevel") != null ? asInt(params.get("intentLevel"), 4) : null;
                        String nextAction = str(params.get("nextAction"), null);
                        LocalDateTime nextDue = parseDateTimeSafe(str(params.get("nextActionDueAt"), null), null);
                        advisorMapper.updateOpportunityFromAiSync(
                                actor.tenantId(), oppId,
                                bMin, bMax, null, null, null,
                                intent, "AI指令代办自动更新", null, null,
                                nextAction, nextDue, actor.userId()
                        );
                        activeOppId = oppId;
                        ok++;
                        receipts.add(new AgentActionReceipt(
                                item.actionId(), type, "SUCCESS",
                                "已更新客户档案" + (bMax != null ? "（预算上限 " + formatWan(bMax) + "）" : ""),
                                oppId, "/apps/real_estate/customers/mine"
                        ));
                    }
                    case "ADD_FOLLOW_UP" -> {
                        Long oppId = asLong(params.get("opportunityId"));
                        if (oppId == null) oppId = activeOppId;
                        if (oppId == null) throw new BizException("BAD_REQUEST", "请先建档或选定客户后再写入跟进");
                        FollowUpCreateRequest fuReq = new FollowUpCreateRequest(
                                oppId,
                                LocalDateTime.now(),
                                List.of(),
                                str(params.get("channel"), "WECHAT"),
                                blankToNull(str(params.get("projectCode"), "")),
                                blankToNull(str(params.get("unitLabel"), "")),
                                true,
                                str(params.get("quoteOrSummary"), "AI 指令代办自动记录客户最新购房诉求"),
                                null, null, null, null,
                                blankToNull(str(params.get("nextAction"), "")),
                                null,
                                parseDateTimeSafe(str(params.get("nextDueAt"), null), null),
                                false, null, false
                        );
                        FollowUpResponse fu = followUpAndVisitService.addFollowUp(fuReq);
                        ok++;
                        receipts.add(new AgentActionReceipt(
                                item.actionId(), type, "SUCCESS",
                                "已写入跟进记录 #" + fu.id(),
                                fu.id(), "/apps/real_estate/customers/mine"
                        ));
                    }
                    case "CREATE_VISIT_INVITATION" -> {
                        Long oppId = asLong(params.get("opportunityId"));
                        if (oppId == null) oppId = activeOppId;
                        if (oppId == null) throw new BizException("BAD_REQUEST", "请先建档或选定客户后再发起带看邀约");
                        LocalDateTime candidateTime = parseDateTimeSafe(
                                str(params.get("candidateTime"), null),
                                LocalDate.now().plusDays(1).atTime(15, 0)
                        );
                        List<String> unitLabels = toStringList(params.get("unitLabels"));
                        InvitationCreateRequest invReq = new InvitationCreateRequest(
                                oppId,
                                str(params.get("visitKind"), "PROJECT_TOUR"),
                                List.of(),
                                str(params.get("channel"), "WECHAT"),
                                str(params.get("purpose"), "AI 指令安排实地带看"),
                                candidateTime,
                                str(params.get("location"), "项目营销中心"),
                                actor.userId(),
                                blankToNull(str(params.get("projectCode"), "")),
                                null,
                                unitLabels
                        );
                        InvitationResponse inv = followUpAndVisitService.createInvitation(invReq);
                        ok++;
                        receipts.add(new AgentActionReceipt(
                                item.actionId(), type, "SUCCESS",
                                "已创建带看邀约 #" + inv.id() + "（" + candidateTime.format(DateTimeFormatter.ofPattern("MM-dd HH:mm")) + "）",
                                inv.id(), "/apps/real_estate/follow-ups/visits"
                        ));
                    }
                    case "CREATE_WORK_PLAN" -> {
                        Long oppId = asLong(params.get("opportunityId"));
                        if (oppId == null) oppId = activeOppId;
                        LocalDateTime startAt = parseDateTimeSafe(
                                str(params.get("scheduledStartAt"), null),
                                LocalDate.now().plusDays(1).atTime(10, 0)
                        );
                        LocalDate planDate = parseDateSafe(str(params.get("planDate"), null), startAt.toLocalDate());
                        WorkPlanCreateRequest wpReq = new WorkPlanCreateRequest(
                                oppId,
                                str(params.get("taskType"), "FOLLOW_UP"),
                                str(params.get("title"), "AI 指令安排跟进计划"),
                                planDate,
                                startAt,
                                startAt.plusMinutes(45),
                                false,
                                str(params.get("priority"), "HIGH"),
                                startAt.minusMinutes(30)
                        );
                        WorkPlanResponse wp = followUpAndVisitService.createWorkPlan(wpReq);
                        ok++;
                        receipts.add(new AgentActionReceipt(
                                item.actionId(), type, "SUCCESS",
                                "已加入工作待办计划 #" + wp.id() + "（" + planDate + "）",
                                wp.id(), "/apps/real_estate/work/today"
                        ));
                    }
                    case "DRAFT_WECHAT_MESSAGE" -> {
                        ok++;
                        receipts.add(new AgentActionReceipt(
                                item.actionId(), type, "SUCCESS",
                                "确认微信话术已就绪，可直接点击复制发送客户",
                                null, null
                        ));
                    }
                    default -> {
                        skip++;
                        receipts.add(new AgentActionReceipt(item.actionId(), type, "SKIPPED", "暂不支持的动作类型：" + type, null, null));
                    }
                }
            } catch (Exception ex) {
                fail++;
                log.warn("Agent action {} ({}) failed: {}", item.actionId(), type, ex.getMessage());
                receipts.add(new AgentActionReceipt(
                        item.actionId(), type, "FAILED",
                        "执行失败：" + (ex.getMessage() != null ? ex.getMessage() : "未知错误"),
                        null, null
                ));
            }
        }

        String status = fail == 0 ? "EXECUTED" : (ok > 0 ? "PARTIAL" : "FAILED");
        String summary = String.format("AI 代办执行完成：成功 %d 项%s%s",
                ok, fail > 0 ? "，失败 " + fail + " 项" : "", skip > 0 ? "，跳过 " + skip + " 项" : "");

        AgentExecuteResponse response = new AgentExecuteResponse(req.planId(), activeOppId, ok, fail, skip, receipts, summary);
        if (req.planId() != null) {
            try {
                jdbcTemplate.update(
                        "UPDATE biz_re_ai_agent_execution SET opportunity_id = COALESCE(?, opportunity_id), " +
                                "status = ?, execution_result_json = ?, executed_at = NOW() " +
                                "WHERE id = ? AND tenant_id = ? AND user_id = ?",
                        activeOppId, status, objectMapper.writeValueAsString(response),
                        req.planId(), actor.tenantId(), actor.userId()
                );
            } catch (Exception ignored) {
            }
        }
        return response;
    }

    public List<AgentHistoryItem> listHistory() {
        AuthPrincipal actor = requireActor();
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT id, opportunity_id, instruction, status, ai_source, created_at, executed_at " +
                        "FROM biz_re_ai_agent_execution WHERE tenant_id = ? AND user_id = ? " +
                        "ORDER BY id DESC LIMIT 15",
                actor.tenantId(), actor.userId()
        );
        List<AgentHistoryItem> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            out.add(new AgentHistoryItem(
                    asLong(r.get("id")),
                    asLong(r.get("opportunity_id")),
                    str(r.get("instruction"), ""),
                    str(r.get("status"), "PLANNED"),
                    str(r.get("ai_source"), "RULE_AGENT"),
                    asDateTime(r.get("created_at")),
                    asDateTime(r.get("executed_at"))
            ));
        }
        return out;
    }

    private void requireScopedOpportunityId(AuthPrincipal actor, Long oppId) {
        Map<String, Object> opp = advisorMapper.findOpportunityDetail(actor.tenantId(), oppId);
        if (opp == null) {
            throw new BizException("NOT_FOUND", "客户档案不存在");
        }
        RealEstateOperationsService.Scope sc = operationsService.scope(actor);
        if (sc.all() || isCompanyAdmin(actor)) return;
        Long ownerId = asLong(opp.get("owner_user_id"));
        Long deptId = asLong(opp.get("dept_id"));
        boolean ok = Objects.equals(ownerId, actor.userId())
                || (deptId != null && sc.departments() != null && sc.departments().contains(deptId));
        if (!ok) {
            throw new BizException("FORBIDDEN", "无权操作其他顾问或门店名下的客户");
        }
    }

    private Long insertAgentPlanLog(AuthPrincipal actor, Long oppId, String instruction, AgentPlanResponse plan, String aiSource) {
        try {
            String planJson = objectMapper.writeValueAsString(plan);
            KeyHolder kh = new GeneratedKeyHolder();
            jdbcTemplate.update(con -> {
                PreparedStatement ps = con.prepareStatement(
                        "INSERT INTO biz_re_ai_agent_execution (tenant_id, user_id, user_name, opportunity_id, instruction, plan_json, status, ai_source) " +
                                "VALUES (?, ?, ?, ?, ?, ?, 'PLANNED', ?)",
                        Statement.RETURN_GENERATED_KEYS
                );
                ps.setLong(1, actor.tenantId());
                ps.setLong(2, actor.userId());
                ps.setString(3, actor.username());
                if (oppId != null) ps.setLong(4, oppId); else ps.setNull(4, java.sql.Types.BIGINT);
                ps.setString(5, instruction);
                ps.setString(6, planJson);
                ps.setString(7, truncate(aiSource, 60));
                return ps;
            }, kh);
            Number key = kh.getKey();
            return key != null ? key.longValue() : null;
        } catch (Exception ex) {
            log.warn("insertAgentPlanLog failed: {}", ex.getMessage());
            return null;
        }
    }

    private List<AgentMatchedUnit> queryMatchingAvailableUnits(
            Long tenantId, Long projectId, BigDecimal budgetMax, BigDecimal targetArea, String layoutKeyword) {
        StringBuilder sql = new StringBuilder(
                "SELECT u.id AS unit_id, u.project_id, p.project_code, p.project_name, u.unit_label, " +
                        "COALESCE(u.layout_text, '') AS layout_text, u.area_sqm, u.total_price " +
                        "FROM biz_re_unit u " +
                        "JOIN biz_re_project p ON p.id = u.project_id AND p.tenant_id = u.tenant_id AND p.deleted = 0 " +
                        "WHERE u.tenant_id = ? AND u.deleted = 0 AND u.unit_status = 'AVAILABLE' " +
                        "AND u.total_price IS NOT NULL AND u.total_price > 0 "
        );
        List<Object> args = new ArrayList<>();
        args.add(tenantId);
        if (projectId != null) {
            sql.append("AND u.project_id = ? ");
            args.add(projectId);
        }
        sql.append("LIMIT 60");
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(sql.toString(), args.toArray());
        if (rows.isEmpty() && projectId != null) {
            rows = jdbcTemplate.queryForList(
                    "SELECT u.id AS unit_id, u.project_id, p.project_code, p.project_name, u.unit_label, " +
                            "COALESCE(u.layout_text, '') AS layout_text, u.area_sqm, u.total_price " +
                            "FROM biz_re_unit u " +
                            "JOIN biz_re_project p ON p.id = u.project_id AND p.tenant_id = u.tenant_id AND p.deleted = 0 " +
                            "WHERE u.tenant_id = ? AND u.deleted = 0 AND u.unit_status = 'AVAILABLE' " +
                            "AND u.total_price IS NOT NULL AND u.total_price > 0 LIMIT 60",
                    tenantId
            );
        }

        List<Map.Entry<Integer, AgentMatchedUnit>> scored = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            BigDecimal total = asDecimal(r.get("total_price"));
            BigDecimal area = asDecimal(r.get("area_sqm"));
            String layout = str(r.get("layout_text"), "");
            int score = 60;
            List<String> reasons = new ArrayList<>();
            if (budgetMax != null && total != null) {
                BigDecimal ratio = total.divide(budgetMax, 4, RoundingMode.HALF_UP);
                if (ratio.compareTo(BigDecimal.valueOf(1.05)) <= 0 && ratio.compareTo(BigDecimal.valueOf(0.75)) >= 0) {
                    score += 25;
                    reasons.add("总价精准贴合预算");
                } else if (ratio.compareTo(BigDecimal.valueOf(1.18)) <= 0) {
                    score += 12;
                    reasons.add("总价略高于预算可谈折扣");
                }
            }
            if (targetArea != null && area != null) {
                double diff = Math.abs(area.doubleValue() - targetArea.doubleValue());
                if (diff <= 12) {
                    score += 20;
                    reasons.add("面积高度吻合");
                } else if (diff <= 25) {
                    score += 8;
                }
            }
            if (layoutKeyword != null && layout.contains(layoutKeyword)) {
                score += 15;
                reasons.add("居室格局匹配");
            }
            if (reasons.isEmpty()) reasons.add("当前在售优质可售房源");

            BigDecimal dp = total != null ? total.multiply(BigDecimal.valueOf(0.15)).setScale(0, RoundingMode.HALF_UP) : BigDecimal.ZERO;
            BigDecimal loan = total != null ? total.subtract(dp) : BigDecimal.ZERO;
            BigDecimal monthly = calcMonthlyPayment(loan, 30, 3.1);

            scored.add(Map.entry(score, new AgentMatchedUnit(
                    asLong(r.get("unit_id")),
                    asLong(r.get("project_id")),
                    str(r.get("project_code"), ""),
                    str(r.get("project_name"), ""),
                    str(r.get("unit_label"), ""),
                    layout,
                    area,
                    total,
                    dp,
                    monthly,
                    String.join(" · ", reasons)
            )));
        }
        scored.sort((a, b) -> Integer.compare(b.getKey(), a.getKey()));
        return scored.stream().limit(3).map(Map.Entry::getValue).toList();
    }

    private static BigDecimal calcMonthlyPayment(BigDecimal loan, int years, double annualRatePct) {
        if (loan == null || loan.compareTo(BigDecimal.ZERO) <= 0) return BigDecimal.ZERO;
        double r = (annualRatePct / 100.0) / 12.0;
        int n = years * 12;
        double factor = Math.pow(1 + r, n);
        double pay = loan.doubleValue() * (r * factor) / (factor - 1);
        return BigDecimal.valueOf(pay).setScale(0, RoundingMode.HALF_UP);
    }

    private Map<String, Object> matchOpportunityFromInstruction(
            List<Map<String, Object>> scopedOpps, String instruction, String extractedName, String extractedMobile) {
        if (scopedOpps == null || scopedOpps.isEmpty()) return null;
        for (Map<String, Object> opp : scopedOpps) {
            String cname = str(opp.get("customer_name"), "");
            String title = str(opp.get("title"), "");
            if (!cname.isBlank() && (instruction.contains(cname) || (extractedName != null && cname.contains(extractedName)))) {
                return opp;
            }
            if (!title.isBlank() && extractedName != null && title.contains(extractedName)) {
                return opp;
            }
            if (extractedMobile != null && extractedMobile.length() == 11) {
                String tail = extractedMobile.substring(7);
                String masked = str(opp.get("phone_masked"), "");
                if (masked.endsWith(tail)) {
                    return opp;
                }
            }
        }
        return null;
    }

    private Map<String, Object> matchProjectFromInstruction(List<Map<String, Object>> projects, String instruction) {
        for (Map<String, Object> p : projects) {
            String name = str(p.get("project_name"), "");
            if (name.length() >= 2 && instruction.contains(name)) {
                return p;
            }
            // 支持简称匹配（如“兴悦·翡翠臺璟”中的“翡翠”或“兴悦”）
            for (String part : name.split("[·\\-\\s]+")) {
                if (part.length() >= 2 && instruction.contains(part)) {
                    return p;
                }
            }
        }
        return null;
    }

    private static String extractName(String text) {
        String cleaned = text.replaceAll("(?:新建客户|录入客户|客户|帮我给|帮我|联系|回访|邀约|跟进|约见|建档|录客)", " ");
        Matcher m = NAME_PATTERN.matcher(cleaned);
        if (!m.find()) return null;
        String raw = m.group(1);
        return raw.replaceFirst("^[给把和跟找对让向为替户]+", "");
    }

    private static String extractMobile(String text) {
        Matcher m = MOBILE_PATTERN.matcher(text);
        return m.find() ? m.group(1) : null;
    }

    private static BigDecimal[] extractBudgetRangeYuan(String text) {
        Matcher range = BUDGET_RANGE_PATTERN.matcher(text);
        if (range.find()) {
            BigDecimal a = new BigDecimal(range.group(1)).multiply(BigDecimal.valueOf(10000));
            BigDecimal b = new BigDecimal(range.group(2)).multiply(BigDecimal.valueOf(10000));
            return new BigDecimal[]{a.min(b), a.max(b)};
        }
        Matcher single = BUDGET_SINGLE_PATTERN.matcher(text);
        if (single.find()) {
            BigDecimal max = new BigDecimal(single.group(1)).multiply(BigDecimal.valueOf(10000));
            BigDecimal min = max.multiply(BigDecimal.valueOf(0.85)).setScale(0, RoundingMode.HALF_UP);
            return new BigDecimal[]{min, max};
        }
        return new BigDecimal[]{null, null};
    }

    private static BigDecimal extractAreaSqm(String text) {
        Matcher m = AREA_PATTERN.matcher(text);
        if (m.find()) {
            return new BigDecimal(m.group(1));
        }
        return null;
    }

    private static String extractLayoutKeyword(String text) {
        if (text.contains("四房") || text.contains("4房") || text.contains("4室") || text.contains("四居")) return "4室";
        if (text.contains("三房") || text.contains("3房") || text.contains("3室") || text.contains("三居")) return "3室";
        if (text.contains("两房") || text.contains("二房") || text.contains("2房") || text.contains("2室")) return "2室";
        if (text.contains("五房") || text.contains("5室")) return "5室";
        return null;
    }

    private static LocalDateTime extractDateTime(String text) {
        LocalDate base = LocalDate.now();
        LocalDate date = null;
        if (text.contains("今天") || text.contains("今晚") || text.contains("今日")) date = base;
        else if (text.contains("明天") || text.contains("明日")) date = base.plusDays(1);
        else if (text.contains("后天")) date = base.plusDays(2);
        else if (text.contains("下周六")) date = nextDayOfWeek(base.plusWeeks(1), DayOfWeek.SATURDAY);
        else if (text.contains("下周日") || text.contains("下周天")) date = nextDayOfWeek(base.plusWeeks(1), DayOfWeek.SUNDAY);
        else if (text.contains("周六") || text.contains("星期六") || text.contains("周末")) date = nextDayOfWeek(base, DayOfWeek.SATURDAY);
        else if (text.contains("周日") || text.contains("周天") || text.contains("星期日")) date = nextDayOfWeek(base, DayOfWeek.SUNDAY);
        else if (text.contains("周一")) date = nextDayOfWeek(base, DayOfWeek.MONDAY);
        else if (text.contains("周二")) date = nextDayOfWeek(base, DayOfWeek.TUESDAY);
        else if (text.contains("周三")) date = nextDayOfWeek(base, DayOfWeek.WEDNESDAY);
        else if (text.contains("周四")) date = nextDayOfWeek(base, DayOfWeek.THURSDAY);
        else if (text.contains("周五")) date = nextDayOfWeek(base, DayOfWeek.FRIDAY);

        Matcher hm = HOUR_PATTERN.matcher(text);
        LocalTime time = null;
        if (hm.find()) {
            String period = hm.group(1) != null ? hm.group(1) : "";
            int hour = Integer.parseInt(hm.group(2));
            int minute = hm.group(3) != null ? 30 : 0;
            if ((period.contains("下午") || period.contains("晚上") || period.contains("傍晚")) && hour < 12) {
                hour += 12;
            }
            if (hour >= 0 && hour <= 23) {
                time = LocalTime.of(hour, minute);
            }
        }
        if (date == null && time == null) return null;
        if (date == null) date = base.plusDays(1);
        if (time == null) time = text.contains("下午") ? LocalTime.of(15, 0) : LocalTime.of(10, 0);
        return LocalDateTime.of(date, time);
    }

    private static LocalDate nextDayOfWeek(LocalDate from, DayOfWeek target) {
        int diff = target.getValue() - from.getDayOfWeek().getValue();
        if (diff <= 0) diff += 7;
        return from.plusDays(diff);
    }

    private String buildDefaultIntentSummary(
            String customerName, boolean willCreate, BigDecimal budgetMax,
            LocalDateTime dt, Map<String, Object> project, AgentMatchedUnit topUnit) {
        StringBuilder sb = new StringBuilder();
        sb.append(willCreate ? "新建客户「" : "同步客户「").append(customerName).append("」档案");
        if (budgetMax != null) sb.append("（预算").append(formatWan(budgetMax)).append("）");
        if (topUnit != null) sb.append(" + 匹配可售房源").append(topUnit.unitLabel());
        else if (project != null) sb.append(" + 关联项目").append(str(project.get("project_name"), ""));
        if (dt != null) sb.append(" + 安排").append(dt.format(DateTimeFormatter.ofPattern("MM月dd日HH:mm"))).append("日程/带看");
        return sb.toString();
    }

    private String buildDefaultFollowUpSummary(
            String instruction, BigDecimal budgetMax, Map<String, Object> project, AgentMatchedUnit topUnit) {
        StringBuilder sb = new StringBuilder("【AI 指令记录】");
        sb.append(truncate(instruction, 120));
        if (budgetMax != null) sb.append("；最新意向预算上限约").append(formatWan(budgetMax));
        if (topUnit != null) {
            sb.append("；已初选匹配房源：").append(topUnit.projectName()).append(" ").append(topUnit.unitLabel())
                    .append("（").append(topUnit.layoutText()).append("，总价约").append(formatWan(topUnit.totalPrice())).append("）");
        } else if (project != null) {
            sb.append("；意向项目：").append(str(project.get("project_name"), ""));
        }
        return sb.toString();
    }

    private String buildDefaultWechatDraft(
            String customerName, LocalDateTime dt, Map<String, Object> project,
            AgentMatchedUnit topUnit, List<RagCitationItem> citations, String instruction) {
        StringBuilder sb = new StringBuilder();
        sb.append(customerName).append("您好！刚按您最新要求帮您核对完实时销控表");
        if (topUnit != null) {
            sb.append("，重点为您挑出一套高匹配房源：")
                    .append(topUnit.projectName()).append(" ").append(topUnit.unitLabel())
                    .append("（").append(topUnit.layoutText()).append("，建面约").append(topUnit.areaSqm()).append("㎡，总价约")
                    .append(formatWan(topUnit.totalPrice())).append("，按15%首付约")
                    .append(formatWan(topUnit.downPaymentEstimate())).append("、月供约¥")
                    .append(topUnit.monthlyEstimate().toPlainString()).append("）");
        } else if (project != null) {
            sb.append("，已为您整理好「").append(str(project.get("project_name"), "")).append("」最新在售精选户型与一房一价表");
        }
        if (dt != null) {
            sb.append("。已为您预留").append(dt.format(DateTimeFormatter.ofPattern("M月d日 HH:mm")))
                    .append("一对一专属接待档期，届时我提前发您营销中心定位与实时看房清单，您看这个时间方便吗？");
        } else {
            sb.append("。我先把精选户型与算价一页卡发您微信，您和家人先翻翻，周末方便的话我安排专车接您实地30分钟看下采光和实景~");
        }
        if (!citations.isEmpty() && (instruction.contains("首付") || instruction.contains("税") || instruction.contains("利率"))) {
            sb.append("（附：现行信贷与契税口径均按《").append(citations.get(0).docName()).append("》核验[1]）");
        }
        return sb.toString();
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

    private static String maskMobile(String m) {
        if (m == null || m.length() < 7) return m == null ? "" : m;
        return m.substring(0, 3) + "****" + m.substring(m.length() - 4);
    }

    private static String formatWan(BigDecimal val) {
        if (val == null || val.compareTo(BigDecimal.ZERO) <= 0) return "待定";
        if (val.compareTo(BigDecimal.valueOf(10000)) >= 0) {
            return val.divide(BigDecimal.valueOf(10000), 1, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString() + "万";
        }
        return val.setScale(0, RoundingMode.HALF_UP).toPlainString() + "元";
    }

    private static String str(Object v, String def) {
        if (v == null) return def;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? def : s;
    }

    private static String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s.trim();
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
        try {
            String s = String.valueOf(v).trim().replace(",", "");
            if (s.isEmpty() || "null".equalsIgnoreCase(s)) return null;
            return new BigDecimal(s);
        } catch (Exception e) { return null; }
    }

    private static LocalDateTime asDateTime(Object v) {
        if (v == null) return null;
        if (v instanceof LocalDateTime ldt) return ldt;
        if (v instanceof Timestamp ts) return ts.toLocalDateTime();
        return parseDateTimeSafe(String.valueOf(v), null);
    }

    private static LocalDate parseDateSafe(String s, LocalDate def) {
        if (s == null || s.isBlank()) return def;
        try { return LocalDate.parse(s.trim().substring(0, Math.min(10, s.trim().length()))); } catch (Exception e) { return def; }
    }

    private static LocalDateTime parseDateTimeSafe(String s, LocalDateTime def) {
        if (s == null || s.isBlank()) return def;
        String t = s.trim().replace("T", " ");
        try {
            if (t.length() >= 19) return LocalDateTime.parse(t.substring(0, 19), DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
            if (t.length() >= 16) return LocalDateTime.parse(t.substring(0, 16), DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
            if (t.length() >= 10) return LocalDate.parse(t.substring(0, 10)).atTime(10, 0);
        } catch (Exception ignored) {}
        return def;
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
