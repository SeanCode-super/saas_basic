package com.saasbasics.platform.modules.ai.application.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiBriefingContributor;
import com.saasbasics.platform.modules.ai.api.AiBriefingContributor.BriefingActionCard;
import com.saasbasics.platform.modules.ai.api.AiBriefingContributor.BriefingContribution;
import com.saasbasics.platform.modules.ai.api.AiBriefingContributor.BriefingMetric;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.ai.api.WorkflowAiReviewContributor;
import com.saasbasics.platform.modules.ai.api.WorkflowAiReviewContributor.ReviewCheckItem;
import com.saasbasics.platform.modules.ai.api.WorkflowAiReviewContributor.ReviewContribution;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeCitationDTO;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 主动嵌入式 AI 引擎：
 * 1) 角色千人千面「今日 AI 行动简报」与可执行行动卡；
 * 2) 审批流嵌入式「AI 审单风控」服务（融合规则红线 + 领域 SPI + RAG 政策依据 + 大模型研判）。
 */
@Service
public class AiProactiveService {

    private static final Logger log = LoggerFactory.getLogger(AiProactiveService.class);

    private final JdbcTemplate jdbcTemplate;
    private final AiChatGatewayService chatGatewayService;
    private final KnowledgeRagService knowledgeRagService;
    private final ObjectProvider<AiBriefingContributor> briefingContributors;
    private final ObjectProvider<WorkflowAiReviewContributor> workflowReviewContributors;
    private final ObjectMapper objectMapper;

    public AiProactiveService(
            JdbcTemplate jdbcTemplate,
            AiChatGatewayService chatGatewayService,
            KnowledgeRagService knowledgeRagService,
            ObjectProvider<AiBriefingContributor> briefingContributors,
            ObjectProvider<WorkflowAiReviewContributor> workflowReviewContributors,
            ObjectMapper objectMapper
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.chatGatewayService = chatGatewayService;
        this.knowledgeRagService = knowledgeRagService;
        this.briefingContributors = briefingContributors;
        this.workflowReviewContributors = workflowReviewContributors;
        this.objectMapper = objectMapper;
    }

    public record DailyAiBriefingResponse(
            String greeting,
            String roleLabel,
            String generatedAt,
            String engineMode,
            String executiveSummary,
            List<BriefingMetric> metrics,
            List<BriefingActionCard> actionCards,
            List<String> domainHeadlines
    ) {}

    public record WorkflowAiReviewResponse(
            Long instanceId,
            String instanceNo,
            String processCode,
            String processName,
            String title,
            String riskLevel,
            String recommendation,
            int confidenceScore,
            String summary,
            List<ReviewCheckItem> checkItems,
            String suggestedComment,
            List<KnowledgeCitationDTO> citations,
            String engineMode
    ) {}

