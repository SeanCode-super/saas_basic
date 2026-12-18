import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";

export interface ChannelRoiRow {
  id: number;
  budgetMonth: string;
  channelCode: string;
  channelName: string;
  platformName: string;
  monthlySpend: number;
  totalLeads: number;
  ecSyncedLeads: number;
  costPerLead: number;
  connectRatePct: number;
  validCallRatePct: number;
  highIntentRatePct: number;
  visitCount: number;
  dealCount: number;
  costPerDeal: number;
  aiDecision: string;
  aiDecisionType: "success" | "warning" | "danger" | string;
  aiReason: string;
  remark: string;
}

export interface FeedRoiDashboardResponse {
  budgetMonth: string;
  totalMonthlySpend: number;
  totalLeads: number;
  avgCostPerLead: number;
  totalDeals: number;
  avgCostPerDeal: number;
  overallConversionPct: number;
  targetConversionPct: number;
  projectedExtraDeals: number;
  aiExecutiveSummary: string;
  channels: ChannelRoiRow[];
}

export interface AdvisorHorseRaceRank {
  advisorUserId: number;
  advisorName: string;
  deptName: string;
  totalCalls: number;
  validCalls: number;
  validRatePct: number;
  avgDurationSec: number;
  activeLeads: number;
  horseScore: number;
  tag: string;
}

export interface GoldenRescueLeadItem {
  opportunityId: number;
  opportunityCode: string;
  customerName: string;
  phoneMasked: string;
  sourceChannel: string;
  ownerUserId?: number;
  ownerUserName: string;
  createdAt?: string;
  elapsedMinutes: number;
  callAttempts: number;
  maxCallDurationSec: number;
  rescueStatus: string;
  urgencyLevel: "CRITICAL" | "HIGH" | "NORMAL" | string;
  recommendedAdvisorId?: number;
  recommendedAdvisorName: string;
  recommendedReason: string;
  aiIcebreakerWechat: string;
  aiIcebreakerSms: string;
}

export interface GoldenRescueResponse {
  totalAtRisk: number;
  criticalOver5Min: number;
  zeroCallCount: number;
  shortCallCount: number;
  aiSummary: string;
  horseRaceRanking: AdvisorHorseRaceRank[];
  rescueLeads: GoldenRescueLeadItem[];
}

export interface GradedLeadItem {
  opportunityId: number;
  opportunityCode: string;
  customerName: string;
  phoneMasked: string;
  stage: string;
  ownerUserName: string;
  sourceLabel: string;
  grade: "A+" | "A" | "B" | "C" | string;
  gradeLabel: string;
  aiScore: number;
  callCount: number;
  validCallCount: number;
  totalDurationSec: number;
  wechatMsgCount: number;
  hasRiskAlert: boolean;
  buyingSignals: string[];
  evidenceSnippet: string;
  recommendedAction: string;
  closingScript: string;
}

export interface AiIntentGradingResponse {
  totalScanned: number;
  aPlusCount: number;
  aCount: number;
  bCount: number;
  cCount: number;
  aiSummary: string;
  items: GradedLeadItem[];
}

export interface DormantWakeupItem {
  opportunityId: number;
  opportunityCode: string;
  customerName: string;
  phoneMasked: string;
  ownerUserName: string;
  stage: string;
  dormantDays: number;
  matchScore: number;
  memoryAnchor: string;
  wakeupHookReason: string;
  aiWakeupWechatScript: string;
}

export interface DormantWakeupResponse {
  triggerType: string;
  triggerLabel: string;
  projectName: string;
  hookDetail: string;
  matchedCount: number;
  estimatedValueHint: string;
  leads: DormantWakeupItem[];
}

export async function getFeedRoiDashboard(month?: string): Promise<FeedRoiDashboardResponse> {
  const res = await http.get<ApiResponse<FeedRoiDashboardResponse>>("/real-estate/ai/feed/roi", {
    params: month ? { month } : undefined
  });
  return res.data.data;
}

export async function saveAdChannelBudget(payload: {
  budgetMonth?: string;
  channelCode?: string;
  channelName: string;
  platformName?: string;
  monthlySpend: number;
  reportedLeads: number;
  remark?: string;
}): Promise<FeedRoiDashboardResponse> {
  const res = await http.post<ApiResponse<FeedRoiDashboardResponse>>("/real-estate/ai/feed/roi/budgets", payload);
  return res.data.data;
}

export async function getGoldenRescueRadar(): Promise<GoldenRescueResponse> {
  const res = await http.get<ApiResponse<GoldenRescueResponse>>("/real-estate/ai/feed/golden-rescue");
  return res.data.data;
}

export async function rescueReassignLead(
  opportunityId: number,
  targetUserId: number
): Promise<{ opportunityId: number; customerName: string; previousOwnerName: string; newOwnerName: string; icebreakerScript: string }> {
  const res = await http.post(`/real-estate/ai/feed/golden-rescue/${opportunityId}/reassign`, { targetUserId });
  return res.data.data;
}

