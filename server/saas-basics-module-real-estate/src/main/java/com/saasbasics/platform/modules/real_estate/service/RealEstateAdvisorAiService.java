package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReFeedAiDtos;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorAiMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorAgentMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReFeedAiMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 销售顾问侧「穷极 AI 赋能」6 大实战闭环引擎：
 * 1) 事中·微信/谈单秒回外挂（文字 + 截图视觉识图 3 风格即发回复）
 * 2) 事后·零打字一键回写 CRM 档案、偏好、待办计划与跟进记录
 * 3) 事前·30 秒拨前/带看前极速战前简报（MySQL 持久化快照秒开）
 * 4) 首页·今日 AI 赚钱行动队列（按成交胜率 × 紧迫度实时排序）
 * 5) 成交助攻·客户专属《置业算价对比方案卡》可转发微信
 * 6) 实战陪练·基于真实丢分录音的 AI 刁钻客户多轮对练与教练打分
 */
@Service
public class RealEstateAdvisorAiService {

    private static final Logger log = LoggerFactory.getLogger(RealEstateAdvisorAiService.class);
    private final ExecutorService sseExecutor = Executors.newCachedThreadPool();

    private final ReAdvisorAiMapper advisorMapper;
    private final ReAdvisorAgentMapper grants;
    private final RealEstateTradeAndMatchService matching;
    private final RealEstateSalesAccess salesAccess;
    private final ReFeedAiMapper feedAiMapper;
    private final RealEstateAiStandardService aiStandardService;
    private final RealEstateOperationsService operationsService;
    private final RealEstateKnowledgeRagBridge knowledgeRagBridge;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateAdvisorAiService(
            ReAdvisorAiMapper advisorMapper, RealEstateTradeAndMatchService matching, RealEstateSalesAccess salesAccess,
            ReFeedAiMapper feedAiMapper,
            RealEstateAiStandardService aiStandardService,
            RealEstateOperationsService operationsService,
            RealEstateKnowledgeRagBridge knowledgeRagBridge,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper, ReAdvisorAgentMapper grants) {
        this.grants = grants;
        this.advisorMapper = advisorMapper;
        this.matching = matching;
        this.salesAccess = salesAccess;
        this.feedAiMapper = feedAiMapper;
        this.aiStandardService = aiStandardService;
        this.operationsService = operationsService;
        this.knowledgeRagBridge = knowledgeRagBridge;
        this.aiGatewayProvider = aiGatewayProvider;
        this.objectMapper = objectMapper;
    }

