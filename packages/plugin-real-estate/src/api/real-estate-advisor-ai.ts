import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import { streamRealEstateSse, type RealEstateSseHandlers } from "./re-sse";

export interface RagCitationItem {
  citationNo: number;
  docName: string;
  kbName: string;
  pageNo: number;
  sectionTitle: string;
  excerpt: string;
  score: number;
}

export interface KnowledgeStatusResponse {
  ready: boolean;
  kbId?: number;
  kbCode: string;
  kbName: string;
  docCount: number;
  chunkCount: number;
  message: string;
}

export interface ReplyOption {
  styleKey: string;
  styleLabel: string;
  strategyTip: string;
  script: string;
}

export interface ReplyCopilotResponse {
  logId?: number;
  opportunityId?: number;
  customerName: string;
  scene: string;
  customerMessage: string;
  customerSubtext: string;
  doNotSay: string;
  replies: ReplyOption[];
  competitorCounterCard: string[];
  aiSource: string;
  ragCitations?: RagCitationItem[];
}

export interface CrmSyncPreferenceCandidate {
  proposerLabel: string;
  category: string;
  requirementLevel: string;
  content: string;
}

export interface CrmSyncWorkPlanCandidate {
  title: string;
  taskType: string;
  planDate: string;
  scheduledStartAt: string;
  priority: string;
}

export interface CrmSyncPreviewResponse {
  opportunityId: number;
  customerName: string;
  currentBudgetMin?: number;
  currentBudgetMax?: number;
  suggestedBudgetMin?: number;
  suggestedBudgetMax?: number;
  suggestedDownPaymentMax?: number;
  suggestedMonthlyPayMax?: number;
  suggestedPaymentMethod: string;
  suggestedIntentLevel: number;
  suggestedIntentBasis: string;
  suggestedBlockersText: string;
  suggestedCompetingProjects: string[];
  suggestedNextAction: string;
  suggestedNextActionDueAt: string;
  newPreferences: CrmSyncPreferenceCandidate[];
  suggestedWorkPlan: CrmSyncWorkPlanCandidate;
  suggestedFollowUpSummary: string;
  aiSource: string;
}

export interface CrmSyncApplyRequest {
  budgetMin?: number | null;
  budgetMax?: number | null;
  downPaymentMax?: number | null;
  monthlyPayMax?: number | null;
  paymentMethod?: string;
  intentLevel?: number;
  intentBasis?: string;
  blockersText?: string;
  competingProjects?: string[];
  nextAction?: string;
  nextActionDueAt?: string;
  preferences?: CrmSyncPreferenceCandidate[];
  createWorkPlan?: boolean;
  workPlan?: CrmSyncWorkPlanCandidate;
  writeFollowUp?: boolean;
  followUpSummary?: string;
}

export interface CrmSyncApplyResponse {
  opportunityId: number;
  updatedFields: string[];
  preferencesInserted: number;
  workPlanId?: number;
  followUpId?: number;
  message: string;
}

export interface BattleCardMember {
  roleName: string;
  stance: string;
  keyFocus: string;
  fearPoint: string;
}

export interface BattleCardUnit {
  unitId: number;
  projectName: string;
  unitLabel: string;
  layoutText: string;
  areaSqm?: number;
  totalPrice?: number;
  pitchReason: string;
}

export interface BattleCardResponse {
  opportunityId: number;
  customerName: string;
  phoneMasked: string;
  stage: string;
  oneLineStatus: string;
  winProbabilityPct: number;
  lastStuckPoint: string;
  decisionMakers: BattleCardMember[];
  threeMustAskQuestions: string[];
  redLinesDoNotMention: string[];
  recommendedUnits: BattleCardUnit[];
  openingHook: string;
  aiSource: string;
  analyzedAt?: string;
}

export interface DailyActionItem {
  rank: number;
  opportunityId: number;
  customerName: string;
  phoneMasked: string;
  ownerUserName: string;
  stage: string;
  urgencyCode: string;
  urgencyLabel: string;
  winProbabilityPct: number;
  whyNow: string;
  actionGoal: string;
  readyWechatScript: string;
  protectionHoursLeft?: number | null;
  callCount: number;
  wechatCount: number;
  hasBattleCard: boolean;
}

