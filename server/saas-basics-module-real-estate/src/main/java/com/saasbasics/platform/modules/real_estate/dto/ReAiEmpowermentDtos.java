package com.saasbasics.platform.modules.real_estate.dto;

import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.BuildingProfile;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.SandtableView;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

public final class ReAiEmpowermentDtos {

    private ReAiEmpowermentDtos() {
    }

    public record ExecutiveBriefRequest(
            Long deptId,
            String month
    ) {}

    public record DiagnosisItem(
            String title,
            String severity,
            String evidence,
            String impact
    ) {}

    public record ActionSuggestion(
            String priority,
            String ownerRole,
            String action,
            String expectedLift
    ) {}

    public record ExecutiveBriefResponse(
            String periodMonth,
            String activeDeptName,
            int healthScore,
            String healthLevel,
            String headline,
            String summary,
            List<DiagnosisItem> rootCauses,
            List<ActionSuggestion> actionPlan,
            String aiSource,
            String modelId,
            String runNo,
            LocalDateTime generatedAt
    ) {}

    public record ResistancePoint(
            String category,
            String signal,
            String severity
    ) {}

    public record PlaybookItem(
            String objection,
            String responseScript,
            String tacticalGoal
    ) {}

    public record ManagerCoachingBrief(
            String buyerProfile,
            List<String> blindSpots,
            String managerOpeningScript,
            String recommendedIntervention
    ) {}

    public record DealCopilotResponse(
            Long opportunityId,
            String opportunityTitle,
            int winProbability,
            String temperature,
            List<String> scoreDrivers,
            List<ResistancePoint> buyerResistances,
            List<PlaybookItem> objectionPlaybooks,
            String wechatFollowUpCopy,
            String nextBestAction,
            ManagerCoachingBrief managerBrief,
            String aiSource,
            String modelId,
            String runNo,
            LocalDateTime generatedAt
    ) {}

    public record ProjectMaterialExtractResponse(
            Long projectId,
            String projectName,
            String projectSummary,
            List<String> highlights,
            List<String> riskNotes,
            Map<String, String> extractedFacts,
            List<BuildingProfile> extractedBuildings,
            SandtableView sandtable,
            String recordSummary,
            boolean appliedToProject,
            String aiSource,
            String modelId,
            String runNo,
            LocalDateTime generatedAt
    ) {}

    // ==================== P1-1: AI 专属置业对比方案一页纸 ====================

    public record ProposalRequest(
            List<Long> unitIds,
            Integer downPaymentPct,
            Integer loanYears,
            Double annualRatePct
    ) {}

    public record ProposalUnitComparison(
            Long unitId,
            String projectName,
            String unitLabel,
            String layoutText,
            String areaSqm,
            String totalPrice,
            String unitPricePerSqm,
            String downPaymentAmount,
            String monthlyPayment,
            String pros,
            String attentionNote
    ) {}

    public record ProposalResponse(
            Long opportunityId,
            String opportunityTitle,
            String headline,
            String executivePitch,
            int downPaymentPct,
            int loanYears,
            double annualRatePct,
            List<ProposalUnitComparison> units,
            String wechatShareText,
            String aiSource,
            String modelId,
            String runNo,
            LocalDateTime generatedAt
    ) {}

    // ==================== P1-2: 老板自然语言问数 (NL2SQL / 实时问数) ====================

    public record AskDataRequest(
            String question,
            Long deptId,
            String month
    ) {}

    public record AskDataResponse(
            String question,
            String intentCategory,
            String answer,
            List<String> columns,
            List<Map<String, Object>> rows,
            List<String> suggestedFollowUps,
            String aiSource,
            String modelId,
            String runNo,
            LocalDateTime generatedAt
    ) {}

    // ==================== P2-1: 客户分享页 7x24h AI 置业顾问 ====================

    public record PublicAdvisorRequest(
            String phoneLast4,
            String question
    ) {}

    public record PublicAdvisorResponse(
            String answer,
            List<String> citedFacts,
            List<String> suggestedQuestions,
            String aiSource,
            LocalDateTime generatedAt
    ) {}

    // ==================== P2-2: 带看/洽谈录音违规话术风控质检 ====================

    public record ComplianceAuditRequest(
            Long opportunityId,
            String speakerName,
            String transcript
    ) {}

    public record ComplianceViolation(
            String category,
            String severity,
            String matchedQuote,
            String legalRisk,
            String compliantRewrite
    ) {}

    public record ComplianceAuditResponse(
            int riskScore,
            String riskLevel,
            String summary,
            List<ComplianceViolation> violations,
            String aiSource,
            String modelId,
            String runNo,
            LocalDateTime generatedAt
    ) {}

    // ==================== P2-3: AI 销冠新人陪练场 ====================

    public record RoleplayMessage(
            String role,
            String content
    ) {}

    public record RoleplayRequest(
            String persona,
            Long projectId,
            List<RoleplayMessage> history,
            String userReply
    ) {}

    public record RoleplayResponse(
            String persona,
            String personaLabel,
            String buyerReply,
            int coachScore,
            String coachFeedback,
            String goldScript,
            List<String> nextHints,
            String aiSource,
            String modelId,
            LocalDateTime generatedAt
    ) {}
}
