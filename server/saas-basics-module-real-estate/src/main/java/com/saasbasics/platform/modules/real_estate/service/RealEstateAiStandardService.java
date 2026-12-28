package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReAiStandardDtos.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReAiStandardMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 多模型统一 AI 分析标准与底层话术库管控 + 客户完整链路当前情况 AI 全景研判服务
 */
@Service
public class RealEstateAiStandardService {

    private static final String DEFAULT_SYSTEM_PROMPT =
            "你是拥有10年北京/环京新房渠道操盘经验的金牌销售总监与转化诊断专家。"
                    + "无论底层接入 DeepSeek / 通义千问 / 豆包 / Gemini / GPT 哪种模型，必须严格遵守："
                    + "1. 双向拆解顾问动作与客户隐性抗性；"
                    + "2. 基于客户 6 维完整链路事实（来源、通话、微信、报备保护期、带看算价、合规风控）分析客户进展，不能虚构优惠、政策、服务或成交概率；"
                    + "3. 输出话术必须优先融合本公司《底层销冠话术库》，严禁触碰《合规红线》；"
                    + "4. 严格按统一 JSON Schema 契约输出。";

    private static final SopWeights DEFAULT_WEIGHTS = new SopWeights(20, 20, 20, 20, 20);

    private static final List<PlaybookEntry> DEFAULT_PLAYBOOK = List.of(
            new PlaybookEntry("总价略超预算/嫌贵", "您方便说一下可接受的总价上限吗？我可以按预算核对在售房源和首付情况。"),
            new PlaybookEntry("首呼说在开会/没空", "先不打扰您。您希望我晚些时候联系，还是先把想了解的问题留给我？"),
            new PlaybookEntry("保护期临期/已报备未到访", "您还考虑到现场看看吗？如果需要，我先核实报备状态和可约时间。"),
            new PlaybookEntry("说要回家跟家人商量", "家人看房最关心哪些问题？我可以先核对资料，方便大家一起比较。")
    );

    private static final List<String> DEFAULT_REDLINES = List.of(
            "严禁私下承诺现金返佣或回扣",
            "严禁引导客户加私人微信绕开公司监管",
            "严禁诱导客户更换姓名重报备洗单/飞单",
            "严禁承诺未经开发商书面确认的学区/地铁/保值收益"
    );

