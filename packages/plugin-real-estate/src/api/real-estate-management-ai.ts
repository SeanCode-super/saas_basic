import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import type { RagCitationItem } from "./real-estate-advisor-ai";
import { streamRealEstateSse, type RealEstateSseHandlers } from "./re-sse";

export interface LossDriverItem {
  category: string;
  label: string;
  count: number;
  sharePct: number;
  estimatedLostGmv: number;
  sampleCustomers: string[];
  rootCause: string;
  correctivePlaybook: string;
}

export interface LossAttributionResponse {
  periodMonth: string;
  scopeLabel: string;
  totalAnalyzedOpportunities: number;
  stalledOrLostCount: number;
  visitedNotSubscribedCount: number;
  atRiskGmv: number;
  unknownBudgetCount?: number;
  executiveDiagnosis: string;
  topDrivers: LossDriverItem[];
  managementActions: string[];
  ragCitations: RagCitationItem[];
  aiSource: string;
  analyzedAt?: string;
}

export interface RiskAlertItem {
  alertCode: string;
  riskType: string;
  severity: "HIGH" | "MEDIUM" | "LOW" | string;
  title: string;
  advisorName: string;
  targetLabel: string;
  evidence: string;
  suggestedAction: string;
  jumpPath?: string;
  targetId?: number;
}

export interface RiskRadarResponse {
  scopeLabel: string;
  healthScore: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  summaryHeadline: string;
  alerts: RiskAlertItem[];
  complianceCitations: RagCitationItem[];
  scannedAt?: string;
}

export interface BriefingGenerateRequest {
  deptId?: number;
  month?: string;
  briefingType?: "MORNING" | "EVENING" | "WEEKLY";
}

export interface ManagementBriefingResponse {
  id?: number;
  deptId?: number;
  deptName: string;
  briefingType: string;
  periodLabel: string;
  title: string;
  contentMarkdown: string;
  wecomBroadcastText: string;
  keyHighlights: string[];
  urgentTodos: string[];
  ragCitations: RagCitationItem[];
  aiSource: string;
  createdByName?: string;
  createdAt?: string;
}

export interface BriefingHistoryItem {
  id: number;
  deptId?: number;
  deptName: string;
  briefingType: string;
  periodLabel: string;
  title: string;
  aiSource: string;
  createdByName?: string;
  createdAt?: string;
}

export async function getReMgmtLossAttribution(params?: { deptId?: number; month?: string }): Promise<LossAttributionResponse> {
  const res = await http.get<ApiResponse<LossAttributionResponse>>("/real-estate/ai/management/loss-attribution", { params });
  return res.data.data;
}

export async function getReMgmtRiskRadar(params?: { deptId?: number }): Promise<RiskRadarResponse> {
  const res = await http.get<ApiResponse<RiskRadarResponse>>("/real-estate/ai/management/risk-radar", { params });
  return res.data.data;
}

export async function generateReMgmtBriefing(payload?: BriefingGenerateRequest): Promise<ManagementBriefingResponse> {
  const res = await http.post<ApiResponse<ManagementBriefingResponse>>("/real-estate/ai/management/briefing/generate", payload || {});
  return res.data.data;
}

export async function streamReMgmtBriefing(
  payload: BriefingGenerateRequest,
  handlers: RealEstateSseHandlers<ManagementBriefingResponse>,
  signal?: AbortSignal
): Promise<void> {
  await streamRealEstateSse<ManagementBriefingResponse>(
    "/api/real-estate/ai/management/briefing/stream",
    payload || {},
    handlers,
    signal
  );
}

export async function listReMgmtBriefingHistory(params?: { deptId?: number }): Promise<BriefingHistoryItem[]> {
  const res = await http.get<ApiResponse<BriefingHistoryItem[]>>("/real-estate/ai/management/briefing/history", { params });
  return res.data.data || [];
}

export async function getReMgmtBriefingDetail(id: number): Promise<ManagementBriefingResponse> {
  const res = await http.get<ApiResponse<ManagementBriefingResponse>>(`/real-estate/ai/management/briefing/${id}`);
  return res.data.data;
}