    private AuthPrincipal requireActor() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null || p.userId() == null) {
            throw new BizException("UNAUTHORIZED", "请先登录后操作");
        }
        return p;
    }

    private void requireLiveAi(AuthPrincipal actor) {
        var context = TenantAccessContextHolder.current();
        if (context == null || !Objects.equals(actor.tenantId(),context.tenantId())
                || !Objects.equals(actor.userId(),context.actorId())) {
            throw new BizException("FORBIDDEN","登录身份或空间已变更，请刷新后重试");
        }
        RealEstateAdvisorAgentService.requireAiAccess(grants,actor,"query");
    }

    private Map<String, Object> requireScopedOpportunity(AuthPrincipal actor, Long opportunityId) {
        if (opportunityId == null) {
            throw new BizException("BAD_REQUEST", "请指定客户机会 ID");
        }
        Map<String, Object> opp = advisorMapper.findOpportunityDetail(actor.tenantId(), opportunityId);
        if (opp == null) {
            throw new BizException("NOT_FOUND", "客户档案不存在");
        }
        if (!Objects.equals(asLong(opp.get("owner_user_id")),actor.userId())) {
            if (!RealEstateRoleAccess.managesOpportunities(actor)
                    || "SUMMARY_ONLY".equalsIgnoreCase(str(opp.get("visibility_scope"),""))) {
                throw new BizException("FORBIDDEN", "无权查看该客户详情");
            }
            var sc = operationsService.scope(actor);
            Long dept = asLong(opp.get("dept_id"));
            if (!sc.all() && (dept==null || !sc.departments().contains(dept)))
                throw new BizException("FORBIDDEN", "无权查看该客户详情");
        }
        return opp;
    }

    // ==================== 1. 事中·微信/谈单秒回外挂 ====================

    public ReplyCopilotResponse replyCopilot(ReplyCopilotRequest req) {
        AuthPrincipal actor = requireActor();
        requireLiveAi(actor);
        if (req == null || req.customerMessage() == null || req.customerMessage().isBlank()) {
            throw new BizException("BAD_REQUEST", "请输入客户刚发来的原话或异议内容");
        }
        String scene = (req.scene() == null || req.scene().isBlank()) ? "WECHAT" : req.scene().trim().toUpperCase(Locale.ROOT);
        Map<String, Object> opp = req.opportunityId() != null ? requireScopedOpportunity(actor, req.opportunityId()) : null;
        String customerName = opp != null ? str(opp.get("customer_name"), "客户") : "客户";

        String contextDossier = buildCompactCustomerContext(actor.tenantId(), opp, 3, 8);
        String basePrompt = stripContractBlock(aiStandardService.loadProfileForTenant(actor.tenantId()).compiledSystemPromptPreview());
        List<RagCitationItem> ragCitations = knowledgeRagBridge.retrieve(
                actor.tenantId(), actor.userId(),
                req.customerMessage().trim() + (opp != null ? " " + str(opp.get("blockers_text"), "") : ""),
                4
        );
        String ragPromptBlock = knowledgeRagBridge.formatPromptContext(ragCitations);

        String systemPrompt = basePrompt + """

仅可使用有依据的事实，不编造报价、政策、优惠、库存、接送安排或客户意愿。缺少依据时先提问。
【当前任务：房产置业顾问事中「3秒秒回外挂」AI副驾驶】
你正在实时辅助置业顾问回复客户刚刚发来的微信/现场异议。请深度结合客户历史上下文、企业知识库 RAG 权威片段与本公司销冠话术库，严格仅输出合法 JSON（不要 Markdown 代码块）：
{
  "customerSubtext": "提示仍需核实的问题（35字以内）",
  "doNotSay": "千万别这样回（点出新手最容易踩的雷区回复，40字以内）",
  "replies": [
    {"styleKey": "DATA", "styleLabel": "专业算账版", "strategyTip": "用数据/政策/对比打消顾虑", "script": "可直接粘贴发微信的完整回复（70~140字，自然口语不机械；引用政策/数据时可在句末标注[1]）"},
    {"styleKey": "EMPATHY", "styleLabel": "情绪共鸣版", "strategyTip": "先顺毛认可再引导见面", "script": "可直接粘贴发微信的完整回复（70~140字）"},
    {"styleKey": "URGENCY", "styleLabel": "约定下一步", "strategyTip": "确认联系意愿和时间", "script": "可直接粘贴发微信的完整回复（70~140字）"}
  ],
  "competitorCounterCard": ["硬核反杀抓手1（数据或产品细节）", "硬核反杀抓手2", "硬核反杀抓手3"]
}
""";

        String userPrompt = "场景：" + scene + "\n"
                + "客户称呼：" + customerName + "\n"
                + "客户刚刚说/发来的原话：\n「" + req.customerMessage().trim() + "」\n\n"
                + (ragPromptBlock.isBlank() ? "" : ragPromptBlock + "\n")
                + (contextDossier.isBlank() ? "" : "该客户历史背景：\n" + contextDossier);

        String aiSource = ragCitations.isEmpty() ? "RULE_ENGINE" : "RAG_RULE_ENGINE";
        String subtext = "根据客户原话确认顾虑，不推测动机。";
        String doNotSay = "切忌直接说「这已经是最低价降不了了」或贬低竞品，会立刻引发防备与冷场。";
        List<ReplyOption> replies = suggestedReplies(req.customerMessage().trim());
        List<String> counterCard = buildDefaultCounterCard(ragCitations);

        LlmCallOutcome llm = callLlmJson(actor.tenantId(), actor.userId(), "RE_REPLY_COPILOT", systemPrompt, userPrompt, 0.35);
        if (llm.parsed != null && llm.parsed.get("replies") instanceof List<?> rawList && !rawList.isEmpty()) {
            aiSource = (ragCitations.isEmpty() ? "LLM:" : "RAG+LLM:") + llm.modelCode;
            subtext = str(llm.parsed.get("customerSubtext"), subtext);
            doNotSay = str(llm.parsed.get("doNotSay"), doNotSay);
            List<ReplyOption> parsedReplies = new ArrayList<>();
            for (Object o : rawList) {
                if (o instanceof Map<?, ?> m) {
                    String script = str(m.get("script"), "");
                    if (!script.isBlank()) {
                        parsedReplies.add(new ReplyOption(
                                str(m.get("styleKey"), "OPTION"),
                                str(m.get("styleLabel"), "推荐回复"),
                                str(m.get("strategyTip"), "结合客户画像定制"),
                                script
                        ));
                    }
                }
            }
            if (!parsedReplies.isEmpty()) replies = parsedReplies;
            List<String> cc = toStringList(llm.parsed.get("competitorCounterCard"));
            if (!cc.isEmpty()) counterCard = cc;
        }

        ReplyCopilotResponse tmp = new ReplyCopilotResponse(
                null, req.opportunityId(), customerName, scene, req.customerMessage().trim(),
                subtext, doNotSay, replies, counterCard, aiSource, ragCitations
        );
        Long logId = persistCopilotLog(actor, req.opportunityId(), scene, req.customerMessage().trim(), aiSource, tmp);
        return new ReplyCopilotResponse(
                logId, req.opportunityId(), customerName, scene, req.customerMessage().trim(),
                subtext, doNotSay, replies, counterCard, aiSource, ragCitations
        );
    }

    /**
     * 1C. 事中·微信/谈单秒回外挂（SSE 实时流式推送：先推送知识库 RAG 出处，再逐字流式输出思路与 3 版即发回复）
     */
    public SseEmitter streamReplyCopilot(ReplyCopilotRequest req) {
        AuthPrincipal actor = requireActor();
        requireLiveAi(actor);
        if (req == null || req.customerMessage() == null || req.customerMessage().isBlank()) {
            throw new BizException("BAD_REQUEST", "请输入客户刚发来的原话或异议内容");
        }
        String scene = (req.scene() == null || req.scene().isBlank()) ? "WECHAT" : req.scene().trim().toUpperCase(Locale.ROOT);
        Map<String, Object> opp = req.opportunityId() != null ? requireScopedOpportunity(actor, req.opportunityId()) : null;
        String customerName = opp != null ? str(opp.get("customer_name"), "客户") : "客户";
        String msg = req.customerMessage().trim();

        SseEmitter emitter = new SseEmitter(120_000L);
        sseExecutor.submit(() -> {
            AuthContext.set(actor);
            try (var ignoredTenant = TenantAccessContextHolder.openTenant(actor.tenantId(), actor.tenantCode(), actor.userId())) {
                sendSse(emitter, "status", Map.of("stage", "rag", "message", "正在检索企业房产政策、竞品对比与销冠话术库..."));
                requireLiveAi(actor);
                if (req.opportunityId() != null) requireScopedOpportunity(actor, req.opportunityId());
                List<RagCitationItem> ragCitations = knowledgeRagBridge.retrieve(
                        actor.tenantId(), actor.userId(),
                        msg + (opp != null ? " " + str(opp.get("blockers_text"), "") : ""),
                        4
                );
                sendSse(emitter, "citations", Map.of("citations", ragCitations));
                sendSse(emitter, "status", Map.of("stage", "generating", "message",
                        ragCitations.isEmpty() ? "正在结合客户档案实时生成回复方案..." : "已命中 " + ragCitations.size() + " 条企业知识库依据，正在流式生成 3 版回复..."));

                String contextDossier = buildCompactCustomerContext(actor.tenantId(), opp, 3, 8);
                String basePrompt = stripContractBlock(aiStandardService.loadProfileForTenant(actor.tenantId()).compiledSystemPromptPreview());
                String ragPromptBlock = knowledgeRagBridge.formatPromptContext(ragCitations);

                AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
                boolean streamedByLlm = false;
                StringBuilder liveBuffer = new StringBuilder();
                if (gateway != null && gateway.hasUsableModel()) {
                    try {
                        String streamSystem = basePrompt + """

仅可使用有依据的事实，不编造报价、政策、优惠、库存、接送安排或客户意愿。缺少依据时先提问。
【当前任务：房产置业顾问事中实时流式军师】
请先用简洁清晰的分点中文流式输出给顾问看的破冰分析，并在末尾附上 3 版可直接粘贴发微信的回复（严格包含【专业算账版】【情绪共鸣版】【约定下一步】三个小标题）。若引用政策/竞品依据请标注 [1][2]。""";
                        String streamUser = "场景：" + scene + "\n客户称呼：" + customerName + "\n客户原话：「" + msg + "」\n\n"
                                + (ragPromptBlock.isBlank() ? "" : ragPromptBlock + "\n")
                                + (contextDossier.isBlank() ? "" : "客户背景：\n" + contextDossier);
                        java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
                        final boolean[] streamFailed = {false};
                        requireLiveAi(actor);
                        if (req.opportunityId() != null) requireScopedOpportunity(actor, req.opportunityId());
                        gateway.streamComplete(
                                new AiGatewayFacade.ChatCompletionCommand(
                                        null, "RE_REPLY_COPILOT_STREAM",
                                        List.of(
                                                new AiGatewayFacade.ChatMessage("system", streamSystem),
                                                new AiGatewayFacade.ChatMessage("user", streamUser)
                                        ),
                                        0.35
                                ),
                                delta -> {
                                    liveBuffer.append(delta);
                                    sendSseQuietly(emitter, "delta", Map.of("content", delta));
                                },
                                latch::countDown,
                                err -> {
                                    streamFailed[0] = true;
                                    latch.countDown();
                                }
                        );
                        latch.await(45, java.util.concurrent.TimeUnit.SECONDS);
                        streamedByLlm = !streamFailed[0] && liveBuffer.length() > 20;
                    } catch (Exception llmEx) {
                        log.warn("streamReplyCopilot LLM stream fallback: {}", llmEx.getMessage());
                        streamedByLlm = false;
                    }
                }

                List<ReplyOption> replies = suggestedReplies(msg);
                List<String> counterCard = buildDefaultCounterCard(ragCitations);
                String subtext = "根据客户原话确认顾虑，不推测动机。";
                String doNotSay = "切忌直接说「这已经是最低价降不了了」或贬低竞品，会立刻引发防备与冷场。";
                String aiSource = ragCitations.isEmpty() ? "RULE_STREAM" : "RAG_RULE_STREAM";

                if (streamedByLlm) {
                    aiSource = ragCitations.isEmpty() ? "LLM_STREAM" : "RAG+LLM_STREAM";
                    String full = liveBuffer.toString();
                    List<ReplyOption> extracted = extractRepliesFromStreamMarkdown(full);
                    if (!extracted.isEmpty()) {
                        replies = extracted;
                    }
                    String extractedSubtext = extractLineAfterLabel(full, "潜台词", "核心顾虑");
                    if (!extractedSubtext.isBlank()) subtext = truncate(extractedSubtext, 90);
                    String extractedDont = extractLineAfterLabel(full, "千万别", "避坑", "雷区");
                    if (!extractedDont.isBlank()) doNotSay = truncate(extractedDont, 90);
                } else {
                    // 未配置外部大模型 Key 时，平滑流式吐出已挂载 RAG 知识库的实时分析稿
                    StringBuilder synth = new StringBuilder();
                    synth.append("【客户潜台词拆解】").append(subtext).append("\n");
                    synth.append("【千万别这样回】").append(doNotSay).append("\n\n");
                    if (!ragCitations.isEmpty()) {
                        synth.append("【已命中企业知识库依据】《").append(ragCitations.get(0).docName())
                                .append("》P").append(ragCitations.get(0).pageNo()).append(" · ")
                                .append(ragCitations.get(0).sectionTitle()).append(" [1]\n\n");
                    }
                    for (ReplyOption opt : replies) {
                        synth.append("【").append(opt.styleLabel()).append("】").append(opt.script()).append("\n\n");
                    }
                    streamTextChunks(emitter, synth.toString(), 14, 18L);
                }

                ReplyCopilotResponse tmp = new ReplyCopilotResponse(
                        null, req.opportunityId(), customerName, scene, msg,
                        subtext, doNotSay, replies, counterCard, aiSource, ragCitations
                );
                Long logId = persistCopilotLog(actor, req.opportunityId(), scene, msg, aiSource, tmp);
                ReplyCopilotResponse finalResp = new ReplyCopilotResponse(
                        logId, req.opportunityId(), customerName, scene, msg,
                        subtext, doNotSay, replies, counterCard, aiSource, ragCitations
                );
                sendSse(emitter, "result", finalResp);
                sendSse(emitter, "done", Map.of("done", true));
                emitter.complete();
            } catch (Exception ex) {
                log.warn("streamReplyCopilot error: {}", ex.getMessage());
                sendSseQuietly(emitter, "error", Map.of("message", ex.getMessage() != null ? ex.getMessage() : "流式生成中断"));
                try { emitter.complete(); } catch (Exception ignored) {}
            } finally {
                AuthContext.clear();
            }
        });
        return emitter;
    }

    private List<ReplyOption> suggestedReplies(String msg) {
        String question = "您比较房源时最看重哪几项？我可以把已核实的信息列在一起，方便您比较。";
        if (msg.contains("首付") || msg.contains("月供") || msg.contains("利率") || msg.contains("贷款")) {
            question = "您希望按多少首付和多少年贷款试算？我会把试算条件写清楚，方便您比较。";
        } else if (msg.contains("吵") || msg.contains("噪音") || msg.contains("主路")) {
            question = "您更在意白天还是夜间的噪音？可以先核对具体楼栋和朝向，再决定是否实地感受。";
        } else if (msg.contains("学区") || msg.contains("学校")) {
            question = "您想核对哪一年、哪个片区的入学安排？我们可以一起查看当年的正式公告。";
        }
        return List.of(
                new ReplyOption("DATA","专业算账版","先确认对比条件",question),
                new ReplyOption("EMPATHY","情绪共鸣版","听听客户的顾虑",
                        "您慢慢考虑。还有哪个问题没弄清楚，或者需要家人一起看的资料吗？"),
                new ReplyOption("URGENCY","约定下一步","征得同意再联系",
                        "您希望我先发资料，还是约个时间一起看？如果最近不方便，也可以稍后再联系。"));
    }

    private List<String> buildDefaultCounterCard(List<RagCitationItem> citations) {
        List<String> list = new ArrayList<>();
        list.add("按相同面积和付款条件比较总价、月供及未计入费用。");
        list.add("优惠、报备期限、政策及交付标准需要核实出处和适用条件。");
        list.add("请与客户确认资料需求和下次联系时间。");
        if (!citations.isEmpty()) {
            list.add("知识库引用依据[1]：《" + citations.get(0).docName() + "》" + citations.get(0).sectionTitle());
        }
        return list;
    }

    private List<ReplyOption> extractRepliesFromStreamMarkdown(String text) {
        if (text == null || text.isBlank()) return List.of();
        List<ReplyOption> out = new ArrayList<>();
        String[][] specs = {
                {"DATA", "专业算账版", "结合政策/月供与得房率数据打消顾虑"},
                {"EMPATHY", "情绪共鸣版", "先顺毛共情再给低门槛推进动作"},
                {"URGENCY", "约定下一步", "征得同意再联系"}
        };
        for (int i = 0; i < specs.length; i++) {
            String label = specs[i][1];
            int idx = text.indexOf(label);
            if (idx < 0) continue;
            int start = idx + label.length();
            while (start < text.length() && "】]:： \n\r*#".indexOf(text.charAt(start)) >= 0) start++;
            int end = text.length();
            for (int j = i + 1; j < specs.length; j++) {
                int nextIdx = text.indexOf(specs[j][1], start);
                if (nextIdx > start && nextIdx < end) {
                    end = nextIdx;
                }
            }
            String chunk = text.substring(start, end)
                    .replaceAll("(?m)^[#>*\\-【\\s]+", "")
                    .replaceAll("【$", "")
                    .trim();
            if (chunk.length() >= 18) {
                out.add(new ReplyOption(specs[i][0], label, specs[i][2], truncate(chunk, 240)));
            }
        }
        return out;
    }

    private String extractLineAfterLabel(String text, String... labels) {
        if (text == null) return "";
        for (String line : text.split("\n")) {
            String t = line.trim();
            for (String lb : labels) {
                int idx = t.indexOf(lb);
                if (idx >= 0) {
                    String rest = t.substring(idx + lb.length()).replaceFirst("^[】\\]:：\\s*]+", "").trim();
                    if (!rest.isBlank()) return rest;
                }
            }
        }
        return "";
    }

    private void streamTextChunks(SseEmitter emitter, String fullText, int step, long delayMs) {
        if (fullText == null || fullText.isEmpty()) return;
        for (int i = 0; i < fullText.length(); i += step) {
            String part = fullText.substring(i, Math.min(fullText.length(), i + step));
            sendSseQuietly(emitter, "delta", Map.of("content", part));
            if (delayMs > 0) {
                try { Thread.sleep(delayMs); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); break; }
            }
        }
    }

    private void sendSse(SseEmitter emitter, String eventName, Object data) throws Exception {
        emitter.send(SseEmitter.event().name(eventName).data(objectMapper.writeValueAsString(data)));
    }

    private void sendSseQuietly(SseEmitter emitter, String eventName, Object data) {
        try {
            sendSse(emitter, eventName, data);
        } catch (Exception ignored) {
        }
    }

    // Recheck both grants and customer ownership after any external upload delay.
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public ReplyCopilotResponse replyCopilotFromScreenshot(MultipartFile file, Long opportunityId, String scene) {
        AuthPrincipal actor = requireActor();
        if (file == null || file.isEmpty()) {
            throw new BizException("BAD_REQUEST", "请上传客户发来的微信聊天截图");
        }
        requireLiveAi(actor);
        if (opportunityId != null) requireScopedOpportunity(actor, opportunityId);
        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway == null) {
            throw new BizException("AI_UNAVAILABLE", "AI 视觉识图网关未就绪");
        }
        String extractedMsg;
        try {
            byte[] bytes = file.getBytes();
            String mime = (file.getContentType() != null && file.getContentType().startsWith("image/"))
                    ? file.getContentType() : "image/png";
            String visionPrompt = "这是一张微信聊天截图。请提取图中【客户（左侧白色气泡）】最新发出的 1~3 条核心消息原文，直接合并输出纯文本（不要解释、不要多余前缀）。";
            // Reading the upload may have blocked while an assignment or grant changed.
            requireLiveAi(actor);
            if (opportunityId != null) requireScopedOpportunity(actor, opportunityId);
            AiGatewayFacade.VisionExtractionOutput out = gateway.extractFromImage(
                    new AiGatewayFacade.VisionExtractionCommand(bytes, mime, visionPrompt)
            );
            extractedMsg = out != null && out.content() != null ? out.content().trim() : "";
        } catch (BizException denied) {
            throw denied;
        } catch (Exception ex) {
            log.warn("Screenshot recognition failed ({})", ex.getClass().getSimpleName());
            throw new BizException("OCR_FAILED", "微信截图识别失败，请重试或直接粘贴文字");
        }
        if (extractedMsg.isBlank()) {
            throw new BizException("OCR_EMPTY", "未能从截图中识别出客户消息文字，请更换清晰截图或直接粘贴文字");
        }
        return replyCopilot(new ReplyCopilotRequest(opportunityId, extractedMsg, scene != null ? scene : "WECHAT"));
    }

    // ==================== 2. 事后·零打字一键回写 CRM 档案与待办 ====================

    public CrmSyncPreviewResponse previewCrmAutoSync(Long opportunityId) {
        AuthPrincipal actor = requireActor();
        Map<String, Object> opp = requireScopedOpportunity(actor, opportunityId);
        String customerName = str(opp.get("customer_name"), "客户");
        String contextDossier = buildCompactCustomerContext(actor.tenantId(), opp, 6, 15);
        String today = LocalDate.now().toString();

        String systemPrompt = """
你是房地产 CRM 零打字自动建档引擎。请从该客户的最新通话录音、带看/谈单录音与微信聊天记录中，精准提炼结构化 CRM 字段变更建议，严禁编造未提及的数字！
今天日期是 """ + today + """
。严格仅输出合法 JSON（不要 Markdown 代码块）：
{
  "suggestedBudgetMin": 7200000,
  "suggestedBudgetMax": 7800000,
  "suggestedDownPaymentMax": 2400000,
  "suggestedMonthlyPayMax": 24000,
  "suggestedPaymentMethod": "MORTGAGE",
  "suggestedIntentLevel": 4,
  "suggestedIntentBasis": "明确锁定5号楼11层并约定周六签认购书",
  "suggestedBlockersText": "核心卡点摘要（60字内）",
  "suggestedCompetingProjects": ["竞品盘1"],
  "suggestedNextAction": "下一步最紧迫的具体推进动作（50字内）",
  "suggestedNextActionDueAt": "YYYY-MM-DD 10:00:00",
  "newPreferences": [
    {"proposerLabel": "太太/先生/客户", "category": "LAYOUT|FLOOR|NOISE|SCHOOL|PRICE|PARKING|OTHER", "requirementLevel": "REQUIRED|PREFERRED|EXCLUDED", "content": "具体偏好原文（30字内）"}
  ],
  "suggestedWorkPlan": {
    "title": "具体待办标题（仅根据原话生成，缺少安排时留空）",
    "taskType": "VISIT|FOLLOW_UP|NEGOTIATION",
    "planDate": "YYYY-MM-DD",
    "scheduledStartAt": "YYYY-MM-DD 10:00:00",
    "priority": "URGENT|HIGH|NORMAL"
  },
  "suggestedFollowUpSummary": "专业规范的本次全渠道跟进纪要（80~150字，可直接写入CRM跟进记录）"
}
注意：金额单位均为【元】（例如758万写作7580000，2.4万写作24000）；若录音/微信未提及某项金额则填 null。
""";

        BigDecimal curMin = asDecimal(opp.get("budget_min"));
        BigDecimal curMax = asDecimal(opp.get("budget_max"));
        BigDecimal sugMin = curMin;
        BigDecimal sugMax = curMax;
        BigDecimal sugDp = asDecimal(opp.get("down_payment_max"));
        BigDecimal sugMp = asDecimal(opp.get("monthly_pay_max"));
        String sugPay = str(opp.get("payment_method"), "MORTGAGE");
        Integer sugIntent = asInt(opp.get("intent_level"), 3);
        String sugBasis = str(opp.get("intent_basis"), "根据近期录音与微信高频互动综合判定");
        String sugBlockers = str(opp.get("blockers_text"), "");
        List<String> sugComp = List.of();
        String sugNext = str(opp.get("next_action"), "发送一房一价与首付月供确认单并约周末复看");
        String sugDue = LocalDate.now().plusDays(1) + " 10:00:00";
        List<CrmSyncPreferenceCandidate> newPrefs = new ArrayList<>();
        CrmSyncWorkPlanCandidate plan = new CrmSyncWorkPlanCandidate(
                "跟进" + customerName + "：发送专属方案并锁定复看/签约时间",
                "FOLLOW_UP", LocalDate.now().plusDays(1).toString(), LocalDate.now().plusDays(1) + " 10:00:00", "HIGH"
        );
        String fuSummary = "AI 已汇总该客户近期通话、带看、谈单录音及微信互动记录，建议聚焦核心顾虑推送算价确认单并锁定下一步见面节点。";
        String aiSource = "RULE_ENGINE";

        LlmCallOutcome llm = callLlmJson(actor.tenantId(), actor.userId(), "RE_CRM_AUTO_SYNC", systemPrompt,
                "客户当前 CRM 档案与全渠道沟通记录：\n" + contextDossier, 0.15);
        if (llm.parsed != null && (llm.parsed.containsKey("suggestedFollowUpSummary") || llm.parsed.containsKey("suggestedNextAction"))) {
            aiSource = "LLM:" + llm.modelCode;
            if (asDecimal(llm.parsed.get("suggestedBudgetMin")) != null) sugMin = asDecimal(llm.parsed.get("suggestedBudgetMin"));
            if (asDecimal(llm.parsed.get("suggestedBudgetMax")) != null) sugMax = asDecimal(llm.parsed.get("suggestedBudgetMax"));
            if (asDecimal(llm.parsed.get("suggestedDownPaymentMax")) != null) sugDp = asDecimal(llm.parsed.get("suggestedDownPaymentMax"));
            if (asDecimal(llm.parsed.get("suggestedMonthlyPayMax")) != null) sugMp = asDecimal(llm.parsed.get("suggestedMonthlyPayMax"));
            sugPay = str(llm.parsed.get("suggestedPaymentMethod"), sugPay);
            sugIntent = Math.max(1, Math.min(5, asInt(llm.parsed.get("suggestedIntentLevel"), sugIntent)));
            sugBasis = str(llm.parsed.get("suggestedIntentBasis"), sugBasis);
            sugBlockers = str(llm.parsed.get("suggestedBlockersText"), sugBlockers);
            sugComp = toStringList(llm.parsed.get("suggestedCompetingProjects"));
            sugNext = str(llm.parsed.get("suggestedNextAction"), sugNext);
            sugDue = str(llm.parsed.get("suggestedNextActionDueAt"), sugDue);
            fuSummary = str(llm.parsed.get("suggestedFollowUpSummary"), fuSummary);
            if (llm.parsed.get("newPreferences") instanceof List<?> rawPrefs) {
                for (Object o : rawPrefs) {
                    if (o instanceof Map<?, ?> m) {
                        String c = str(m.get("content"), "");
                        if (!c.isBlank()) {
                            newPrefs.add(new CrmSyncPreferenceCandidate(
                                    str(m.get("proposerLabel"), "客户"),
                                    str(m.get("category"), "OTHER"),
                                    str(m.get("requirementLevel"), "PREFERRED"),
                                    c
                            ));
                        }
                    }
                }
            }
            if (llm.parsed.get("suggestedWorkPlan") instanceof Map<?, ?> wp) {
                String title = str(wp.get("title"), plan.title());
                String planDate = str(wp.get("planDate"), LocalDate.now().plusDays(1).toString());
                if (!planDate.matches("\\d{4}-\\d{2}-\\d{2}")) planDate = LocalDate.now().plusDays(1).toString();
                plan = new CrmSyncWorkPlanCandidate(
                        title,
                        str(wp.get("taskType"), "FOLLOW_UP"),
                        planDate,
                        str(wp.get("scheduledStartAt"), planDate + " 10:00:00"),
                        str(wp.get("priority"), "HIGH")
                );
            }
        }

        return new CrmSyncPreviewResponse(
                opportunityId, customerName, curMin, curMax, sugMin, sugMax, sugDp, sugMp,
                sugPay, sugIntent, sugBasis, sugBlockers, sugComp, sugNext, sugDue,
                newPrefs, plan, fuSummary, aiSource
        );
    }

    @Transactional
    public CrmSyncApplyResponse applyCrmAutoSync(Long opportunityId, CrmSyncApplyRequest req) {
        AuthPrincipal actor = requireActor();
        salesAccess.lock(actor,opportunityId,true);
        Map<String, Object> opp = requireScopedOpportunity(actor, opportunityId);
        if (req == null) {
            throw new BizException("BAD_REQUEST", "请提供需要回写的档案变更内容");
        }

        List<String> updatedFields = new ArrayList<>();
        if (req.budgetMin() != null) updatedFields.add("budgetMin");
        if (req.budgetMax() != null) updatedFields.add("budgetMax");
        if (req.downPaymentMax() != null) updatedFields.add("downPaymentMax");
        if (req.monthlyPayMax() != null) updatedFields.add("monthlyPayMax");
        if (req.paymentMethod() != null && !req.paymentMethod().isBlank()) updatedFields.add("paymentMethod");
        if (req.intentLevel() != null) updatedFields.add("intentLevel");
        if (req.intentBasis() != null && !req.intentBasis().isBlank()) updatedFields.add("intentBasis");
        if (req.blockersText() != null && !req.blockersText().isBlank()) updatedFields.add("blockersText");
        if (req.competingProjects() != null && !req.competingProjects().isEmpty()) updatedFields.add("competingProjects");
        if (!updatedFields.isEmpty() || req.preferences()!=null && !req.preferences().isEmpty())
            RealEstateRoleAccess.require(actor,"update");
        boolean schedule = req.nextAction()!=null && !req.nextAction().isBlank();
        LocalDateTime nextDue = schedule ? parseDateTimeSafe(req.nextActionDueAt(),null) : null;
        if (schedule) {
            if (!str(opp.get("next_action"),"").isBlank() || opp.get("next_action_due_at")!=null)
                throw new BizException("KEEP_AGREEMENT","已有回访约定，请关闭新增回访，改期请在跟进中办理");
            if (nextDue==null || !nextDue.isAfter(LocalDateTime.now()))
                throw new BizException("BAD_REQUEST","请选择未来的回访时间");
            updatedFields.add("nextAction");
        }

        String compJson = null;
        if (req.competingProjects() != null && !req.competingProjects().isEmpty()) {
            try { compJson = objectMapper.writeValueAsString(req.competingProjects()); } catch (Exception ignored) {}
        }

        if (!updatedFields.isEmpty()) {
            advisorMapper.updateOpportunityFromAiSync(
                    actor.tenantId(), opportunityId,
                    req.budgetMin(), req.budgetMax(), req.downPaymentMax(), req.monthlyPayMax(),
                    req.paymentMethod(), req.intentLevel(), req.intentBasis(), req.blockersText(),
                    compJson, schedule ? req.nextAction().strip() : null, nextDue, actor.userId()
            );
        }

        // 去重写入客户偏好
        int prefsInserted = 0;
        if (req.preferences() != null && !req.preferences().isEmpty()) {
            Set<String> existingContents = new HashSet<>();
            for (Map<String, Object> ep : advisorMapper.listOpportunityPreferences(actor.tenantId(), opportunityId)) {
                existingContents.add(str(ep.get("content"), "").trim());
            }
            for (CrmSyncPreferenceCandidate pref : req.preferences()) {
                if (pref != null && pref.content() != null && !pref.content().isBlank()
                        && existingContents.add(pref.content().trim())) {
                    advisorMapper.insertPreference(
                            actor.tenantId(), opportunityId,
                            truncate(pref.proposerLabel(), 60),
                            truncate(pref.category(), 30),
                            truncate(pref.requirementLevel(), 20),
                            truncate(pref.content(), 480),
                            actor.userId()
                    );
                    prefsInserted++;
                }
            }
        }

        // 自动创建待办日程计划
        Long workPlanId = null;
        if (Boolean.TRUE.equals(req.createWorkPlan()) && req.workPlan() != null && req.workPlan().title() != null && !req.workPlan().title().isBlank()) {
            LocalDate planDate = parseDateSafe(req.workPlan().planDate(), LocalDate.now().plusDays(1));
            LocalDateTime startAt = parseDateTimeSafe(req.workPlan().scheduledStartAt(), planDate.atTime(10, 0));
            Map<String, Object> wp = new HashMap<>();
            wp.put("tenantId", actor.tenantId());
            wp.put("ownerUserId", asLong(opp.get("owner_user_id")) != null ? asLong(opp.get("owner_user_id")) : actor.userId());
            wp.put("opportunityId", opportunityId);
            wp.put("taskType", "FOLLOW_UP");
            wp.put("title", truncate(req.workPlan().title(), 240));
            wp.put("planDate", planDate);
            wp.put("scheduledStartAt", startAt);
            wp.put("priority", truncate(req.workPlan().priority(), 16));
            wp.put("remindAt", startAt.minusMinutes(30));
            wp.put("operatorUserId", actor.userId());
            advisorMapper.insertWorkPlan(wp);
            workPlanId = asLong(wp.get("id"));
        }

        // 用户确认的 AI 纪要只归档为内部备注，不计有效沟通。
        Long followUpId = null;
        if (Boolean.TRUE.equals(req.writeFollowUp()) && req.followUpSummary() != null && !req.followUpSummary().isBlank()) {
            Map<String, Object> fu = new HashMap<>();
            fu.put("tenantId", actor.tenantId());
            fu.put("opportunityId", opportunityId);
            fu.put("operatorUserId", actor.userId());
            fu.put("operatorUserName", actor.nickname() != null ? actor.nickname() : actor.username());
            fu.put("quoteOrSummary", req.followUpSummary().trim());
            fu.put("interestsAndObjections", str(req.blockersText(), ""));
            fu.put("nextAction", "");
            fu.put("nextDueAt", null);
            advisorMapper.insertFollowUp(fu);
            followUpId = asLong(fu.get("id"));
        }

        String fieldsJson = "[]";
        try { fieldsJson = objectMapper.writeValueAsString(updatedFields); } catch (Exception ignored) {}
        advisorMapper.insertCrmSyncLog(actor.tenantId(), opportunityId, actor.userId(), fieldsJson, prefsInserted, workPlanId, followUpId);

        String msg = String.format("已一键同步 %d 项档案字段、新增 %d 条客户偏好%s%s",
                updatedFields.size(), prefsInserted,
                workPlanId != null ? "、已创建待办日程" : "",
                followUpId != null ? "、已归档内部备注" : "");
        return new CrmSyncApplyResponse(opportunityId, updatedFields, prefsInserted, workPlanId, followUpId, msg);
    }

    // ==================== 3. 事前·30 秒拨前/带看前极速战前简报 ====================

    private record BattleCache(String sourceKey, BattleCardResponse card) {}

    public BattleCardResponse getBattleCard(Long opportunityId, boolean refresh) {
        AuthPrincipal actor = requireActor();
        Map<String, Object> opp = requireScopedOpportunity(actor, opportunityId);
        List<Map<String, Object>> calls = feedAiMapper.listCallsByOpportunityAsc(actor.tenantId(), opportunityId);
        List<Map<String, Object>> wechats = feedAiMapper.listWechatsByOpportunityAsc(actor.tenantId(), opportunityId);

        String customerName = str(opp.get("customer_name"), "客户");
        String phoneMasked = str(opp.get("phone_masked"), "");
        String stage = str(opp.get("stage"), "FOLLOWING");
        String contextDossier = buildCompactCustomerContext(actor.tenantId(), opp, 5, 12);
        var unitRows = matching.matchUnitsForOpportunity(new com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.AiMatchUnitRequest(
                opportunityId,null,null,null,null,2)).candidates();
        List<BattleCardUnit> recUnits = new ArrayList<>();
        StringBuilder unitsDesc = new StringBuilder();
        for (var match : unitRows) {
            var u = match.unit();
            if (!"CNY".equals(u.currency())) continue;
            var bu = new BattleCardUnit(u.id(),match.projectName(),u.unitLabel(),Objects.toString(u.layoutText(),"户型待核实"),
                    u.areaSqm(),u.totalPrice(),match.matchReason());
            recUnits.add(bu);
            unitsDesc.append("- ").append(bu.projectName()).append(" ").append(bu.unitLabel())
                    .append(" ").append(bu.layoutText()).append(" ").append(bu.areaSqm()).append("㎡ 总价")
                    .append(formatWan(bu.totalPrice())).append("\n");
        }

        String systemPrompt = """
你是房产置业顾问的「30秒极速战前参谋」。顾问马上要拨电话或带客户进售楼处，请提炼一屏 30 秒就能扫完的战前简报，极度精炼、直击要害！
严格仅输出合法 JSON（不要 Markdown 代码块）：
{
  "oneLineStatus": "15字以内概括已记录的需求，缺少依据时写待核实",
  "lastStuckPoint": "上一次沟通到底卡在哪一句话/哪件事（45字以内）",
  "decisionMakers": [
    {"roleName": "档案已确认的角色", "stance": "支持派|卡点人|观望派", "keyFocus": "最在意什么（15字内）", "fearPoint": "最怕什么（15字内）"}
  ],
  "threeMustAskQuestions": ["今天必问推进问题1（25字内）", "必问问题2", "必问问题3"],
  "redLinesDoNotMention": ["千万别提的雷区1（25字内）", "雷区2"],
  "notes": "仅引用记录，不得虚构决策人、承诺、折扣或库存"
}
""";

        String userPrompt = "客户档案与历史录音/微信：\n" + contextDossier
                + (unitsDesc.isEmpty() ? "" : "\n可匹配在售房源：\n" + unitsDesc);

        // Include the current dossier and inventory. Legacy payloads have no source key.
        String sourceKey = UUID.nameUUIDFromBytes((systemPrompt + userPrompt + stage + customerName
                + phoneMasked + recUnits + actor.userId()).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
        if (!refresh) {
            var stored = advisorMapper.findBattleCard(actor.tenantId(),opportunityId);
            if (stored != null && stored.get("payload_json") != null) {
                try {
                    var cache = objectMapper.readValue(stored.get("payload_json").toString(),BattleCache.class);
                    if (sourceKey.equals(cache.sourceKey()) && cache.card()!=null
                            && opportunityId.equals(cache.card().opportunityId()) && cache.card().analyzedAt()!=null
                            && cache.card().analyzedAt().isAfter(LocalDateTime.now().minusHours(2))) return cache.card();
                } catch (com.fasterxml.jackson.core.JsonProcessingException ignored) {
                    // Regenerate from the current record.
                }
            }
        }
        String aiSource = "RULE_ENGINE";
        String oneLine = "核实当前需求";
        String lastStuck = str(opp.get("blockers_text"), "暂无已记录的顾虑，请先确认客户当前需求。");
        List<BattleCardMember> dms = List.of();
        List<String> mustAsk = List.of("选房时哪些条件一定要满足？","有哪些问题需要我先帮您核实？","后续什么时候沟通方便？");
        List<String> redLines = List.of("房态、价格和优惠以核实后的资料为准","尊重客户的联系偏好");
        String openingHook = "您好，方便跟您核对一下目前的选房需求吗？";

        LlmCallOutcome llm = callLlmJson(actor.tenantId(), actor.userId(), "RE_BATTLE_CARD", systemPrompt, userPrompt, 0.2);
        if (llm.parsed != null && llm.parsed.containsKey("oneLineStatus")) {
            aiSource = "LLM:" + llm.modelCode;
            oneLine = str(llm.parsed.get("oneLineStatus"), oneLine);
            lastStuck = str(llm.parsed.get("lastStuckPoint"), lastStuck);
            List<String> q = toStringList(llm.parsed.get("threeMustAskQuestions"));
            if (!q.isEmpty()) mustAsk = q;
            List<String> r = toStringList(llm.parsed.get("redLinesDoNotMention"));
            if (!r.isEmpty()) redLines = r;
            if (llm.parsed.get("decisionMakers") instanceof List<?> rawDm && !rawDm.isEmpty()) {
                List<BattleCardMember> parsedDm = new ArrayList<>();
                for (Object o : rawDm) {
                    if (o instanceof Map<?, ?> m) {
                        parsedDm.add(new BattleCardMember(
                                str(m.get("roleName"), "待核实"),
                                str(m.get("stance"), "待核实"),
                                str(m.get("keyFocus"), "待核实"),
                                str(m.get("fearPoint"), "待核实")
                        ));
                    }
                }
                if (!parsedDm.isEmpty()) dms = parsedDm;
            }
        }

        LocalDateTime now = LocalDateTime.now();
        BattleCardResponse resp = new BattleCardResponse(
                opportunityId, customerName, phoneMasked, stage, oneLine,
                lastStuck, dms, mustAsk, redLines, recUnits, openingHook, aiSource, now
        );
        try {
            advisorMapper.upsertBattleCard(actor.tenantId(), opportunityId, calls.size(), wechats.size(),
                    aiSource, objectMapper.writeValueAsString(new BattleCache(sourceKey,resp)), now);
        } catch (Exception ex) {
            log.warn("persist battle card failed oppId={}: {}", opportunityId, ex.getMessage());
        }
        return resp;
    }

    // ==================== 5. 成交助攻·客户专属《置业算价对比方案卡》 ====================

    public AdvisorProposalCardResponse generateProposalCard(Long opportunityId, AdvisorProposalCardRequest req) {
        AuthPrincipal actor = requireActor();
        Map<String, Object> opp = requireScopedOpportunity(actor, opportunityId);
        String customerName = str(opp.get("customer_name"), "尊贵客户");
        String advisorName = actor.nickname() != null && !actor.nickname().isBlank() ? actor.nickname() : actor.username();

        int dpPct = req != null && req.downPaymentPct()!=null ? req.downPaymentPct() : 20;
        int years = req != null && req.loanYears()!=null ? req.loanYears() : 30;
        double annualRate = req != null && req.annualRatePct()!=null ? req.annualRatePct() : 3.15;
        if (dpPct<10 || dpPct>80 || years<5 || years>30 || !Double.isFinite(annualRate) || annualRate<1 || annualRate>8)
            throw new BizException("INVALID_PARAM","请核对试算参数，首付 10% 至 80%，年限 5 至 30 年，年利率 1% 至 8%");
        var ids = req == null ? null : req.unitIds();
        if (ids!=null && (ids.isEmpty() || ids.size()>5 || ids.stream().anyMatch(id -> id==null || id<=0)
                || new HashSet<>(ids).size()!=ids.size()))
            throw new BizException("INVALID_PARAM","请确认 1 至 5 个不同的房号");
        var rawUnits = matching.matchUnitsForOpportunity(new com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.AiMatchUnitRequest(
                opportunityId,null,null,null,null,ids==null ? 3 : ids.size()),ids).candidates();
        if (ids != null) rawUnits = rawUnits.stream().filter(c -> ids.contains(c.unit().id()))
                .sorted(Comparator.comparingInt(c -> ids.indexOf(c.unit().id()))).toList();

        List<ProposalCalcUnit> calcUnits = new ArrayList<>();
        StringBuilder unitsBrief = new StringBuilder();
        double monthlyRate = (annualRate / 100.0) / 12.0;
        int totalMonths = years * 12;

        int rankIdx = 0;
        for (var candidate : rawUnits) {
            var u = candidate.unit();
            if (!"CNY".equals(u.currency())) continue;
            BigDecimal totalPrice = u.totalPrice();
            if (totalPrice == null || totalPrice.signum()<=0) continue;
            BigDecimal area = u.areaSqm();
            BigDecimal unitPrice = u.unitPrice();
            if ((unitPrice == null || unitPrice.compareTo(BigDecimal.ZERO) <= 0) && area != null && area.compareTo(BigDecimal.ZERO) > 0) {
                unitPrice = totalPrice.divide(area, 0, RoundingMode.HALF_UP);
            }
            BigDecimal downPayment = totalPrice.multiply(BigDecimal.valueOf(dpPct)).divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP);
            BigDecimal loanAmt = totalPrice.subtract(downPayment);
            double mpVal = monthlyRate > 0
                    ? loanAmt.doubleValue() * monthlyRate * Math.pow(1 + monthlyRate, totalMonths) / (Math.pow(1 + monthlyRate, totalMonths) - 1)
                    : loanAmt.doubleValue() / totalMonths;
            BigDecimal monthlyPay = BigDecimal.valueOf(mpVal).setScale(0, RoundingMode.HALF_UP);

            String pName = candidate.projectName();
            String uLabel = u.unitLabel();
            String layout = Objects.toString(u.layoutText(),"户型待核实");
            String orient = Objects.toString(u.orientation(),"朝向待核实");
            calcUnits.add(new ProposalCalcUnit(
                    u.id(), pName, uLabel, layout, orient, area, totalPrice, unitPrice, downPayment, loanAmt,
                    monthlyPay, candidate.matchReason()));
            unitsBrief.append(String.format("%d) %s %s | %s %s㎡ | 总价%s | 首付(%d%%)%s | 月供%s元\n",
                    ++rankIdx, pName, uLabel, layout, area != null ? area.stripTrailingZeros().toPlainString() : "-",
                    totalPrice.stripTrailingZeros().toPlainString()+"元", dpPct, downPayment.toPlainString()+"元", monthlyPay.toPlainString()));
        }

        if (ids != null && !ids.equals(calcUnits.stream().map(ProposalCalcUnit::unitId).toList()))
            throw new BizException("UNITS_CHANGED","部分房源已停售、待核实或不符合需求，请重新测算");
        if (calcUnits.isEmpty()) throw new BizException("NO_MATCH","暂无符合需求且房态已核实的人民币房源，请核对需求与库存");
        String headline = "购房费用试算 · " + LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("MM-dd HH:mm"));
        String pitch = "按当前房源标价等额本息试算。利率为试算参数，实际金额请核对正式报价和贷款审批结果。";
        var compEdge = List.of("房态与价格可能变化，请在决定前再次确认。","试算未计入税费及其他费用。");
        String shareText = "【" + headline + "】\n首付 " + dpPct + "% / " + years + " 年 / 假设年利率 "
                + annualRate + "%\n" + unitsBrief + pitch + "\n" + String.join("",compEdge);
        String aiSource = "VERIFIED_INVENTORY";
        return new AdvisorProposalCardResponse(
                opportunityId, customerName, advisorName, headline, pitch, compEdge,
                dpPct, years, annualRate, calcUnits, ids==null ? "" : shareText, aiSource
        );
    }

    // ==================== 6. 基于真实丢分录音的 AI 刁钻客户对练 ====================

    @Transactional
    public CallRoleplayResponse runRealCallRoleplay(CallRoleplayRequest req) {
        AuthPrincipal actor = requireActor();
        requireLiveAi(actor);
        if (req == null) {
            throw new BizException("BAD_REQUEST", "请指定要对练的录音或会话");
        }

        // 1) 继续已有对练会话 vs 开启新会话
        Long sessionId = req.sessionId();
        Long callId = req.callId();
        Long opportunityId = req.opportunityId();
        String personaTitle;
        String scenarioBrief;
        String originalWeakQuote;
        String targetObjection;
        int roundNo;
        List<CallRoleplayTurn> history = new ArrayList<>();

        if (sessionId != null) {
            Map<String, Object> existing = advisorMapper.findRoleplaySession(actor.tenantId(), sessionId);
            if (existing == null) {
                throw new BizException("NOT_FOUND", "对练会话不存在");
            }
            callId = asLong(existing.get("call_id"));
            opportunityId = asLong(existing.get("opportunity_id"));
            personaTitle = str(existing.get("persona_title"), "真实刁钻客户");
            scenarioBrief = str(existing.get("scenario_brief"), "");
            originalWeakQuote = str(existing.get("original_weak_quote"), "");
            targetObjection = str(existing.get("target_objection"), "");
            roundNo = asInt(existing.get("round_no"), 0);
            try {
                history = objectMapper.readValue(str(existing.get("history_json"), "[]"), new TypeReference<>() {});
            } catch (Exception ignored) {
                history = new ArrayList<>();
            }
        } else {
            // 基于真实录音（或客户）初始化对练场景
            Map<String, Object> callRow = callId != null ? feedAiMapper.findCallRecordById(actor.tenantId(), callId) : null;
            if (callRow != null && opportunityId == null) {
                opportunityId = asLong(callRow.get("opportunity_id"));
            }
            Map<String, Object> opp = opportunityId != null ? requireScopedOpportunity(actor, opportunityId) : null;
            String custName = callRow != null ? str(callRow.get("customer_name"), "周先生")
                    : (opp != null ? str(opp.get("customer_name"), "周先生") : "挑剔改善客户");
            String scene = callRow != null ? str(callRow.get("scene_type"), "CALL") : "NEGOTIATION";
            String sceneLabel = "NEGOTIATION".equals(scene) ? "案场谈单" : ("VISIT_ONSITE".equals(scene) ? "现场带看" : "电话邀约");
            String project = callRow != null ? str(callRow.get("project_name"), "主推新盘") : "主推新盘";

            // 尝试从已落库的单通深度剖析提取真实的丢分原话与客户隐性抗性
            originalWeakQuote = "（原录音中未能有效化解客户价格/品质抗性）";
            targetObjection = "总价偏高且担心临街噪音，要求含车位或直接再降价";
            if (callRow != null) {
                String deepJson = str(callRow.get("deep_analysis_json"), "");
                if (!deepJson.isBlank()) {
                    try {
                        ReFeedAiDtos.CallDeepAnalysisResponse deep = objectMapper.readValue(deepJson, ReFeedAiDtos.CallDeepAnalysisResponse.class);
                        if (deep.championRewrites() != null && !deep.championRewrites().isEmpty()) {
                            originalWeakQuote = deep.championRewrites().get(0).weakQuote();
                        }
                        if (deep.customerHiddenObjections() != null && !deep.customerHiddenObjections().isEmpty()) {
                            targetObjection = String.join("；", deep.customerHiddenObjections());
                        }
                    } catch (Exception ignored) {}
                }
            }
            personaTitle = custName + " · 真实" + sceneLabel + "复盘陪练";
            scenarioBrief = String.format("还原你在【%s · %s】中遇到的真实客户「%s」：对方卡在「%s」，请用销冠话术现场反击，拿到 ≥80 分即通关！",
                    project, sceneLabel, custName, truncate(targetObjection, 60));
            roundNo = 0;
        }

        String basePrompt = stripContractBlock(aiStandardService.loadProfileForTenant(actor.tenantId()).compiledSystemPromptPreview());
        String advisorReply = req.advisorReply() != null ? req.advisorReply().trim() : "";

        List<RagCitationItem> roleplayCitations = knowledgeRagBridge.retrieve(
                actor.tenantId(), actor.userId(),
                targetObjection + " " + advisorReply,
                3
        );
        String roleplayRagBlock = knowledgeRagBridge.formatPromptContext(roleplayCitations);

        // 2) 开局（第 0 轮）直接抛出该真实客户的犀利刁难
        if (advisorReply.isEmpty() && history.isEmpty()) {
            String initSystem = """
你要完全附身扮演这位真实的挑剔购房客户，用口语化、有压力的一句话开场刁难置业顾问（45~90字），还原他最真实的顾虑。
严格仅输出合法 JSON：
{"buyerOpening": "客户极具真实感的刁难开场白"}
""";
            String initUser = "客户人设：" + personaTitle + "\n背景：" + scenarioBrief + "\n核心抗性：" + targetObjection + "\n上次顾问失分原话：" + originalWeakQuote;
            String aiSource = roleplayCitations.isEmpty() ? "RULE_ENGINE" : "RAG_RULE_ENGINE";
            String buyerOpening = "小陈，我实话跟你说吧，刚才跟家里人商量了，你这房子总价确实超预算了，而且我们一直担心靠主路晚上吵。如果总价不能含车位再让个15万，我们这周末还是去隔壁盘定算了。";
            LlmCallOutcome llm = callLlmJson(actor.tenantId(), actor.userId(), "RE_CALL_ROLEPLAY_INIT", initSystem, initUser, 0.5);
            if (llm.parsed != null && !str(llm.parsed.get("buyerOpening"), "").isBlank()) {
                aiSource = (roleplayCitations.isEmpty() ? "LLM:" : "RAG+LLM:") + llm.modelCode;
                buyerOpening = str(llm.parsed.get("buyerOpening"), buyerOpening);
            }
            history.add(new CallRoleplayTurn("buyer", buyerOpening, null, null));

            Map<String, Object> insertParams = new HashMap<>();
            insertParams.put("tenantId", actor.tenantId());
            insertParams.put("advisorUserId", actor.userId());
            insertParams.put("callId", callId);
            insertParams.put("opportunityId", opportunityId);
            insertParams.put("personaTitle", truncate(personaTitle, 150));
            insertParams.put("scenarioBrief", truncate(scenarioBrief, 480));
            insertParams.put("originalWeakQuote", truncate(originalWeakQuote, 480));
            insertParams.put("targetObjection", truncate(targetObjection, 280));
            insertParams.put("roundNo", 0);
            insertParams.put("latestScore", 0);
            insertParams.put("passed", 0);
            insertParams.put("aiSource", aiSource);
            insertParams.put("historyJson", toJsonSafe(history));
            advisorMapper.insertRoleplaySession(insertParams);
            Long newId = asLong(insertParams.get("id"));

            return new CallRoleplayResponse(
                    newId, callId, opportunityId, personaTitle, scenarioBrief, originalWeakQuote, targetObjection,
                    0, buyerOpening, 0, false,
                    List.of("开局已还原真实客户抗性，请直接回复你的化解话术"),
                    List.of(),
                    "先共情认同客户对价格与噪音的审慎，再用具体数据（三玻窗实测/月供差/经理特批权益）把对话拉回价值与下一步锁定动作。",
                    history, aiSource, roleplayCitations
            );
        }

        // 3) 多轮实战拆招与销冠教练打分
        if (advisorReply.isEmpty()) {
            throw new BizException("BAD_REQUEST", "请输入你的实战回应话术");
        }
        roundNo++;
        history.add(new CallRoleplayTurn("advisor", advisorReply, null, null));

        StringBuilder histText = new StringBuilder();
        for (CallRoleplayTurn t : history) {
            histText.append("buyer".equals(t.role()) ? "【客户】" : "【置业顾问】").append(t.content()).append("\n");
        }

        String turnSystem = basePrompt + """

【当前任务：AI 真实客户陪练 + 销冠教练实时打分】
你要同时扮演两个角色：
1) 严厉专业的「销冠教练」：结合企业知识库 RAG 话术与政策依据，给置业顾问刚才这一句回复打 0~100 分（≥80分才算化解成功通关），点出 1~2 个亮点、1~2 个失分漏洞，并给出 1 句顶级销冠示范回击话术。
2) 真实刁钻的「购房客户」：根据顾问刚才说的有没有说服你，给出极其真实的下一句追问或松口表态（40~85字）。
严格仅输出合法 JSON（不要 Markdown 代码块）：
{
  "coachScore": 78,
  "coachGoodPoints": ["做得好的点1"],
  "coachGaps": ["还没打透的漏洞1"],
  "championCounterScript": "销冠示范回击原话（70~130字，可直接照背）",
  "buyerReply": "客户的真实下一轮追问或松口表态"
}
""";

        String turnUser = "客户人设：" + personaTitle + "\n核心卡点：" + targetObjection + "\n上次失分原话：" + originalWeakQuote
                + (roleplayRagBlock.isBlank() ? "" : "\n\n" + roleplayRagBlock)
                + "\n\n当前对练对话：\n" + histText;

        String aiSource = roleplayCitations.isEmpty() ? "RULE_ENGINE" : "RAG_RULE_ENGINE";
        int score = advisorReply.length() >= 35 ? 74 : 55;
        List<String> good = List.of("回应态度积极，没有直接与客户发生正面争执");
        List<String> gaps = List.of("缺少具体数据锚点（如首付月供拆解或隔音实测）与明确的下一步锁客动作");
        String champion = "周哥您说得特别实在，花七百多万买房当然要把隔音和总价算到极致！咱们这套房配的是三玻两腔系统窗，关窗实测仅42分贝；价格上758万已经是经理特批渠道98折，我同时帮您把车位95折锁权和15天报备权益一并写进确认单，周六上午10点专车接您和林姐现场实测关窗静音效果，行的话咱们当场把名额锁了？";
        String buyerNext = "听起来是挺有诚意，不过你说的隔音42分贝和车位95折，能白纸黑字先发我微信让我太太看看吗？还有首付具体能不能分期？";

        LlmCallOutcome llm = callLlmJson(actor.tenantId(), actor.userId(), "RE_CALL_ROLEPLAY_TURN", turnSystem, turnUser, 0.35);
        if (llm.parsed != null && llm.parsed.containsKey("coachScore")) {
            aiSource = (roleplayCitations.isEmpty() ? "LLM:" : "RAG+LLM:") + llm.modelCode;
            score = Math.max(0, Math.min(100, asInt(llm.parsed.get("coachScore"), score)));
            List<String> g = toStringList(llm.parsed.get("coachGoodPoints"));
            if (!g.isEmpty()) good = g;
            List<String> gapsParsed = toStringList(llm.parsed.get("coachGaps"));
            if (!gapsParsed.isEmpty()) gaps = gapsParsed;
            champion = str(llm.parsed.get("championCounterScript"), champion);
            buyerNext = str(llm.parsed.get("buyerReply"), buyerNext);
        }

        boolean passed = score >= 80;
        // 给刚才那句顾问发言挂上教练打分
        history.set(history.size() - 1, new CallRoleplayTurn("advisor", advisorReply, score,
                passed ? "已通关 · " + (good.isEmpty() ? "化解有力" : good.get(0)) : (gaps.isEmpty() ? "继续打透核心卡点" : gaps.get(0))));
        history.add(new CallRoleplayTurn("buyer", buyerNext, null, null));

        if (sessionId != null) {
            advisorMapper.updateRoleplaySession(actor.tenantId(), sessionId, roundNo, score, passed ? 1 : 0, aiSource, toJsonSafe(history));
        } else {
            Map<String, Object> insertParams = new HashMap<>();
            insertParams.put("tenantId", actor.tenantId());
            insertParams.put("advisorUserId", actor.userId());
            insertParams.put("callId", callId);
            insertParams.put("opportunityId", opportunityId);
            insertParams.put("personaTitle", truncate(personaTitle, 150));
            insertParams.put("scenarioBrief", truncate(scenarioBrief, 480));
            insertParams.put("originalWeakQuote", truncate(originalWeakQuote, 480));
            insertParams.put("targetObjection", truncate(targetObjection, 280));
            insertParams.put("roundNo", roundNo);
            insertParams.put("latestScore", score);
            insertParams.put("passed", passed ? 1 : 0);
            insertParams.put("aiSource", aiSource);
            insertParams.put("historyJson", toJsonSafe(history));
            advisorMapper.insertRoleplaySession(insertParams);
            sessionId = asLong(insertParams.get("id"));
        }

        return new CallRoleplayResponse(
                sessionId, callId, opportunityId, personaTitle, scenarioBrief, originalWeakQuote, targetObjection,
                roundNo, buyerNext, score, passed, good, gaps, champion, history, aiSource, roleplayCitations
        );
    }

    // ==================== 内部工具方法 ====================

    private String buildCompactCustomerContext(Long tenantId, Map<String, Object> opp, int maxCalls, int maxWechats) {
        if (opp == null) return "";
        Long oppId = asLong(opp.get("id"));
        StringBuilder sb = new StringBuilder();
        sb.append("客户：").append(str(opp.get("customer_name"), "客户"))
                .append(" | 阶段：").append(str(opp.get("stage"), "FOLLOWING"))
                .append(" | 意向星级：").append(asInt(opp.get("intent_level"), 3)).append("星");
        if (asDecimal(opp.get("budget_min")) != null || asDecimal(opp.get("budget_max")) != null) {
            sb.append(" | 预算：").append(formatWan(asDecimal(opp.get("budget_min"))))
                    .append("~").append(formatWan(asDecimal(opp.get("budget_max"))));
        }
        sb.append("\n");
        if (!str(opp.get("blockers_text"), "").isBlank()) {
            sb.append("已知卡点：").append(opp.get("blockers_text")).append("\n");
        }
        List<Map<String, Object>> prefs = advisorMapper.listOpportunityPreferences(tenantId, oppId);
        if (!prefs.isEmpty()) {
            sb.append("已记录偏好：");
            for (int i = 0; i < Math.min(6, prefs.size()); i++) {
                Map<String, Object> p = prefs.get(i);
                sb.append("[").append(str(p.get("proposer_label"), "客户")).append(":").append(str(p.get("content"), "")).append("] ");
            }
            sb.append("\n");
        }
        List<Map<String, Object>> calls = feedAiMapper.listCallsByOpportunityAsc(tenantId, oppId);
        if (!calls.isEmpty()) {
            sb.append("近期录音记录：\n");
            int start = Math.max(0, calls.size() - maxCalls);
            for (int i = start; i < calls.size(); i++) {
                Map<String, Object> c = calls.get(i);
                String text = str(c.get("transcript_text"), str(c.get("ai_summary"), ""));
                sb.append("- [").append(str(c.get("scene_type"), "CALL")).append("] ")
                        .append(truncate(text, 360)).append("\n");
            }
        }
        List<Map<String, Object>> wechats = feedAiMapper.listWechatsByOpportunityAsc(tenantId, oppId);
        if (!wechats.isEmpty()) {
            sb.append("近期微信聊天：\n");
            int start = Math.max(0, wechats.size() - maxWechats);
            for (int i = start; i < wechats.size(); i++) {
                Map<String, Object> w = wechats.get(i);
                String role = "ADVISOR".equalsIgnoreCase(str(w.get("sender_role"), "")) ? "顾问" : "客户";
                sb.append("- 【").append(role).append("】").append(truncate(str(w.get("content_text"), ""), 160)).append("\n");
            }
        }
        return sb.toString();
    }

    private record LlmCallOutcome(Map<String, Object> parsed, String modelCode) {}

    private LlmCallOutcome callLlmJson(Long tenantId, Long userId, String sceneCode,
                                       String systemPrompt, String userPrompt, double temperature) {
        AuthPrincipal actor = requireActor();
        if (!Objects.equals(actor.tenantId(),tenantId) || !Objects.equals(actor.userId(),userId)) {
            throw new BizException("FORBIDDEN", "当前客户和登录空间不匹配");
        }
        requireLiveAi(actor);
        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway == null) return new LlmCallOutcome(null, "");
        try {
            AiGatewayFacade.ChatCompletionOutput out = gateway.complete(
                    new AiGatewayFacade.ChatCompletionCommand(
                            null, sceneCode,
                            List.of(
                                    new AiGatewayFacade.ChatMessage("system", systemPrompt),
                                    new AiGatewayFacade.ChatMessage("user", userPrompt)
                            ),
                            temperature
                    )
            );
            if (out == null || out.reply() == null || out.reply().isBlank()) {
                return new LlmCallOutcome(null, "");
            }
            Map<String, Object> map = parseJsonObject(out.reply());
            String code = (out.modelId() != null && !out.modelId().isBlank()) ? out.modelId() : "LLM";
            return new LlmCallOutcome(map, code);
        } catch (Exception ex) {
            log.warn("[AdvisorAi:{}] LLM call failed, fallback to rule engine: {}", sceneCode, ex.getMessage());
            return new LlmCallOutcome(null, "");
        }
    }

    private Long persistCopilotLog(AuthPrincipal actor, Long oppId, String scene, String msg, String aiSource, ReplyCopilotResponse resp) {
        try {
            Map<String, Object> p = new HashMap<>();
            p.put("tenantId", actor.tenantId());
            p.put("userId", actor.userId());
            p.put("opportunityId", oppId);
            p.put("scene", truncate(scene, 30));
            p.put("customerMessage", msg);
            p.put("aiSource", truncate(aiSource, 75));
            p.put("responseJson", objectMapper.writeValueAsString(resp));
            advisorMapper.insertCopilotLog(p);
            return asLong(p.get("id"));
        } catch (Exception ex) {
            log.warn("persistCopilotLog failed: {}", ex.getMessage());
            return null;
        }
    }

    private String stripContractBlock(String compiled) {
        if (compiled == null) return "";
        int idx = compiled.indexOf("【强制统一 JSON 输出契约");
        return idx > 0 ? compiled.substring(0, idx).trim() : compiled;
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
        try { return objectMapper.writeValueAsString(obj); } catch (Exception e) { return "[]"; }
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
        if (v instanceof java.sql.Timestamp ts) return ts.toLocalDateTime();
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