export async function getAiIntentGrading(): Promise<AiIntentGradingResponse> {
  const res = await http.get<ApiResponse<AiIntentGradingResponse>>("/real-estate/ai/feed/intent-grading");
  return res.data.data;
}

export async function getDormantWakeupCandidates(params: {
  triggerType?: string;
  projectName?: string;
  hookDetail?: string;
}): Promise<DormantWakeupResponse> {
  const res = await http.get<ApiResponse<DormantWakeupResponse>>("/real-estate/ai/feed/dormant-wakeup", { params });
  return res.data.data;
}

export async function dispatchDormantWakeupTasks(payload: {
  opportunityIds: number[];
  triggerLabel?: string;
  projectName?: string;
  hookDetail?: string;
}): Promise<{ dispatchedCount: number; message: string }> {
  const res = await http.post("/real-estate/ai/feed/dormant-wakeup/dispatch", payload);
  return res.data.data;
}

export interface SopCheckItem {
  key: string;
  title: string;
  passed: boolean;
  score: number;
  maxScore: number;
  comment: string;
}

export interface RewriteComparison {
  issueTag: string;
  weakQuote: string;
  championRewrite: string;
}

export interface LongitudinalCallPoint {
  callId: number;
  sequenceNo: number;
  startedAt?: string;
  durationSec: number;
  customerIntentScore: number;
  sentimentLabel: string;
  keyShift: string;
}

export interface DecisionMakerStance {
  roleName: string;
  stance: string;
  keyFocus: string;
  concern: string;
}

export interface CallDeepAnalysisResponse {
  callId: number;
  opportunityId?: number;
  sceneType?: "CALL" | "VISIT_ONSITE" | "NEGOTIATION" | string;
  sceneLabel?: string;
  projectName?: string;
  customerName: string;
  customerPhoneMasked: string;
  advisorName: string;
  durationSec: number;
  recordingUrl: string;
  startedAt?: string;
  overallAdvisorScore: number;
  advisorTalkPct: number;
  customerTalkPct: number;
  talkBalanceLabel: string;
  advisorSopChecks: SopCheckItem[];
  championRewrites: RewriteComparison[];
  customerSentimentTrajectory: string;
  customerIntentScore: number;
  customerHiddenObjections: string[];
  extractedProfileTags: string[];
  decisionMakerStances?: DecisionMakerStance[];
  onsiteUnitFeedback?: string[];
  nextWinningMove: string;
  longitudinalTrendLabel: string;
  longitudinalPoints: LongitudinalCallPoint[];
  aiSource?: string;
}

export interface ObjectionFreqItem {
  objectionName: string;
  hitCount: number;
  sharePct: number;
  aiCounterStrategy: string;
}

export interface ChampionQuoteItem {
  callId: number;
  advisorName: string;
  scenarioTag: string;
  quoteText: string;
  callScore: number;
}

export interface AdvisorCoachingRow {
  advisorUserId: number;
  advisorName: string;
  analyzedCalls: number;
  avgSopScore: number;
  avgTalkPct: number;
  topStrength: string;
  biggestWeakness: string;
  coachingAdvice: string;
}

export interface TeamCallPlaybookResponse {
  totalCallsAnalyzed: number;
  avgAdvisorScore: number;
  avgAdvisorTalkPct: number;
  aiPlaybookSummary: string;
  topObjections: ObjectionFreqItem[];
  championQuotes: ChampionQuoteItem[];
  advisorCoachingBoard: AdvisorCoachingRow[];
}

export async function getCallDeepAnalysis(callId: number, refresh = false): Promise<CallDeepAnalysisResponse> {
  const res = await http.get<ApiResponse<CallDeepAnalysisResponse>>(`/real-estate/ai/feed/calls/${callId}/deep-analysis`, {
    params: refresh ? { refresh: true } : undefined,
    timeout: 90000
  });
  return res.data.data;
}

export async function getTeamCallPlaybook(): Promise<TeamCallPlaybookResponse> {
  const res = await http.get<ApiResponse<TeamCallPlaybookResponse>>("/real-estate/ai/feed/calls/team-playbook");
  return res.data.data;
}

export interface PlaybookEntry {
  scenario: string;
  championScript: string;
}

export interface SopWeights {
  hook: number;
  budget: number;
  decisionChain: number;
  objection: number;
  closingInvite: number;
}

export interface AiAnalysisProfileDto {
  profileName: string;
  activeModelHint: string;
  systemRolePrompt: string;
  sopWeights: SopWeights;
  companyPlaybook: PlaybookEntry[];
  forbiddenRedlines: string[];
  strictJsonSchemaEnabled: boolean;
  compiledSystemPromptPreview: string;
}

export interface JourneyNodeHealth {
  nodeKey: string;
  nodeLabel: string;
  status: "HEALTHY" | "WARNING" | "RISK" | "PENDING" | string;
  metricSummary: string;
  detail: string;
}