    public DailyAiBriefingResponse buildTodayBriefing() {
        AuthPrincipal principal = AuthContext.requirePrincipal();
        Long tenantId = principal.tenantId() != null ? principal.tenantId() : 1L;
        Long userId = principal.userId() != null ? principal.userId() : 1L;
        String username = principal.username() != null ? principal.username() : "用户";
        List<String> roles = loadUserRoleCodes(tenantId, userId, principal);
        List<String> permissions = principal.permissions() != null ? new ArrayList<>(principal.permissions()) : List.of();

        List<BriefingMetric> metrics = new ArrayList<>();
        List<BriefingActionCard> actionCards = new ArrayList<>();
        List<String> domainHeadlines = new ArrayList<>();

        // 1. Collect domain extension contributions first (e.g., Real Estate executive/manager/advisor briefings)
        if (briefingContributors != null) {
            briefingContributors.orderedStream().forEach(contributor -> {
                try {
                    BriefingContribution c = contributor.contribute(tenantId, userId, username, roles, permissions);
                    if (c != null) {
                        if (c.headline() != null && !c.headline().isBlank()) {
                            domainHeadlines.add(c.headline());
                        }
                        if (c.metrics() != null) {
                            metrics.addAll(c.metrics());
                        }
                        if (c.actionCards() != null) {
                            actionCards.addAll(c.actionCards());
                        }
                    }
                } catch (Exception ex) {
                    log.warn("[AI Briefing] Contributor failed: {}", ex.getMessage());
                }
            });
        }

        // 2. Platform universal signals: Pending approvals & CRM high-value backlog
        long myPendingApprovals = countSafe(
                "SELECT COUNT(*) FROM wf_task WHERE tenant_id = ? AND deleted = 0 AND status IN ('PENDING', 'TODO', 'OPEN') AND (assignee_id = ? OR assignee_id IS NULL OR assignee_id = 0)",
                tenantId, userId);
        long totalRunningWf = countSafe(
                "SELECT COUNT(*) FROM wf_process_instance WHERE tenant_id = ? AND deleted = 0 AND status = 'RUNNING'",
                tenantId);
        long crmPoolCount = countSafe(
                "SELECT COUNT(*) FROM crm_customer WHERE tenant_id = ? AND deleted = 0 AND is_pool = 1",
                tenantId);

        metrics.add(new BriefingMetric(
                "pending_approvals",
                "待我审批",
                String.valueOf(myPendingApprovals),
                "租户运行中流程 " + totalRunningWf + " 条",
                myPendingApprovals > 0 ? "amber" : "emerald"
        ));

        if (myPendingApprovals > 0) {
            actionCards.add(new BriefingActionCard(
                    "wf-pending-today",
                    myPendingApprovals >= 3 ? "URGENT" : "HIGH",
                    "审批风控",
                    "您有 " + myPendingApprovals + " 条待审批单据等待批复",
                    "AI 审单引擎已就绪，点开审批单即可自动生成风控评分与一键审批意见。",
                    "立即 AI 审单",
                    "/workflow",
                    "/pages/workflow/list",
                    "梳理我当前待审批单据的优先级与风险点",
                    Map.of("count", myPendingApprovals)
            ));
        }

        if (crmPoolCount > 0 && actionCards.size() < 4) {
            actionCards.add(new BriefingActionCard(
                    "crm-pool-opportunity",
                    "NORMAL",
                    "客资激活",
                    "CRM 公海池沉淀 " + crmPoolCount + " 位待跟进客户",
                    "建议结合 AI 客资分级筛选高潜客户认领激活，避免线索沉睡。",
                    "前往公海池",
                    "/crm/customers",
                    "/pages/crm/customers",
                    "分析当前 CRM 客户分布及公海池激活建议",
                    Map.of("poolCount", crmPoolCount)
            ));
        }

        // Sort action cards by priority: URGENT -> HIGH -> NORMAL
        actionCards.sort(Comparator.comparingInt(c -> switch (c.priority() != null ? c.priority().toUpperCase(Locale.ROOT) : "NORMAL") {
            case "URGENT" -> 0;
            case "HIGH" -> 1;
            default -> 2;
        }));

        String greeting = buildGreeting(username);
        String roleLabel = resolveRoleLabel(roles);
        boolean liveLlm = chatGatewayService.hasUsableModel();

        StringBuilder summary = new StringBuilder();
        if (!domainHeadlines.isEmpty()) {
            summary.append(String.join("；", domainHeadlines)).append("。");
        }
        if (myPendingApprovals > 0) {
            summary.append("当前有 ").append(myPendingApprovals).append(" 项审批待您拍板，");
        }
        summary.append(actionCards.isEmpty()
                ? "今日核心经营指标平稳，暂无紧急堵点。"
                : "已为您提炼 " + actionCards.size() + " 条优先行动建议，点击卡片即可一键直达处理或呼出 AI 协助。");

        String finalSummary = summary.toString();
        if (liveLlm && !actionCards.isEmpty()) {
            try {
                String llmPrompt = "请将以下角色晨报数据润色为 2 句精炼、有决策感的高管/业务行动导语（不超过 95 字，保留真实数字，不要用 markdown 标题）：\n"
                        + "角色：" + roleLabel + "\n核心摘要：" + finalSummary;
                AiGatewayFacade.ChatCompletionOutput out = chatGatewayService.complete(
                        new AiGatewayFacade.ChatCompletionCommand(
                                null, null,
                                List.of(new AiGatewayFacade.ChatMessage("user", llmPrompt)),
                                0.3
                        )
                );
                if (out != null && out.reply() != null && !out.reply().isBlank()) {
                    finalSummary = out.reply().trim();
                }
            } catch (Exception ex) {
                log.debug("[AI Briefing] LLM polish skipped: {}", ex.getMessage());
            }
        }

        return new DailyAiBriefingResponse(
                greeting,
                roleLabel,
                LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")),
                liveLlm ? "LIVE_LLM" : "PROACTIVE_ENGINE",
                finalSummary,
                metrics.size() > 6 ? metrics.subList(0, 6) : metrics,
                actionCards.size() > 6 ? actionCards.subList(0, 6) : actionCards,
                domainHeadlines
        );
    }