    private final ReAiStandardMapper standardMapper;
    private final ReOpportunityMapper opportunities;
    private final RealEstateSecurityService security;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateAiStandardService(
            ReAiStandardMapper standardMapper,
            ReOpportunityMapper opportunities,
            RealEstateSecurityService security,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper) {
        this.standardMapper = standardMapper;
        this.opportunities = opportunities;
        this.security = security;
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

    /** 仅总管理侧（biz_real_estate:governance / TENANT_ADMIN）与平台超管可修改全公司 AI 分析规范与话术库 */
    private boolean isCompanyAdmin(AuthPrincipal p) {
        if ("SUPER_ADMIN".equalsIgnoreCase(p.userType()) || "TENANT_ADMIN".equalsIgnoreCase(p.userType())
                || "admin".equalsIgnoreCase(p.username())) {
            return true;
        }
        List<String> perms = p.permissions();
        return perms != null && perms.stream().anyMatch(x ->
                "*".equals(x) || "*:*:*".equals(x) || "biz_real_estate:governance".equals(x));
    }

    // ==================== 1. 多模型统一 AI 分析标准与底层话术库读写 ====================

    public AiAnalysisProfileDto getProfile() {
        AuthPrincipal actor = requireActor();
        return loadProfileInternal(actor.tenantId());
    }

    public AiAnalysisProfileDto loadProfileForTenant(Long tenantId) {
        return loadProfileInternal(tenantId);
    }

    private AiAnalysisProfileDto loadProfileInternal(Long tenantId) {
        Map<String, Object> row = standardMapper.findProfile(tenantId);
        if (row == null) {
            standardMapper.upsertProfile(
                    tenantId,
                    "北京/环京新房渠道 · 多模型统一AI分析规范 v1.0",
                    "AUTO_PLATFORM_LLM",
                    DEFAULT_SYSTEM_PROMPT,
                    toJson(DEFAULT_WEIGHTS),
                    toJson(DEFAULT_PLAYBOOK),
                    toJson(DEFAULT_REDLINES),
                    1,
                    1L
            );
            row = standardMapper.findProfile(tenantId);
        }
        String name = strOrDefault(row.get("profile_name"), "北京/环京新房渠道 · 多模型统一AI分析规范");
        String modelHint = strOrDefault(row.get("active_model_hint"), "AUTO_PLATFORM_LLM");
        String rolePrompt = strOrDefault(row.get("system_role_prompt"), DEFAULT_SYSTEM_PROMPT);
        SopWeights weights = parseWeights(str(row.get("sop_weights_json")));
        List<PlaybookEntry> playbook = parsePlaybook(str(row.get("company_playbook_json")));
        List<String> redlines = parseStringList(str(row.get("forbidden_redlines_json")), DEFAULT_REDLINES);
        boolean strictJson = intVal(row.get("strict_json_schema_enabled"), 1) == 1;

        String compiled = compileUnifiedSystemPrompt(name, rolePrompt, weights, playbook, redlines, strictJson);
        return new AiAnalysisProfileDto(name, modelHint, rolePrompt, weights, playbook, redlines, strictJson, compiled);
    }

    @Transactional
    public AiAnalysisProfileDto updateProfile(AiAnalysisProfileUpdateRequest req) {
        AuthPrincipal actor = requireActor();
        if (!isCompanyAdmin(actor)) {
            throw new BizException("FORBIDDEN", "仅总管理侧或平台超管可修改全公司 AI 分析标准与底层话术库");
        }
        AiAnalysisProfileDto current = loadProfileInternal(actor.tenantId());
        String name = (req.profileName() != null && !req.profileName().isBlank()) ? req.profileName().trim() : current.profileName();
        String modelHint = (req.activeModelHint() != null && !req.activeModelHint().isBlank()) ? req.activeModelHint().trim() : current.activeModelHint();
        String rolePrompt = (req.systemRolePrompt() != null && !req.systemRolePrompt().isBlank()) ? req.systemRolePrompt().trim() : current.systemRolePrompt();
        SopWeights weights = req.sopWeights() != null ? req.sopWeights() : current.sopWeights();
        List<PlaybookEntry> playbook = (req.companyPlaybook() != null && !req.companyPlaybook().isEmpty())
                ? req.companyPlaybook().stream()
                .filter(e -> e != null && e.scenario() != null && !e.scenario().isBlank() && e.championScript() != null && !e.championScript().isBlank())
                .toList()
                : current.companyPlaybook();
        List<String> redlines = (req.forbiddenRedlines() != null && !req.forbiddenRedlines().isEmpty())
                ? req.forbiddenRedlines().stream().map(String::trim).filter(s -> !s.isEmpty()).distinct().toList()
                : current.forbiddenRedlines();
        int strictJson = Boolean.FALSE.equals(req.strictJsonSchemaEnabled()) ? 0 : 1;

        standardMapper.upsertProfile(
                actor.tenantId(), name, modelHint, rolePrompt,
                toJson(weights), toJson(playbook), toJson(redlines), strictJson, actor.userId()
        );
        return loadProfileInternal(actor.tenantId());
    }

    /**
     * 将企业自定义规则编译为「跨模型统一 System Prompt」（屏蔽 DeepSeek/Qwen/Doubao/GPT/Gemini 输出风格差异）
     */
    public String compileUnifiedSystemPrompt(
            String profileName,
            String rolePrompt,
            SopWeights weights,
            List<PlaybookEntry> playbook,
            List<String> redlines,
            boolean strictJson) {
        StringBuilder sb = new StringBuilder();
        sb.append("【生效分析规范】").append(profileName).append("\n");
        sb.append("【角色与分析方法论】\n").append(rolePrompt).append("\n\n");
        sb.append(String.format("【顾问SOP评分权重】开场钩子 %d%% / 预算首付 %d%% / 决策链 %d%% / 抗性化解 %d%% / 邀约报备 %d%%\n\n",
                weights.hook(), weights.budget(), weights.decisionChain(), weights.objection(), weights.closingInvite()));
        sb.append("【本公司底层销冠话术库（生成微信/逼定话术时必须优先参考融合）】\n");
        for (int i = 0; i < playbook.size(); i++) {
            PlaybookEntry e = playbook.get(i);
            sb.append(i + 1).append(". 场景「").append(e.scenario()).append("」：").append(e.championScript()).append("\n");
        }
        sb.append("\n【绝对合规红线（严禁违反）】\n");
        for (String r : redlines) {
            sb.append("- ").append(r).append("\n");
        }
        if (strictJson) {
            sb.append("\n【强制统一 JSON 输出契约（禁止输出 Markdown 代码块或多余解释）】\n");
            sb.append("{\"currentSituationVerdict\":\"一句话定性当前战况(<=28字)\",\"winProbabilityPct\":75,\"currentBiggestBottleneck\":\"当前最大卡点原因\",\"next24hActionPlan\":[\"步骤1\",\"步骤2\",\"步骤3\"],\"tailoredWechatScript\":\"融合公司底层话术库生成的定制微信话术\"}");
        }
        return sb.toString();
    }

    // ==================== 2. 客户完整链路当前情况 AI 全景研判 ====================

    public CustomerFullJourneyAnalysisResponse analyzeCustomerFullJourney(Long opportunityId) {
        return analyzeCustomerFullJourney(opportunityId, false);
    }

    public CustomerFullJourneyAnalysisResponse analyzeCustomerFullJourney(Long opportunityId, boolean forceRefresh) {
        AuthPrincipal actor = requireActor();
        Long tenantId = actor.tenantId();
        security.requireOpportunityDetails(opportunities.selectById(opportunityId), actor);
        AiAnalysisProfileDto profile = loadProfileInternal(tenantId);

        Map<String, Object> opp = standardMapper.findOpportunityFullMeta(tenantId, opportunityId);
        if (opp == null) {
            throw new BizException("NOT_FOUND", "未找到该客户档案");
        }

        List<Map<String, Object>> calls = standardMapper.listOpportunityCalls(tenantId, opportunityId);
        List<Map<String, Object>> wechats = standardMapper.listOpportunityWechats(tenantId, opportunityId);
        List<Map<String, Object>> followups = standardMapper.listOpportunityFollowups(tenantId, opportunityId);
        List<Map<String, Object>> filings = standardMapper.listOpportunityFilings(tenantId, opportunityId);
        List<Map<String, Object>> visits = standardMapper.listOpportunityVisits(tenantId, opportunityId);
        Map<String, Object> trade = standardMapper.countOpportunityTradeProgress(tenantId, opportunityId);

        // 基于全链路最新数据与话术规范计算指纹哈希，未变化时直接从持久化快照秒开
        String dataHash = Integer.toHexString((
                "events-v2|" + str(opp.get("stage")) + "|" + str(opp.get("updated_at")) + "|"
                + calls.size() + ":" + (calls.isEmpty() ? "" : str(calls.getFirst().get("id")) + ":" + str(calls.getFirst().get("transcript_text")).hashCode()) + "|"
                + wechats.size() + ":" + (wechats.isEmpty() ? "" : str(wechats.getFirst().get("id"))) + "|"
                + followups.size() + "|" + filings.size() + "|" + visits.size() + "|"
                + (trade != null ? trade.toString() : "") + "|"
                + profile.compiledSystemPromptPreview().hashCode()
        ).hashCode());

        if (!forceRefresh) {
            Map<String, Object> snap = standardMapper.findJourneySnapshot(tenantId, opportunityId);
            if (snap != null && dataHash.equals(str(snap.get("data_hash"))) && str(snap.get("ai_source")).startsWith("LLM:")) {
                String cachedJson = str(snap.get("analysis_json"));
                if (!cachedJson.isBlank()) {
                    try {
                        return objectMapper.readValue(cachedJson, CustomerFullJourneyAnalysisResponse.class);
                    } catch (Exception ignored) {
                    }
                }
            }
        }

        String custName = strOrDefault(opp.get("title"), "客户 #" + opportunityId);
        String phoneMasked = strOrDefault(opp.get("phone_masked"), "未留手机号");
        String ownerName = strOrDefault(opp.get("owner_user_name"), "待分配");
        String originLabel = "COMPANY".equalsIgnoreCase(str(opp.get("origin_channel"))) ? "公司资源" : "自拓资源";
        String stage = strOrDefault(opp.get("stage"), "NEW");
        String stageLabel = mapStageLabel(stage);

        int totalCalls = calls.size();
        int validCalls = (int) calls.stream().filter(c -> intVal(c.get("valid_call"), 0) == 1).count();
        int onsiteVisitAudios = (int) calls.stream().filter(c -> "VISIT_ONSITE".equalsIgnoreCase(str(c.get("scene_type")))).count();
        int negotiationAudios = (int) calls.stream().filter(c -> "NEGOTIATION".equalsIgnoreCase(str(c.get("scene_type")))).count();
        int totalDur = calls.stream().mapToInt(c -> intVal(c.get("duration_sec"), 0)).sum();
        int wxCount = wechats.size();
        int custWxCount = (int) wechats.stream().filter(w -> "CUSTOMER".equalsIgnoreCase(str(w.get("sender_role")))).count();
        int riskCount = (int) calls.stream().filter(c -> intVal(c.get("risk_flag"), 0) == 1).count()
                + (int) wechats.stream().filter(w -> intVal(w.get("risk_flag"), 0) == 1).count();
        int fuCount = followups.size();
        int filingCount = filings.size();
        int visitCount = visits.size();
        int quoteCount = trade != null ? intVal(trade.get("quote_count"), 0) : 0;
        int holdCount = trade != null ? intVal(trade.get("hold_count"), 0) : 0;
        int orderCount = trade != null ? intVal(trade.get("order_count"), 0) : 0;

        long minFilingHoursLeft = Long.MAX_VALUE;
        String latestFilingProject = "";
        for (Map<String, Object> f : filings) {
            if (latestFilingProject.isEmpty()) latestFilingProject = str(f.get("project_name"));
            LocalDateTime exp = toDateTime(f.get("protect_until"));
            if (exp != null && !"VISITED".equalsIgnoreCase(str(f.get("filing_status")))) {
                long hrs = Duration.between(LocalDateTime.now(), exp).toHours();
                if (hrs < minFilingHoursLeft) minFilingHoursLeft = hrs;
            }
        }

        // 1. 构造 6 大完整链路节点诊断灯
        List<JourneyNodeHealth> healthList = new ArrayList<>();
        healthList.add(new JourneyNodeHealth(
                "SOURCE", "① 客资来源与归属",
                intVal(opp.get("in_pool"), 0) == 1 ? "WARNING" : "HEALTHY",
                originLabel + " · " + ownerName,
                "来源渠道：" + strOrDefault(opp.get("original_source"), originLabel) + "，当前阶段：" + stageLabel
        ));
        healthList.add(new JourneyNodeHealth(
                "CALLS", "② 全触点录音深度",
                (validCalls > 0 || onsiteVisitAudios > 0 || negotiationAudios > 0) ? "HEALTHY" : (totalCalls > 0 ? "WARNING" : "RISK"),
                "电话 " + Math.max(0, totalCalls - onsiteVisitAudios - negotiationAudios) + " · 带看 " + onsiteVisitAudios + " · 谈单 " + negotiationAudios,
                (onsiteVisitAudios > 0 || negotiationAudios > 0)
                        ? "已覆盖电话 + 现场带看/谈单录音，AI 已提取多决策人站队与真实房源好恶"
                        : (validCalls > 0 ? "已建立有效电话沟通并留存录音，带看/谈单时建议开启现场录音" : "尚未达成≥30秒有效通话，存在信息流首呼流失风险")
        ));
        healthList.add(new JourneyNodeHealth(
                "WECHAT", "③ 微信会话活跃度",
                custWxCount > 0 ? "HEALTHY" : (wxCount > 0 ? "WARNING" : "PENDING"),
                "共 " + wxCount + " 条（客户回复 " + custWxCount + " 条）",
                custWxCount > 0 ? "客户已在微信主动回复互动，具备持续推房条件" : "尚未形成微信双向互动，建议先发户型一房一价表破冰"
        ));
        String filingStatus = filingCount == 0 ? "PENDING"
                : (minFilingHoursLeft <= 48 ? "RISK" : "HEALTHY");
        String filingMetric = filingCount == 0 ? "尚未楼盘报备"
                : (minFilingHoursLeft < Long.MAX_VALUE ? ("已报备 " + filingCount + " 盘 · 保护期剩 " + Math.max(0, minFilingHoursLeft) + "h") : ("已报备 " + filingCount + " 盘"));
        healthList.add(new JourneyNodeHealth(
                "FILING", "④ 楼盘报备与保护期",
                filingStatus,
                filingMetric,
                filingCount == 0 ? "尚未锁定开发商渠道保护期，带看前务必一键报备防撞单"
                        : (minFilingHoursLeft <= 48 ? "保护期即将到期，必须立即催促到访签到保住业绩！" : "保护期安全有效：" + latestFilingProject)
        ));
        healthList.add(new JourneyNodeHealth(
                "TRADE", "⑤ 带看、算价与锁房",
                orderCount > 0 || holdCount > 0 ? "HEALTHY" : (visitCount > 0 || quoteCount > 0 ? "WARNING" : "PENDING"),
                "完成带看 " + visitCount + " · 获批报价 " + quoteCount + " · 认购 " + orderCount,
                orderCount > 0 ? "已进入认购/签约成交闭环" : (visitCount > 0 ? "已到访看房，请核对实际需求和报价" : "尚未完成实地带看，当前核心目标是邀约到访")
        ));
        healthList.add(new JourneyNodeHealth(
                "COMPLIANCE", "⑥ 防飞单合规安全",
                riskCount > 0 ? "RISK" : "HEALTHY",
                riskCount > 0 ? ("⚠️ " + riskCount + " 条高危敏感预警") : "合规安全 · 0预警",
                riskCount > 0 ? "检测到私加微信/返佣或撤回高危记录，店长需立即介入审计！" : "通话与微信全链路均符合公司合规红线"
        ));

        // 2. 汇集全链路事实摘要 & 计算确定性基线研判
        List<String> facts = new ArrayList<>();
        facts.add("客户「" + custName + "」（" + originLabel + "），当前归属顾问：" + ownerName + "，所处阶段：" + stageLabel + "。");
        if (totalCalls > 0) {
            facts.add("全触点录音：累计 " + totalCalls + " 条（电话 " + Math.max(0, totalCalls - onsiteVisitAudios - negotiationAudios)
                    + " / 现场带看 " + onsiteVisitAudios + " / 案场谈单 " + negotiationAudios
                    + "，总时长 " + totalDur + " 秒），最近摘要：" + truncate(str(calls.getFirst().get("ai_summary")), 70));
        } else {
            facts.add("全触点录音：暂无工作机/EC 有效外呼或现场带看录音记录。");
        }
        if (wxCount > 0) {
            facts.add("微信存档：累计 " + wxCount + " 条对话，最近一条：" + truncate(str(wechats.getFirst().get("content_text")), 70));
        }
        if (fuCount > 0) {
            facts.add("手写跟进：共 " + fuCount + " 次，最新记录：" + truncate(str(followups.getFirst().get("quote_or_summary")), 60));
        }
        if (filingCount > 0) {
            facts.add("楼盘报备：已报备 " + filingCount + " 个项目（最近：" + latestFilingProject + "）。");
        }

        int winProb = 28;
        if (validCalls > 0) winProb += 18;
        if (custWxCount > 0) winProb += 12;
        if (filingCount > 0) winProb += 10;
        if (visitCount > 0) winProb += 18;
        if (quoteCount > 0 || holdCount > 0) winProb += 12;
        if (orderCount > 0) winProb = 96;
        winProb = Math.min(98, Math.max(15, winProb));

        int healthScore = (int) Math.round(healthList.stream().mapToInt(h -> switch (h.status()) {
            case "HEALTHY" -> 100;
            case "WARNING" -> 65;
            case "PENDING" -> 50;
            default -> 25;
        }).average().orElse(60));

        // 3. 精准匹配本公司《底层销冠话术库》中的对应场景
        String allCorpus = facts.toString();
        String bottleneck;
        String verdict;
        String matchedScenario;
        List<String> actions = new ArrayList<>();

        if (riskCount > 0) {
            verdict = "🚨 高意向但触发防飞单高危警报 · 店长需立即介入！";
            bottleneck = "客户具备较高成交潜力（通话/微信互动活跃），但检测到疑似私返佣/私加微信或撤回消息，存在严重飞单风险。";
            matchedScenario = "总价略超预算/嫌贵";
            actions.add("Step 1 [立即]：店长进入「微信与通话留痕」核查标红撤回消息与录音原文，必要时由经理出面建立三方服务群。");
            actions.add("Step 2 [2小时内]：核实公开报价、书面优惠条件和合同约定。");
            actions.add("Step 3 [24小时内]：完成楼盘报备确认并落实周末到访带看。");
        } else if (filingCount > 0 && minFilingHoursLeft <= 48) {
            verdict = "⏰ 报备保护期临期高危 · 48小时内必须催促到访签到！";
            bottleneck = "已报备项目「" + latestFilingProject + "」保护期即将过期，若未及时带看签到将被开发商释放撞单。";
            matchedScenario = "保护期临期/已报备未到访";
            actions.add("Step 1 [立即]：先核对保护期限，再询问是否仍有到访意愿。");
            actions.add("Step 2 [今日]：客户有意向时再核对可约时间和交通安排。");
            actions.add("Step 3 [若实在无法到访]：在「项目报备中心」及时执行一键续期防撞单。");
        } else if (visitCount > 0 && quoteCount == 0 && orderCount == 0) {
            verdict = "已完成带看，待核实报价";
            bottleneck = "已记录到访，暂无获批报价，请确认是否需要试算。";
            matchedScenario = "总价略超预算/嫌贵";
            actions.add("Step 1 [立即]：在系统生成2套主推房源的「一房一价测算对比单」发给客户。");
            actions.add("Step 2 [今日]：比较同一付款条件下的首付和月供，注明假设。");
            actions.add("Step 3 [48小时内]：确认是否需要和家人一起复看。");
        } else if (validCalls == 0) {
            verdict = "⚡ 尚未达成有效首呼 · 需立即用微信干货钩子破冰！";
            bottleneck = "尚未完成≥30秒有效电话沟通，客户需求与预算底线不明，极易在黄金窗口期流失。";
            matchedScenario = "首呼说在开会/没空";
            actions.add("Step 1 [立即]：先核对客户联系偏好和最近约定。");
            actions.add("Step 2 [2小时后]：错峰用定制工作机二次外呼，重点挖掘预算、首付和同住决策人。");
            actions.add("Step 3 [首联成功后]：征得同意后按项目规则办理报备。");
        } else {
            verdict = "✅ 沟通深度良好 · 当前核心目标是报备锁客并约实地带看！";
            bottleneck = "电话/微信已建立初步信任，但尚未转化为实地带看或楼盘报备，需借具体房源稀缺性临门一脚。";
            matchedScenario = containsAny(allCorpus, "预算", "780", "首付", "贵") ? "总价略超预算/嫌贵" : "说要回家跟家人商量";
            actions.add("Step 1 [立即]：核实项目报备条件。");
            actions.add("Step 2 [今日]：按客户实际需求提供已核实的资料。");
            actions.add("Step 3 [本周末]：确认客户是否需要安排实地看房。");
        }

        PlaybookEntry matchedEntry = findBestPlaybookEntry(profile.companyPlaybook(), matchedScenario);
        String wechatScript = matchedEntry != null
                ? matchedEntry.championScript()
                : ("您好" + custName + "！您目前最想先了解哪一项选房条件？");
        String aiSource = "STANDARD_RULE_ENGINE(" + profile.activeModelHint() + ")";

        // 4. 若平台已配置外部大模型密钥（DeepSeek/Qwen/Doubao/Gemini/GPT），注入统一规范 + 强制 JSON Schema 调用
        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null) {
            try {
                Map<String, Object> ctx = new LinkedHashMap<>();
                ctx.put("customerName", custName);
                ctx.put("stage", stageLabel);
                ctx.put("origin", originLabel);
                ctx.put("facts", facts);
                ctx.put("sixStageHealth", healthList);
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null,
                        "re-full-journey-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", profile.compiledSystemPromptPreview()),
                                new AiGatewayFacade.ChatMessage("user", objectMapper.writeValueAsString(ctx))
                        ),
                        0.2
                ));
                Map<String, Object> parsed = parseJsonObject(out != null ? out.reply() : null);
                if (parsed != null && parsed.get("currentSituationVerdict") != null) {
                    verdict = strOrDefault(parsed.get("currentSituationVerdict"), verdict);
                    if (parsed.get("winProbabilityPct") instanceof Number n) {
                        winProb = Math.max(5, Math.min(99, n.intValue()));
                    }
                    bottleneck = strOrDefault(parsed.get("currentBiggestBottleneck"), bottleneck);
                    wechatScript = strOrDefault(parsed.get("tailoredWechatScript"), wechatScript);
                    if (parsed.get("next24hActionPlan") instanceof List<?> list && !list.isEmpty()) {
                        actions = list.stream().map(String::valueOf).limit(4).toList();
                    }
                    aiSource = "LLM:" + (out.modelId() != null ? out.modelId() : profile.activeModelHint());
                }
            } catch (Exception ignored) {
                // 无外部模型密钥或网络隔离时，平滑回退至严格遵循企业底层话术库的确定性引擎
            }
        }

        CustomerFullJourneyAnalysisResponse result = new CustomerFullJourneyAnalysisResponse(
                opportunityId,
                str(opp.get("opportunity_code")),
                custName,
                phoneMasked,
                ownerName,
                originLabel,
                stage,
                stageLabel,
                verdict,
                winProb,
                healthScore,
                aiSource,
                profile.profileName(),
                healthList,
                bottleneck,
                facts,
                actions,
                matchedEntry != null ? matchedEntry.scenario() : matchedScenario,
                wechatScript
        );
        if (aiSource.startsWith("LLM:")) {
            try {
                standardMapper.upsertJourneySnapshot(tenantId, opportunityId, dataHash, aiSource, objectMapper.writeValueAsString(result));
            } catch (Exception ignored) {
            }
        }
        return result;
    }

    // ==================== 解析与工具方法 ====================

    private PlaybookEntry findBestPlaybookEntry(List<PlaybookEntry> list, String scenario) {
        if (list == null || list.isEmpty()) return null;
        for (PlaybookEntry e : list) {
            if (e.scenario() != null && (e.scenario().equals(scenario) || e.scenario().contains(scenario.substring(0, Math.min(3, scenario.length()))))) {
                return e;
            }
        }
        return list.getFirst();
    }

    private String mapStageLabel(String stage) {
        return switch (stage == null ? "" : stage.toUpperCase()) {
            case "NEW" -> "新建客";
            case "CONTACTED", "FOLLOWING" -> "跟进中";
            case "VISITED" -> "已带看";
            case "NEGOTIATING", "QUOTED" -> "锁房报价";
            case "SUBSCRIBED" -> "已认购";
            case "SIGNED", "DEAL" -> "已签约成交";
            case "LOST" -> "已战败";
            default -> stage;
        };
    }

    private Map<String, Object> parseJsonObject(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            String clean = raw.trim();
            int start = clean.indexOf('{');
            int end = clean.lastIndexOf('}');
            if (start >= 0 && end > start) {
                clean = clean.substring(start, end + 1);
            }
            return objectMapper.readValue(clean, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            return null;
        }
    }

    private SopWeights parseWeights(String json) {
        if (json == null || json.isBlank()) return DEFAULT_WEIGHTS;
        try {
            SopWeights w = objectMapper.readValue(json, SopWeights.class);
            return w != null ? w : DEFAULT_WEIGHTS;
        } catch (Exception e) {
            return DEFAULT_WEIGHTS;
        }
    }

    private List<PlaybookEntry> parsePlaybook(String json) {
        if (json == null || json.isBlank()) return DEFAULT_PLAYBOOK;
        try {
            List<PlaybookEntry> list = objectMapper.readValue(json, new TypeReference<List<PlaybookEntry>>() {});
            return (list == null || list.isEmpty()) ? DEFAULT_PLAYBOOK : list;
        } catch (Exception e) {
            return DEFAULT_PLAYBOOK;
        }
    }

    private List<String> parseStringList(String json, List<String> def) {
        if (json == null || json.isBlank()) return def;
        try {
            List<String> list = objectMapper.readValue(json, new TypeReference<List<String>>() {});
            return (list == null || list.isEmpty()) ? def : list;
        } catch (Exception e) {
            return def;
        }
    }

    private String toJson(Object obj) {
        try { return objectMapper.writeValueAsString(obj); } catch (Exception e) { return "{}"; }
    }

    private boolean containsAny(String text, String... words) {
        if (text == null) return false;
        for (String w : words) if (text.contains(w)) return true;
        return false;
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }

    private String str(Object o) { return o == null ? "" : String.valueOf(o); }
    private String strOrDefault(Object o, String def) { String s = str(o).trim(); return s.isEmpty() ? def : s; }
    private int intVal(Object o, int def) {
        if (o instanceof Number n) return n.intValue();
        try { return o != null ? Integer.parseInt(String.valueOf(o)) : def; } catch (Exception e) { return def; }
    }
    private LocalDateTime toDateTime(Object o) {
        if (o instanceof LocalDateTime dt) return dt;
        if (o instanceof Timestamp ts) return ts.toLocalDateTime();
        return null;
    }
}
