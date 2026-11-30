package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * B06 AI 口述复盘与跟进草稿服务（FR-15 / FR-21）：
 * 1. 严格区分单方口述与客户原声录音（后者受租户录音开关及知情同意约束）；
 * 2. 先经受控 AI 网关提取或降级结构化解析，生成“原话/说话人/待确认时间”草稿，不自动写库；
 * 3. 人工确认后原子写入跟进、偏好与待办，支持 Idempotency-Key 防重，且尊重客户勿扰保护。
 */
@Service
public class RealEstateAiRecapService {

    private static final String PROMPT_VERSION = "re-recap-v1.1";

    private final ReAiRecapDraftMapper draftMapper;
    private final ReOpportunityMapper opportunityMapper;
    private final ReTenantConfigMapper tenantConfigMapper;
    private final RePreferenceMapper preferenceMapper;
    private final RealEstateFollowUpAndVisitService followUpAndVisitService;
    private final RealEstateSecurityService securityService;
    private final ObjectProvider<AiGatewayFacade> aiGatewayProvider;
    private final ObjectMapper objectMapper;

    public RealEstateAiRecapService(
            ReAiRecapDraftMapper draftMapper,
            ReOpportunityMapper opportunityMapper,
            ReTenantConfigMapper tenantConfigMapper,
            RePreferenceMapper preferenceMapper,
            RealEstateFollowUpAndVisitService followUpAndVisitService,
            RealEstateSecurityService securityService,
            ObjectProvider<AiGatewayFacade> aiGatewayProvider,
            ObjectMapper objectMapper) {
        this.draftMapper = draftMapper;
        this.opportunityMapper = opportunityMapper;
        this.tenantConfigMapper = tenantConfigMapper;
        this.preferenceMapper = preferenceMapper;
        this.followUpAndVisitService = followUpAndVisitService;
        this.securityService = securityService;
        this.aiGatewayProvider = aiGatewayProvider;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public AiRecapDraftResponse generateDraft(AiRecapGenerateRequest req) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReOpportunityEntity opp = opportunityMapper.selectById(req.opportunityId());
        if (opp == null || Integer.valueOf(1).equals(opp.getDeleted()) || !tenantId.equals(opp.getTenantId())) {
            throw new BizException("OPPORTUNITY_NOT_FOUND", "购房机会不存在");
        }
        securityService.requireOpportunityDetails(opp, actor);
        if (req.visitAppointmentId() != null) {
            followUpAndVisitService.verifyRecapVisit(tenantId, opp.getId(), req.visitAppointmentId());
        }

        String inputMode = req.inputMode() != null && !req.inputMode().isBlank()
                ? req.inputMode().trim().toUpperCase(Locale.ROOT)
                : "TEXT";
        if ("VOICE_RECORDING".equals(inputMode)) {
            ReTenantConfigEntity cfg = tenantConfigMapper.selectOne(new LambdaQueryWrapper<ReTenantConfigEntity>()
                    .eq(ReTenantConfigEntity::getTenantId, tenantId)
                    .eq(ReTenantConfigEntity::getDeleted, 0)
                    .last("LIMIT 1"));
            boolean enabled = cfg != null && Integer.valueOf(1).equals(cfg.getAudioRecordingEnabled());
            if (!enabled || !Boolean.TRUE.equals(req.recordingConsentConfirmed())) {
                throw new BizException("RECORDING_CONSENT_REQUIRED",
                        "含客户原声的录音须租户开启录音合规开关并确认已取得告知同意");
            }
            throw new BizException("VISIT_RECORDING_REQUIRED", "客户现场对话请在本次带看录音中上传、回听和核对");
        }

        LocalDateTime occurredAt = req.occurredAt() != null ? req.occurredAt() : LocalDateTime.now();
        String transcript = req.transcript().trim();
        Map<String, Object> extracted = extractRecapWithGatewayOrFallback(transcript, occurredAt);

        String modelId = String.valueOf(extracted.remove("_modelId"));
        String runNo = String.valueOf(extracted.remove("_runNo"));
        extracted.put("occurredAt", occurredAt.toString());

        ReAiRecapDraftEntity draft = new ReAiRecapDraftEntity();
        draft.setTenantId(tenantId);
        draft.setOpportunityId(opp.getId());
        draft.setVisitAppointmentId(req.visitAppointmentId());
        draft.setAuthorUserId(actor.userId());
        draft.setInputMode(inputMode);
        draft.setRecordingConsentVerified("VOICE_RECORDING".equals(inputMode) ? 1 : 0);
        draft.setRawTranscript(transcript);
        draft.setExtractedJson(toJson(extracted));
        draft.setModelId(modelId);
        draft.setPromptVersion(PROMPT_VERSION);
        draft.setRunNo(runNo);
        draft.setStatus("DRAFT");
        draft.setCreatedAt(LocalDateTime.now());
        draft.setUpdatedAt(LocalDateTime.now());
        draftMapper.insert(draft);

        return toResponse(draft);
    }

