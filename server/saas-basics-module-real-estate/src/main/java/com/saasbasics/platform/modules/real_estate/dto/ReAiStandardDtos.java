package com.saasbasics.platform.modules.real_estate.dto;

import java.util.List;

/**
 * 多模型统一 AI 分析标准 & 客户完整链路当前情况 AI 全景研判 DTO
 */
public final class ReAiStandardDtos {

    private ReAiStandardDtos() {}

    public record PlaybookEntry(
            String scenario,
            String championScript
    ) {}

    public record SopWeights(
            int hook,
            int budget,
            int decisionChain,
            int objection,
            int closingInvite
    ) {}

    public record AiAnalysisProfileDto(
            String profileName,
            String activeModelHint,
            String systemRolePrompt,
            SopWeights sopWeights,
            List<PlaybookEntry> companyPlaybook,
            List<String> forbiddenRedlines,
            boolean strictJsonSchemaEnabled,
            String compiledSystemPromptPreview
    ) {}

    public record AiAnalysisProfileUpdateRequest(
            String profileName,
            String activeModelHint,
            String systemRolePrompt,
            SopWeights sopWeights,
            List<PlaybookEntry> companyPlaybook,
            List<String> forbiddenRedlines,
            Boolean strictJsonSchemaEnabled
    ) {}

    public record JourneyNodeHealth(
            String nodeKey,
            String nodeLabel,
            String status,
            String metricSummary,
            String detail
    ) {}

    public record CustomerFullJourneyAnalysisResponse(
            Long opportunityId,
            String opportunityCode,
            String customerName,
            String phoneMasked,
            String ownerUserName,
            String originLabel,
            String stage,
            String stageLabel,
            String currentSituationVerdict,
            int winProbabilityPct,
            int journeyHealthScore,
            String aiSource,
            String appliedProfileName,
            List<JourneyNodeHealth> sixStageHealth,
            String currentBiggestBottleneck,
            List<String> keyFactsSummary,
            List<String> next24hActionPlan,
            String matchedPlaybookScenario,
            String tailoredWechatScript
    ) {}
}
