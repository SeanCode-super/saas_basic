package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReCockpitDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * 房地产 AI 精准赋能核心引擎：
 * 1. 战略大屏 AI 经营诊断早报（经营归因 + 可执行增效动作）；
 * 2. 商机 AI 签单副驾驶（动态赢单率 + 抗性诊断 + 破冰/微信逼定话术 + 主管 1 分钟陪访简报）；
 * 3. 项目资料 AI 智能整理与图片生成 3D 沙盘（文本关键信息提取 + 字段映射 + 平台归档 + 总平图 3D 建模对齐）。
 * 所有分析均严格基于实时数据库记录与受控 AiGatewayFacade 网关，网关未配置外部密钥时平滑回退至确定性业务推理引擎。
 */
@Service
public class RealEstateAiEmpowermentService {

    private static final Map<String, String> REJECTION_LABELS = Map.of(
            "PRICE_HIGH", "总价偏高 / 超预算",
            "LAYOUT_UNFIT", "户型格局不满意",
            "FLOOR_LIGHT", "楼层 / 采光不合适",
            "LOCATION_COMMUTE", "地段 / 通勤不便",
            "DELIVERY_TIME", "交付时间不匹配",
            "ADVERSE_CONCERN", "介意周边不利因素"
    );

    private final RealEstateManagementCockpitService cockpitService;
    private final RealEstateProjectDossierService dossierService;
    private final RealEstateSecurityService securityService;
    private final ReOpportunityMapper opportunityMapper;
    private final ReFollowUpMapper followUpMapper;
    private final ReVisitAppointmentMapper visitMapper;
    private final ReMatchRejectionMapper rejectionMapper;
    private final ReProjectMapper projectMapper;
    private final ReUnitMapper unitMapper;
    private final RealEstateV13CompletionService v13Service;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateAiEmpowermentService(
            RealEstateManagementCockpitService cockpitService,
            RealEstateProjectDossierService dossierService,
            RealEstateSecurityService securityService,
            ReOpportunityMapper opportunityMapper,
            ReFollowUpMapper followUpMapper,
            ReVisitAppointmentMapper visitMapper,
            ReMatchRejectionMapper rejectionMapper,
            ReProjectMapper projectMapper,
            ReUnitMapper unitMapper,
            RealEstateV13CompletionService v13Service,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper) {
        this.cockpitService = cockpitService;
        this.dossierService = dossierService;
        this.securityService = securityService;
        this.opportunityMapper = opportunityMapper;
        this.followUpMapper = followUpMapper;
        this.visitMapper = visitMapper;
        this.rejectionMapper = rejectionMapper;
        this.projectMapper = projectMapper;
        this.unitMapper = unitMapper;
        this.v13Service = v13Service;
        this.aiGatewayProvider = aiGatewayProvider;
        this.objectMapper = objectMapper;
    }

