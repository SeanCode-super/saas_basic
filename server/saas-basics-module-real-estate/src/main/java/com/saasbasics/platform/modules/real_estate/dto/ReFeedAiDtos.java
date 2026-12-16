package com.saasbasics.platform.modules.real_estate.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 信息流 AI 提转化闭环四大引擎 DTO：
 * 1. 信息流渠道 ROI 与线索质量 AI 归因
 * 2. 黄金 5 分钟首呼抢救与 AI 破冰钩子
 * 3. AI 听录音/读微信自动 A+ 必成客分级与销冠赛马配客
 * 4. 沉睡老客 AI 二次淘金唤醒引擎
 */
public final class ReFeedAiDtos {

    private ReFeedAiDtos() {}

    // --- Engine 1: 信息流渠道 ROI 归因 ---
    public record AdChannelBudgetSaveRequest(
            String budgetMonth,
            String channelCode,
            String channelName,
            String platformName,
            BigDecimal monthlySpend,
            Integer reportedLeads,
            String remark
    ) {}

    public record ChannelRoiRow(
            Long id,
            String budgetMonth,
            String channelCode,
            String channelName,
            String platformName,
            BigDecimal monthlySpend,
            int totalLeads,
            int ecSyncedLeads,
            BigDecimal costPerLead,
            double connectRatePct,
            double validCallRatePct,
            double highIntentRatePct,
            int visitCount,
            int dealCount,
            BigDecimal costPerDeal,
            String aiDecision,
            String aiDecisionType,
            String aiReason,
            String remark
    ) {}

    public record FeedRoiDashboardResponse(
            String budgetMonth,
            BigDecimal totalMonthlySpend,
            int totalLeads,
            BigDecimal avgCostPerLead,
            int totalDeals,
            BigDecimal avgCostPerDeal,
            double overallConversionPct,
            double targetConversionPct,
            int projectedExtraDeals,
            String aiExecutiveSummary,
            List<ChannelRoiRow> channels
    ) {}

    // --- Engine 2: 黄金 5 分钟首呼抢救 + AI 赛马配客 ---
    public record AdvisorHorseRaceRank(
            Long advisorUserId,
            String advisorName,
            String deptName,
            int totalCalls,
            int validCalls,
            double validRatePct,
            int avgDurationSec,
            int activeLeads,
            int horseScore,
            String tag
    ) {}

    public record GoldenRescueLeadItem(
            Long opportunityId,
            String opportunityCode,
            String customerName,
            String phoneMasked,
            String sourceChannel,
            Long ownerUserId,
            String ownerUserName,
            LocalDateTime createdAt,
            long elapsedMinutes,
            int callAttempts,
            int maxCallDurationSec,
            String rescueStatus,
            String urgencyLevel,
            Long recommendedAdvisorId,
            String recommendedAdvisorName,
            String recommendedReason,
            String aiIcebreakerWechat,
            String aiIcebreakerSms
    ) {}

    public record GoldenRescueResponse(
            int totalAtRisk,
            int criticalOver5Min,
            int zeroCallCount,
            int shortCallCount,
            String aiSummary,
            List<AdvisorHorseRaceRank> horseRaceRanking,
            List<GoldenRescueLeadItem> rescueLeads
    ) {}

    public record RescueReassignReceipt(
            Long opportunityId,
            String customerName,
            String previousOwnerName,
            String newOwnerName,
            String icebreakerScript
    ) {}

    // --- Engine 3: AI 听录音 / 读微信自动 A+ 必成客分级 ---
    public record GradedLeadItem(
            Long opportunityId,
            String opportunityCode,
            String customerName,
            String phoneMasked,
            String stage,
            String ownerUserName,
            String sourceLabel,
            String grade,
            String gradeLabel,
            int aiScore,
            int callCount,
            int validCallCount,
            int totalDurationSec,
            int wechatMsgCount,
            boolean hasRiskAlert,
            List<String> buyingSignals,
            String evidenceSnippet,
            String recommendedAction,
            String closingScript
    ) {}

    public record AiIntentGradingResponse(
            int totalScanned,
            int aPlusCount,
            int aCount,
            int bCount,
            int cCount,
            String aiSummary,
            List<GradedLeadItem> items
    ) {}

    // --- Engine 4: 沉睡老客 AI 二次淘金唤醒 ---
    public record DormantWakeupItem(
            Long opportunityId,
            String opportunityCode,
            String customerName,
            String phoneMasked,
            String ownerUserName,
            String stage,
            int dormantDays,
            int matchScore,
            String memoryAnchor,
            String wakeupHookReason,
            String aiWakeupWechatScript
    ) {}

    public record DormantWakeupResponse(
            String triggerType,
            String triggerLabel,
            String projectName,
            String hookDetail,
            int matchedCount,
            String estimatedValueHint,
            List<DormantWakeupItem> leads
    ) {}

    public record DormantWakeupDispatchRequest(
            List<Long> opportunityIds,
            String triggerLabel,
            String projectName,
            String hookDetail
    ) {}

    public record DormantWakeupDispatchReceipt(
            int dispatchedCount,
            String message
    ) {}