    @Transactional
    public AiRecapDraftResponse confirmDraft(Long draftId, AiRecapConfirmRequest req, String idempotencyKey) {
        AuthPrincipal actor = requirePrincipal();
        Long tenantId = actor.tenantId();
        ReAiRecapDraftEntity draft = draftMapper.lockForReview(tenantId, draftId);
        if (draft == null || !tenantId.equals(draft.getTenantId())) {
            throw new BizException("AI_DRAFT_NOT_FOUND", "AI 复盘草稿不存在");
        }
        ReOpportunityEntity opp = opportunityMapper.selectById(draft.getOpportunityId());
        securityService.requireOpportunityDetails(opp, actor);
        if (!Objects.equals(draft.getAuthorUserId(), actor.userId()) && !securityService.isManagerViewer(actor)) {
            throw new BizException("FORBIDDEN", "无权确认他人的复盘草稿");
        }

        // 防重：已确认或重复幂等请求直接返回原结果
        if ("CONFIRMED".equalsIgnoreCase(draft.getStatus())
                || (idempotencyKey != null && !idempotencyKey.isBlank()
                && Objects.equals(idempotencyKey.trim(), draft.getIdempotencyKey()))) {
            return toResponse(draft);
        }

        Map<String, Object> extracted = fromJsonMap(draft.getExtractedJson());
        String summary = req != null && req.editedQuoteOrSummary() != null && !req.editedQuoteOrSummary().isBlank()
                ? req.editedQuoteOrSummary().trim()
                : draft.getRawTranscript();
        String nextAction = req != null && req.editedNextAction() != null && !req.editedNextAction().isBlank()
                ? req.editedNextAction().trim() : null;

        boolean dndActive = followUpAndVisitService.hasActiveDnd(tenantId, opp.getFamilyId(), LocalDateTime.now());
        boolean explicitlyDeferred = req != null && Boolean.TRUE.equals(req.confirmedAsDeferred());
        LocalDateTime nextDue = !dndActive && !explicitlyDeferred && req != null ? req.confirmedNextDueAt() : null;
        boolean deferred = dndActive || explicitlyDeferred || (nextAction != null && nextDue == null);
        LocalDateTime occurredAt = draft.getCreatedAt();
        if (extracted.get("occurredAt") instanceof String time) {
            try {
                occurredAt = LocalDateTime.parse(time);
            } catch (java.time.format.DateTimeParseException ignored) {
                // Older drafts may store a free-form date.
            }
        }

        FollowUpCreateRequest fuReq = new FollowUpCreateRequest(
                opp.getId(),
                occurredAt,
                List.of(),
                "NOTE_ONLY",
                null,
                null,
                false,
                summary,
                null,
                null,
                null,
                "AI_RECAP_CONFIRMED",
                dndActive ? null : nextAction,
                opp.getOwnerUserId(),
                nextDue,
                deferred,
                dndActive ? "客户已设置勿扰保护，不发起联系任务" : (req != null ? req.deferReason() : "时间待确认"),
                false
        );
        FollowUpResponse fu = followUpAndVisitService.addFollowUp(fuReq);

        // 写入经确认的成员偏好
        List<String> prefs = req != null && req.editedPreferences() != null
                ? req.editedPreferences()
                : List.of();
        LocalDateTime now = LocalDateTime.now();
        for (String pText : prefs) {
            if (pText == null || pText.isBlank()) continue;
            RePreferenceEntity pref = new RePreferenceEntity();
            pref.setTenantId(tenantId);
            pref.setOpportunityId(opp.getId());
            pref.setProposerLabel(String.valueOf(extracted.getOrDefault("speakerLabel", "待确认")));
            pref.setIsJointRequirement(0);
            pref.setCategory("AI_RECAP");
            pref.setRequirementLevel("PREFERRED");
            pref.setSourceKind("ADVISOR_NOTE");
            pref.setContent(pText.trim());
            pref.setConfirmedJoint(0);
            pref.setCreatedAt(now);
            pref.setCreatedBy(actor.userId());
            pref.setUpdatedAt(now);
            pref.setUpdatedBy(actor.userId());
            pref.setDeleted(0);
            preferenceMapper.insert(pref);
        }

        if (req != null) {
            draft.setEditedJson(toJson(req));
        }
        draft.setStatus("CONFIRMED");
        draft.setConfirmedAt(now);
        draft.setConfirmedFollowUpId(fu.id());
        draft.setIdempotencyKey(idempotencyKey != null ? idempotencyKey.trim() : null);
        draft.setUpdatedAt(now);
        draftMapper.updateById(draft);

        return toResponse(draft);
    }

    public List<AiRecapDraftResponse> listDrafts(Long opportunityId) {
        AuthPrincipal actor = requirePrincipal();
        securityService.requireOpportunityDetails(opportunityMapper.selectById(opportunityId), actor);
        return draftMapper.selectList(new LambdaQueryWrapper<ReAiRecapDraftEntity>()
                        .eq(ReAiRecapDraftEntity::getTenantId, actor.tenantId())
                        .eq(ReAiRecapDraftEntity::getOpportunityId, opportunityId)
                        .orderByDesc(ReAiRecapDraftEntity::getId)
                        .last("LIMIT 50"))
                .stream().map(this::toResponse).toList();
    }