    private AuthPrincipal actor() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null) {
            throw new BizException("UNAUTHENTICATED", "请先登录");
        }
        return p;
    }

    // ==================== 1. 战略大屏 AI 经营诊断早报 ====================

    public ExecutiveBriefResponse generateExecutiveBrief(ExecutiveBriefRequest req) {
        AuthPrincipal a = actor();
        Long deptId = req != null ? req.deptId() : null;
        String month = req != null ? req.month() : null;

        CockpitOverviewResponse ov = cockpitService.overview(deptId, month);
        InventoryDiagnosticsResponse inv = safeGet(cockpitService::inventoryDiagnostics);
        FinanceRiskResponse fin = safeGet(cockpitService::financeRisk);

        int healthScore = computeExecutiveHealthScore(ov, inv, fin);
        String healthLevel = healthScore >= 80 ? "EXCELLENT" : (healthScore >= 55 ? "STEADY" : "ALERT");

        String aiSource = "ANALYTICAL_ENGINE";
        String modelId = "tianshu-re-quant-v1";
        String runNo = "RE-EXEC-" + System.currentTimeMillis();

        String headline = buildExecutiveHeadline(ov, healthLevel);
        String summary = buildExecutiveSummary(ov, inv, fin);
        List<DiagnosisItem> rootCauses = buildExecutiveRootCauses(ov, inv, fin);
        List<ActionSuggestion> actionPlan = buildExecutiveActionPlan(ov, inv, fin);

        // 优先调用平台 AI 网关进行深度自然语言润色与决策洞察
        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null) {
            try {
                Map<String, Object> snapshot = new LinkedHashMap<>();
                snapshot.put("periodMonth", ov.periodMonth());
                snapshot.put("activeDeptName", ov.activeDeptName());
                snapshot.put("kpis", ov.kpis());
                snapshot.put("pendingActions", ov.pendingActions());
                snapshot.put("funnel", ov.funnel());
                snapshot.put("topChildren", ov.childNodes().stream().limit(5).toList());
                snapshot.put("memberCount", ov.memberRankings().size());
                if (inv != null) {
                    snapshot.put("projectCount", inv.projects().size());
                    snapshot.put("topRejections", inv.rejectionReasons().stream().limit(5).toList());
                }
                if (fin != null) {
                    snapshot.put("clawback", fin.totalClawback());
                    snapshot.put("pendingDeficit", fin.pendingDeficit());
                }
                String sys = """
                        你是天枢房地产经营参谋。仅基于给定的真实经营快照数据输出严格 JSON（不要 markdown 代码块）：
                        {"headline":"一句核心定性结论(<=28字)","summary":"2-3句经营综述，引用真实数字","rootCauses":[{"title":"问题标题","severity":"HIGH|MEDIUM|LOW","evidence":"真实数据依据","impact":"对成交或回款的影响"}],"actionPlan":[{"priority":"P0|P1|P2","ownerRole":"负责角色","action":"今日可执行动作","expectedLift":"预期转化/去化收益"}]}
                        严禁编造快照里不存在的数字。
                        """;
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "re-executive-brief-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", objectMapper.writeValueAsString(snapshot))
                        ),
                        0.25
                ));
                Map<String, Object> parsed = parseJsonObject(out != null ? out.reply() : null);
                if (parsed != null && parsed.get("headline") != null) {
                    headline = str(parsed.get("headline"), headline);
                    summary = str(parsed.get("summary"), summary);
                    List<DiagnosisItem> llmCauses = parseDiagnosisItems(parsed.get("rootCauses"));
                    if (!llmCauses.isEmpty()) rootCauses = llmCauses;
                    List<ActionSuggestion> llmActions = parseActionSuggestions(parsed.get("actionPlan"));
                    if (!llmActions.isEmpty()) actionPlan = llmActions;
                    aiSource = "LLM";
                    modelId = out.modelId() != null ? out.modelId() : "ai-gateway";
                    runNo = out.runNo() != null ? out.runNo() : runNo;
                }
            } catch (Exception ignored) {
                // 外部大模型未配置或超时，平滑回退至实时量化分析引擎
            }
        }

        securityService.recordAudit(a.tenantId(), a, "AI_EXECUTIVE_BRIEF", "RE_COCKPIT",
                ov.periodMonth() + ":" + ov.activeDeptName(),
                "{\"aiSource\":\"" + aiSource + "\",\"healthScore\":" + healthScore + "}");

        return new ExecutiveBriefResponse(
                ov.periodMonth(), ov.activeDeptName(), healthScore, healthLevel,
                headline, summary, rootCauses, actionPlan,
                aiSource, modelId, runNo, LocalDateTime.now()
        );
    }

    // ==================== 2. 商机 AI 签单副驾驶 & 主管 1 分钟陪访简报 ====================

    public DealCopilotResponse generateDealCopilot(Long opportunityId) {
        AuthPrincipal a = actor();
        Long tenantId = a.tenantId();
        ReOpportunityEntity opp = opportunityMapper.selectById(opportunityId);
        if (opp == null || Integer.valueOf(1).equals(opp.getDeleted()) || !tenantId.equals(opp.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        securityService.requireOpportunityDetails(opp, a);

        List<ReFollowUpEntity> followUps = followUpMapper.selectList(new LambdaQueryWrapper<ReFollowUpEntity>()
                .eq(ReFollowUpEntity::getTenantId, tenantId)
                .eq(ReFollowUpEntity::getOpportunityId, opportunityId)
                .orderByDesc(ReFollowUpEntity::getOccurredAt)
                .last("LIMIT 15"));
        List<ReVisitAppointmentEntity> visits = visitMapper.selectList(new LambdaQueryWrapper<ReVisitAppointmentEntity>()
                .eq(ReVisitAppointmentEntity::getTenantId, tenantId)
                .eq(ReVisitAppointmentEntity::getOpportunityId, opportunityId)
                .eq(ReVisitAppointmentEntity::getDeleted, 0)
                .orderByDesc(ReVisitAppointmentEntity::getCreatedAt)
                .last("LIMIT 10"));
        List<ReMatchRejectionEntity> rejections = rejectionMapper.selectList(new LambdaQueryWrapper<ReMatchRejectionEntity>()
                .eq(ReMatchRejectionEntity::getTenantId, tenantId)
                .eq(ReMatchRejectionEntity::getOpportunityId, opportunityId)
                .orderByDesc(ReMatchRejectionEntity::getCreatedAt)
                .last("LIMIT 10"));

        // 实时量化赢单率模型
        List<String> drivers = new ArrayList<>();
        int score = stageBaseScore(opp.getStage());
        drivers.add("当前阶段 " + stageLabel(opp.getStage()) + "（基础分 " + score + "）");

        int intent = opp.getIntentLevel() != null ? opp.getIntentLevel() : 2;
        int intentBonus = (intent - 2) * 8;
        score += intentBonus;
        drivers.add("客户意向等级 " + intent + " 级（" + (intentBonus >= 0 ? "+" : "") + intentBonus + " 分）");

        int visitCount = visits.size();
        if (visitCount > 0) {
            int vBonus = Math.min(18, visitCount * 6);
            score += vBonus;
            drivers.add("累计带看 " + visitCount + " 次（+" + vBonus + " 分）");
        } else {
            score -= 6;
            drivers.add("尚未完成实勘带看（-6 分，优先推进首次带看）");
        }

        long effectiveComms = followUps.stream().filter(f -> Integer.valueOf(1).equals(f.getEffectiveComm())).count();
        if (effectiveComms > 0) {
            int cBonus = (int) Math.min(12, effectiveComms * 3);
            score += cBonus;
            drivers.add("有效沟通 " + effectiveComms + " 次（+" + cBonus + " 分）");
        }

        boolean overdue = false;
        if (!followUps.isEmpty() && followUps.getFirst().getOccurredAt() != null) {
            long days = Duration.between(followUps.getFirst().getOccurredAt(), LocalDateTime.now()).toDays();
            if (days >= 7) {
                score -= 15;
                overdue = true;
                drivers.add("已 " + days + " 天未有效触达（-15 分，存在流失风险）");
            } else if (days <= 2) {
                score += 6;
                drivers.add("48 小时内高频互动（+6 分，处于升温窗口）");
            }
        }

        if (!rejections.isEmpty()) {
            int rPenalty = Math.min(12, rejections.size() * 4);
            score -= rPenalty;
            drivers.add("存在 " + rejections.size() + " 条选房拒单抗性（-" + rPenalty + " 分）");
        }

        int winProbability = Math.max(5, Math.min(96, score));
        String temperature = winProbability >= 72 ? "HOT" : (overdue || winProbability < 35 ? "AT_RISK" : (winProbability >= 52 ? "WARM" : "COOLING"));

        List<ResistancePoint> resistances = deriveResistances(opp, followUps, rejections, overdue);
        List<PlaybookItem> playbooks = derivePlaybooks(opp, resistances);
        String wechatCopy = buildWechatFollowUpCopy(opp, resistances);
        String nextBestAction = buildNextBestAction(opp, visitCount, overdue, resistances);
        ManagerCoachingBrief managerBrief = buildManagerBrief(opp, followUps, visitCount, rejections, resistances);

        String aiSource = "ANALYTICAL_ENGINE";
        String modelId = "tianshu-deal-copilot-v1";
        String runNo = "RE-DEAL-" + System.currentTimeMillis();

        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null) {
            try {
                Map<String, Object> ctx = new LinkedHashMap<>();
                ctx.put("title", opp.getTitle());
                ctx.put("stage", opp.getStage());
                ctx.put("purpose", opp.getPurpose());
                ctx.put("paymentMethod", opp.getPaymentMethod());
                ctx.put("budgetMin", opp.getBudgetMin());
                ctx.put("budgetMax", opp.getBudgetMax());
                ctx.put("intentLevel", opp.getIntentLevel());
                ctx.put("winProbability", winProbability);
                ctx.put("visitCount", visitCount);
                ctx.put("followUps", followUps.stream().limit(6).map(f -> Map.of(
                        "summary", Objects.toString(f.getQuoteOrSummary(), ""),
                        "objections", Objects.toString(f.getInterestsAndObjections(), ""),
                        "nextAction", Objects.toString(f.getNextAction(), "")
                )).toList());
                ctx.put("rejections", rejections.stream().map(r -> Map.of(
                        "reason", REJECTION_LABELS.getOrDefault(r.getReasonCode(), Objects.toString(r.getReasonCode(), "")),
                        "note", Objects.toString(r.getReasonNote(), "")
                )).toList());

                String sys = """
                        你是拥有15年实战经验的房地产案场销冠教练。基于给定真实客户上下文，输出严格 JSON（不要 markdown 代码块）：
                        {"buyerResistances":[{"category":"预算|户型|决策权|竞品|时机","signal":"真实抗性信号","severity":"HIGH|MEDIUM|LOW"}],"objectionPlaybooks":[{"objection":"客户原话/抗性","responseScript":"可直接开口的销冠化解话术","tacticalGoal":"达成目的"}],"wechatFollowUpCopy":"一条自然不油腻、可直接复制发微信的高情商跟进文案(80-130字)","nextBestAction":"一句最精准的下一步推进动作","managerBrief":{"buyerProfile":"一句话客户定性","blindSpots":["销售漏问或需核实点1","点2"],"managerOpeningScript":"主管陪访切入话术","recommendedIntervention":"建议管理动作"}}
                        """;
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "re-deal-copilot-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", objectMapper.writeValueAsString(ctx))
                        ),
                        0.35
                ));
                Map<String, Object> parsed = parseJsonObject(out != null ? out.reply() : null);
                if (parsed != null && parsed.get("wechatFollowUpCopy") != null) {
                    List<ResistancePoint> llmRes = parseResistances(parsed.get("buyerResistances"));
                    if (!llmRes.isEmpty()) resistances = llmRes;
                    List<PlaybookItem> llmPb = parsePlaybooks(parsed.get("objectionPlaybooks"));
                    if (!llmPb.isEmpty()) playbooks = llmPb;
                    wechatCopy = str(parsed.get("wechatFollowUpCopy"), wechatCopy);
                    nextBestAction = str(parsed.get("nextBestAction"), nextBestAction);
                    ManagerCoachingBrief llmBrief = parseManagerBrief(parsed.get("managerBrief"));
                    if (llmBrief != null) managerBrief = llmBrief;
                    aiSource = "LLM";
                    modelId = out.modelId() != null ? out.modelId() : "ai-gateway";
                    runNo = out.runNo() != null ? out.runNo() : runNo;
                }
            } catch (Exception ignored) {
                // 平滑回退
            }
        }

        securityService.recordAudit(tenantId, a, "AI_DEAL_COPILOT", "RE_OPPORTUNITY",
                String.valueOf(opportunityId),
                "{\"aiSource\":\"" + aiSource + "\",\"winProbability\":" + winProbability + "}");

        return new DealCopilotResponse(
                opp.getId(), opp.getTitle(), winProbability, temperature, drivers,
                resistances, playbooks, wechatCopy, nextBestAction, managerBrief,
                aiSource, modelId, runNo, LocalDateTime.now()
        );
    }

    // ==================== 3. 项目资料 AI 智能整理 + 关键信息提取 + 图片生成 3D 沙盘 ====================

    @Transactional
    public ProjectMaterialExtractResponse parseProjectMaterials(
            Long projectId,
            String rawText,
            MultipartFile planImage,
            boolean autoApplyToProject) {
        AuthPrincipal a = actor();
        Long tenantId = a.tenantId();
        boolean hasText = rawText != null && !rawText.isBlank();
        boolean hasImage = planImage != null && !planImage.isEmpty();
        if (!hasText && !hasImage) {
            throw new BizException("MATERIAL_REQUIRED", "请至少粘贴一段项目资料文本，或上传一张总平面图/鸟瞰图");
        }

        ReProjectEntity project = null;
        if (projectId != null) {
            project = projectMapper.selectById(projectId);
            if (project == null || Integer.valueOf(1).equals(project.getDeleted()) || !tenantId.equals(project.getTenantId())) {
                throw new BizException("PROJECT_NOT_FOUND", "项目不存在");
            }
        }

        String text = hasText ? rawText.trim() : "";
        Map<String, String> extractedFacts = hasText ? extractFactsByRules(text) : new LinkedHashMap<>();
        List<BuildingProfile> extractedBuildings = hasText ? extractBuildingsByRules(text) : new ArrayList<>();
        List<String> highlights = hasText ? extractHighlightsByRules(text) : new ArrayList<>();
        List<String> riskNotes = hasText ? extractRiskNotesByRules(text, extractedFacts) : new ArrayList<>();
        String projectSummary = buildProjectSummary(project, text, extractedFacts, extractedBuildings, highlights);

        String aiSource = "ANALYTICAL_ENGINE";
        String modelId = "tianshu-dossier-extractor-v1";
        String runNo = "RE-MAT-" + System.currentTimeMillis();

        // 若有文本资料且外部 AI 网关可用，调用大模型深化提炼
        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (hasText && gateway != null) {
            try {
                String sys = """
                        你是房地产项目资料整理与销控建档专家。请从用户提供的楼盘宣传文本、群消息或参数表中提取关键信息，输出严格 JSON（不要 markdown 代码块）：
                        {"projectSummary":"1分钟项目核心介绍(<=140字)","highlights":["核心卖点1","核心卖点2"],"riskNotes":["待核验/风险提示1"],"facts":{"propertyFee":"纯数字","floorAreaRatio":"纯数字","greenRatio":"0-100纯数字","landArea":"纯数字","grossFloorArea":"纯数字","waterSupply":"市政直供|二次供水|自建设施|分区供水","waterTariff":"居民|非居民|分户用途分别计费","electricityTariff":"居民|非居民|分户用途分别计费","gas":"文本","heating":"文本","internet":"文本"},"buildings":[{"code":"如1栋","floors":18,"elevators":2,"homesPerFloor":4,"status":"在售|待售|停售|售罄","useType":"住宅|洋房|高层"}]}
                        仅提取文本中明确出现的事实，未提及的字段不要编造。
                        """;
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "re-project-material-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", text.length() > 6000 ? text.substring(0, 6000) : text)
                        ),
                        0.15
                ));
                Map<String, Object> parsed = parseJsonObject(out != null ? out.reply() : null);
                if (parsed != null) {
                    projectSummary = str(parsed.get("projectSummary"), projectSummary);
                    List<String> llmHl = parseStringList(parsed.get("highlights"));
                    if (!llmHl.isEmpty()) highlights = llmHl;
                    List<String> llmRisk = parseStringList(parsed.get("riskNotes"));
                    if (!llmRisk.isEmpty()) riskNotes = llmRisk;
                    Map<String, String> llmFacts = parseStringMap(parsed.get("facts"));
                    for (var entry : llmFacts.entrySet()) {
                        if (entry.getValue() != null && !entry.getValue().isBlank()) {
                            extractedFacts.putIfAbsent(entry.getKey(), entry.getValue().trim());
                        }
                    }
                    List<BuildingProfile> llmBld = parseBuildings(parsed.get("buildings"));
                    if (!llmBld.isEmpty() && extractedBuildings.isEmpty()) {
                        extractedBuildings = llmBld;
                    }
                    aiSource = "LLM";
                    modelId = out.modelId() != null ? out.modelId() : "ai-gateway";
                    runNo = out.runNo() != null ? out.runNo() : runNo;
                }
            } catch (Exception ignored) {
                // 回退至规则引擎提取
            }
        }

        // 过滤校验所有 facts 确保 100% 符合 ReProjectDossierService 字段规约
        Map<String, String> safeFacts = filterValidFacts(extractedFacts);

        // 若上传了平面图/鸟瞰图，直接解析生成 3D 沙盘，并将文本中提取的楼栋编号/层数自动对齐到 3D 沙盘节点
        SandtableView sandtable = null;
        if (hasImage) {
            SandtableView rawSandtable = dossierService.prepare(planImage);
            List<ModelNode> alignedNodes = alignBuildingsToSandtableNodes(rawSandtable.nodes(), extractedBuildings);
            sandtable = new SandtableView(rawSandtable.assetId(), rawSandtable.width(), rawSandtable.height(), alignedNodes);
        }

        // 组装平台标准化建档记录摘要
        String recordSummary = buildPlatformRecordSummary(project, safeFacts, extractedBuildings, highlights, sandtable);

        // 可选：直接合并写入指定项目的档案与 3D 沙盘
        boolean applied = false;
        if (autoApplyToProject && project != null) {
            ProjectDossier current = dossierService.dossier(project.getDossierJson());
            Map<String, String> mergedFacts = new LinkedHashMap<>(current.facts());
            mergedFacts.putAll(safeFacts);
            Map<String, BuildingProfile> mergedBldMap = new LinkedHashMap<>();
            for (BuildingProfile b : current.buildings()) {
                mergedBldMap.put(b.code().toLowerCase(Locale.ROOT), b);
            }
            for (BuildingProfile b : extractedBuildings) {
                mergedBldMap.putIfAbsent(b.code().toLowerCase(Locale.ROOT), b);
            }
            ProjectDossier nextDossier = new ProjectDossier(mergedFacts, new ArrayList<>(mergedBldMap.values()));
            project.setDossierJson(dossierService.validateDossier(nextDossier));
            if (sandtable != null) {
                dossierService.bind(project.getId(), project.getSandtableId(), new SandtableSave(sandtable.assetId(), sandtable.nodes()));
                project.setSandtableId(sandtable.assetId());
            }
            project.setUpdatedAt(LocalDateTime.now());
            project.setUpdatedBy(a.userId());
            projectMapper.updateById(project);
            applied = true;
        }

        securityService.recordAudit(tenantId, a, "AI_PARSE_PROJECT_MATERIALS", "RE_PROJECT",
                project != null ? String.valueOf(project.getId()) : "DRAFT",
                "{\"aiSource\":\"" + aiSource + "\",\"factsCount\":" + safeFacts.size()
                        + ",\"buildingsCount\":" + extractedBuildings.size()
                        + ",\"sandtableGenerated\":" + (sandtable != null) + ",\"applied\":" + applied + "}");

        return new ProjectMaterialExtractResponse(
                project != null ? project.getId() : null,
                project != null ? project.getProjectName() : null,
                projectSummary, highlights, riskNotes,
                safeFacts, extractedBuildings, sandtable,
                recordSummary, applied, aiSource, modelId, runNo, LocalDateTime.now()
        );
    }

    // ==================== 内部量化推理与解析辅助方法 ====================

    private int computeExecutiveHealthScore(CockpitOverviewResponse ov, InventoryDiagnosticsResponse inv, FinanceRiskResponse fin) {
        int score = 70;
        BigDecimal pct = ov.kpis().achievementPct() != null ? ov.kpis().achievementPct() : BigDecimal.ZERO;
        if (pct.compareTo(new BigDecimal("85")) >= 0) score += 20;
        else if (pct.compareTo(new BigDecimal("50")) >= 0) score += 8;
        else if (ov.kpis().targetSignedAmount().signum() > 0 && pct.compareTo(new BigDecimal("30")) < 0) score -= 14;

        if (ov.kpis().overdueOpportunities() > 0) {
            score -= (int) Math.min(18, ov.kpis().overdueOpportunities() * 4);
        }
        if (ov.pendingActions().openDisputes() > 0) score -= 6;
        if (inv != null) {
            long stale = inv.projects().stream().mapToLong(ProjectSellThroughRow::staleUnits).sum();
            if (stale > 0) score -= (int) Math.min(10, stale);
        }
        if (fin != null && fin.pendingDeficit() != null && fin.pendingDeficit().signum() > 0) {
            score -= 5;
        }
        return Math.max(25, Math.min(98, score));
    }

    private String buildExecutiveHeadline(CockpitOverviewResponse ov, String healthLevel) {
        if ("EXCELLENT".equals(healthLevel)) {
            return ov.activeDeptName() + "经营动能充沛，签约与回款节奏保持领先";
        }
        if (ov.kpis().signedOrders() == 0 && ov.kpis().periodVisits() == 0) {
            return ov.activeDeptName() + "当月尚未起量，建议立即启动带看激活与目标拆解";
        }
        if (ov.kpis().overdueOpportunities() > 0) {
            return "存在 " + ov.kpis().overdueOpportunities() + " 组逾期商机待救单，优先抓转化破冰";
        }
        return ov.activeDeptName() + "运行平稳，需聚焦高意向客户逼定以冲刺月度目标";
    }

    private String buildExecutiveSummary(CockpitOverviewResponse ov, InventoryDiagnosticsResponse inv, FinanceRiskResponse fin) {
        StringBuilder sb = new StringBuilder();
        sb.append(ov.periodMonth()).append(" 账期内，").append(ov.activeDeptName())
                .append(" 累计签约 ").append(ov.kpis().signedOrders()).append(" 套（GMV ¥")
                .append(ov.kpis().signedGmv().toPlainString()).append("），月度目标达成率 ")
                .append(ov.kpis().achievementPct()).append("%，当月带看 ")
                .append(ov.kpis().periodVisits()).append(" 组，活跃商机 ")
                .append(ov.kpis().activeOpportunities()).append(" 组。");
        if (inv != null && !inv.projects().isEmpty()) {
            long forSale = inv.projects().stream().mapToLong(ProjectSellThroughRow::forSaleUnits).sum();
            sb.append(" 在售 ").append(inv.projects().size()).append(" 个项目当前可售余量 ").append(forSale).append(" 套。");
        }
        if (fin != null && fin.totalClawback() != null && fin.totalClawback().signum() > 0) {
            sb.append(" 累计退佣冲回 ¥").append(fin.totalClawback().toPlainString()).append("，需持续监控合规话术。");
        }
        return sb.toString();
    }

    private List<DiagnosisItem> buildExecutiveRootCauses(CockpitOverviewResponse ov, InventoryDiagnosticsResponse inv, FinanceRiskResponse fin) {
        List<DiagnosisItem> list = new ArrayList<>();
        if (ov.kpis().targetSignedAmount().signum() == 0) {
            list.add(new DiagnosisItem("月度业绩目标尚未拆解下发", "MEDIUM",
                    "当前账期目标金额为 ¥0，无法驱动下级组织 PK 排名与达成预警",
                    "团队缺乏量化冲刺抓手，容易导致月中业绩滑坡"));
        } else if (ov.kpis().achievementPct().compareTo(new BigDecimal("50")) < 0) {
            list.add(new DiagnosisItem("月度目标达成进度滞后", "HIGH",
                    "当前达成率 " + ov.kpis().achievementPct() + "%，距目标 ¥" + ov.kpis().targetSignedAmount().toPlainString() + " 仍有较大缺口",
                    "若不加速认购转签约，月底难以完成回款指标"));
        }
        if (ov.kpis().overdueOpportunities() > 0) {
            list.add(new DiagnosisItem("高意向客户存在逾期未跟进风险", "HIGH",
                    "当前管辖范围内有 " + ov.kpis().overdueOpportunities() + " 组商机逾期未触达",
                    "客户冷却期超过 7 天后成交概率断崖式下降"));
        }
        if (ov.kpis().periodVisits() == 0 && ov.kpis().activeOpportunities() > 0) {
            list.add(new DiagnosisItem("线索蓄水未有效转化为实勘带看", "MEDIUM",
                    "活跃商机 " + ov.kpis().activeOpportunities() + " 组，但当月实勘带看为 0 组",
                    "缺乏线下体验触点，难以推进认购锁定"));
        }
        if (inv != null && !inv.rejectionReasons().isEmpty()) {
            RejectionReasonStat top = inv.rejectionReasons().getFirst();
            list.add(new DiagnosisItem("客户选房首要抗性集中在「" + top.reasonLabel() + "」", "MEDIUM",
                    "该原因累计导致 " + top.count() + " 次选房拒单",
                    "直接拖慢高阻房源去化流速"));
        }
        if (fin != null && fin.pendingDeficit() != null && fin.pendingDeficit().signum() > 0) {
            list.add(new DiagnosisItem("存在待抵扣个人佣金欠款敞口", "LOW",
                    "待抵扣欠款 ¥" + fin.pendingDeficit().toPlainString(),
                    "需在后续结佣周期自动核销"));
        }
        if (list.isEmpty()) {
            list.add(new DiagnosisItem("核心业务链路无明显红线异常", "LOW",
                    "商机、销控与财务回款均处于正常监控区间",
                    "建议重点放大高带看客群的转化效率"));
        }
        return list;
    }

    private List<ActionSuggestion> buildExecutiveActionPlan(CockpitOverviewResponse ov, InventoryDiagnosticsResponse inv, FinanceRiskResponse fin) {
        List<ActionSuggestion> actions = new ArrayList<>();
        if (ov.kpis().targetSignedAmount().signum() == 0) {
            actions.add(new ActionSuggestion("P0", "区域/门店负责人",
                    "立即在「团队目标与业绩」拆解下发 " + ov.periodMonth() + " 月度签约金额与套数目标至各作战单元",
                    "建立每日进度对标，激活团队 PK 动能"));
        }
        if (ov.kpis().overdueOpportunities() > 0 || ov.kpis().activeOpportunities() > 0) {
            actions.add(new ActionSuggestion("P0", "案场主管 / 置业顾问",
                    "针对活跃及逾期商机逐一打开「AI 签单副驾驶」，发送定制化微信破冰文案并安排主管陪访逼定",
                    "预计可挽回 20%~35% 沉睡高意向客户"));
        }
        if (inv != null && inv.projects().stream().anyMatch(p -> p.staleUnits() > 0)) {
            actions.add(new ActionSuggestion("P1", "项目销控专员",
                    "今日内完成超期未核验房源销控盘点，确保 AI 选房匹配与线上沙盘展示 100% 真实可售",
                    "消除客户看中已售房源导致的无效带看"));
        } else {
            actions.add(new ActionSuggestion("P1", "项目操盘手",
                    "结合「项目资料 AI 整理与 3D 沙盘」补齐在售楼盘核心卖点与楼栋档案，提升顾问带看专业度",
                    "缩短客户首次到访到认购的决策周期"));
        }
        return actions;
    }

    private int stageBaseScore(String stage) {
        if (stage == null) return 22;
        return switch (stage.toUpperCase(Locale.ROOT)) {
            case "SIGNED" -> 95;
            case "SUBSCRIBED" -> 82;
            case "NEGOTIATING", "QUOTED" -> 65;
            case "VISITED" -> 50;
            case "INVITED" -> 38;
            case "FOLLOWING" -> 30;
            default -> 22;
        };
    }

    private String stageLabel(String stage) {
        if (stage == null) return "新客建档";
        return switch (stage.toUpperCase(Locale.ROOT)) {
            case "SIGNED" -> "正式签约";
            case "SUBSCRIBED" -> "认购锁定";
            case "NEGOTIATING", "QUOTED" -> "报价谈判";
            case "VISITED" -> "已实勘带看";
            case "INVITED" -> "已邀约到访";
            case "FOLLOWING" -> "有效跟进中";
            default -> "新客建档";
        };
    }

    private List<ResistancePoint> deriveResistances(
            ReOpportunityEntity opp, List<ReFollowUpEntity> followUps,
            List<ReMatchRejectionEntity> rejections, boolean overdue) {
        List<ResistancePoint> list = new ArrayList<>();
        for (ReMatchRejectionEntity r : rejections) {
            String label = REJECTION_LABELS.getOrDefault(r.getReasonCode(), Objects.toString(r.getReasonCode(), "选房顾虑"));
            String note = (r.getReasonNote() != null && !r.getReasonNote().isBlank()) ? "（" + r.getReasonNote() + "）" : "";
            list.add(new ResistancePoint("选房抗性", label + note, "HIGH"));
        }
        String mergedNotes = followUps.stream()
                .map(f -> Objects.toString(f.getInterestsAndObjections(), "") + " " + Objects.toString(f.getQuoteOrSummary(), ""))
                .reduce("", (x, y) -> x + " " + y);
        if (mergedNotes.contains("贵") || mergedNotes.contains("预算") || mergedNotes.contains("总价") || mergedNotes.contains("首付")) {
            list.add(new ResistancePoint("预算压力", "历史跟进中客户明确提及总价或首付压力", "HIGH"));
        }
        if (mergedNotes.contains("商量") || mergedNotes.contains("家人") || mergedNotes.contains("老婆") || mergedNotes.contains("父母")) {
            list.add(new ResistancePoint("决策权分散", "关键决策人尚未共同到场，容易陷入无限期观望", "MEDIUM"));
        }
        if (overdue) {
            list.add(new ResistancePoint("跟进断档", "距离上次有效沟通已超过 7 天，客户热度正在流失", "HIGH"));
        }
        if (opp.getBudgetMax() == null && opp.getBudgetMin() == null) {
            list.add(new ResistancePoint("需求画像不全", "客户预算区间尚未摸清，难以精准锁定主推房源", "MEDIUM"));
        }
        if (list.isEmpty()) {
            list.add(new ResistancePoint("观望比价", "暂无显性拒单记录，客户大概率处于竞品横向比价阶段", "LOW"));
        }
        return list.stream().limit(4).toList();
    }

    private List<PlaybookItem> derivePlaybooks(ReOpportunityEntity opp, List<ResistancePoint> resistances) {
        List<PlaybookItem> list = new ArrayList<>();
        boolean hasPrice = resistances.stream().anyMatch(r -> r.category().contains("预算") || r.signal().contains("总价"));
        boolean hasFamily = resistances.stream().anyMatch(r -> r.category().contains("决策权"));

        if (hasPrice) {
            list.add(new PlaybookItem(
                    "总价有点超预算 / 觉得偏贵",
                    "非常理解您对总价的考量。其实我们把总价拆到月供看，这套房源比同片区竞品实用面积多出约 6-8㎡，且目前按揭首付方案还可以灵活组合；我帮您做了一份《首付月供测算对比表》，咱们对比一下同总价段里它的得房率和保值性，您看下是不是最划算的？",
                    "将“总价焦虑”转化为“单价得房率与月供可控感”"));
        }
        if (hasFamily) {
            list.add(new PlaybookItem(
                    "我回去再和家人商量一下",
                    "买房确实是家庭大事，必须让家人也看得踏实。这样，我把今天看中的户型图、3D沙盘楼栋采光位置和详细算价单整理成一份一页纸方案发您，方便您转给家人；另外这周末我帮您约个 20 分钟专场复看，请家人一起实地感受下采光和楼间距。",
                    "主动提供转发素材，锁定二次共同到访时间"));
        }
        list.add(new PlaybookItem(
                "再看看周边其他楼盘对比一下",
                "货比三家特别应该！为了帮您省时间，我把咱们项目和周边 2 个热门盘的物业费、容积率、交付时间和真实成交价拉了个客观对比，您可以带着这份清单去对比，有任何拿不准的参数随时问我。",
                "以专业顾问姿态掌控对比标准，建立强信任感"));
        if (list.size() < 3) {
            list.add(new PlaybookItem(
                    "不着急，等降价或后面再说",
                    "您不急着下手其实反而有主动权。不过好楼层和好朝向的稀缺房源去化确实比普通房源快，我帮您盯着您最关注的几套房号，一旦有价格政策变动或同户型被锁房，我第一时间通知您，避免错过心仪楼层。",
                    "用“稀缺好房源紧迫感”替代生硬催单"));
        }
        return list.stream().limit(3).toList();
    }

    private String buildWechatFollowUpCopy(ReOpportunityEntity opp, List<ResistancePoint> resistances) {
        String title = opp.getTitle() != null && !opp.getTitle().isBlank() ? opp.getTitle() : "您关注的房源";
        String focus = resistances.isEmpty() ? "户型采光和综合性价比" : resistances.getFirst().category();
        return "您好！结合上次和您沟通的「" + title + "」需求，我重新帮您筛选了 2 套在「" + focus
                + "」上表现最稳的在售房源，并整理好了首付月供和周边配套一页纸对比。不打扰您工作，发您微信上抽空瞄一眼；如果这周方便，我可以帮您提前留好复看时段，带您看下实景楼栋采光。";
    }

    private String buildNextBestAction(ReOpportunityEntity opp, int visitCount, boolean overdue, List<ResistancePoint> resistances) {
        if (overdue) {
            return "今日 18:00 前发送定制化微信破冰文案并致电回访，重新确认购房时间表";
        }
        if (visitCount == 0) {
            return "发送 2 套高匹配房源 + 3D 沙盘位置图，争取在 48 小时内锁定首次实勘带看";
        }
        if (resistances.stream().anyMatch(r -> "HIGH".equals(r.severity()))) {
            return "申请案场主管介入陪访，针对首要抗性准备阶梯算价单与竞品对比表完成逼定";
        }
        return "预约 3 天内二次复看并同步准备认购算价单，推进锁定房号";
    }

    private ManagerCoachingBrief buildManagerBrief(
            ReOpportunityEntity opp, List<ReFollowUpEntity> followUps, int visitCount,
            List<ReMatchRejectionEntity> rejections, List<ResistancePoint> resistances) {
        String budget = (opp.getBudgetMin() != null || opp.getBudgetMax() != null)
                ? "预算 " + Objects.toString(opp.getBudgetMin(), "待定") + " ~ " + Objects.toString(opp.getBudgetMax(), "待定")
                : "预算区间尚未明确";
        String profile = stageLabel(opp.getStage()) + " · " + budget + " · 已带看 " + visitCount + " 次 · 历史跟进 " + followUps.size() + " 条";
        List<String> blindSpots = new ArrayList<>();
        if (opp.getBudgetMax() == null) blindSpots.add("尚未摸清客户真实最高首付承受能力与月供上限");
        if (visitCount == 0) blindSpots.add("尚未邀约至案场实勘，仅停留在电话/线上沟通");
        if (!rejections.isEmpty()) blindSpots.add("已有 " + rejections.size() + " 次选房拒单，需核实是否因推盘策略偏差导致");
        if (blindSpots.isEmpty()) blindSpots.add("需确认家庭核心决策人是否已全部到场并达成一致意见");

        String opening = "主管切入话术：「您好，我是项目负责人，刚才听顾问同步了您对"
                + (resistances.isEmpty() ? "户型和价格" : resistances.getFirst().category())
                + "的关注点，今天特意过来帮您从开发商政策和真实成交行情角度算一笔明白账……」";
        String intervention = visitCount >= 2
                ? "属于高带看未成交重点单，建议主管本周直接参与桌谈逼定并评估可释放优惠权限"
                : "建议主管协助顾问梳理主推 2 套房源对比方案，先拿下首次/二次复看邀约";
        return new ManagerCoachingBrief(profile, blindSpots, opening, intervention);
    }

    // ==================== 项目资料规则解析与 3D 沙盘对齐 ====================

    private Map<String, String> extractFactsByRules(String text) {
        Map<String, String> facts = new LinkedHashMap<>();
        putRegexNumber(facts, "propertyFee", text, "(?:住宅)?物业费[：:约\\s]*([0-9]+(?:\\.[0-9]+)?)\\s*元");
        putRegexNumber(facts, "commercialPropertyFee", text, "商业物业费[：:约\\s]*([0-9]+(?:\\.[0-9]+)?)\\s*元");
        putRegexNumber(facts, "floorAreaRatio", text, "容积率[：:约\\s]*([0-9]+(?:\\.[0-9]+)?)");
        putRegexNumber(facts, "greenRatio", text, "绿(?:化|地)率[：:约\\s]*([0-9]+(?:\\.[0-9]+)?)\\s*%?");
        putRegexNumber(facts, "density", text, "建筑密度[：:约\\s]*([0-9]+(?:\\.[0-9]+)?)\\s*%?");
        putRegexArea(facts, "landArea", text, "占地(?:面积)?[：:约\\s]*([0-9]+(?:\\.[0-9]+)?)\\s*(万)?\\s*(?:㎡|平米|平方米)");
        putRegexArea(facts, "grossFloorArea", text, "(?:总)?建筑(?:面积)?[：:约\\s]*([0-9]+(?:\\.[0-9]+)?)\\s*(万)?\\s*(?:㎡|平米|平方米)");

        if (text.contains("市政直供")) facts.put("waterSupply", "市政直供");
        else if (text.contains("二次供水")) facts.put("waterSupply", "二次供水");
        if (text.contains("民水") || text.contains("居民用水")) facts.put("waterTariff", "居民");
        else if (text.contains("商水") || text.contains("非居民用水")) facts.put("waterTariff", "非居民");
        if (text.contains("民电") || text.contains("居民用电")) facts.put("electricityTariff", "居民");
        else if (text.contains("商电") || text.contains("非居民用电")) facts.put("electricityTariff", "非居民");

        if (text.contains("集中供暖") || text.contains("市政供暖")) facts.put("heating", "市政集中供暖");
        else if (text.contains("地暖")) facts.put("heating", "地暖入户");
        else if (text.contains("自采暖")) facts.put("heating", "壁挂炉自采暖");

        if (text.contains("天然气") || text.contains("双气入户") || text.contains("管道燃气")) {
            facts.put("gas", "市政管道天然气入户");
        }
        return facts;
    }

    private void putRegexNumber(Map<String, String> map, String key, String text, String regex) {
        Matcher m = Pattern.compile(regex).matcher(text);
        if (m.find()) {
            map.put(key, m.group(1));
        }
    }

    private void putRegexArea(Map<String, String> map, String key, String text, String regex) {
        Matcher m = Pattern.compile(regex).matcher(text);
        if (m.find()) {
            BigDecimal val = new BigDecimal(m.group(1));
            if (m.group(2) != null) {
                val = val.multiply(BigDecimal.valueOf(10000));
            }
            map.put(key, val.stripTrailingZeros().toPlainString());
        }
    }

    private List<BuildingProfile> extractBuildingsByRules(String text) {
        Map<String, BuildingProfile> map = new LinkedHashMap<>();
        // 匹配如 "1栋 18层 2梯4户"、"3#楼 26F"、"A座 32层"
        Pattern p = Pattern.compile("([0-9]{1,3}|[A-Za-z])\\s*(?:号楼|栋|#|座)([^。；;\\n]{0,45})");
        Matcher m = p.matcher(text);
        while (m.find()) {
            String code = m.group(1).toUpperCase(Locale.ROOT) + "栋";
            String tail = m.group(2) != null ? m.group(2) : "";
            Integer floors = matchInt(tail, "([0-9]{1,3})\\s*(?:层|F|f)");
            if (floors != null && (floors < 1 || floors > 200)) floors = null;
            Integer elevators = matchInt(tail, "([0-9]{1,2})\\s*梯");
            Integer homesPerFloor = matchInt(tail, "梯\\s*([0-9]{1,2})\\s*户");
            String status = tail.contains("售罄") ? "售罄" : (tail.contains("待售") ? "待售" : "在售");
            String useType = tail.contains("洋房") ? "洋房" : (tail.contains("叠拼") ? "叠拼" : (tail.contains("商业") ? "商业" : "住宅"));
            map.putIfAbsent(code.toLowerCase(Locale.ROOT), new BuildingProfile(
                    code, null, useType, status, null,
                    floors, null, null, elevators, homesPerFloor,
                    null, null, null, tail.trim().isEmpty() ? null : tail.trim()
            ));
        }
        return new ArrayList<>(map.values());
    }

    private Integer matchInt(String text, String regex) {
        Matcher m = Pattern.compile(regex).matcher(text);
        if (m.find()) {
            try { return Integer.parseInt(m.group(1)); } catch (NumberFormatException ignored) {}
        }
        return null;
    }

    private List<String> extractHighlightsByRules(String text) {
        List<String> list = new ArrayList<>();
        if (text.contains("地铁") || text.contains("轨交")) list.add("近地铁轨交，通勤便利");
        if (text.contains("学区") || text.contains("小学") || text.contains("中学") || text.contains("学校")) list.add("优质教育配套资源");
        if (text.contains("公园") || text.contains("河景") || text.contains("湖景") || text.contains("低密")) list.add("低密生态景观宜居");
        if (text.contains("现房") || text.contains("准现房") || text.contains("即买即住")) list.add("现房/准现房所见即所得");
        if (text.contains("精装") || text.contains("带装修")) list.add("品牌精装交付省心");
        if (text.contains("双气") || text.contains("民水民电")) list.add("民水民电/双气入户，居住成本低");
        if (text.contains("洋房") || text.contains("大平层") || text.contains("南北通透")) list.add("改善型南北通透大尺度户型");
        if (list.isEmpty()) list.add("已完成项目基础参数结构化提炼，建议补充核心区位与户型卖点");
        return list;
    }

    private List<String> extractRiskNotesByRules(String text, Map<String, String> facts) {
        List<String> list = new ArrayList<>();
        if (text.contains("商水") || text.contains("商电") || text.contains("公寓")) {
            list.add("涉及商水/商电或非住宅属性，带看时需提前向客户披露居住成本");
        }
        if (text.contains("期房") || text.contains("2028") || text.contains("2029")) {
            list.add("交房周期较长，需核验预售许可证与资金监管账户");
        }
        if (!facts.containsKey("propertyFee")) {
            list.add("资料中未识别到明确物业费标准，建议核对后补录项目档案");
        }
        if (list.isEmpty()) {
            list.add("建议对照开发商最新一房一价表与预售许可证二次核验");
        }
        return list;
    }

    private String buildProjectSummary(
            ReProjectEntity project, String text, Map<String, String> facts,
            List<BuildingProfile> buildings, List<String> highlights) {
        String name = project != null ? project.getProjectName() : "本项目";
        StringBuilder sb = new StringBuilder();
        sb.append(name).append("已完成 AI 资料结构化整理");
        if (!facts.isEmpty()) sb.append("，提取关键规划与物业参数 ").append(facts.size()).append(" 项");
        if (!buildings.isEmpty()) sb.append("、楼栋规格 ").append(buildings.size()).append(" 栋");
        if (!highlights.isEmpty()) sb.append("。核心亮点：").append(String.join("；", highlights.stream().limit(3).toList()));
        sb.append("。");
        if (text.isEmpty()) {
            sb.append(" 已同步基于上传平面图生成可交互 3D 楼栋沙盘草模。");
        }
        return sb.toString();
    }

    private List<ModelNode> alignBuildingsToSandtableNodes(List<ModelNode> nodes, List<BuildingProfile> buildings) {
        if (nodes == null || nodes.isEmpty() || buildings == null || buildings.isEmpty()) {
            return nodes != null ? nodes : List.of();
        }
        List<ModelNode> result = new ArrayList<>(nodes.size());
        for (int i = 0; i < nodes.size(); i++) {
            ModelNode n = nodes.get(i);
            if (i < buildings.size()) {
                BuildingProfile b = buildings.get(i);
                String code = (n.buildingCode() != null && !n.buildingCode().isBlank()) ? n.buildingCode() : b.code();
                Integer floors = b.floors() != null ? b.floors() : n.floors();
                result.add(new ModelNode(n.key(), code, n.x(), n.z(), n.width(), n.depth(), n.angle(), floors, false));
            } else {
                result.add(n);
            }
        }
        return result;
    }

    private String buildPlatformRecordSummary(
            ReProjectEntity project, Map<String, String> facts,
            List<BuildingProfile> buildings, List<String> highlights, SandtableView sandtable) {
        StringBuilder sb = new StringBuilder();
        sb.append("【平台标准化建档记录】\n");
        if (project != null) {
            sb.append("• 项目名称：").append(project.getProjectName()).append("（").append(project.getProjectCode()).append("）\n");
        }
        sb.append("• 结构化参数：").append(facts.isEmpty() ? "待补充" : facts.toString()).append("\n");
        sb.append("• 识别楼栋：").append(buildings.isEmpty() ? "待补充" : buildings.stream().map(b -> b.code() + (b.floors() != null ? "(" + b.floors() + "层)" : "")).toList()).append("\n");
        sb.append("• 核心卖点：").append(String.join(" / ", highlights)).append("\n");
        sb.append("• 3D 沙盘状态：").append(sandtable != null
                ? "已由平面图生成 3D 沙盘（资产 #" + sandtable.assetId() + "，共识别 " + sandtable.nodes().size() + " 个楼栋节点）"
                : "未上传平面图（可随时上传总平图一键生成 3D 沙盘）");
        return sb.toString();
    }

    private Map<String, String> filterValidFacts(Map<String, String> raw) {
        Map<String, String> valid = new LinkedHashMap<>();
        for (var entry : raw.entrySet()) {
            try {
                dossierService.validateDossier(new ProjectDossier(Map.of(entry.getKey(), entry.getValue()), List.of()));
                valid.put(entry.getKey(), entry.getValue());
            } catch (Exception ignored) {
                // 跳过不符合字段规约的值，保证回填 100% 安全
            }
        }
        return valid;
    }

    private <T> T safeGet(java.util.function.Supplier<T> supplier) {
        try { return supplier.get(); } catch (Exception ignored) { return null; }
    }

    private Map<String, Object> parseJsonObject(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String trimmed = raw.trim();
        int start = trimmed.indexOf('{');
        int end = trimmed.lastIndexOf('}');
        if (start < 0 || end <= start) return null;
        try {
            return objectMapper.readValue(trimmed.substring(start, end + 1), new TypeReference<>() {});
        } catch (Exception ignored) {
            return null;
        }
    }

    private String str(Object v, String fallback) {
        if (v == null) return fallback;
        String s = String.valueOf(v).trim();
        return s.isEmpty() ? fallback : s;
    }

    @SuppressWarnings("unchecked")
    private List<DiagnosisItem> parseDiagnosisItems(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        List<DiagnosisItem> out = new ArrayList<>();
        for (Object o : list) {
            if (o instanceof Map<?, ?> m) {
                out.add(new DiagnosisItem(
                        str(m.get("title"), "经营异常"),
                        str(m.get("severity"), "MEDIUM"),
                        str(m.get("evidence"), ""),
                        str(m.get("impact"), "")
                ));
            }
        }
        return out;
    }

    private List<ActionSuggestion> parseActionSuggestions(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        List<ActionSuggestion> out = new ArrayList<>();
        for (Object o : list) {
            if (o instanceof Map<?, ?> m) {
                out.add(new ActionSuggestion(
                        str(m.get("priority"), "P1"),
                        str(m.get("ownerRole"), "主管"),
                        str(m.get("action"), ""),
                        str(m.get("expectedLift"), "")
                ));
            }
        }
        return out;
    }

    private List<ResistancePoint> parseResistances(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        List<ResistancePoint> out = new ArrayList<>();
        for (Object o : list) {
            if (o instanceof Map<?, ?> m) {
                out.add(new ResistancePoint(
                        str(m.get("category"), "顾虑"),
                        str(m.get("signal"), ""),
                        str(m.get("severity"), "MEDIUM")
                ));
            }
        }
        return out;
    }

    private List<PlaybookItem> parsePlaybooks(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        List<PlaybookItem> out = new ArrayList<>();
        for (Object o : list) {
            if (o instanceof Map<?, ?> m) {
                out.add(new PlaybookItem(
                        str(m.get("objection"), ""),
                        str(m.get("responseScript"), ""),
                        str(m.get("tacticalGoal"), "")
                ));
            }
        }
        return out;
    }

    private ManagerCoachingBrief parseManagerBrief(Object raw) {
        if (!(raw instanceof Map<?, ?> m)) return null;
        return new ManagerCoachingBrief(
                str(m.get("buyerProfile"), ""),
                parseStringList(m.get("blindSpots")),
                str(m.get("managerOpeningScript"), ""),
                str(m.get("recommendedIntervention"), "")
        );
    }

    private List<String> parseStringList(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        return list.stream().filter(Objects::nonNull).map(Object::toString).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private Map<String, String> parseStringMap(Object raw) {
        if (!(raw instanceof Map<?, ?> m)) return Map.of();
        Map<String, String> out = new LinkedHashMap<>();
        for (var e : m.entrySet()) {
            if (e.getKey() != null && e.getValue() != null) {
                out.put(String.valueOf(e.getKey()), String.valueOf(e.getValue()));
            }
        }
        return out;
    }

    private List<BuildingProfile> parseBuildings(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        List<BuildingProfile> out = new ArrayList<>();
        for (Object o : list) {
            if (o instanceof Map<?, ?> m) {
                String code = str(m.get("code"), "");
                if (code.isBlank()) continue;
                Integer floors = toIntOrNull(m.get("floors"));
                Integer elevators = toIntOrNull(m.get("elevators"));
                Integer homesPerFloor = toIntOrNull(m.get("homesPerFloor"));
                String status = str(m.get("status"), "在售");
                if (!Set.of("待售", "在售", "停售", "售罄").contains(status)) status = "在售";
                out.add(new BuildingProfile(
                        code, null, str(m.get("useType"), "住宅"), status, null,
                        floors, null, null, elevators, homesPerFloor,
                        null, null, null, null
                ));
            }
        }
        return out;
    }

    private Integer toIntOrNull(Object v) {
        if (v == null) return null;
        try { return Integer.parseInt(String.valueOf(v).trim()); } catch (NumberFormatException ignored) { return null; }
    }

    // ==================== P1-1: AI 专属置业对比方案一页纸 ====================

    public ProposalResponse generateBuyerProposal(Long opportunityId, ProposalRequest req) {
        AuthPrincipal a = actor();
        Long tenantId = a.tenantId();
        ReOpportunityEntity opp = opportunityMapper.selectById(opportunityId);
        if (opp == null || Integer.valueOf(1).equals(opp.getDeleted()) || !tenantId.equals(opp.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        securityService.requireOpportunityDetails(opp, a);

        int downPct = req != null && req.downPaymentPct() != null ? Math.max(10, Math.min(80, req.downPaymentPct())) : 20;
        int loanYears = req != null && req.loanYears() != null ? Math.max(5, Math.min(30, req.loanYears())) : 30;
        double annualRatePct = req != null && req.annualRatePct() != null ? Math.max(1.0, Math.min(8.0, req.annualRatePct())) : 3.2;

        List<ReUnitEntity> selectedUnits;
        if (req != null && req.unitIds() != null && !req.unitIds().isEmpty()) {
            selectedUnits = unitMapper.selectList(new LambdaQueryWrapper<ReUnitEntity>()
                    .eq(ReUnitEntity::getTenantId, tenantId)
                    .eq(ReUnitEntity::getDeleted, 0)
                    .in(ReUnitEntity::getId, req.unitIds())
                    .last("LIMIT 5"));
        } else {
            var q = new LambdaQueryWrapper<ReUnitEntity>()
                    .eq(ReUnitEntity::getTenantId, tenantId)
                    .eq(ReUnitEntity::getDeleted, 0)
                    .in(ReUnitEntity::getUnitStatus, List.of("AVAILABLE", "FOR_SALE"));
            if (opp.getBudgetMax() != null && opp.getBudgetMax().signum() > 0) {
                q.le(ReUnitEntity::getTotalPrice, opp.getBudgetMax().multiply(new BigDecimal("1.15")));
            }
            selectedUnits = unitMapper.selectList(q.orderByAsc(ReUnitEntity::getTotalPrice).last("LIMIT 4"));
            if (selectedUnits.isEmpty()) {
                selectedUnits = unitMapper.selectList(new LambdaQueryWrapper<ReUnitEntity>()
                        .eq(ReUnitEntity::getTenantId, tenantId)
                        .eq(ReUnitEntity::getDeleted, 0)
                        .in(ReUnitEntity::getUnitStatus, List.of("AVAILABLE", "FOR_SALE"))
                        .orderByAsc(ReUnitEntity::getTotalPrice)
                        .last("LIMIT 4"));
            }
        }

        Map<Long, ReProjectEntity> projMap = new HashMap<>();
        Set<Long> pids = new HashSet<>();
        for (ReUnitEntity u : selectedUnits) pids.add(u.getProjectId());
        if (!pids.isEmpty()) {
            for (ReProjectEntity p : projectMapper.selectByIds(pids)) {
                projMap.put(p.getId(), p);
            }
        }

        List<ProposalUnitComparison> comparisons = new ArrayList<>();
        for (ReUnitEntity u : selectedUnits) {
            ReProjectEntity p = projMap.get(u.getProjectId());
            String pName = p != null ? p.getProjectName() : "在售项目";
            BigDecimal total = u.getTotalPrice() != null ? u.getTotalPrice() : BigDecimal.ZERO;
            BigDecimal area = u.getAreaSqm() != null && u.getAreaSqm().signum() > 0 ? u.getAreaSqm() : BigDecimal.ONE;
            BigDecimal unitPrice = total.divide(area, 0, RoundingMode.HALF_UP);
            BigDecimal downPay = total.multiply(BigDecimal.valueOf(downPct)).divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP);
            BigDecimal loanAmt = total.subtract(downPay);
            BigDecimal monthly = calcMonthlyMortgage(loanAmt, loanYears, annualRatePct);

            String pros = (u.getLayoutText() != null ? u.getLayoutText() : "实用户型")
                    + (u.getOrientation() != null && !u.getOrientation().isBlank() ? " · " + u.getOrientation() : "")
                    + (u.getFloorNo() != null ? " · " + u.getFloorNo() + "F采光视野佳" : "");
            String note = (opp.getBudgetMax() != null && total.compareTo(opp.getBudgetMax()) > 0)
                    ? "总价略高于原预算上限，建议结合案场优惠政策洽谈"
                    : "总价处于预算舒适区间，首付月供压力可控";
            comparisons.add(new ProposalUnitComparison(
                    u.getId(), pName, u.getUnitLabel(),
                    Objects.toString(u.getLayoutText(), "-"),
                    u.getAreaSqm() != null ? u.getAreaSqm().stripTrailingZeros().toPlainString() + "㎡" : "-",
                    "¥" + total.setScale(0, RoundingMode.HALF_UP).toPlainString(),
                    "¥" + unitPrice.toPlainString() + "/㎡",
                    "¥" + downPay.toPlainString(),
                    "¥" + monthly.toPlainString() + "/月",
                    pros, note
            ));
        }

        String title = opp.getTitle() != null && !opp.getTitle().isBlank() ? opp.getTitle() : "尊贵客户";
        String headline = "「" + title + "」专属精选置业对比方案（首付 " + downPct + "% · " + loanYears + " 年按揭）";
        String executivePitch = comparisons.isEmpty()
                ? "当前项目库暂无在售匹配房源，建议先在「楼栋销控表」录入可售房号后再生成方案。"
                : "结合您的家庭购房需求，为您精选 " + comparisons.size() + " 套真实在售高性价比房源。按首付 "
                + downPct + "%、商贷 " + loanYears + " 年（参考年利率 " + annualRatePct + "%）测算，月供区间清晰透明，方便您与家人直观对比。";

        StringBuilder share = new StringBuilder();
        share.append("【专属置业对比方案】").append(headline).append("\n");
        int idx = 1;
        for (ProposalUnitComparison c : comparisons) {
            share.append(idx++).append(". ").append(c.projectName()).append(" ").append(c.unitLabel())
                    .append("（").append(c.layoutText()).append(" / ").append(c.areaSqm()).append("）\n")
                    .append("   总价 ").append(c.totalPrice()).append("（单价 ").append(c.unitPricePerSqm())
                    .append("），参考首付 ").append(c.downPaymentAmount()).append("，月供约 ").append(c.monthlyPayment()).append("\n")
                    .append("   亮点：").append(c.pros()).append("\n");
        }
        share.append("如需进一步查看 3D 沙盘采光位置或预约专场复看，随时联系我为您安排！");

        String aiSource = "ANALYTICAL_ENGINE";
        String modelId = "tianshu-proposal-v1";
        String runNo = "RE-PROP-" + System.currentTimeMillis();

        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null && !comparisons.isEmpty()) {
            try {
                String sys = """
                        你是顶级房地产置业顾问。基于给定的真实房源对比与精确算价数据，输出严格 JSON（不要 markdown 代码块）：
                        {"headline":"一句有温度的高级标题(<=34字)","executivePitch":"2-3句专业推荐综述，严格引用给定数字","wechatShareText":"一段可直接发客户微信的清晰排版对比方案"}
                        严禁改动任何金额、面积或月供数字。
                        """;
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "re-proposal-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", objectMapper.writeValueAsString(Map.of(
                                        "title", title, "downPaymentPct", downPct, "loanYears", loanYears,
                                        "annualRatePct", annualRatePct, "units", comparisons)))
                        ), 0.3));
                Map<String, Object> parsed = parseJsonObject(out != null ? out.reply() : null);
                if (parsed != null && parsed.get("executivePitch") != null) {
                    headline = str(parsed.get("headline"), headline);
                    executivePitch = str(parsed.get("executivePitch"), executivePitch);
                    String llmShare = str(parsed.get("wechatShareText"), "");
                    if (!llmShare.isBlank()) share = new StringBuilder(llmShare);
                    aiSource = "LLM";
                    modelId = out.modelId() != null ? out.modelId() : "ai-gateway";
                    runNo = out.runNo() != null ? out.runNo() : runNo;
                }
            } catch (Exception ignored) {
            }
        }

        securityService.recordAudit(tenantId, a, "AI_BUYER_PROPOSAL", "RE_OPPORTUNITY",
                String.valueOf(opportunityId), "{\"unitCount\":" + comparisons.size() + "}");

        return new ProposalResponse(
                opp.getId(), opp.getTitle(), headline, executivePitch,
                downPct, loanYears, annualRatePct, comparisons, share.toString(),
                aiSource, modelId, runNo, LocalDateTime.now()
        );
    }

    private BigDecimal calcMonthlyMortgage(BigDecimal principal, int years, double annualRatePct) {
        if (principal == null || principal.signum() <= 0) return BigDecimal.ZERO;
        double r = (annualRatePct / 100.0) / 12.0;
        int n = years * 12;
        double factor = Math.pow(1.0 + r, n);
        double monthly = principal.doubleValue() * (r * factor) / (factor - 1.0);
        return BigDecimal.valueOf(monthly).setScale(0, RoundingMode.HALF_UP);
    }

    // ==================== P1-2: 老板自然语言问数 (受控安全实时查库) ====================

    public AskDataResponse askBusinessData(AskDataRequest req) {
        AuthPrincipal a = actor();
        String q = req != null && req.question() != null ? req.question().trim() : "";
        if (q.isEmpty()) {
            throw new BizException("QUESTION_REQUIRED", "请输入您想查询的经营问题");
        }
        Long deptId = req.deptId();
        String month = req.month();

        String intent;
        String answer;
        List<String> columns;
        List<Map<String, Object>> rows = new ArrayList<>();
        List<String> followUps;

        if (q.contains("去化") || q.contains("房源") || q.contains("货值") || q.contains("楼盘") || q.contains("拒单")) {
            intent = "项目去化与货值";
            InventoryDiagnosticsResponse inv = cockpitService.inventoryDiagnostics();
            columns = List.of("楼盘", "城市", "总套数", "可售套数", "已签套数", "去化率", "总货值(元)", "超期未核房");
            long totalForSale = 0;
            for (ProjectSellThroughRow p : inv.projects()) {
                totalForSale += p.forSaleUnits();
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("楼盘", p.projectName());
                r.put("城市", p.city());
                r.put("总套数", p.totalUnits());
                r.put("可售套数", p.forSaleUnits());
                r.put("已签套数", p.signedUnits());
                r.put("去化率", p.sellThroughPct() + "%");
                r.put("总货值(元)", p.totalValue().toPlainString());
                r.put("超期未核房", p.staleUnits());
                rows.add(r);
            }
            answer = "当前共有 " + inv.projects().size() + " 个在售项目，合计当前可售余量 " + totalForSale + " 套。"
                    + (inv.rejectionReasons().isEmpty() ? "" : " 客户首要选房拒单原因为「" + inv.rejectionReasons().getFirst().reasonLabel() + "」（" + inv.rejectionReasons().getFirst().count() + " 次）。");
            followUps = List.of("哪些销售员带看高但还没签约？", "当前资金回款与退佣风险如何？", "本月签约 GMV 和目标达成率是多少？");
        } else if (q.contains("回款") || q.contains("资金") || q.contains("佣金") || q.contains("退佣") || q.contains("账龄") || q.contains("欠款")) {
            intent = "资金回款与佣金风控";
            FinanceRiskResponse fin = cockpitService.financeRisk();
            columns = List.of("收款法人主体", "账期", "实收金额(元)", "计提佣金(元)", "关账状态");
            for (LegalEntityClosingRow l : fin.legalEntityLedgers()) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("收款法人主体", l.legalEntity());
                r.put("账期", l.periodMonth());
                r.put("实收金额(元)", l.totalReceipt().toPlainString());
                r.put("计提佣金(元)", l.totalCommission().toPlainString());
                r.put("关账状态", l.status());
                rows.add(r);
            }
            answer = "自销实收房款 ¥" + fin.selfSaleCash().toPlainString()
                    + "，开发商监管收款 ¥" + fin.developerEscrowCash().toPlainString()
                    + "，代理服务费实收 ¥" + fin.agencyFeeCash().toPlainString()
                    + "；累计退佣冲回 ¥" + fin.totalClawback().toPlainString()
                    + "，待抵扣个人欠款 ¥" + fin.pendingDeficit().toPlainString() + "。";
            followUps = List.of("各项目去化率和可售余量对比？", "本月签约 GMV 与下级组织 PK 排名？", "近30天安全审计与明文查号情况？");
        } else if (q.contains("员工") || q.contains("销售") || q.contains("团队") || q.contains("带看") || q.contains("转化") || q.contains("四象限")) {
            intent = "团队作战与个人效能";
            CockpitOverviewResponse ov = cockpitService.overview(deptId, month);
            columns = List.of("员工", "所属组织", "活跃商机", "逾期客", "当月带看", "签约套数", "签约GMV(元)", "诊断象限");
            for (MemberPerformanceRow m : ov.memberRankings()) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("员工", m.userName());
                r.put("所属组织", m.deptName());
                r.put("活跃商机", m.activeOpportunities());
                r.put("逾期客", m.overdueOpportunities());
                r.put("当月带看", m.periodVisits());
                r.put("签约套数", m.signedOrders());
                r.put("签约GMV(元)", m.signedGmv().toPlainString());
                r.put("诊断象限", m.quadrantTag());
                rows.add(r);
            }
            long needCoach = ov.memberRankings().stream().filter(m -> m.quadrantTag().contains("陪访")).count();
            answer = ov.activeDeptName() + "（" + ov.periodMonth() + "）共纳入 " + ov.memberRankings().size()
                    + " 名销售作战评估，其中 " + needCoach + " 人属于「高带看低转化·需陪访」重点辅导对象。";
            followUps = List.of("各下级组织签约业绩 PK 排名？", "各项目去化率和可售余量对比？", "当前资金回款与退佣风险如何？");
        } else if (q.contains("安全") || q.contains("查号") || q.contains("录音") || q.contains("审计") || q.contains("合规")) {
            intent = "合规与安全审计";
            SecurityGovernanceResponse sec = cockpitService.securityGovernance();
            columns = List.of("账号", "近30天明文查号次数");
            for (PhoneRevealUserStat u : sec.topPhoneRevealers()) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("账号", u.userName());
                r.put("近30天明文查号次数", u.revealCount());
                rows.add(r);
            }
            answer = "近 30 天累计明文查号 " + sec.totalPhoneReveals30d() + " 次，现场录音归档 " + sec.recordingConsentTotal()
                    + " 份（撤回同意 " + sec.recordingWithdrawnCount() + " 次），待处理离线冲突 " + sec.pendingOfflineConflicts()
                    + " 条，不可篡改审计日志 " + sec.totalAuditEvents30d() + " 条。";
            followUps = List.of("本月签约 GMV 和目标达成率是多少？", "哪些销售员带看高但还没签约？", "当前资金回款与退佣风险如何？");
        } else {
            intent = "经营总览与组织PK";
            CockpitOverviewResponse ov = cockpitService.overview(deptId, month);
            columns = List.of("下级组织", "在编人数", "活跃商机", "逾期客", "当月带看", "签约套数", "签约GMV(元)", "目标达成率");
            for (ChildNodeSummary c : ov.childNodes()) {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("下级组织", c.deptName());
                r.put("在编人数", c.memberCount());
                r.put("活跃商机", c.activeOpportunities());
                r.put("逾期客", c.overdueOpportunities());
                r.put("当月带看", c.periodVisits());
                r.put("签约套数", c.signedOrders());
                r.put("签约GMV(元)", c.signedGmv().toPlainString());
                r.put("目标达成率", c.achievementPct() + "%");
                rows.add(r);
            }
            answer = ov.activeDeptName() + "（" + ov.periodMonth() + "）：签约 GMV ¥" + ov.kpis().signedGmv().toPlainString()
                    + "（目标达成率 " + ov.kpis().achievementPct() + "%），签约/认购 " + ov.kpis().signedOrders() + "/" + ov.kpis().subscribedOrders()
                    + " 套，当月带看 " + ov.kpis().periodVisits() + " 组，逾期预警客户 " + ov.kpis().overdueOpportunities() + " 组。";
            followUps = List.of("哪些销售员带看高但还没签约？", "各项目去化率和可售余量对比？", "当前资金回款与退佣风险如何？");
        }

        String aiSource = "ANALYTICAL_ENGINE";
        String modelId = "tianshu-ask-data-v1";
        String runNo = "RE-ASK-" + System.currentTimeMillis();

        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null) {
            try {
                String sys = "你是房地产经营数据分析助手。严格基于下面已经从数据库查出的真实指标与明细，用 2-3 句简明中文直接回答老板的问题，绝不编造任何不存在的数字。";
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "re-ask-data-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", "问题：" + q + "\n基础结论：" + answer + "\n明细行数：" + rows.size()
                                        + "\n前5行数据：" + objectMapper.writeValueAsString(rows.stream().limit(5).toList()))
                        ), 0.2));
                if (out != null && out.reply() != null && !out.reply().isBlank()) {
                    answer = out.reply().trim();
                    aiSource = "LLM";
                    modelId = out.modelId() != null ? out.modelId() : "ai-gateway";
                    runNo = out.runNo() != null ? out.runNo() : runNo;
                }
            } catch (Exception ignored) {
            }
        }

        securityService.recordAudit(a.tenantId(), a, "AI_ASK_DATA", "RE_COCKPIT", intent,
                "{\"rows\":" + rows.size() + "}");

        return new AskDataResponse(q, intent, answer, columns, rows, followUps, aiSource, modelId, runNo, LocalDateTime.now());
    }

    // ==================== P2-1: 客户分享页 7x24h AI 置业顾问 (严控幻觉) ====================

    public PublicAdvisorResponse answerPublicShareQuestion(String token, PublicAdvisorRequest req) {
        if (req == null || req.phoneLast4() == null || req.phoneLast4().isBlank()) {
            throw new BizException("PHONE_LAST4_REQUIRED", "请先输入受邀人手机尾号 4 位完成核验");
        }
        String question = req.question() != null ? req.question().trim() : "";
        if (question.isEmpty()) {
            throw new BizException("QUESTION_REQUIRED", "请输入您想咨询的房源问题");
        }

        // 复用既有公开分享核验逻辑，确保只能读取本分享链接授权的真实房源快照
        PublicShareGuestViewResponse guestView = v13Service.viewGuestShare(token, req.phoneLast4().trim());
        List<PublicShareUnitCard> units = guestView.units() != null ? guestView.units() : List.of();
        List<String> citedFacts = new ArrayList<>();
        for (PublicShareUnitCard u : units) {
            citedFacts.add(u.projectName() + " " + u.unitLabel() + " · " + Objects.toString(u.layoutText(), "-")
                    + " · " + (u.areaSqm() != null ? u.areaSqm().stripTrailingZeros().toPlainString() + "㎡" : "-")
                    + " · ¥" + (u.totalPrice() != null ? u.totalPrice().setScale(0, RoundingMode.HALF_UP).toPlainString() : "-"));
        }

        String answer;
        if (units.isEmpty()) {
            answer = "当前分享清单暂未包含在售房源明细，建议您直接在下方留言反馈，专属置业顾问将第一时间为您更新。";
        } else if (question.contains("首付") || question.contains("月供") || question.contains("按揭") || question.contains("贷款")) {
            PublicShareUnitCard u = units.getFirst();
            BigDecimal total = u.totalPrice() != null ? u.totalPrice() : BigDecimal.ZERO;
            BigDecimal down20 = total.multiply(new BigDecimal("0.20")).setScale(0, RoundingMode.HALF_UP);
            BigDecimal monthly = calcMonthlyMortgage(total.subtract(down20), 30, 3.2);
            answer = "以本方案中的 " + u.projectName() + " " + u.unitLabel() + "（总价 ¥" + total.setScale(0, RoundingMode.HALF_UP).toPlainString()
                    + "）为例：若按首付 20% 测算，参考首付约 ¥" + down20.toPlainString() + "，30 年按揭（参考年利率 3.2%）月供约 ¥"
                    + monthly.toPlainString() + "/月。最终利率与首付比例以银行审批及案场政策为准。";
        } else if (question.contains("价格") || question.contains("总价") || question.contains("优惠") || question.contains("便宜")) {
            PublicShareUnitCard lowest = units.stream()
                    .filter(u -> u.totalPrice() != null)
                    .min(Comparator.comparing(PublicShareUnitCard::totalPrice))
                    .orElse(units.getFirst());
            answer = "本方案共为您精选 " + units.size() + " 套房源，其中门槛最低为 " + lowest.projectName() + " " + lowest.unitLabel()
                    + "（" + Objects.toString(lowest.layoutText(), "-") + "，" + lowest.areaSqm() + "㎡，公示总价 ¥"
                    + lowest.totalPrice().setScale(0, RoundingMode.HALF_UP).toPlainString()
                    + "）。具体案场实时优惠政策以置业顾问现场核价单为准，欢迎预约复看详细测算。";
        } else {
            PublicShareUnitCard u = units.getFirst();
            answer = "为您核对本分享方案中的真实房源信息：共 " + units.size() + " 套备选，首推 " + u.projectName() + " " + u.unitLabel()
                    + "（" + Objects.toString(u.layoutText(), "-") + "，" + u.areaSqm() + "㎡，总价 ¥"
                    + (u.totalPrice() != null ? u.totalPrice().setScale(0, RoundingMode.HALF_UP).toPlainString() : "-")
                    + "）。关于学区划分、交付细则或物业标准等需核验事项，本顾问严守“不夸大不编造”原则，您可以在下方勾选「预约复看」并留言，专属顾问将携带开发商公示文件为您一对一解答。";
        }

        String aiSource = "GROUNDED_RAG_ENGINE";
        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null && !units.isEmpty()) {
            try {
                String sys = """
                        你是房地产客户分享页的 7x24 小时 AI 置业顾问。
                        严格遵守：1) 只允许依据提供的真实房源清单回答，绝不编造学区、返租、保底升值或未披露优惠；
                        2) 涉及首付月供时注明“仅供参考，以银行审批为准”；3) 回答简洁礼貌（<=160字），并引导客户留下偏好或预约复看。
                        """;
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "re-public-advisor-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", "客户提问：" + question + "\n已授权房源清单：" + objectMapper.writeValueAsString(units))
                        ), 0.2));
                if (out != null && out.reply() != null && !out.reply().isBlank()) {
                    answer = out.reply().trim();
                    aiSource = "LLM_RAG";
                }
            } catch (Exception ignored) {
            }
        }

        return new PublicAdvisorResponse(
                answer, citedFacts,
                List.of("这套房首付和月供大概多少？", "几套方案里哪套总价门槛最低？", "能帮我约一下周末带家人复看吗？"),
                aiSource, LocalDateTime.now()
        );
    }

    // ==================== P2-2: 带看/洽谈录音违规话术 AI 风控质检 ====================

    public ComplianceAuditResponse auditComplianceTranscript(ComplianceAuditRequest req) {
        AuthPrincipal a = actor();
        String text = req != null && req.transcript() != null ? req.transcript().trim() : "";
        if (text.isEmpty()) {
            throw new BizException("TRANSCRIPT_REQUIRED", "请输入或粘贴带看录音转写文本进行合规质检");
        }

        List<ComplianceViolation> violations = new ArrayList<>();
        checkViolation(violations, text, "承诺返租/保底收益", "HIGH",
                "(保底|稳赚|肯定涨|包租|返租|年化收益|翻倍)",
                "违反《广告法》与房地产销售禁止性规定，极易引发退房索赔与行政处罚",
                "合规改写：周边租赁与历史成交行情可作客观参考，具体收益受市场波动影响，不作保底承诺。");
        checkViolation(violations, text, "违规承诺学区学位", "HIGH",
                "(一定能上|保证入学|100%读|包上名校|买就送学位|绝对划片)",
                "学区划片以当年教育主管部门公示为准，口头包票属于高发退房退佣诱因",
                "合规改写：项目周边分布有相关教育资源，具体入学划片及学位政策请以当年教育局正式文件为准。");
        checkViolation(violations, text, "私下承诺未批折扣/返佣", "HIGH",
                "(私下给你|偷偷返|返现给你|我私人补|不用走审批|额外再减)",
                "越权承诺价格或私下返佣破坏价盘体系，导致财务结佣纠纷与退佣冲回",
                "合规改写：所有房价优惠与付款折扣均须以案场公示政策及公司书面审批单为准。");
        checkViolation(violations, text, "诱导飞单/私单", "HIGH",
                "(别走公司|私下签|找我朋友办|加我私人号便宜|绕开案场)",
                "严重侵害公司与客户交易安全，涉嫌飞单违规",
                "合规改写：请通过公司正规签约流程与资金监管账户办理认购签约，保障您的购房资金安全。");
        checkViolation(violations, text, "隐瞒不利因素/口头夸大", "MEDIUM",
                "(绝对没噪音|肯定不会建|口头答应就行|不用写进合同)",
                "未如实披露红线内外不利因素或口头承诺不入合同，易引发交付维权",
                "合规改写：项目红线内外不利因素已全面公示，所有交付标准均以正式商品房买卖合同约定为准。");

        int riskScore = Math.min(100, violations.stream().mapToInt(v -> "HIGH".equals(v.severity()) ? 35 : 18).sum());
        String riskLevel = riskScore >= 35 ? "BLOCK" : (riskScore > 0 ? "WARNING" : "PASS");
        String summary = violations.isEmpty()
                ? "未检测到违规承诺返租、包上学区、私下返佣或飞单等高危违规话术，合规质检通过。"
                : "共拦截 " + violations.size() + " 处高危合规风险话术（风险分 " + riskScore + "），建议主管立即介入复核并对顾问进行合规纠偏。";

        String aiSource = "COMPLIANCE_RULE_ENGINE";
        String modelId = "tianshu-compliance-guard-v1";
        String runNo = "RE-CMP-" + System.currentTimeMillis();

        securityService.recordAudit(a.tenantId(), a, "AI_COMPLIANCE_AUDIT", "RE_RECORDING",
                req.opportunityId() != null ? String.valueOf(req.opportunityId()) : "AD_HOC",
                "{\"riskLevel\":\"" + riskLevel + "\",\"riskScore\":" + riskScore + ",\"violations\":" + violations.size() + "}");

        return new ComplianceAuditResponse(riskScore, riskLevel, summary, violations, aiSource, modelId, runNo, LocalDateTime.now());
    }

    private void checkViolation(
            List<ComplianceViolation> list, String text, String category, String severity,
            String regex, String legalRisk, String rewrite) {
        Matcher m = Pattern.compile(regex).matcher(text);
        if (m.find()) {
            int s = Math.max(0, m.start() - 12);
            int e = Math.min(text.length(), m.end() + 16);
            list.add(new ComplianceViolation(category, severity, "…" + text.substring(s, e) + "…", legalRisk, rewrite));
        }
    }

    // ==================== P2-3: AI 销冠新人陪练场 ====================

    public RoleplayResponse runSalesRoleplay(RoleplayRequest req) {
        actor();
        String persona = req != null && req.persona() != null ? req.persona().trim().toUpperCase(Locale.ROOT) : "PRICE_SENSITIVE";
        String userReply = req != null && req.userReply() != null ? req.userReply().trim() : "";
        String personaLabel = switch (persona) {
            case "SCHOOL_ANXIOUS" -> "学区纠结型家长";
            case "FAMILY_HESITANT" -> "家人决策观望型客户";
            case "COMPETITOR_COMPARER" -> "竞品深度比价型客户";
            default -> "总价砍价敏感型客户";
        };

        String projectContext = "";
        if (req != null && req.projectId() != null) {
            ReProjectEntity p = projectMapper.selectById(req.projectId());
            if (p != null) {
                projectContext = p.getProjectName() + "（" + Objects.toString(p.getCity(), "") + Objects.toString(p.getDistrict(), "") + "）";
            }
        }

        // 首轮开场（userReply 为空）
        if (userReply.isEmpty()) {
            String opening = switch (persona) {
                case "SCHOOL_ANXIOUS" -> "我主要为了孩子上学买房，你直接告诉我，买了你们这儿是不是 100% 能上实验小学？不能保证我就不看了。";
                case "FAMILY_HESITANT" -> "房子整体还行，但这么大一笔钱我得回去跟我爱人和爸妈商量商量，你先别催我，有消息我联系你。";
                case "COMPETITOR_COMPARER" -> "我刚看完马路对面那个盘，人家单价便宜 1500 块还送车位，你们凭什么卖这么贵？";
                default -> "这套房总价超出我预算 15 万了，你要是能直接给我申请个 92 折我就今天定，不然就算了。";
            };
            return new RoleplayResponse(
                    persona, personaLabel, opening, 0,
                    "实战演练已开始！请针对客户抛出的真实抗性输入你的回复，AI 销冠教练将实时打分并给出满分示范话术。",
                    "先共情接住客户情绪，再把话题拉回产品价值、算价对比或二次邀约，切忌直接硬怼或违规打包票。",
                    List.of("先认同客户关切", "用客观数据/对比替代空口反驳", "给出明确的下一步动作"),
                    "COACH_ENGINE", "tianshu-roleplay-v1", LocalDateTime.now()
            );
        }

        // 对顾问回复进行多维度实时评分
        int score = 62;
        List<String> goods = new ArrayList<>();
        List<String> improves = new ArrayList<>();
        if (userReply.length() >= 30) { score += 8; goods.add("表达完整有耐心"); }
        else { improves.add("回复偏短，容易显得敷衍"); }
        if (userReply.contains("理解") || userReply.contains("确实") || userReply.contains("很有道理") || userReply.contains("换位")) {
            score += 10; goods.add("先共情接住了客户情绪");
        } else {
            improves.add("建议先做一句情绪认同（如“非常理解您的顾虑”）再展开解释");
        }
        if (userReply.contains("对比") || userReply.contains("月供") || userReply.contains("得房率") || userReply.contains("采光") || userReply.contains("方案")) {
            score += 10; goods.add("能用具体价值点或算价逻辑化解抗性");
        } else {
            improves.add("缺少具体价值锚点（得房率/月供差/配套对比）");
        }
        if (userReply.contains("一定能上") || userReply.contains("保证入学") || userReply.contains("私下返") || userReply.contains("包涨")) {
            score -= 25; improves.add("触发合规红线！切忌口头承诺学区或私下返佣");
        }
        if (userReply.contains("周末") || userReply.contains("发您") || userReply.contains("约") || userReply.contains("算价")) {
            score += 8; goods.add("包含了清晰的下一步推进动作");
        } else {
            improves.add("结尾缺少收口动作（发一页纸对比 / 约复看时间）");
        }
        score = Math.max(30, Math.min(98, score));

        String buyerReply = score >= 80
                ? "听你这么一算确实有道理，那你先把你说的那份对比方案和月供表发我微信，我晚上和家人一起看看。"
                : "你说的这些别的楼盘销售也这么讲，我还是觉得心里没底，能不能给点更实在的对比数据？";
        String feedback = (goods.isEmpty() ? "" : "亮点：" + String.join("、", goods) + "。")
                + (improves.isEmpty() ? "节奏掌控非常出色！" : " 提升建议：" + String.join("；", improves) + "。");
        String goldScript = switch (persona) {
            case "SCHOOL_ANXIOUS" -> "非常理解您对孩子上学的重视，这也是咱们这片区家长最关心的事。按政策学区划片以每年教育局正式公示为准，我们绝不乱打包票；不过我可以给您看近三年本片区的公开划片文件和周边步行距离实测，帮您和家人做出最踏实的判断。";
            case "FAMILY_HESITANT" -> "买房是全家的大事，必须让家人都满意！这样，我花 3 分钟把今天看中的 2 套房源做成一页纸对比方案（含首付月供和 3D 沙盘采光位置）发您微信，方便您转给家人；周末我帮您留一个 20 分钟专场复看，请家人一起实地体验下。";
            case "COMPETITOR_COMPARER" -> "您对比得特别细！对面盘单价确实低一些，但如果把得房率、物业品质和交付周期拉平算“套内实用单价”，其实咱们这套综合性价比更高。我把两个盘的客观参数对比表发您，您一看就明白差价花在哪了。";
            default -> "非常理解您想控制总价预算。15 万听起来不少，但拆到 30 年按揭里每月大概只差 600 多元，换来的是更好的楼层采光和未来更强的二手流通性；我帮您做份首付月供测算单，同时看看案场能申请的最高合规政策，咱们算笔明白账。";
        };

        String aiSource = "COACH_ENGINE";
        String modelId = "tianshu-roleplay-v1";
        AiGatewayFacade gateway = aiGatewayProvider.getIfAvailable();
        if (gateway != null) {
            try {
                String sys = """
                        你同时扮演「%s」和「房地产销冠教练」。项目背景：%s。
                        根据顾问刚刚的回复，输出严格 JSON（不要 markdown 代码块）：
                        {"buyerReply":"客户的真实下一句回应(40-80字)","coachScore":0到100整数,"coachFeedback":"精准点评优点与不足","goldScript":"销冠满分示范话术(70-120字)","nextHints":["下一步提示1","下一步提示2"]}
                        若顾问违规承诺学区/返租/私下返佣，必须大幅扣分并在点评中严厉提醒合规风险。
                        """.formatted(personaLabel, projectContext.isEmpty() ? "在售住宅项目" : projectContext);
                AiGatewayFacade.ChatCompletionOutput out = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null, "re-roleplay-v1",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system", sys),
                                new AiGatewayFacade.ChatMessage("user", "顾问回复：" + userReply)
                        ), 0.45));
                Map<String, Object> parsed = parseJsonObject(out != null ? out.reply() : null);
                if (parsed != null && parsed.get("buyerReply") != null) {
                    buyerReply = str(parsed.get("buyerReply"), buyerReply);
                    Integer llmScore = toIntOrNull(parsed.get("coachScore"));
                    if (llmScore != null) score = Math.max(0, Math.min(100, llmScore));
                    feedback = str(parsed.get("coachFeedback"), feedback);
                    goldScript = str(parsed.get("goldScript"), goldScript);
                    aiSource = "LLM";
                    modelId = out.modelId() != null ? out.modelId() : "ai-gateway";
                }
            } catch (Exception ignored) {
            }
        }

        return new RoleplayResponse(
                persona, personaLabel, buyerReply, score, feedback, goldScript,
                List.of("顺势发出一页纸置业方案", "锁定下一次实地复看时间"),
                aiSource, modelId, LocalDateTime.now()
        );
    }
}
