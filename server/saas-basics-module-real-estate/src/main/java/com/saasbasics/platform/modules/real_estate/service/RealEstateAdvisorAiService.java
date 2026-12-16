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
import com.saasbasics.platform.modules.real_estate.mapper.ReFeedAiMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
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
    private final ReFeedAiMapper feedAiMapper;
    private final RealEstateAiStandardService aiStandardService;
    private final RealEstateOperationsService operationsService;
    private final RealEstateKnowledgeRagBridge knowledgeRagBridge;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateAdvisorAiService(
            ReAdvisorAiMapper advisorMapper,
            ReFeedAiMapper feedAiMapper,
            RealEstateAiStandardService aiStandardService,
            RealEstateOperationsService operationsService,
            RealEstateKnowledgeRagBridge knowledgeRagBridge,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper) {
        this.advisorMapper = advisorMapper;
        this.feedAiMapper = feedAiMapper;
        this.aiStandardService = aiStandardService;
        this.operationsService = operationsService;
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

    private record ScopeCtx(boolean scopeAll, List<Long> deptIds) {}

    private ScopeCtx resolveScope(AuthPrincipal actor) {
        RealEstateOperationsService.Scope sc = operationsService.scope(actor);
        if (sc.all() || isCompanyAdmin(actor)) {
            return new ScopeCtx(true, List.of());
        }
        if (sc.departments() != null && !sc.departments().isEmpty()) {
            return new ScopeCtx(false, sc.departments());
        }
        return new ScopeCtx(false, List.of());
    }

    private Map<String, Object> requireScopedOpportunity(AuthPrincipal actor, Long opportunityId) {
        if (opportunityId == null) {
            throw new BizException("BAD_REQUEST", "请指定客户机会 ID");
        }
        Map<String, Object> opp = advisorMapper.findOpportunityDetail(actor.tenantId(), opportunityId);
        if (opp == null) {
            throw new BizException("NOT_FOUND", "客户档案不存在");
        }
        ScopeCtx sc = resolveScope(actor);
        if (!sc.scopeAll()) {
            Long ownerId = asLong(opp.get("owner_user_id"));
            Long deptId = asLong(opp.get("dept_id"));
            boolean allowed = Objects.equals(ownerId, actor.userId())
                    || (deptId != null && sc.deptIds().contains(deptId));
            if (!allowed) {
                throw new BizException("FORBIDDEN", "无权访问其他门店或顾问名下的该客户档案");
            }
        }
        return opp;
    }

    // ==================== 1. 事中·微信/谈单秒回外挂 ====================

    public ReplyCopilotResponse replyCopilot(ReplyCopilotRequest req) {
        AuthPrincipal actor = requireActor();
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

【当前任务：房产置业顾问事中「3秒秒回外挂」AI副驾驶】
你正在实时辅助置业顾问回复客户刚刚发来的微信/现场异议。请深度结合客户历史上下文、企业知识库 RAG 权威片段与本公司销冠话术库，严格仅输出合法 JSON（不要 Markdown 代码块）：
{
  "customerSubtext": "一句话犀利拆穿客户这句话背后的真实潜台词（35字以内）",
  "doNotSay": "千万别这样回（点出新手最容易踩的雷区回复，40字以内）",
  "replies": [
    {"styleKey": "DATA", "styleLabel": "专业算账版", "strategyTip": "用数据/政策/对比打消顾虑", "script": "可直接粘贴发微信的完整回复（70~140字，自然口语不机械；引用政策/数据时可在句末标注[1]）"},
    {"styleKey": "EMPATHY", "styleLabel": "情绪共鸣版", "strategyTip": "先顺毛认可再引导见面", "script": "可直接粘贴发微信的完整回复（70~140字）"},
    {"styleKey": "URGENCY", "styleLabel": "稀缺逼定版", "strategyTip": "用特批/报备锁客/好楼层逼定", "script": "可直接粘贴发微信的完整回复（70~140字）"}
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
        String subtext = "客户并非直接拒绝，而是在试探底价或寻找能说服家人的确定性理由。";
        String doNotSay = "切忌直接说「这已经是最低价降不了了」或贬低竞品，会立刻引发防备与冷场。";
        List<ReplyOption> replies = buildDefaultRagAwareReplies(customerName, req.customerMessage().trim(), ragCitations);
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

【当前任务：房产置业顾问事中实时流式军师】
请先用简洁清晰的分点中文流式输出给顾问看的破冰分析，并在末尾附上 3 版可直接粘贴发微信的回复（严格包含【专业算账版】【情绪共鸣版】【稀缺逼定版】三个小标题）。若引用政策/竞品依据请标注 [1][2]。""";
                        String streamUser = "场景：" + scene + "\n客户称呼：" + customerName + "\n客户原话：「" + msg + "」\n\n"
                                + (ragPromptBlock.isBlank() ? "" : ragPromptBlock + "\n")
                                + (contextDossier.isBlank() ? "" : "客户背景：\n" + contextDossier);
                        java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
                        final boolean[] streamFailed = {false};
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

                List<ReplyOption> replies = buildDefaultRagAwareReplies(customerName, msg, ragCitations);
                List<String> counterCard = buildDefaultCounterCard(ragCitations);
                String subtext = "客户并非直接拒绝，而是在试探底价或寻找能说服家人的确定性理由。";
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

    private List<ReplyOption> buildDefaultRagAwareReplies(String customerName, String msg, List<RagCitationItem> citations) {
        String policyHint = "";
        if (msg.contains("首付") || msg.contains("月供") || msg.contains("利率") || msg.contains("契税") || msg.contains("贷")) {
            policyHint = "按最新信贷与契税口径，商贷最低首付已降至15%，140㎡及以下契税统一1%[1]，";
        } else if (msg.contains("吵") || msg.contains("噪音") || msg.contains("主路")) {
            policyHint = "咱们三玻两腔系统静音窗关窗实测≤42分贝，且可安排中庭安静楼栋对比[1]，";
        } else if (msg.contains("学区") || msg.contains("学校")) {
            policyHint = "我把今年官方划片公告与学校实景步行距离发您核实（最终以交付当年教育局招生政策为准）[1]，";
        }
        String citeSuffix = citations.isEmpty() ? "" : "（依据《" + citations.get(0).docName() + "》[1]）";
        return List.of(
                new ReplyOption("DATA", "专业算账版", "用总价差摊到30年月供、实得面积与政策红利拉平落差",
                        customerName + "您问得特别在点子上！" + policyHint + "把总价差摊到30年按揭里月供只差几百块，加上咱们82%~85%高得房率实得多出好几平，我把两盘同面积的一房一价+首付月供对比表发您，您一眼就能看出值在哪！" + citeSuffix),
                new ReplyOption("EMPATHY", "情绪共鸣版", "先共情认同，降低防御再给家庭一页决策工具",
                        customerName + "太理解您的顾虑了，买房是全家大事，多对比几家太正常了！您不用急着定，我给您整理了本盘和周边竞品的优缺点实话对比+算价一页卡，顺手把您最在意的楼层实拍视频发您微信，晚上和家人花两分钟翻翻就行~"),
                new ReplyOption("URGENCY", "稀缺逼定版", "用经理特批权益与好楼层稀缺性锁定二次到访",
                        customerName + "说句实在话，现在中间好楼层和经理特批渠道折扣名额每周都在收紧，您看中的那个户型目前还有两家在复看。这周末我安排专车接您和家人实地30分钟复核，顺便把15天报备锁客权益先占上，看不中绝不勉强！")
        );
    }

    private List<String> buildDefaultCounterCard(List<RagCitationItem> citations) {
        List<String> list = new ArrayList<>();
        list.add("品质与面积折算：20万价差按30年3.1%月供仅差约726元/月，叠加高得房率实得面积价值反超");
        list.add("政策与权益对冲：善用15%最低首付、140㎡以下1%契税及经理特批渠道折扣 + 15天报备锁客");
        list.add("低门槛邀约：不逼当场签约，用实景视频 + 家庭决策对比卡把关键决策人约到现场");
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
                {"URGENCY", "稀缺逼定版", "用好楼层稀缺性与专属锁客权益促成见面"}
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

    public ReplyCopilotResponse replyCopilotFromScreenshot(MultipartFile file, Long opportunityId, String scene) {
        AuthPrincipal actor = requireActor();
        if (file == null || file.isEmpty()) {
            throw new BizException("BAD_REQUEST", "请上传客户发来的微信聊天截图");
        }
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
            AiGatewayFacade.VisionExtractionOutput out = gateway.extractFromImage(
                    new AiGatewayFacade.VisionExtractionCommand(bytes, mime, visionPrompt)
            );
            extractedMsg = out != null && out.content() != null ? out.content().trim() : "";
        } catch (Exception ex) {
            log.warn("replyCopilotFromScreenshot vision failed: {}", ex.getMessage());
            throw new BizException("OCR_FAILED", "微信截图识图失败：" + ex.getMessage());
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
    "title": "具体待办标题（如：周六10点专车接周先生林女士复看5号楼11层）",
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
        if (req.nextAction() != null && !req.nextAction().isBlank()) updatedFields.add("nextAction");

        String compJson = null;
        if (req.competingProjects() != null && !req.competingProjects().isEmpty()) {
            try { compJson = objectMapper.writeValueAsString(req.competingProjects()); } catch (Exception ignored) {}
        }
        LocalDateTime nextDue = parseDateTimeSafe(req.nextActionDueAt(), LocalDateTime.now().plusDays(1));

        if (!updatedFields.isEmpty()) {
            advisorMapper.updateOpportunityFromAiSync(
                    actor.tenantId(), opportunityId,
                    req.budgetMin(), req.budgetMax(), req.downPaymentMax(), req.monthlyPayMax(),
                    req.paymentMethod(), req.intentLevel(), req.intentBasis(), req.blockersText(),
                    compJson, req.nextAction(), nextDue, actor.userId()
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
            wp.put("taskType", truncate(req.workPlan().taskType(), 30));
            wp.put("title", truncate(req.workPlan().title(), 240));
            wp.put("planDate", planDate);
            wp.put("scheduledStartAt", startAt);
            wp.put("priority", truncate(req.workPlan().priority(), 16));
            wp.put("remindAt", startAt.minusMinutes(30));
            wp.put("operatorUserId", actor.userId());
            advisorMapper.insertWorkPlan(wp);
            workPlanId = asLong(wp.get("id"));
        }

        // 自动写入规范跟进记录并顺延保护期
        Long followUpId = null;
        if (Boolean.TRUE.equals(req.writeFollowUp()) && req.followUpSummary() != null && !req.followUpSummary().isBlank()) {
            Map<String, Object> fu = new HashMap<>();
            fu.put("tenantId", actor.tenantId());
            fu.put("opportunityId", opportunityId);
            fu.put("operatorUserId", actor.userId());
            fu.put("operatorUserName", actor.nickname() != null ? actor.nickname() : actor.username());
            fu.put("quoteOrSummary", req.followUpSummary().trim());
            fu.put("interestsAndObjections", str(req.blockersText(), ""));
            fu.put("nextAction", str(req.nextAction(), ""));
            fu.put("nextDueAt", nextDue);
            advisorMapper.insertFollowUp(fu);
            followUpId = asLong(fu.get("id"));
        }

        String fieldsJson = "[]";
        try { fieldsJson = objectMapper.writeValueAsString(updatedFields); } catch (Exception ignored) {}
        advisorMapper.insertCrmSyncLog(actor.tenantId(), opportunityId, actor.userId(), fieldsJson, prefsInserted, workPlanId, followUpId);

        String msg = String.format("已一键同步 %d 项档案字段、新增 %d 条客户偏好%s%s",
                updatedFields.size(), prefsInserted,
                workPlanId != null ? "、已创建待办日程" : "",
                followUpId != null ? "、已归档跟进记录" : "");
        return new CrmSyncApplyResponse(opportunityId, updatedFields, prefsInserted, workPlanId, followUpId, msg);
    }

    // ==================== 3. 事前·30 秒拨前/带看前极速战前简报 ====================

    public BattleCardResponse getBattleCard(Long opportunityId, boolean refresh) {
        AuthPrincipal actor = requireActor();
        Map<String, Object> opp = requireScopedOpportunity(actor, opportunityId);
        List<Map<String, Object>> calls = feedAiMapper.listCallsByOpportunityAsc(actor.tenantId(), opportunityId);
        List<Map<String, Object>> wechats = feedAiMapper.listWechatsByOpportunityAsc(actor.tenantId(), opportunityId);

        if (!refresh) {
            Map<String, Object> cached = advisorMapper.findBattleCard(actor.tenantId(), opportunityId);
            if (cached != null) {
                int cCalls = asInt(cached.get("source_call_count"), -1);
                int cWx = asInt(cached.get("source_wechat_count"), -1);
                String payload = str(cached.get("payload_json"), "");
                if (cCalls == calls.size() && cWx == wechats.size() && !payload.isBlank()) {
                    try {
                        return objectMapper.readValue(payload, BattleCardResponse.class);
                    } catch (Exception ignored) {}
                }
            }
        }

        String customerName = str(opp.get("customer_name"), "客户");
        String phoneMasked = str(opp.get("phone_masked"), "");
        String stage = str(opp.get("stage"), "FOLLOWING");
        String contextDossier = buildCompactCustomerContext(actor.tenantId(), opp, 5, 12);
        List<Map<String, Object>> unitRows = advisorMapper.listAvailableUnitsForCustomer(
                actor.tenantId(), asDecimal(opp.get("budget_min")), asDecimal(opp.get("budget_max")), 2);

        List<BattleCardUnit> recUnits = new ArrayList<>();
        StringBuilder unitsDesc = new StringBuilder();
        for (Map<String, Object> u : unitRows) {
            BattleCardUnit bu = new BattleCardUnit(
                    asLong(u.get("unit_id")),
                    str(u.get("project_name"), "主推项目"),
                    str(u.get("unit_label"), ""),
                    str(u.get("layout_text"), "三居"),
                    asDecimal(u.get("area_sqm")),
                    asDecimal(u.get("total_price")),
                    "贴合客户当前预算与采光/楼层偏好"
            );
            recUnits.add(bu);
            unitsDesc.append("- ").append(bu.projectName()).append(" ").append(bu.unitLabel())
                    .append(" ").append(bu.layoutText()).append(" ").append(bu.areaSqm()).append("㎡ 总价")
                    .append(formatWan(bu.totalPrice())).append("\n");
        }

        String systemPrompt = """
你是房产置业顾问的「30秒极速战前参谋」。顾问马上要拨电话或带客户进售楼处，请提炼一屏 30 秒就能扫完的战前简报，极度精炼、直击要害！
严格仅输出合法 JSON（不要 Markdown 代码块）：
{
  "oneLineStatus": "15字以内极简定性（如：临门一脚·卡758万含车位）",
  "winProbabilityPct": 76,
  "lastStuckPoint": "上一次沟通到底卡在哪一句话/哪件事（45字以内）",
  "decisionMakers": [
    {"roleName": "角色（如周先生/林女士）", "stance": "支持派|卡点人|观望派", "keyFocus": "最在意什么（15字内）", "fearPoint": "最怕什么（15字内）"}
  ],
  "threeMustAskQuestions": ["今天必问推进问题1（25字内）", "必问问题2", "必问问题3"],
  "redLinesDoNotMention": ["千万别提的雷区1（25字内）", "雷区2"],
  "openingHook": "接通电话或见到客户的第一句话（直接照念，40~75字）"
}
""";

        String userPrompt = "客户档案与历史录音/微信：\n" + contextDossier
                + (unitsDesc.isEmpty() ? "" : "\n可匹配在售房源：\n" + unitsDesc);

        String aiSource = "RULE_ENGINE";
        String oneLine = "重点推进中 · 核实核心卡点";
        int winPct = Math.min(92, Math.max(35, asInt(opp.get("intent_level"), 3) * 16 + 15));
        String lastStuck = str(opp.get("blockers_text"), "客户仍在权衡总价预算与家庭成员共识，尚未锁定下一次实地动作。");
        List<BattleCardMember> dms = List.of(
                new BattleCardMember(customerName, "卡点人", "总价性价比与居住品质", "怕买贵/怕噪音采光不达预期")
        );
        List<String> mustAsk = List.of(
                "家人目前对户型和预算最纠结的是哪一项？",
                "如果首付和月供控制在目标区间，最快什么时候可以定房？",
                "这周末上午10点专车接全家复核实景是否方便？"
        );
        List<String> redLines = List.of(
                "切忌一上来死守底价说「降不了了」，先用价值与权益对冲",
                "切忌贬低客户提及的竞品盘或私下承诺返佣/返现"
        );
        String openingHook = customerName + "您好！刚把您上次关心的实景采光、一房一价和最新首付月供明细整理好了，我挑了最贴合您家需求的两套好楼层，花2分钟跟您对一下？";

        LlmCallOutcome llm = callLlmJson(actor.tenantId(), actor.userId(), "RE_BATTLE_CARD", systemPrompt, userPrompt, 0.2);
        if (llm.parsed != null && llm.parsed.containsKey("oneLineStatus")) {
            aiSource = "LLM:" + llm.modelCode;
            oneLine = str(llm.parsed.get("oneLineStatus"), oneLine);
            winPct = Math.max(5, Math.min(99, asInt(llm.parsed.get("winProbabilityPct"), winPct)));
            lastStuck = str(llm.parsed.get("lastStuckPoint"), lastStuck);
            openingHook = str(llm.parsed.get("openingHook"), openingHook);
            List<String> q = toStringList(llm.parsed.get("threeMustAskQuestions"));
            if (!q.isEmpty()) mustAsk = q;
            List<String> r = toStringList(llm.parsed.get("redLinesDoNotMention"));
            if (!r.isEmpty()) redLines = r;
            if (llm.parsed.get("decisionMakers") instanceof List<?> rawDm && !rawDm.isEmpty()) {
                List<BattleCardMember> parsedDm = new ArrayList<>();
                for (Object o : rawDm) {
                    if (o instanceof Map<?, ?> m) {
                        parsedDm.add(new BattleCardMember(
                                str(m.get("roleName"), customerName),
                                str(m.get("stance"), "观望派"),
                                str(m.get("keyFocus"), "户型与总价"),
                                str(m.get("fearPoint"), "预算超支")
                        ));
                    }
                }
                if (!parsedDm.isEmpty()) dms = parsedDm;
            }
        }

        LocalDateTime now = LocalDateTime.now();
        BattleCardResponse resp = new BattleCardResponse(
                opportunityId, customerName, phoneMasked, stage, oneLine, winPct,
                lastStuck, dms, mustAsk, redLines, recUnits, openingHook, aiSource, now
        );
        try {
            advisorMapper.upsertBattleCard(actor.tenantId(), opportunityId, calls.size(), wechats.size(),
                    aiSource, objectMapper.writeValueAsString(resp), now);
        } catch (Exception ex) {
            log.warn("persist battle card failed oppId={}: {}", opportunityId, ex.getMessage());
        }
        return resp;
    }

    // ==================== 4. 首页·今日 AI 赚钱行动队列 ====================

    public DailyActionQueueResponse getDailyActionQueue() {
        AuthPrincipal actor = requireActor();
        ScopeCtx sc = resolveScope(actor);
        List<Map<String, Object>> opps = advisorMapper.listScopedActiveOpportunities(
                actor.tenantId(), actor.userId(), sc.scopeAll(), sc.deptIds());

        record ScoredItem(double priorityScore, DailyActionItem item) {}
        List<ScoredItem> scored = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();

        for (Map<String, Object> o : opps) {
            Long oppId = asLong(o.get("opportunity_id"));
            String name = str(o.get("customer_name"), "客户#" + oppId);
            String phone = str(o.get("phone_masked"), "");
            String owner = str(o.get("owner_user_name"), "");
            String stage = str(o.get("stage"), "FOLLOWING");
            int intent = asInt(o.get("intent_level"), 2);
            int callCnt = asInt(o.get("call_count"), 0);
            int wxCnt = asInt(o.get("wechat_count"), 0);
            boolean hasBc = asInt(o.get("battle_card_count"), 0) > 0;
            LocalDateTime protUntil = asDateTime(o.get("protection_until"));
            LocalDateTime lastWxAt = asDateTime(o.get("last_wechat_at"));
            LocalDateTime lastCallAt = asDateTime(o.get("last_call_at"));

            Integer protHoursLeft = null;
            if (protUntil != null) {
                protHoursLeft = (int) Math.max(0, Duration.between(now, protUntil).toHours());
            }

            // 读取已落库的客户全渠道合并研判（零 LLM 耗时，毫秒级秒出！）
            int winPct = Math.min(90, Math.max(25, intent * 15 + (callCnt > 0 ? 10 : 0) + (wxCnt > 0 ? 8 : 0)));
            String synthScript = null;
            String synthAction = null;
            String synthJson = str(o.get("synth_json"), "");
            if (!synthJson.isBlank()) {
                try {
                    Map<String, Object> sMap = objectMapper.readValue(synthJson, new TypeReference<>() {});
                    int sw = asInt(sMap.get("dealWinProbabilityPct"), -1);
                    if (sw > 0) winPct = sw;
                    synthScript = str(sMap.get("mergedWechatScript"), null);
                    List<String> plans = toStringList(sMap.get("closingBattlePlan"));
                    if (!plans.isEmpty()) synthAction = plans.get(0);
                } catch (Exception ignored) {}
            }

            // 计算赚钱紧迫度标签 & 综合优先级分
            String urgencyCode;
            String urgencyLabel;
            String whyNow;
            double score = winPct;

            if (winPct >= 72 || "NEGOTIATING".equalsIgnoreCase(stage) || "QUOTED".equalsIgnoreCase(stage)) {
                urgencyCode = "HOT_CLOSE";
                urgencyLabel = "今日最容易签";
                whyNow = String.format("AI 研判成交胜率 %d%%（已累计 %d 段录音 + %d 条微信），正处于临门一脚黄金逼定窗", winPct, callCnt, wxCnt);
                score += 40;
            } else if (protHoursLeft != null && protHoursLeft <= 48) {
                urgencyCode = "POOL_WARNING";
                urgencyLabel = "公海倒计时 " + protHoursLeft + "h";
                whyNow = String.format("保护期仅剩 %d 小时，今天必须完成 1 通有效跟进顺延私客保护", protHoursLeft);
                score += 35;
            } else if (lastWxAt != null && Duration.between(lastWxAt, now).toHours() <= 36) {
                urgencyCode = "WECHAT_WARM";
                urgencyLabel = "近期微信热聊";
                whyNow = String.format("近 36 小时内有微信互动（共 %d 条留痕），趁热把客户从线上约到售楼处", wxCnt);
                score += 28;
            } else if (callCnt == 0) {
                urgencyCode = "FIRST_CALL";
                urgencyLabel = "待首呼抢救";
                whyNow = "尚未完成首通有效电话建联，黄金首呼窗口内拨通率最高";
                score += 25;
            } else {
                urgencyCode = "VISIT_PUSH";
                urgencyLabel = "推进约看/复看";
                whyNow = str(o.get("blockers_text"), String.format("已有 %d 通沟通基础，需用一房一价或实景钩子锁定下一次见面", callCnt));
                if (lastCallAt != null && Duration.between(lastCallAt, now).toDays() >= 3) {
                    score += 12;
                }
            }

            String actionGoal = (synthAction != null && !synthAction.isBlank())
                    ? truncate(synthAction, 85)
                    : str(o.get("next_action"), "发送专属算价对比卡并锁定本周末带看/签约时段");
            String readyScript = (synthScript != null && !synthScript.isBlank())
                    ? synthScript
                    : name + "您好！刚帮您核实了本周最新在售好楼层和渠道特批98折名额，我把符合您预算的两套一房一价和首付月供明细打包发您，您看下哪套更合心意，周末我安排专车接您实地看看？";

            scored.add(new ScoredItem(score, new DailyActionItem(
                    0, oppId, name, phone, owner, stage, urgencyCode, urgencyLabel,
                    winPct, whyNow, actionGoal, readyScript, protHoursLeft, callCnt, wxCnt, hasBc
            )));
        }

        scored.sort((a, b) -> Double.compare(b.priorityScore(), a.priorityScore()));
        List<DailyActionItem> top = new ArrayList<>();
        int limit = Math.min(8, scored.size());
        for (int i = 0; i < limit; i++) {
            DailyActionItem raw = scored.get(i).item();
            top.add(new DailyActionItem(
                    i + 1, raw.opportunityId(), raw.customerName(), raw.phoneMasked(), raw.ownerUserName(),
                    raw.stage(), raw.urgencyCode(), raw.urgencyLabel(), raw.winProbabilityPct(),
                    raw.whyNow(), raw.actionGoal(), raw.readyWechatScript(),
                    raw.protectionHoursLeft(), raw.callCount(), raw.wechatCount(), raw.hasBattleCard()
            ));
        }

        long hotCount = top.stream().filter(i -> "HOT_CLOSE".equals(i.urgencyCode())).count();
        long warnCount = top.stream().filter(i -> "POOL_WARNING".equals(i.urgencyCode())).count();
        String headline = top.isEmpty()
                ? "当前名下暂无活跃跟进客户，可先从公海认领或通过微信识客建档。"
                : String.format("AI 已从 %d 组在跟客户中排出今日最值钱的 TOP %d 必做单：其中 %d 组临门逼定、%d 组公海倒计时，照清单依次推进即可。",
                opps.size(), top.size(), hotCount, warnCount);

        return new DailyActionQueueResponse(
                LocalDate.now().format(DateTimeFormatter.ofPattern("MM月dd日")),
                opps.size(),
                headline,
                top
        );
    }

    // ==================== 5. 成交助攻·客户专属《置业算价对比方案卡》 ====================

    public AdvisorProposalCardResponse generateProposalCard(Long opportunityId, AdvisorProposalCardRequest req) {
        AuthPrincipal actor = requireActor();
        Map<String, Object> opp = requireScopedOpportunity(actor, opportunityId);
        String customerName = str(opp.get("customer_name"), "尊贵客户");
        String advisorName = actor.nickname() != null && !actor.nickname().isBlank() ? actor.nickname() : actor.username();

        int dpPct = (req != null && req.downPaymentPct() != null) ? Math.max(10, Math.min(80, req.downPaymentPct())) : 20;
        int years = (req != null && req.loanYears() != null) ? Math.max(5, Math.min(30, req.loanYears())) : 30;
        double annualRate = (req != null && req.annualRatePct() != null) ? Math.max(1.0, Math.min(8.0, req.annualRatePct())) : 3.15;

        List<Map<String, Object>> rawUnits = advisorMapper.listAvailableUnitsForCustomer(
                actor.tenantId(), asDecimal(opp.get("budget_min")), asDecimal(opp.get("budget_max")), 3);

        List<ProposalCalcUnit> calcUnits = new ArrayList<>();
        StringBuilder unitsBrief = new StringBuilder();
        double monthlyRate = (annualRate / 100.0) / 12.0;
        int totalMonths = years * 12;

        int rankIdx = 0;
        for (Map<String, Object> u : rawUnits) {
            BigDecimal totalPrice = asDecimal(u.get("total_price"));
            if (totalPrice == null || totalPrice.compareTo(BigDecimal.ZERO) <= 0) continue;
            BigDecimal area = asDecimal(u.get("area_sqm"));
            BigDecimal unitPrice = asDecimal(u.get("unit_price"));
            if ((unitPrice == null || unitPrice.compareTo(BigDecimal.ZERO) <= 0) && area != null && area.compareTo(BigDecimal.ZERO) > 0) {
                unitPrice = totalPrice.divide(area, 0, RoundingMode.HALF_UP);
            }
            BigDecimal downPayment = totalPrice.multiply(BigDecimal.valueOf(dpPct)).divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP);
            BigDecimal loanAmt = totalPrice.subtract(downPayment);
            double mpVal = monthlyRate > 0
                    ? loanAmt.doubleValue() * monthlyRate * Math.pow(1 + monthlyRate, totalMonths) / (Math.pow(1 + monthlyRate, totalMonths) - 1)
                    : loanAmt.doubleValue() / totalMonths;
            BigDecimal monthlyPay = BigDecimal.valueOf(mpVal).setScale(0, RoundingMode.HALF_UP);

            String pName = str(u.get("project_name"), "精选新盘");
            String uLabel = str(u.get("unit_label"), "精选房源");
            String layout = str(u.get("layout_text"), "舒居三居");
            String orient = str(u.get("orientation"), "南北通透");
            int fitScore = Math.max(78, 96 - rankIdx * 5);
            String pros = orient + " · 中高楼层采光佳 · 总价贴合预算";

            calcUnits.add(new ProposalCalcUnit(
                    asLong(u.get("unit_id")), pName, uLabel, layout, orient, area,
                    totalPrice, unitPrice, downPayment, loanAmt, monthlyPay, pros, fitScore
            ));
            unitsBrief.append(String.format("%d) %s %s | %s %s㎡ | 总价%s | 首付(%d%%)%s | 月供%s元\n",
                    ++rankIdx, pName, uLabel, layout, area != null ? area.stripTrailingZeros().toPlainString() : "-",
                    formatWan(totalPrice), dpPct, formatWan(downPayment), monthlyPay.toPlainString()));
        }

        String contextDossier = buildCompactCustomerContext(actor.tenantId(), opp, 4, 8);
        String systemPrompt = """
你是顶尖豪宅与改善新房首席置业顾问。请根据客户家庭真实关注点与系统实算的在售房源首付月供，生成一份【直接发给客户微信看】的专业置业对比方案说明！
要求：语气真诚专业、数据完全引用下方实算数字（禁止篡改总价/首付/月供）、直接回应客户历史顾虑。
严格仅输出合法 JSON（不要 Markdown 代码块）：
{
  "headline": "专属方案标题（如：周先生全家 · 5号楼优选房源置业算价方案）",
  "tailoredPitch": "2~3句为该家庭量身定制的选房建议（直接点出他们关注的孩子/静音/预算点）",
  "competitorEdge": ["对比周边竞品硬核优势1", "对比周边竞品硬核优势2", "渠道专属锁定权益3"],
  "wechatShareText": "排版整洁、带分点符号、可直接复制到微信发给客户的完整置业算价方案（180~320字）"
}
""";

        String userPrompt = "客户名称：" + customerName + "\n按揭测算口径：首付" + dpPct + "%，贷款" + years + "年，利率" + annualRate + "%\n"
                + "系统实算匹配在售房源：\n" + (unitsBrief.isEmpty() ? "（当前楼盘暂未录入单套销控价格，请按客户预算区间给出专业置业方案建议）" : unitsBrief)
                + "\n客户历史沟通与需求：\n" + contextDossier;

        String aiSource = "RULE_ENGINE";
        String headline = customerName + "全家 · 专属置业算价对比方案";
        String pitch = "结合您和家人看重的居住静音、家庭动线与月供舒适度，已为您精选出当前最具性价比的在售优选房源并按最新利率完成首付月供测算。";
        List<String> compEdge = List.of(
                "建筑品质：全系升级隔音门窗与高得房率户型，兼顾采光与孩子学习空间",
                "财务可控：按 " + dpPct + "% 首付 / " + years + " 年 " + annualRate + "% 利率精准核算，月供清晰透明",
                "渠道权益：通过本渠道提前报备可同步申请 15 天锁客与经理特批额外折扣"
        );
        StringBuilder defaultShare = new StringBuilder();
        defaultShare.append("【").append(headline).append("】\n");
        defaultShare.append(customerName).append("您好！按您家需求整理了今日最新一房一价测算（首付").append(dpPct).append("% / ").append(years).append("年 / 利率").append(annualRate).append("%）：\n");
        if (!unitsBrief.isEmpty()) defaultShare.append(unitsBrief);
        defaultShare.append("💡 顾问建议：").append(pitch).append("\n如需实景采光视频或预约专车实地复核，直接微信告诉我时间即可！");
        String shareText = defaultShare.toString();

        LlmCallOutcome llm = callLlmJson(actor.tenantId(), actor.userId(), "RE_PROPOSAL_CARD", systemPrompt, userPrompt, 0.3);
        if (llm.parsed != null && llm.parsed.containsKey("wechatShareText")) {
            aiSource = "LLM:" + llm.modelCode;
            headline = str(llm.parsed.get("headline"), headline);
            pitch = str(llm.parsed.get("tailoredPitch"), pitch);
            List<String> ce = toStringList(llm.parsed.get("competitorEdge"));
            if (!ce.isEmpty()) compEdge = ce;
            shareText = str(llm.parsed.get("wechatShareText"), shareText);
        }

        return new AdvisorProposalCardResponse(
                opportunityId, customerName, advisorName, headline, pitch, compEdge,
                dpPct, years, annualRate, calcUnits, shareText, aiSource
        );
    }

    // ==================== 6. 基于真实丢分录音的 AI 刁钻客户对练 ====================

    @Transactional
    public CallRoleplayResponse runRealCallRoleplay(CallRoleplayRequest req) {
        AuthPrincipal actor = requireActor();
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
