package com.saasbasics.platform.modules.real_estate.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public final class ReAdvisorAiDtos {
    private ReAdvisorAiDtos() {}

    // ==================== 1. 事中·微信/谈单秒回外挂 (Live Reply Copilot) ====================
    public record ReplyCopilotRequest(
            Long opportunityId,
            String customerMessage,
            String scene
    ) {}

    public record ReplyOption(
            String styleKey,
            String styleLabel,
            String strategyTip,
            String script
    ) {}

    public record ReplyCopilotResponse(
            Long logId,
            Long opportunityId,
            String customerName,
            String scene,
            String customerMessage,
            String customerSubtext,
            String doNotSay,
            List<ReplyOption> replies,
            List<String> competitorCounterCard,
            String aiSource
    ) {}

    // ==================== 2. 事后·零打字一键回写 CRM 档案与待办 ====================
    public record CrmSyncPreferenceCandidate(
            String proposerLabel,
            String category,
            String requirementLevel,
            String content
    ) {}

    public record CrmSyncWorkPlanCandidate(
            String title,
            String taskType,
            String planDate,
            String scheduledStartAt,
            String priority
    ) {}

    public record CrmSyncPreviewResponse(
            Long opportunityId,
            String customerName,
            BigDecimal currentBudgetMin,
            BigDecimal currentBudgetMax,
            BigDecimal suggestedBudgetMin,
            BigDecimal suggestedBudgetMax,
            BigDecimal suggestedDownPaymentMax,
            BigDecimal suggestedMonthlyPayMax,
            String suggestedPaymentMethod,
            Integer suggestedIntentLevel,
            String suggestedIntentBasis,
            String suggestedBlockersText,
            List<String> suggestedCompetingProjects,
            String suggestedNextAction,
            String suggestedNextActionDueAt,
            List<CrmSyncPreferenceCandidate> newPreferences,
            CrmSyncWorkPlanCandidate suggestedWorkPlan,
            String suggestedFollowUpSummary,
            String aiSource
    ) {}

    public record CrmSyncApplyRequest(
            BigDecimal budgetMin,
            BigDecimal budgetMax,
            BigDecimal downPaymentMax,
            BigDecimal monthlyPayMax,
            String paymentMethod,
            Integer intentLevel,
            String intentBasis,
            String blockersText,
            List<String> competingProjects,
            String nextAction,
            String nextActionDueAt,
            List<CrmSyncPreferenceCandidate> preferences,
            Boolean createWorkPlan,
            CrmSyncWorkPlanCandidate workPlan,
            Boolean writeFollowUp,
            String followUpSummary
    ) {}

    public record CrmSyncApplyResponse(
            Long opportunityId,
            List<String> updatedFields,
            int preferencesInserted,
            Long workPlanId,
            Long followUpId,
            String message
    ) {}

    // ==================== 3. 事前·30 秒拨前/带看前极速战前简报 ====================
    public record BattleCardMember(
            String roleName,
            String stance,
            String keyFocus,
            String fearPoint
    ) {}

    public record BattleCardUnit(
            Long unitId,
            String projectName,
            String unitLabel,
            String layoutText,
            BigDecimal areaSqm,
            BigDecimal totalPrice,
            String pitchReason
    ) {}

    public record BattleCardResponse(
            Long opportunityId,
            String customerName,
            String phoneMasked,
            String stage,
            String oneLineStatus,
            int winProbabilityPct,
            String lastStuckPoint,
            List<BattleCardMember> decisionMakers,
            List<String> threeMustAskQuestions,
            List<String> redLinesDoNotMention,
            List<BattleCardUnit> recommendedUnits,
            String openingHook,
            String aiSource,
            LocalDateTime analyzedAt
    ) {}

    // ==================== 4. 首页·今日 AI 赚钱行动队列 ====================
    public record DailyActionItem(
            int rank,
            Long opportunityId,
            String customerName,
            String phoneMasked,
            String ownerUserName,
            String stage,
            String urgencyCode,
            String urgencyLabel,
            int winProbabilityPct,
            String whyNow,
            String actionGoal,
            String readyWechatScript,
            Integer protectionHoursLeft,
            int callCount,
            int wechatCount,
            boolean hasBattleCard
    ) {}

    public record DailyActionQueueResponse(
            String dateLabel,
            int totalActiveCustomers,
            String headlineSummary,
            List<DailyActionItem> items
    ) {}

    // ==================== 5. 客户专属《置业算价对比方案卡》可转发 ====================
    public record AdvisorProposalCardRequest(
            Integer downPaymentPct,
            Integer loanYears,
            Double annualRatePct
    ) {}

    public record ProposalCalcUnit(
            Long unitId,
            String projectName,
            String unitLabel,
            String layoutText,
            String orientation,
            BigDecimal areaSqm,
            BigDecimal totalPrice,
            BigDecimal unitPrice,
            BigDecimal downPaymentAmount,
            BigDecimal loanAmount,
            BigDecimal monthlyPayment,
            String pros,
            int fitScore
    ) {}

    public record AdvisorProposalCardResponse(
            Long opportunityId,
            String customerName,
            String advisorName,
            String headline,
            String tailoredPitch,
            List<String> competitorEdge,
            int downPaymentPct,
            int loanYears,
            double annualRatePct,
            List<ProposalCalcUnit> units,
            String wechatShareText,
            String aiSource
    ) {}

    // ==================== 6. 基于真实丢分录音的 AI 刁钻客户对练 ====================
    public record CallRoleplayTurn(
            String role,
            String content,
            Integer score,
            String coachTip
    ) {}

    public record CallRoleplayRequest(
            Long callId,
            Long opportunityId,
            Long sessionId,
            String advisorReply
    ) {}

    public record CallRoleplayResponse(
            Long sessionId,
            Long callId,
            Long opportunityId,
            String personaTitle,
            String scenarioBrief,
            String originalWeakQuote,
            String targetObjection,
            int roundNo,
            String buyerReply,
            int coachScore,
            boolean passed,
            List<String> coachGoodPoints,
            List<String> coachGaps,
            String championCounterScript,
            List<CallRoleplayTurn> history,
            String aiSource
    ) {}
}