    // --- Engine 5: AI 双向录音深度解剖（顾问侧 + 客户侧 + 纵向多通演变）与团队销冠基因库 ---
    public record SopCheckItem(
            String key,
            String title,
            boolean passed,
            int score,
            int maxScore,
            String comment
    ) {}

    public record RewriteComparison(
            String issueTag,
            String weakQuote,
            String championRewrite
    ) {}

    public record LongitudinalCallPoint(
            Long callId,
            int sequenceNo,
            LocalDateTime startedAt,
            int durationSec,
            int customerIntentScore,
            String sentimentLabel,
            String keyShift
    ) {}

    public record DecisionMakerStance(
            String roleName,
            String stance,
            String keyFocus,
            String concern
    ) {}

    public record CallDeepAnalysisResponse(
            Long callId,
            Long opportunityId,
            String sceneType,
            String sceneLabel,
            String projectName,
            String customerName,
            String customerPhoneMasked,
            String advisorName,
            int durationSec,
            String recordingUrl,
            LocalDateTime startedAt,
            int overallAdvisorScore,
            int advisorTalkPct,
            int customerTalkPct,
            String talkBalanceLabel,
            List<SopCheckItem> advisorSopChecks,
            List<RewriteComparison> championRewrites,
            String customerSentimentTrajectory,
            int customerIntentScore,
            List<String> customerHiddenObjections,
            List<String> extractedProfileTags,
            List<DecisionMakerStance> decisionMakerStances,
            List<String> onsiteUnitFeedback,
            String nextWinningMove,
            String longitudinalTrendLabel,
            List<LongitudinalCallPoint> longitudinalPoints,
            String aiSource
    ) {}

    public record ObjectionFreqItem(
            String objectionName,
            int hitCount,
            double sharePct,
            String aiCounterStrategy
    ) {}

    public record ChampionQuoteItem(
            Long callId,
            String advisorName,
            String scenarioTag,
            String quoteText,
            int callScore
    ) {}

    public record AdvisorCoachingRow(
            Long advisorUserId,
            String advisorName,
            int analyzedCalls,
            int avgSopScore,
            int avgTalkPct,
            String topStrength,
            String biggestWeakness,
            String coachingAdvice
    ) {}

    public record TeamCallPlaybookResponse(
            int totalCallsAnalyzed,
            int avgAdvisorScore,
            int avgAdvisorTalkPct,
            String aiPlaybookSummary,
            List<ObjectionFreqItem> topObjections,
            List<ChampionQuoteItem> championQuotes,
            List<AdvisorCoachingRow> advisorCoachingBoard
    ) {}

    // --- Engine 6: AI 邀约带看攻坚引擎（真实把客户约出来完成带看） ---
    public record VisitConversionLeadItem(
            Long opportunityId,
            String opportunityCode,
            String customerName,
            String phoneMasked,
            String ownerUserName,
            String stage,
            int contactTouches,
            int visitPriorityScore,
            String blockerType,
            String blockerLabel,
            String blockerEvidence,
            String recommendedVisitHook,
            String tailoredInviteWechatScript
    ) {}

    public record VisitConversionResponse(
            int totalNotVisitedActive,
            int readyToPushCount,
            int blockerTimeCount,
            int blockerDefenseCount,
            int blockerFamilyCount,
            int blockerBudgetCount,
            String aiSummary,
            List<VisitConversionLeadItem> leads
    ) {}

    // --- Engine 7: 以客户为中心的多阶段录音（电话 + 带看 + 谈单）逐一剖析 + 跨阶段合并研判 ---
    public record PerAudioStageSummary(
            Long callId,
            int sequenceNo,
            String sceneType,
            String sceneLabel,
            String projectName,
            String advisorName,
            int durationSec,
            String recordingUrl,
            LocalDateTime startedAt,
            int advisorScore,
            int customerIntentScore,
            int advisorTalkPct,
            int customerTalkPct,
            String keyTakeaway,
            String topObjection,
            String aiSource,
            boolean hasPersistedDeepAnalysis
    ) {}

    public record CustomerAudioSynthesisResponse(
            Long opportunityId,
            String customerName,
            String phoneMasked,
            String ownerUserName,
            String stage,
            int totalAudios,
            int callCount,
            int visitOnsiteCount,
            int negotiationCount,
            int wechatMsgCount,
            int totalDurationSec,
            String aiSource,
            LocalDateTime analyzedAt,
            int dealWinProbabilityPct,
            String evolutionStory,
            String wechatInteractionSummary,
            List<String> contradictionsAndTruths,
            List<DecisionMakerStance> unifiedDecisionMap,
            List<String> consistentAdvisorGaps,
            List<String> closingBattlePlan,
            String mergedWechatScript,
            List<PerAudioStageSummary> individualAudios
    ) {}

    public record CustomerAudioGroupSummaryItem(
            Long opportunityId,
            String customerName,
            String phoneMasked,
            String ownerUserName,
            int totalAudios,
            int callCount,
            int visitOnsiteCount,
            int negotiationCount,
            int wechatMsgCount,
            int totalDurationSec,
            LocalDateTime latestStartedAt,
            boolean hasSynthesis,
            String synthesisAiSource
    ) {}
}