export interface DailyActionQueueResponse {
  dateLabel: string;
  totalActiveCustomers: number;
  headlineSummary: string;
  items: DailyActionItem[];
}

export interface ProposalCalcUnit {
  unitId: number;
  projectName: string;
  unitLabel: string;
  layoutText: string;
  orientation: string;
  areaSqm?: number;
  totalPrice: number;
  unitPrice?: number;
  downPaymentAmount: number;
  loanAmount: number;
  monthlyPayment: number;
  pros: string;
  fitScore: number;
}

export interface AdvisorProposalCardResponse {
  opportunityId: number;
  customerName: string;
  advisorName: string;
  headline: string;
  tailoredPitch: string;
  competitorEdge: string[];
  downPaymentPct: number;
  loanYears: number;
  annualRatePct: number;
  units: ProposalCalcUnit[];
  wechatShareText: string;
  aiSource: string;
}

export interface CallRoleplayTurn {
  role: "buyer" | "advisor" | string;
  content: string;
  score?: number | null;
  coachTip?: string | null;
}

export interface CallRoleplayResponse {
  sessionId: number;
  callId?: number;
  opportunityId?: number;
  personaTitle: string;
  scenarioBrief: string;
  originalWeakQuote: string;
  targetObjection: string;
  roundNo: number;
  buyerReply: string;
  coachScore: number;
  passed: boolean;
  coachGoodPoints: string[];
  coachGaps: string[];
  championCounterScript: string;
  history: CallRoleplayTurn[];
  aiSource: string;
  ragCitations?: RagCitationItem[];
}

export interface AgentMatchedUnit {
  unitId: number;
  projectId: number;
  projectCode: string;
  projectName: string;
  unitLabel: string;
  layoutText: string;
  areaSqm?: number;
  totalPrice?: number;
  downPaymentEstimate?: number;
  monthlyEstimate?: number;
  matchReason: string;
}

export interface AgentActionProposal {
  actionId: string;
  toolType: string;
  title: string;
  summary: string;
  selected: boolean;
  riskLevel: string;
  params: Record<string, any>;
}

export interface AgentPlanResponse {
  planId?: number;
  instruction: string;
  intentSummary: string;
  resolvedOpportunityId?: number;
  resolvedCustomerName: string;
  willCreateNewCustomer: boolean;
  matchedUnits: AgentMatchedUnit[];
  actions: AgentActionProposal[];
  draftWechatReply: string;
  ragCitations: RagCitationItem[];
  aiSource: string;
}

export interface AgentActionReceipt {
  actionId: string;
  toolType: string;
  status: "SUCCESS" | "SKIPPED" | "FAILED" | string;
  message: string;
  targetId?: number;
  jumpPath?: string;
}

export interface AgentExecuteResponse {
  planId?: number;
  opportunityId?: number;
  succeededCount: number;
  failedCount: number;
  skippedCount: number;
  receipts: AgentActionReceipt[];
  summary: string;
}

export interface AgentHistoryItem {
  planId: number;
  opportunityId?: number;
  instruction: string;
  status: string;
  aiSource: string;
  createdAt?: string;
  executedAt?: string;
}

export async function runAdvisorReplyCopilot(payload: {
  opportunityId?: number;
  customerMessage: string;
  scene?: string;
}): Promise<ReplyCopilotResponse> {
  const res = await http.post<ApiResponse<ReplyCopilotResponse>>("/real-estate/ai/advisor/reply-copilot", payload, {
    timeout: 90000
  });
  return res.data.data;
}

export async function runAdvisorReplyCopilotScreenshot(formData: FormData): Promise<ReplyCopilotResponse> {
  const res = await http.post<ApiResponse<ReplyCopilotResponse>>(
    "/real-estate/ai/advisor/reply-copilot/screenshot",
    formData,
    { headers: { "Content-Type": "multipart/form-data" }, timeout: 90000 }
  );
  return res.data.data;
}

export async function previewAdvisorCrmSync(opportunityId: number): Promise<CrmSyncPreviewResponse> {
  const res = await http.get<ApiResponse<CrmSyncPreviewResponse>>(
    `/real-estate/ai/advisor/opportunities/${opportunityId}/crm-sync-preview`,
    { timeout: 90000 }
  );
  return res.data.data;
}

