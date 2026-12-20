package com.saasbasics.platform.modules.ai.application.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.application.dto.AiChatRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeCitationDTO;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * 统一 AI-Native 2.0 Copilot 编排引擎：
 * - 自动感知当前页面上下文与权限边界，严禁越权调工具；
 * - 动态编排平台与行业扩展模块注册的全部 {@link AiToolHandler}；
 * - 实时输出 SSE 结构化事件：tool_call / tool_result / citations / chart / actions / meta / delta / done；
 * - 支持真实大模型流式推理，未配置外部模型密钥时无缝基于实时业务数据生成结构化分析与图表。
 */
@Service
public class AiCopilotOrchestratorService {

    private static final Logger log = LoggerFactory.getLogger(AiCopilotOrchestratorService.class);
    private final ExecutorService executor = Executors.newCachedThreadPool();

    private final AiChatGatewayService chatGatewayService;
    private final AiMcpGovernanceService mcpGovernanceService;
    private final KnowledgeRagService knowledgeRagService;
    private final ObjectMapper objectMapper;

    public AiCopilotOrchestratorService(
            AiChatGatewayService chatGatewayService,
            AiMcpGovernanceService mcpGovernanceService,
            KnowledgeRagService knowledgeRagService,
            ObjectMapper objectMapper
    ) {
        this.chatGatewayService = chatGatewayService;
        this.mcpGovernanceService = mcpGovernanceService;
        this.knowledgeRagService = knowledgeRagService;
        this.objectMapper = objectMapper;
    }

    public record ToolTraceItem(
            String toolCode,
            String toolName,
            boolean success,
            String summary,
            long latencyMs
    ) {}

    public record CopilotAction(
            String label,
            String type,
            String routePath,
            String mobileRoutePath,
            Map<String, Object> payload
    ) {}

    public record CopilotAskResponse(
            String answer,
            String engineMode,
            String modelId,
            List<ToolTraceItem> toolTraces,
            List<KnowledgeCitationDTO> citations,
            Map<String, Object> chart,
            List<CopilotAction> actions
    ) {}

    public Map<String, Object> getEngineStatus() {
        List<Map<String, Object>> models = chatGatewayService.getModels();
        java.util.function.Predicate<Map<String, Object>> isUsableLive = m -> {
            if (!Boolean.TRUE.equals(m.get("hasApiKey"))) return false;
            String pType = String.valueOf(m.getOrDefault("providerType", "")).toUpperCase(Locale.ROOT);
            if (pType.contains("OLLAMA")) {
                return Boolean.TRUE.equals(m.get("isDefault"));
            }
            return true;
        };
        Map<String, Object> activeLive = models.stream()
                .filter(m -> isUsableLive.test(m) && Boolean.TRUE.equals(m.get("isDefault")))
                .findFirst()
                .orElseGet(() -> models.stream().filter(isUsableLive).findFirst().orElse(null));
        boolean hasLiveModel = activeLive != null;

        List<AiToolHandler> handlers = mcpGovernanceService.listInternalHandlers();
        int kbCount = 0;
        try {
            kbCount = knowledgeRagService.listKnowledgeBases().size();
        } catch (Exception ignored) {
        }

        Map<String, Object> status = new LinkedHashMap<>();
        status.put("hasLiveModel", hasLiveModel);
        status.put("engineMode", hasLiveModel ? "LIVE_LLM" : "HYBRID_TOOLS_AND_RULES");
        status.put("activeModelId", activeLive != null ? activeLive.get("id") : (models.isEmpty() ? "deepseek-chat" : models.getFirst().get("id")));
        status.put("activeModelName", activeLive != null ? activeLive.get("name") : "内置业务工具 + 语义引擎");
        status.put("activeVendor", activeLive != null ? activeLive.get("vendor") : "未配置外部模型密钥");
        status.put("configuredModelsCount", models.size());
        status.put("liveModelsCount", models.stream().filter(isUsableLive).count());
        status.put("registeredToolsCount", handlers.size());
        status.put("registeredTools", handlers.stream().map(h -> Map.of(
                "toolCode", h.toolCode(),
                "toolName", h.toolName(),
                "riskLevel", h.riskLevel().name()
        )).toList());
        status.put("knowledgeBaseCount", kbCount);
        return status;
    }