    public WorkflowAiReviewResponse reviewWorkflowInstance(Long instanceId) {
        AuthPrincipal principal = AuthContext.requirePrincipal();
        Long tenantId = principal.tenantId() != null ? principal.tenantId() : 1L;

        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                SELECT id, instance_no, process_code, process_name, title, category,
                       initiator_id, initiator_name, initiator_dept_name, form_data_json,
                       current_node_name, status, start_time, created_at
                FROM wf_process_instance
                WHERE id = ? AND tenant_id = ? AND deleted = 0
                LIMIT 1
                """, instanceId, tenantId);
        if (rows.isEmpty()) {
            throw new BizException("WORKFLOW_NOT_FOUND", "未找到审批流程实例: " + instanceId);
        }
        Map<String, Object> inst = rows.getFirst();
        String instanceNo = str(inst.get("instance_no"));
        String processCode = str(inst.get("process_code"));
        String processName = str(inst.get("process_name"));
        String title = str(inst.get("title"));
        String initiatorName = str(inst.get("initiator_name"));
        Map<String, Object> formData = parseJsonMap(str(inst.get("form_data_json")));

        List<ReviewCheckItem> checks = new ArrayList<>();
        List<String> riskSignals = new ArrayList<>();

        // 1. Form completeness check
        if (formData.isEmpty()) {
            checks.add(new ReviewCheckItem("FORM_COMPLETENESS", "表单要件完整性", "WARN", "未检测到结构化业务表单字段，建议核实附件或说明原因。"));
            riskSignals.add("缺少结构化表单明细");
        } else {
            checks.add(new ReviewCheckItem("FORM_COMPLETENESS", "表单要件完整性", "PASS", "已提交 " + formData.size() + " 项核心审批要素，关键信息齐备。"));
        }

        // 2. Amount / financial risk threshold check
        BigDecimal amount = extractAmount(formData);
        if (amount != null) {
            if (amount.compareTo(BigDecimal.valueOf(50000)) >= 0) {
                checks.add(new ReviewCheckItem("AMOUNT_THRESHOLD", "金额分级与授权红线", "FAIL",
                        "涉及金额 ¥" + amount.toPlainString() + "，达到高额审批红线（≥ ¥50,000），须核验预算归属、发票/合同原件及二次复核。"));
                riskSignals.add("高额单据 ¥" + amount.toPlainString() + "（≥5万元红线）");
            } else if (amount.compareTo(BigDecimal.valueOf(10000)) >= 0) {
                checks.add(new ReviewCheckItem("AMOUNT_THRESHOLD", "金额分级与授权红线", "WARN",
                        "涉及金额 ¥" + amount.toPlainString() + "，属于中额资金单据（¥10,000 ~ ¥50,000），建议复核事由与费用标准。"));
                riskSignals.add("中额资金单据 ¥" + amount.toPlainString());
            } else {
                checks.add(new ReviewCheckItem("AMOUNT_THRESHOLD", "金额分级与授权红线", "PASS",
                        "涉及金额 ¥" + amount.toPlainString() + "，在常规部门审批额度内。"));
            }
        }

        // 3. Process-specific generic checks (Leave / Data Permission / Expense)
        String pUpper = processCode.toUpperCase(Locale.ROOT);
        if (pUpper.contains("LEAVE")) {
            BigDecimal days = extractNumber(formData, "days", "leaveDays", "duration", "请假天数");
            if (days != null && days.compareTo(BigDecimal.valueOf(3)) > 0) {
                checks.add(new ReviewCheckItem("LEAVE_CONTINUITY", "请假天数与业务代班核查", "WARN",
                        "请假时长 " + days.stripTrailingZeros().toPlainString() + " 天（>3天），建议确认关键客户/审批交接人与代班安排。"));
                riskSignals.add("长假超过3天需确认工作交接");
            } else {
                checks.add(new ReviewCheckItem("LEAVE_CONTINUITY", "请假天数与业务代班核查", "PASS", "短期请假，对当前团队交付影响可控。"));
            }
        } else if (pUpper.contains("DATA_PERMISSION")) {
            checks.add(new ReviewCheckItem("LEAST_PRIVILEGE", "最小权限原则核验", "WARN",
                    "数据越权/跨部门权限申请属于高敏操作，建议限定有效期并按最小必要原则审批。"));
            riskSignals.add("涉及跨范围数据访问权限变更");
        }

        // 4. Recent duplicate submission check by same initiator
        long recentSame = countSafe(
                "SELECT COUNT(*) FROM wf_process_instance WHERE tenant_id = ? AND deleted = 0 AND initiator_id = ? AND process_code = ? AND id <> ? AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)",
                tenantId, inst.get("initiator_id") != null ? inst.get("initiator_id") : 0L, processCode, instanceId);
        if (recentSame >= 2) {
            checks.add(new ReviewCheckItem("DUPLICATE_FREQUENCY", "近 7 日同类型频次校验", "WARN",
                    "申请人近 7 日已发起 " + recentSame + " 笔同类型「" + processName + "」申请，请留意是否重复提报。"));
            riskSignals.add("近7日高频同类申报(" + recentSame + "笔)");
        } else {
            checks.add(new ReviewCheckItem("DUPLICATE_FREQUENCY", "近 7 日同类型频次校验", "PASS", "未发现异常重复提报记录。"));
        }

        // 5. Domain extension review contributors (e.g., Real Estate discount/refund/commission checks)
        List<String> domainContexts = new ArrayList<>();
        if (workflowReviewContributors != null) {
            workflowReviewContributors.orderedStream().forEach(contributor -> {
                try {
                    ReviewContribution rc = contributor.review(tenantId, instanceId, processCode, processName, title, initiatorName, formData);
                    if (rc != null) {
                        if (rc.checkItems() != null) checks.addAll(rc.checkItems());
                        if (rc.riskSignals() != null) riskSignals.addAll(rc.riskSignals());
                        if (rc.domainContextSummary() != null && !rc.domainContextSummary().isBlank()) {
                            domainContexts.add(rc.domainContextSummary());
                        }
                    }
                } catch (Exception ex) {
                    log.warn("[Workflow AI Review] Contributor failed: {}", ex.getMessage());
                }
            });
        }

        // 6. RAG Compliance Policy Citations
        List<KnowledgeCitationDTO> citations = List.of();
        try {
            String ragQuery = processName + " " + title + " 审批 规定 政策 标准";
            citations = knowledgeRagService.hybridSearch(null, ragQuery, 3);
        } catch (Exception ignored) {
        }

        long failCount = checks.stream().filter(c -> "FAIL".equalsIgnoreCase(c.status())).count();
        long warnCount = checks.stream().filter(c -> "WARN".equalsIgnoreCase(c.status())).count();
        String riskLevel = failCount > 0 ? "HIGH" : (warnCount >= 2 ? "MEDIUM" : (warnCount == 1 ? "MEDIUM" : "LOW"));
        String recommendation = failCount > 0 ? "CAUTION" : (warnCount >= 2 ? "CAUTION" : "APPROVE");
        int score = (int) Math.max(40, Math.min(98, 95 - failCount * 22 - warnCount * 10));

        String summary = failCount > 0
                ? "检测到 " + failCount + " 项高风险红线及 " + warnCount + " 项提醒（" + String.join("；", riskSignals) + "），建议核实凭证与授权依据后再决定是否放行。"
                : (warnCount > 0
                        ? "整体合规但存在 " + warnCount + " 项需关注提示（" + String.join("；", riskSignals) + "），复核无误后可通过。"
                        : "全部 " + checks.size() + " 项 AI 风控与合规规则校验通过，未发现金额异常或重复提报，建议同意。");
        String suggestedComment = failCount > 0
                ? "请补充相关预算/政策凭证并说明超标准原因，复核无误后再予通过。"
                : (warnCount > 0
                        ? "已关注相关提示事项，核实无误，原则同意。"
                        : "要件齐备、符合制度规范，同意通过。");

        String engineMode = "RULE_AND_RAG";
        if (chatGatewayService.hasUsableModel()) {
            try {
                String prompt = "你是企业资深内控与审批风控专家。请基于以下审批单信息与规则校验结果，输出简明专业的 2 句审单结论（不超过 110 字）：\n"
                        + "流程：" + processName + "，标题：" + title + "，发起人：" + initiatorName + "\n"
                        + "表单数据：" + objectMapper.writeValueAsString(formData) + "\n"
                        + "风险信号：" + riskSignals + "\n"
                        + "领域背景：" + domainContexts;
                AiGatewayFacade.ChatCompletionOutput out = chatGatewayService.complete(
                        new AiGatewayFacade.ChatCompletionCommand(
                                null, null,
                                List.of(new AiGatewayFacade.ChatMessage("user", prompt)),
                                0.2
                        )
                );
                if (out != null && out.reply() != null && !out.reply().isBlank()) {
                    summary = out.reply().trim();
                    engineMode = "LIVE_LLM";
                }
            } catch (Exception ex) {
                log.debug("[Workflow AI Review] LLM synthesis skipped: {}", ex.getMessage());
            }
        }

        return new WorkflowAiReviewResponse(
                instanceId,
                instanceNo,
                processCode,
                processName,
                title,
                riskLevel,
                recommendation,
                score,
                summary,
                checks,
                suggestedComment,
                citations,
                engineMode
        );
    }

    private List<String> loadUserRoleCodes(Long tenantId, Long userId, AuthPrincipal principal) {
        try {
            List<String> codes = jdbcTemplate.queryForList("""
                    SELECT r.role_code
                    FROM iam_user_role ur
                    JOIN iam_role r ON r.id = ur.role_id AND r.deleted = 0
                    WHERE ur.tenant_id = ? AND ur.user_id = ? AND ur.deleted = 0
                    """, String.class, tenantId, userId);
            if (!codes.isEmpty()) {
                return codes;
            }
        } catch (Exception ignored) {
        }
        return principal.isSuperAdmin() ? List.of("platform_super_admin") : List.of();
    }

    private long countSafe(String sql, Object... args) {
        try {
            Long val = jdbcTemplate.queryForObject(sql, Long.class, args);
            return val != null ? val : 0L;
        } catch (Exception ex) {
            return 0L;
        }
    }

    private Map<String, Object> parseJsonMap(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }

    private BigDecimal extractAmount(Map<String, Object> form) {
        return extractNumber(form, "amount", "totalAmount", "money", "price", "fee", "报销金额", "申请金额", "金额", "总金额");
    }

    private BigDecimal extractNumber(Map<String, Object> form, String... candidateKeys) {
        if (form == null || form.isEmpty()) return null;
        for (Map.Entry<String, Object> entry : form.entrySet()) {
            String k = entry.getKey() == null ? "" : entry.getKey().toLowerCase(Locale.ROOT);
            for (String candidate : candidateKeys) {
                if (k.equals(candidate.toLowerCase(Locale.ROOT)) || k.contains(candidate.toLowerCase(Locale.ROOT))) {
                    Object v = entry.getValue();
                    if (v instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
                    if (v instanceof String s) {
                        String cleaned = s.replaceAll("[^0-9.]", "");
                        if (!cleaned.isBlank()) {
                            try {
                                return new BigDecimal(cleaned);
                            } catch (NumberFormatException ignored) {
                            }
                        }
                    }
                }
            }
        }
        return null;
    }

    private String buildGreeting(String username) {
        int hour = LocalTime.now().getHour();
        String slot = hour < 11 ? "早上好" : (hour < 14 ? "中午好" : (hour < 18 ? "下午好" : "晚上好"));
        return slot + "，" + username;
    }

    private String resolveRoleLabel(List<String> roles) {
        if (roles == null || roles.isEmpty()) return "企业成员";
        if (roles.contains("platform_super_admin")) return "集团总裁 / 超管视角";
        if (roles.contains("re_group_analyst")) return "集团经营分析视角";
        if (roles.contains("re_app_admin")) return "业务应用管理员视角";
        if (roles.contains("re_store_manager")) return "店长与团队管理视角";
        if (roles.contains("re_advisor")) return "一线置业顾问视角";
        if (roles.contains("platform_auditor")) return "风控合规总监视角";
        if (roles.contains("platform_ops")) return "区域营销总监视角";
        return "协同工作台视角";
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }
}
