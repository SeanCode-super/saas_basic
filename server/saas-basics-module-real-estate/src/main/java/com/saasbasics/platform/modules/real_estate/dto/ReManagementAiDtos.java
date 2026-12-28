package com.saasbasics.platform.modules.real_estate.dto;

import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.RagCitationItem;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 管理侧（项目总 / 店长 / 区域总 / 营销总）「AI 经营参谋」DTO：
 * 1) 丢单与转化卡点 AI 归因分析
 * 2) 异常风控与疑似飞单/撞单/蓄客注水预警雷达
 * 3) 早晚会 1 分钟 AI 经营简报（支持 SSE 流式生成与历史归档）
 */
public final class ReManagementAiDtos {
    private ReManagementAiDtos() {}

    public record LossDriverItem(
            String category,
            String label,
            int count,
            double sharePct,
            BigDecimal estimatedLostGmv,
            List<String> sampleCustomers,
            String rootCause,
            String correctivePlaybook
    ) {}

    public record LossAttributionResponse(
            String periodMonth,
            String scopeLabel,
            int totalAnalyzedOpportunities,
            int stalledOrLostCount,
            int visitedNotSubscribedCount,
            BigDecimal atRiskGmv,
            int unknownBudgetCount,
            String executiveDiagnosis,
            List<LossDriverItem> topDrivers,
            List<String> managementActions,
            List<RagCitationItem> ragCitations,
            String aiSource,
            LocalDateTime analyzedAt
    ) {}

    public record RiskAlertItem(
            String alertCode,
            String riskType,
            String severity,
            String title,
            String advisorName,
            String targetLabel,
            String evidence,
            String suggestedAction,
            String jumpPath,
            Long targetId
    ) {}

    public record RiskRadarResponse(
            String scopeLabel,
            int healthScore,
            int highCount,
            int mediumCount,
            int lowCount,
            String summaryHeadline,
            List<RiskAlertItem> alerts,
            List<RagCitationItem> complianceCitations,
            LocalDateTime scannedAt
    ) {}

    public record BriefingGenerateRequest(
            Long deptId,
            String month,
            String briefingType
    ) {}

    public record ManagementBriefingResponse(
            Long id,
            Long deptId,
            String deptName,
            String briefingType,
            String periodLabel,
            String title,
            String contentMarkdown,
            String wecomBroadcastText,
            List<String> keyHighlights,
            List<String> urgentTodos,
            List<RagCitationItem> ragCitations,
            String aiSource,
            String createdByName,
            LocalDateTime createdAt
    ) {}

    public record BriefingHistoryItem(
            Long id,
            Long deptId,
            String deptName,
            String briefingType,
            String periodLabel,
            String title,
            String aiSource,
            String createdByName,
            LocalDateTime createdAt
    ) {}
}