export async function applyAdvisorCrmSync(
  opportunityId: number,
  payload: CrmSyncApplyRequest
): Promise<CrmSyncApplyResponse> {
  const res = await http.post<ApiResponse<CrmSyncApplyResponse>>(
    `/real-estate/ai/advisor/opportunities/${opportunityId}/crm-sync-apply`,
    payload,
    { timeout: 30000 }
  );
  return res.data.data;
}

export async function getAdvisorBattleCard(opportunityId: number, refresh = false): Promise<BattleCardResponse> {
  const res = await http.get<ApiResponse<BattleCardResponse>>(
    `/real-estate/ai/advisor/opportunities/${opportunityId}/battle-card`,
    { params: refresh ? { refresh: true } : undefined, timeout: 90000 }
  );
  return res.data.data;
}

export async function getAdvisorDailyActions(): Promise<DailyActionQueueResponse> {
  const res = await http.get<ApiResponse<DailyActionQueueResponse>>("/real-estate/ai/advisor/daily-actions");
  return res.data.data;
}

export async function generateAdvisorProposalCard(
  opportunityId: number,
  payload?: { downPaymentPct?: number; loanYears?: number; annualRatePct?: number }
): Promise<AdvisorProposalCardResponse> {
  const res = await http.post<ApiResponse<AdvisorProposalCardResponse>>(
    `/real-estate/ai/advisor/opportunities/${opportunityId}/proposal-card`,
    payload || {},
    { timeout: 90000 }
  );
  return res.data.data;
}

export async function runAdvisorCallRoleplay(payload: {
  callId?: number;
  opportunityId?: number;
  sessionId?: number;
  advisorReply?: string;
}): Promise<CallRoleplayResponse> {
  const res = await http.post<ApiResponse<CallRoleplayResponse>>(
    "/real-estate/ai/advisor/call-roleplay",
    payload,
    { timeout: 90000 }
  );
  return res.data.data;
}

export async function streamAdvisorReplyCopilot(
  payload: { opportunityId?: number; customerMessage: string; scene?: string },
  handlers: RealEstateSseHandlers<ReplyCopilotResponse>,
  signal?: AbortSignal
): Promise<void> {
  await streamRealEstateSse<ReplyCopilotResponse>(
    "/api/real-estate/ai/advisor/reply-copilot/stream",
    payload,
    handlers,
    signal
  );
}

export async function planAdvisorAgent(payload: {
  instruction: string;
  opportunityId?: number;
}): Promise<AgentPlanResponse> {
  const res = await http.post<ApiResponse<AgentPlanResponse>>(
    "/real-estate/ai/advisor/agent/plan",
    payload,
    { timeout: 90000 }
  );
  return res.data.data;
}

export async function executeAdvisorAgent(payload: {
  planId?: number;
  opportunityId?: number;
  actions: Array<{ actionId: string; toolType: string; selected: boolean; params: Record<string, any> }>;
}): Promise<AgentExecuteResponse> {
  const res = await http.post<ApiResponse<AgentExecuteResponse>>(
    "/real-estate/ai/advisor/agent/execute",
    payload,
    { timeout: 45000 }
  );
  return res.data.data;
}

export async function listAdvisorAgentHistory(): Promise<AgentHistoryItem[]> {
  const res = await http.get<ApiResponse<AgentHistoryItem[]>>("/real-estate/ai/advisor/agent/history");
  return res.data.data || [];
}

export async function getReKnowledgeStatus(): Promise<KnowledgeStatusResponse> {
  const res = await http.get<ApiResponse<KnowledgeStatusResponse>>("/real-estate/ai/advisor/knowledge/status");
  return res.data.data;
}

export async function syncReKnowledgeBase(): Promise<KnowledgeStatusResponse> {
  const res = await http.post<ApiResponse<KnowledgeStatusResponse>>("/real-estate/ai/advisor/knowledge/sync");
  return res.data.data;
}

export async function searchReKnowledge(q: string, topK = 4): Promise<RagCitationItem[]> {
  const res = await http.get<ApiResponse<RagCitationItem[]>>("/real-estate/ai/advisor/knowledge/search", {
    params: { q, topK }
  });
  return res.data.data || [];
}