export interface CustomerFullJourneyAnalysisResponse {
  opportunityId: number;
  opportunityCode: string;
  customerName: string;
  phoneMasked: string;
  ownerUserName: string;
  originLabel: string;
  stage: string;
  stageLabel: string;
  currentSituationVerdict: string;
  winProbabilityPct: number;
  journeyHealthScore: number;
  aiSource: string;
  appliedProfileName: string;
  sixStageHealth: JourneyNodeHealth[];
  currentBiggestBottleneck: string;
  keyFactsSummary: string[];
  next24hActionPlan: string[];
  matchedPlaybookScenario: string;
  tailoredWechatScript: string;
}

export async function getAiAnalysisProfile(): Promise<AiAnalysisProfileDto> {
  const res = await http.get<ApiResponse<AiAnalysisProfileDto>>("/real-estate/ai/standards/profile");
  return res.data.data;
}

export async function updateAiAnalysisProfile(payload: Partial<AiAnalysisProfileDto>): Promise<AiAnalysisProfileDto> {
  const res = await http.put<ApiResponse<AiAnalysisProfileDto>>("/real-estate/ai/standards/profile", payload);
  return res.data.data;
}

export async function analyzeCustomerFullJourney(opportunityId: number, refresh = false): Promise<CustomerFullJourneyAnalysisResponse> {
  const res = await http.get<ApiResponse<CustomerFullJourneyAnalysisResponse>>(
    `/real-estate/ai/standards/opportunities/${opportunityId}/full-journey-analysis`,
    { params: refresh ? { refresh: true } : undefined, timeout: 90000 }
  );
  return res.data.data;
}

export interface VisitConversionLeadItem {
  opportunityId: number;
  opportunityCode: string;
  customerName: string;
  phoneMasked: string;
  ownerUserName: string;
  stage: string;
  contactTouches: number;
  visitPriorityScore: number;
  blockerType: string;
  blockerLabel: string;
  blockerEvidence: string;
  recommendedVisitHook: string;
  tailoredInviteWechatScript: string;
}

export interface VisitConversionResponse {
  totalNotVisitedActive: number;
  readyToPushCount: number;
  blockerTimeCount: number;
  blockerDefenseCount: number;
  blockerFamilyCount: number;
  blockerBudgetCount: number;
  aiSummary: string;
  leads: VisitConversionLeadItem[];
}

export async function getVisitConversionRadar(): Promise<VisitConversionResponse> {
  const res = await http.get<ApiResponse<VisitConversionResponse>>("/real-estate/ai/feed/visit-conversion");
  return res.data.data;
}

export interface PerAudioStageSummary {
  callId: number;
  sequenceNo: number;
  sceneType: "CALL" | "VISIT_ONSITE" | "NEGOTIATION" | string;
  sceneLabel: string;
  projectName: string;
  advisorName: string;
  durationSec: number;
  recordingUrl: string;
  startedAt?: string;
  advisorScore: number;
  customerIntentScore: number;
  advisorTalkPct: number;
  customerTalkPct: number;
  keyTakeaway: string;
  topObjection: string;
  aiSource: string;
  hasPersistedDeepAnalysis: boolean;
}

export interface CustomerAudioSynthesisResponse {
  opportunityId: number;
  customerName: string;
  phoneMasked: string;
  ownerUserName: string;
  stage: string;
  totalAudios: number;
  callCount: number;
  visitOnsiteCount: number;
  negotiationCount: number;
  wechatMsgCount: number;
  totalDurationSec: number;
  aiSource: string;
  analyzedAt?: string;
  dealWinProbabilityPct: number;
  evolutionStory: string;
  wechatInteractionSummary?: string;
  contradictionsAndTruths: string[];
  unifiedDecisionMap: DecisionMakerStance[];
  consistentAdvisorGaps: string[];
  closingBattlePlan: string[];
  mergedWechatScript: string;
  individualAudios: PerAudioStageSummary[];
}

export interface CustomerAudioGroupSummaryItem {
  opportunityId: number;
  customerName: string;
  phoneMasked: string;
  ownerUserName: string;
  totalAudios: number;
  callCount: number;
  visitOnsiteCount: number;
  negotiationCount: number;
  wechatMsgCount: number;
  totalDurationSec: number;
  latestStartedAt?: string;
  hasSynthesis: boolean;
  synthesisAiSource: string;
}

export async function listCustomerAudioGroups(): Promise<CustomerAudioGroupSummaryItem[]> {
  const res = await http.get<ApiResponse<CustomerAudioGroupSummaryItem[]>>("/real-estate/ai/feed/customers/audio-groups");
  return res.data.data ?? [];
}

export async function getCustomerAudioSynthesis(
  opportunityId: number,
  refresh = false
): Promise<CustomerAudioSynthesisResponse> {
  const res = await http.get<ApiResponse<CustomerAudioSynthesisResponse>>(
    `/real-estate/ai/feed/opportunities/${opportunityId}/audio-synthesis`,
    { params: refresh ? { refresh: true } : undefined, timeout: 90000 }
  );
  return res.data.data;
}