    public CopilotAskResponse askSync(AiChatRequest request) {
        AuthPrincipal principal = AuthContext.requirePrincipal();
        CopilotExecution exec = executePipeline(request, principal, null);
        return new CopilotAskResponse(
                exec.finalAnswer,
                exec.engineMode,
                exec.usedModelId,
                exec.toolTraces,
                exec.citations,
                exec.chart,
                exec.actions
        );
    }

    public SseEmitter streamCopilot(AiChatRequest request) {
        AuthPrincipal principal = AuthContext.requirePrincipal();
        SseEmitter emitter = new SseEmitter(180_000L);

        executor.submit(() -> {
            AuthContext.set(principal);
            try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openAuthenticated(principal)) {
                CopilotExecution exec = executePipeline(request, principal, emitter);
                sendEvent(emitter, "meta", Map.of(
                        "engineMode", exec.engineMode,
                        "modelId", exec.usedModelId,
                        "toolCount", exec.toolTraces.size(),
                        "citationCount", exec.citations.size(),
                        "hasChart", exec.chart != null
                ));
                if (!exec.streamedDeltaAlready && exec.finalAnswer != null && !exec.finalAnswer.isBlank()) {
                    streamTextInChunks(emitter, exec.finalAnswer);
                }
                sendEvent(emitter, "done", Map.of("status", "DONE"));
                emitter.complete();
            } catch (Exception ex) {
                log.warn("[AI Copilot] Stream execution error: {}", ex.getMessage());
                try {
                    sendEvent(emitter, "error", Map.of("message", ex.getMessage() != null ? ex.getMessage() : "AI 助手响应异常"));
                    emitter.complete();
                } catch (Exception ignoredEx) {
                    emitter.completeWithError(ex);
                }
            } finally {
                TenantAccessContextHolder.clear();
                AuthContext.clear();
            }
        });
        return emitter;
    }

    private static class CopilotExecution {
        final List<ToolTraceItem> toolTraces = new ArrayList<>();
        final List<String> toolContextBlocks = new ArrayList<>();
        final List<KnowledgeCitationDTO> citations = new ArrayList<>();
        final List<CopilotAction> actions = new ArrayList<>();
        Map<String, Object> chart;
        String finalAnswer = "";
        String engineMode = "HYBRID_TOOLS_AND_RULES";
        String usedModelId = "semantic-tools-v2";
        boolean streamedDeltaAlready = false;
    }

    private CopilotExecution executePipeline(AiChatRequest request, AuthPrincipal principal, SseEmitter emitter) {
        CopilotExecution exec = new CopilotExecution();
        Long tenantId = principal.tenantId() != null ? principal.tenantId() : 1L;
        Long userId = principal.userId() != null ? principal.userId() : 1L;
        Set<String> perms = principal.permissions() != null
                ? new java.util.LinkedHashSet<>(principal.permissions()) : Set.of();

        String question = extractLastUserQuestion(request);
        String qLower = question.toLowerCase(Locale.ROOT);
        boolean enableTools = !Boolean.FALSE.equals(request.getEnableTools());
        boolean enableRag = !Boolean.FALSE.equals(request.getEnableRag());

        // 1. Optional attached image multimodal extraction
        if (request.getAttachmentImageBase64() != null && !request.getAttachmentImageBase64().isBlank()) {
            long t0 = System.currentTimeMillis();
            emitToolStart(emitter, "multimodal.vision.extract", "视觉识图结构化提取");
            try {
                String rawBase64 = request.getAttachmentImageBase64();
                int commaIdx = rawBase64.indexOf(',');
                if (commaIdx > 0) {
                    rawBase64 = rawBase64.substring(commaIdx + 1);
                }
                byte[] imgBytes = Base64.getDecoder().decode(rawBase64.trim());
                String mime = request.getAttachmentMimeType() != null && !request.getAttachmentMimeType().isBlank()
                        ? request.getAttachmentMimeType() : "image/png";
                String visionPrompt = "请提取这张业务图片中的全部关键信息（如客户称呼、手机号、预算、意向项目/产品、沟通要点、价格明细或审批字段），以清晰的中文要点列出。用户补充提问：" + question;
                AiGatewayFacade.VisionExtractionOutput vOut = chatGatewayService.extractFromImage(
                        new AiGatewayFacade.VisionExtractionCommand(imgBytes, mime, visionPrompt)
                );
                long ms = Math.max(1L, System.currentTimeMillis() - t0);
                if (vOut != null && vOut.success()) {
                    recordToolTrace(exec, emitter, "multimodal.vision.extract", "视觉识图结构化提取", true,
                            "已通过 " + vOut.modelId() + " 解析图片关键内容", ms);
                    exec.toolContextBlocks.add("【图片视觉解析结果】\n" + vOut.content());
                } else {
                    String err = vOut != null ? vOut.errorMessage() : "未配置视觉大模型密钥";
                    recordToolTrace(exec, emitter, "multimodal.vision.extract", "视觉识图结构化提取", false, err, ms);
                    exec.toolContextBlocks.add("【图片视觉解析提示】" + err + "（请在「系统设置 → AI 模型配置」中为通义千问 / OpenAI / Gemini 填入 API Key 即可解锁实时视觉识图）");
                }
            } catch (Exception ex) {
                recordToolTrace(exec, emitter, "multimodal.vision.extract", "视觉识图结构化提取", false,
                        "图片解码失败：" + ex.getMessage(), System.currentTimeMillis() - t0);
            }
        }

        // 2. Intelligent Business Tool-Calling (auto-discovers all authorized Spring AiToolHandler beans)
        if (enableTools && !question.isBlank()) {
            List<PlannedToolInvocation> planned = planBusinessTools(qLower, question, request, perms);
            for (PlannedToolInvocation inv : planned) {
                AiToolHandler handler = mcpGovernanceService.findInternalHandler(inv.toolCode());
                if (handler == null || !hasPermission(perms, handler.permissionCode())) {
                    continue;
                }
                emitToolStart(emitter, handler.toolCode(), handler.toolName());
                long t0 = System.currentTimeMillis();
                AiToolExecutionResult res = handler.execute(tenantId, userId, inv.arguments());
                long ms = Math.max(1L, System.currentTimeMillis() - t0);
                recordToolTrace(exec, emitter, handler.toolCode(), handler.toolName(), res.success(), res.summary(), ms);
                if (res.success()) {
                    exec.toolContextBlocks.add("【工具 " + handler.toolName() + " 返回】\n摘要：" + res.summary() + "\n数据：" + truncate(res.payloadJson(), 2600));
                    extractRichWidgetsFromToolResult(handler.toolCode(), res.payloadJson(), exec, emitter);
                }
            }
        }

        // 3. Enterprise RAG Knowledge Retrieval (with verifiable citations)
        if (enableRag && !question.isBlank() && shouldRunRag(qLower, exec.toolTraces.isEmpty())) {
            long t0 = System.currentTimeMillis();
            emitToolStart(emitter, "platform.knowledge.search", "企业知识库 RAG 溯源检索");
            try {
                List<KnowledgeCitationDTO> hits = knowledgeRagService.hybridSearch(null, question, 4);
                long ms = Math.max(1L, System.currentTimeMillis() - t0);
                if (hits != null && !hits.isEmpty()) {
                    exec.citations.addAll(hits);
                    recordToolTrace(exec, emitter, "platform.knowledge.search", "企业知识库 RAG 溯源检索", true,
                            "命中 " + hits.size() + " 条企业知识库权威片段", ms);
                    sendEvent(emitter, "citations", hits);
                    StringBuilder ragBlock = new StringBuilder("【企业知识库 RAG 检索依据】\n");
                    for (KnowledgeCitationDTO c : hits) {
                        ragBlock.append("[").append(c.citationNo()).append("] 《").append(c.docName()).append("》：")
                                .append(truncate(c.excerpt(), 360)).append("\n");
                    }
                    exec.toolContextBlocks.add(ragBlock.toString());
                } else {
                    recordToolTrace(exec, emitter, "platform.knowledge.search", "企业知识库 RAG 溯源检索", true,
                            "知识库暂无直接命中片段，已结合实时业务库数据作答", ms);
                }
            } catch (Exception ex) {
                recordToolTrace(exec, emitter, "platform.knowledge.search", "企业知识库 RAG 溯源检索", false,
                        "检索跳过：" + ex.getMessage(), System.currentTimeMillis() - t0);
            }
        }

        if (!exec.actions.isEmpty()) {
            sendEvent(emitter, "actions", exec.actions);
        }

        // 4. Synthesize answer via Live LLM (preferred) or Structured Live-Data Synthesizer (zero-downtime fallback)
        String requestedModel = request.getModel() != null && !request.getModel().isBlank() ? request.getModel() : "deepseek-chat";
        if (chatGatewayService.hasUsableModel()) {
            try {
                List<AiGatewayFacade.ChatMessage> llmMessages = buildAugmentedPromptMessages(request, principal, exec);
                StringBuilder buf = new StringBuilder();
                boolean[] failed = {false};
                if (emitter != null) {
                    chatGatewayService.streamComplete(
                            new AiGatewayFacade.ChatCompletionCommand(requestedModel, request.getPromptCode(), llmMessages, request.getTemperature()),
                            delta -> {
                                buf.append(delta);
                                sendEvent(emitter, "delta", Map.of("content", delta));
                            },
                            () -> {},
                            err -> {
                                log.warn("[AI Copilot] Live LLM stream error, falling back to live-data synthesizer: {}", err.getMessage());
                                failed[0] = true;
                            }
                    );
                } else {
                    AiGatewayFacade.ChatCompletionOutput out = chatGatewayService.complete(
                            new AiGatewayFacade.ChatCompletionCommand(requestedModel, request.getPromptCode(), llmMessages, request.getTemperature())
                    );
                    if (out != null && out.reply() != null && !out.reply().isBlank()) {
                        buf.append(out.reply());
                    } else {
                        failed[0] = true;
                    }
                }
                if (!failed[0] && buf.length() > 0) {
                    exec.finalAnswer = buf.toString();
                    exec.engineMode = "LIVE_LLM";
                    exec.usedModelId = requestedModel;
                    exec.streamedDeltaAlready = emitter != null;
                    return exec;
                }
            } catch (Exception ex) {
                log.warn("[AI Copilot] Live LLM call failed, falling back to live-data synthesizer: {}", ex.getMessage());
            }
        }

        // Fallback: Rich live-data-grounded markdown synthesis (never returns empty/error when tools ran)
        exec.finalAnswer = synthesizeGroundedFallbackAnswer(question, request, exec);
        exec.engineMode = "HYBRID_TOOLS_AND_RULES";
        exec.usedModelId = "live-tools-synthesizer";
        return exec;
    }

    private record PlannedToolInvocation(String toolCode, Map<String, Object> arguments) {}

    private List<PlannedToolInvocation> planBusinessTools(
            String qLower,
            String rawQuestion,
            AiChatRequest request,
            Set<String> perms
    ) {
        List<PlannedToolInvocation> list = new ArrayList<>();
        String route = request.getPageRoute() != null ? request.getPageRoute().toLowerCase(Locale.ROOT) : "";

        boolean hasReInventory = mcpGovernanceService.findInternalHandler("real_estate.projects.inventory") != null;
        boolean hasReCustomer = mcpGovernanceService.findInternalHandler("real_estate.customer.lookup") != null;
        boolean hasRePerf = mcpGovernanceService.findInternalHandler("real_estate.sales.performance") != null;
        boolean hasReAgent = mcpGovernanceService.findInternalHandler("real_estate.advisor.plan") != null;

        // 1. Advisor action planning (write intent: 约带看 / 改预算 / 写跟进 / 建客)
        if (hasReAgent && (qLower.contains("帮我") || qLower.contains("帮") || qLower.contains("约带看")
                || qLower.contains("写跟进") || qLower.contains("预算调") || qLower.contains("建客")
                || qLower.contains("预约") && (qLower.contains("看房") || qLower.contains("带看")))) {
            Map<String, Object> args = new LinkedHashMap<>();
            args.put("instruction", rawQuestion);
            if (request.getEntityId() != null && request.getEntityId().matches("\\d+")
                    && "opportunity".equalsIgnoreCase(request.getEntityType())) {
                args.put("opportunityId", Long.parseLong(request.getEntityId()));
            }
            list.add(new PlannedToolInvocation("real_estate.advisor.plan", args));
        }

        // 2. Workflow pending approvals
        if (qLower.contains("审批") || qLower.contains("待办") || qLower.contains("流程") || route.contains("/workflow")) {
            list.add(new PlannedToolInvocation("platform.workflow.pending", Map.of("scope", "mine", "limit", 10)));
        }

        // 3. Real Estate projects / inventory / cities
        if (hasReInventory && (qLower.contains("楼盘") || qLower.contains("在售") || qLower.contains("项目")
                || qLower.contains("房源") || qLower.contains("货值") || qLower.contains("销控")
                || qLower.contains("北京") || qLower.contains("秦皇岛") || route.contains("/real_estate/projects"))) {
            Map<String, Object> args = new LinkedHashMap<>();
            if (qLower.contains("北京")) args.put("city", "北京");
            else if (qLower.contains("秦皇岛") || qLower.contains("北戴河")) args.put("city", "秦皇岛");
            list.add(new PlannedToolInvocation("real_estate.projects.inventory", args));
        }

        // 4. Real Estate customer opportunities vs CRM customers
        if (hasReCustomer && (qLower.contains("购房") || qLower.contains("意向") || qLower.contains("公海")
                || qLower.contains("跟进") || qLower.contains("带看") || route.contains("/real_estate/customers"))) {
            list.add(new PlannedToolInvocation("real_estate.customer.lookup", Map.of("limit", 10)));
        } else if (qLower.contains("客户") || qLower.contains("商机") || qLower.contains("线索") || route.contains("/crm")) {
            if (hasReCustomer) {
                list.add(new PlannedToolInvocation("real_estate.customer.lookup", Map.of("limit", 8)));
            }
            list.add(new PlannedToolInvocation("platform.crm.customer.search", Map.of("limit", 8)));
        }

        // 5. Real Estate sales & performance overview
        if (hasRePerf && (qLower.contains("业绩") || qLower.contains("经营") || qLower.contains("指标")
                || qLower.contains("去化") || qLower.contains("简报") || qLower.contains("汇总")
                || qLower.contains("大屏") || route.equals("/dashboard"))) {
            list.add(new PlannedToolInvocation("real_estate.sales.performance", Map.of()));
        }

        // 6. Statistical / analytical / chart query -> ChatBI NL2SQL (generates inline ECharts!)
        if (qLower.contains("统计") || qLower.contains("排行") || qLower.contains("分布") || qLower.contains("对比")
                || qLower.contains("趋势") || qLower.contains("占比") || qLower.contains("图表") || qLower.contains("分析")
                || qLower.contains("问数") || qLower.contains("漏斗") || qLower.contains("汇总")) {
            list.add(new PlannedToolInvocation("platform.data.nl2sql", Map.of("question", rawQuestion, "maxRows", 20)));
        }

        // 7. System telemetry / audit / quota
        if (qLower.contains("系统") || qLower.contains("性能") || qLower.contains("内存") || qLower.contains("健康")) {
            list.add(new PlannedToolInvocation("platform.metrics.summary", Map.of()));
        }
        if (qLower.contains("审计") || qLower.contains("操作日志") || qLower.contains("安全")) {
            list.add(new PlannedToolInvocation("platform.audit.recent", Map.of()));
        }
        if (qLower.contains("配额") || qLower.contains("额度") || qLower.contains("用量")) {
            list.add(new PlannedToolInvocation("platform.tenant.quota", Map.of()));
        }

        // Ensure at least 1 contextual live-data tool runs if nothing matched directly and it looks like a business overview
        if (list.isEmpty() && (qLower.contains("今天") || qLower.contains("概览") || qLower.contains("情况") || qLower.contains("汇报"))) {
            if (hasRePerf) {
                list.add(new PlannedToolInvocation("real_estate.sales.performance", Map.of()));
            }
            list.add(new PlannedToolInvocation("platform.workflow.pending", Map.of("scope", "mine", "limit", 6)));
        }

        return list;
    }

    private void extractRichWidgetsFromToolResult(
            String toolCode,
            String payloadJson,
            CopilotExecution exec,
            SseEmitter emitter
    ) {
        if (payloadJson == null || payloadJson.isBlank()) {
            return;
        }
        try {
            JsonNode node = objectMapper.readTree(payloadJson);
            if ("platform.data.nl2sql".equals(toolCode)) {
                int rowCount = node.path("rowCount").asInt(0);
                if (rowCount > 0 && !node.path("chartXAxis").asText("").isBlank() && !node.path("chartSeriesField").asText("").isBlank()) {
                    Map<String, Object> chartMap = objectMapper.convertValue(node, new TypeReference<>() {});
                    exec.chart = chartMap;
                    sendEvent(emitter, "chart", chartMap);
                }
                String qText = node.path("question").asText("");
                String encodedQ = qText.isBlank() ? "" : java.net.URLEncoder.encode(qText, java.nio.charset.StandardCharsets.UTF_8);
                exec.actions.add(new CopilotAction(
                        "在 AI 数据副驾驶中深入下钻",
                        "NAVIGATE",
                        encodedQ.isBlank() ? "/ai/data-copilot" : "/ai/data-copilot?q=" + encodedQ,
                        encodedQ.isBlank() ? "/pages/ai/index" : "/pages/ai/index?prompt=" + encodedQ,
                        Map.of("question", qText)
                ));
            } else if ("platform.workflow.pending".equals(toolCode)) {
                if (node.path("totalPendingTasks").asInt(0) > 0) {
                    exec.actions.add(new CopilotAction(
                            "前往审批中心处理待办",
                            "NAVIGATE",
                            "/workflow",
                            "/pages/workflow/list",
                            Map.of()
                    ));
                }
            } else if ("real_estate.projects.inventory".equals(toolCode)) {
                exec.actions.add(new CopilotAction(
                        "查看在售项目地图与销控",
                        "NAVIGATE",
                        "/apps/real_estate/projects",
                        "/pages/real-estate/projects",
                        Map.of()
                ));
            } else if ("real_estate.customer.lookup".equals(toolCode)) {
                exec.actions.add(new CopilotAction(
                        "打开客户资源与机会台账",
                        "NAVIGATE",
                        "/apps/real_estate/customers",
                        "/pages/real-estate/opportunities",
                        Map.of()
                ));
            } else if ("real_estate.sales.performance".equals(toolCode)) {
                exec.actions.add(new CopilotAction(
                        "打开房产经营战略大屏",
                        "NAVIGATE",
                        "/apps/real_estate/analytics/executive",
                        "/pages/real-estate/workbench",
                        Map.of()
                ));
            } else if ("real_estate.advisor.plan".equals(toolCode)) {
                long planId = node.path("planId").asLong(0);
                if (planId > 0) {
                    exec.actions.add(new CopilotAction(
                            "一键确认执行 Agent 规划动作",
                            "EXECUTE_RE_AGENT_PLAN",
                            "/apps/real_estate/work/today",
                            "/pages/real-estate/workbench",
                            Map.of("planId", planId, "actions", objectMapper.convertValue(node.path("actions"), Object.class))
                    ));
                }
            }
        } catch (Exception ex) {
            log.debug("Failed to parse rich widget from tool {}: {}", toolCode, ex.getMessage());
        }
    }

    private List<AiGatewayFacade.ChatMessage> buildAugmentedPromptMessages(
            AiChatRequest request,
            AuthPrincipal principal,
            CopilotExecution exec
    ) {
        List<AiGatewayFacade.ChatMessage> out = new ArrayList<>();
        StringBuilder sys = new StringBuilder();
        sys.append("你是「天枢协同云平台」企业级 AI 经营助手（AI-Native 2.0）。\n");
        sys.append("当前登录用户：").append(principal.username()).append("。\n");
        if (request.getPageRoute() != null && !request.getPageRoute().isBlank()) {
            sys.append("用户当前所在页面：").append(request.getPageTitle() != null ? request.getPageTitle() : "")
                    .append(" (").append(request.getPageRoute()).append(")。\n");
        }
        sys.append("请严格基于下方实时业务工具返回数据与企业知识库检索片段作答：\n");
        sys.append("1. 引用真实数字和项目/客户名称，绝不编造不存在的数据；\n");
        sys.append("2. 引用知识库内容时务必使用 [1]、[2] 等角标对应原文编号；\n");
        sys.append("3. 用清晰的中文 Markdown（小标题、要点列表、加粗关键指标）输出，最后给出 2-3 条可立即执行的经营/行动建议。\n");

        if (!exec.toolContextBlocks.isEmpty()) {
            sys.append("\n=== 实时业务上下文 ===\n");
            for (String block : exec.toolContextBlocks) {
                sys.append(block).append("\n\n");
            }
        }
        out.add(new AiGatewayFacade.ChatMessage("system", sys.toString()));

        if (request.getMessages() != null) {
            int start = Math.max(0, request.getMessages().size() - 8);
            for (int i = start; i < request.getMessages().size(); i++) {
                AiChatRequest.ChatMessage m = request.getMessages().get(i);
                if (m.getRole() != null && m.getContent() != null && !"system".equalsIgnoreCase(m.getRole())) {
                    out.add(new AiGatewayFacade.ChatMessage(m.getRole(), m.getContent()));
                }
            }
        }
        return out;
    }

    private String synthesizeGroundedFallbackAnswer(String question, AiChatRequest request, CopilotExecution exec) {
        StringBuilder sb = new StringBuilder();
        sb.append("### 实时业务数据洞察\n\n");

        if (request.getPageTitle() != null && !request.getPageTitle().isBlank()) {
            sb.append("> 已感知当前工作上下文：**").append(request.getPageTitle()).append("**\n\n");
        }

        if (!exec.toolTraces.isEmpty()) {
            for (ToolTraceItem trace : exec.toolTraces) {
                if (trace.success()) {
                    sb.append("- **").append(trace.toolName()).append("**：").append(trace.summary()).append("\n");
                }
            }
            sb.append("\n");
        }

        if (exec.chart != null) {
            Object title = exec.chart.get("chartTitle");
            sb.append("#### 可视化分析：").append(title != null ? title : "实时统计结果").append("\n");
            Object insightsObj = exec.chart.get("insights");
            if (insightsObj instanceof List<?> ins && !ins.isEmpty()) {
                for (Object line : ins) {
                    sb.append("- ").append(line).append("\n");
                }
            }
            sb.append("\n下方已同步生成可交互图表，您可以直接查看明细或点击跳转深入下钻。\n\n");
        }

        if (!exec.citations.isEmpty()) {
            sb.append("#### 企业知识库权威依据\n");
            for (KnowledgeCitationDTO c : exec.citations) {
                sb.append("- **[").append(c.citationNo()).append("] 《").append(c.docName()).append("》**：")
                        .append(truncate(c.excerpt(), 180)).append("\n");
            }
            sb.append("\n");
        }

        if (exec.toolTraces.isEmpty() && exec.citations.isEmpty()) {
            sb.append("已收到您的问题：「").append(question).append("」。\n\n");
            sb.append("您可以直接让我为您执行以下真实业务检索与分析：\n");
            sb.append("- **实时问数**：例如「按在售楼盘汇总总货值与可售余量排行」「按业务模块统计操作审计分布」\n");
            sb.append("- **审批与待办**：例如「梳理当前待我审批的业务单据优先级」\n");
            sb.append("- **客户与项目**：例如「查看北京在售楼盘与高意向客户情况」\n");
            sb.append("- **一句话行动规划**：例如「帮沈先生预算调到680万并约明天下午2点带看中海寰宇未来」\n\n");
        }

        sb.append("---\n");
        sb.append("*当前运行于 **实时业务工具 + 语义引擎模式**；前往「系统设置 → AI 模型配置」填入 DeepSeek / 通义千问 / Gemini / OpenAI 任意 API Key 后，即可立即激活大模型深度推理与多模态识图。*");
        return sb.toString();
    }

    private boolean shouldRunRag(String qLower, boolean noBusinessToolsMatched) {
        return noBusinessToolsMatched
                || qLower.contains("政策") || qLower.contains("制度") || qLower.contains("规定")
                || qLower.contains("流程") || qLower.contains("话术") || qLower.contains("贷款")
                || qLower.contains("首付") || qLower.contains("税费") || qLower.contains("知识库")
                || qLower.contains("怎么") || qLower.contains("如何") || qLower.contains("标准")
                || qLower.contains("汇报") || qLower.contains("提纲") || qLower.contains("卖点");
    }

    private boolean hasPermission(Set<String> userPerms, String required) {
        if (required == null || required.isBlank()) {
            return true;
        }
        return userPerms.contains("*") || userPerms.contains("*:*:*") || userPerms.contains(required);
    }

    private String extractLastUserQuestion(AiChatRequest request) {
        if (request == null || request.getMessages() == null) {
            return "";
        }
        for (int i = request.getMessages().size() - 1; i >= 0; i--) {
            AiChatRequest.ChatMessage m = request.getMessages().get(i);
            if ("user".equalsIgnoreCase(m.getRole()) && m.getContent() != null && !m.getContent().isBlank()) {
                return m.getContent().trim();
            }
        }
        return "";
    }

    private void emitToolStart(SseEmitter emitter, String toolCode, String toolName) {
        sendEvent(emitter, "tool_call", Map.of(
                "toolCode", toolCode,
                "toolName", toolName,
                "status", "RUNNING"
        ));
    }

    private void recordToolTrace(
            CopilotExecution exec,
            SseEmitter emitter,
            String toolCode,
            String toolName,
            boolean success,
            String summary,
            long latencyMs
    ) {
        ToolTraceItem item = new ToolTraceItem(toolCode, toolName, success, summary, latencyMs);
        exec.toolTraces.add(item);
        sendEvent(emitter, "tool_result", item);
    }

    private void streamTextInChunks(SseEmitter emitter, String text) {
        int chunkSize = 24;
        for (int i = 0; i < text.length(); i += chunkSize) {
            String piece = text.substring(i, Math.min(text.length(), i + chunkSize));
            sendEvent(emitter, "delta", Map.of("content", piece));
        }
    }

    private void sendEvent(SseEmitter emitter, String eventName, Object data) {
        if (emitter == null) {
            return;
        }
        try {
            emitter.send(SseEmitter.event().name(eventName).data(objectMapper.writeValueAsString(data)));
        } catch (IOException ignored) {
        }
    }

    private static String truncate(String s, int maxLen) {
        if (s == null) return "";
        return s.length() <= maxLen ? s : s.substring(0, maxLen) + "...";
    }
}