    private Map<String, Object> extractRecapWithGatewayOrFallback(String transcript, LocalDateTime occurredAt) {
        String draftSource = "rule-fallback";
        AiGatewayFacade gateway = aiGatewayProvider != null ? aiGatewayProvider.getIfAvailable() : null;
        if (gateway != null) {
            try {
                var output = gateway.complete(new AiGatewayFacade.ChatCompletionCommand(
                        null,
                        "REAL_ESTATE_RECAP",
                        List.of(
                                new AiGatewayFacade.ChatMessage("system",
                                        "整理顾问的口述。只返回 JSON 对象，键为 speakerLabel、memberPreferences、rawTimePhrase、timeToConfirm、nextAction。memberPreferences 是口述中逐字存在的购房要求句子。speakerLabel 和 rawTimePhrase 须为原文，不明确时写待确认。timeToConfirm 为布尔值。没有约定时 nextAction 留空。"),
                                new AiGatewayFacade.ChatMessage("user", "发生时间=" + occurredAt + "；内容=" + transcript)
                        ),
                        0.1
                ));
                if (output != null && output.reply() != null && output.reply().trim().startsWith("{")) {
                    Map<String, Object> parsed = reviewFields(output.reply(),transcript);
                    parsed.put("_modelId", output.modelId() != null ? output.modelId() : "ai-gateway");
                    parsed.put("_runNo", output.runNo() != null ? output.runNo() : "GW-" + UUID.randomUUID());
                    return parsed;
                }
            } catch (RuntimeException ignored) {
                draftSource = "manual-review";
            }
        }

        Map<String, Object> fallback = new LinkedHashMap<>();
        String speaker = "说话人待核";
        boolean vagueTime = transcript.contains("下周再说") || transcript.contains("再看") || transcript.contains("待定");
        List<String> prefs = new ArrayList<>();
        for (String seg : transcript.split("[，。；,;]")) {
            String trimmed = seg.trim();
            if (!trimmed.isEmpty() && !trimmed.contains("下周再说") && !trimmed.contains("还没定")) {
                if (prefs.size()<20 && trimmed.length()<=500) prefs.add(trimmed);
            }
        }
        fallback.put("speakerLabel", speaker);
        fallback.put("memberPreferences", prefs);
        fallback.put("rawTimePhrase", transcript.contains("下周再说") ? "下周再说" : "待确认");
        fallback.put("timeToConfirm", vagueTime);
        fallback.put("nextAction", "");
        fallback.put("_modelId", draftSource);
        fallback.put("_runNo", "LOCAL-" + UUID.randomUUID().toString().substring(0, 8));
        return fallback;
    }

    private Map<String,Object> reviewFields(String raw,String transcript) {
        Map<String,Object> source=fromJsonMap(raw);
        if (!(source.get("memberPreferences") instanceof List<?> preferences) || preferences.size()>20
                || !(source.get("timeToConfirm") instanceof Boolean) || !(source.get("nextAction") instanceof String action) || action.length()>300) {
            throw new IllegalArgumentException("复盘字段缺失或类型有误");
        }
        var quotes=new LinkedHashSet<String>();
        for(Object item:preferences) {
            if (!(item instanceof String phrase) || phrase.isBlank() || phrase.length()>500 || !transcript.contains(phrase.trim())) {
                throw new IllegalArgumentException("客户需求缺少原话依据");
            }
            quotes.add(phrase.trim());
        }
        Map<String,Object> checked=new LinkedHashMap<>();
        for(String key:List.of("speakerLabel","rawTimePhrase")) {
            Object value=source.get(key);
            checked.put(key,value instanceof String phrase && !phrase.isBlank() && phrase.length()<=100 && transcript.contains(phrase.trim())?phrase.trim():"待确认");
        }
        checked.put("memberPreferences",List.copyOf(quotes));
        checked.put("timeToConfirm",source.get("timeToConfirm"));
        checked.put("nextAction",transcript.contains(action.trim()) ? action.trim() : "");
        return checked;
    }

    private AiRecapDraftResponse toResponse(ReAiRecapDraftEntity d) {
        return new AiRecapDraftResponse(
                d.getId(), d.getOpportunityId(), d.getVisitAppointmentId(), d.getInputMode(),
                d.getRawTranscript(), d.getExtractedJson(), d.getEditedJson(),
                d.getModelId(), d.getPromptVersion(), d.getRunNo(), d.getStatus(), d.getConfirmedFollowUpId()
        );
    }

    private String toJson(Object o) {
        if (o == null) return null;
        try {
            return objectMapper.writeValueAsString(o);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("JSON serialization failed", ex);
        }
    }

    private Map<String, Object> fromJsonMap(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (JsonProcessingException ex) {
            return Map.of();
        }
    }

    private AuthPrincipal requirePrincipal() {
        AuthPrincipal p = AuthContext.get();
        if (p == null || p.tenantId() == null || p.userId() == null) {
            throw new BizException("AUTH_UNAUTHORIZED", "缺少有效登录身份");
        }
        return p;
    }
}
