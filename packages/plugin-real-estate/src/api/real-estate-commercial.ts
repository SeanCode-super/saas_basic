import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";

export interface LinkedUnitBrief {
  unitId: number;
  buildingCode: string;
  unitLabel: string;
  floorNo?: number;
  areaSqm?: number;
  totalPrice?: number;
  unitStatus: string;
}

export interface ProjectFloorPlanItem {
  id: number;
  projectId: number;
  projectName: string;
  layoutCode: string;
  layoutName: string;
  roomStructure: string;
  bedrooms: number;
  areaSqm?: number;
  orientation?: string;
  efficiencyRate?: number;
  balconyCount: number;
  priceMin?: number;
  priceMax?: number;
  highlights: string[];
  imageUrl?: string;
  aiPitchScript?: string;
  isMainLayout: boolean;
  sortOrder: number;
  totalUnitCount: number;
  availableUnitCount: number;
  availableUnits: LinkedUnitBrief[];
}

export interface FloorPlanSavePayload {
  layoutCode: string;
  layoutName: string;
  roomStructure: string;
  bedrooms?: number;
  areaSqm?: number;
  orientation?: string;
  efficiencyRate?: number;
  balconyCount?: number;
  priceMin?: number;
  priceMax?: number;
  highlights?: string[];
  imageUrl?: string;
  aiPitchScript?: string;
  isMainLayout?: boolean;
  sortOrder?: number;
}

export interface FloorPlanAiParseResult {
  layoutCode?: string | null;
  layoutName?: string | null;
  roomStructure?: string | null;
  bedrooms?: number | null;
  areaSqm?: number | null;
  orientation?: string | null;
  efficiencyRate?: number | null;
  balconyCount?: number | null;
  highlights: string[];
  aiPitchScript?: string | null;
  modelUsed?: string | null;
}

export interface VisitorRadarItem {
  id: number;
  shareToken: string;
  opportunityId: number;
  opportunityTitle: string;
  advisorUserId: number;
  visitorLabel: string;
  eventType: string;
  unitId?: number;
  unitLabel?: string;
  floorPlanName?: string;
  staySeconds: number;
  detailText: string;
  createdAt: string;
}

export interface OpportunityBatchImportRow {
  customerSalutation: string;
  mobile?: string;
  title?: string;
  budgetMin?: number;
  budgetMax?: number;
  originChannel?: string;
  purpose?: string;
  notes?: string;
  toPool?: boolean;
}

export interface OpportunityBatchImportResponse {
  totalRows: number;
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  results: Array<{
    rowIndex: number;
    customerSalutation: string;
    status: "IMPORTED" | "SKIPPED" | "FAILED";
    opportunityId?: number;
    opportunityCode?: string;
    message: string;
  }>;
}

export interface HandoverLogItem {
  id: number;
  fromUserId: number;
  fromUserName: string;
  toUserId: number;
  toUserName: string;
  operatorUserId: number;
  reason: string;
  opportunityCount: number;
  planCount: number;
  visitCount: number;
  createdAt: string;
}

export interface IntegrationChannelItem {
  id: number;
  channelType: string;
  channelName: string;
  webhookUrl?: string;
  webhookSecret?: string;
  enabled: boolean;
  autoAssignMode: string;
  notifyEvents: string[];
  lastTriggeredAt?: string;
  lastStatus?: string;
  lastMessage?: string;
}

export interface IntegrationTestResult {
  success: boolean;
  channelType: string;
  message: string;
  createdOpportunityId?: number;
  createdOpportunityCode?: string;
}

export async function listProjectFloorPlans(projectId: number): Promise<ProjectFloorPlanItem[]> {
  const res = await http.get<ApiResponse<ProjectFloorPlanItem[]>>(`/real-estate/projects/${projectId}/floor-plans`);
  return res.data.data || [];
}

export async function createProjectFloorPlan(projectId: number, payload: FloorPlanSavePayload): Promise<ProjectFloorPlanItem> {
  const res = await http.post<ApiResponse<ProjectFloorPlanItem>>(`/real-estate/projects/${projectId}/floor-plans`, payload);
  return res.data.data;
}

export async function updateProjectFloorPlan(
  projectId: number,
  id: number,
  payload: FloorPlanSavePayload
): Promise<ProjectFloorPlanItem> {
  const res = await http.put<ApiResponse<ProjectFloorPlanItem>>(`/real-estate/projects/${projectId}/floor-plans/${id}`, payload);
  return res.data.data;
}

export async function deleteProjectFloorPlan(projectId: number, id: number): Promise<boolean> {
  const res = await http.delete<ApiResponse<boolean>>(`/real-estate/projects/${projectId}/floor-plans/${id}`);
  return Boolean(res.data.data);
}

export async function uploadFloorPlanImage(projectId: number, id: number, file: File): Promise<ProjectFloorPlanItem> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await http.post<ApiResponse<ProjectFloorPlanItem>>(
    `/real-estate/projects/${projectId}/floor-plans/${id}/upload-image`,
    fd,
    { headers: { "Content-Type": "multipart/form-data" } }
  );
  return res.data.data;
}

export async function aiParseFloorPlanImage(projectId: number, file: File): Promise<FloorPlanAiParseResult> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await http.post<ApiResponse<FloorPlanAiParseResult>>(
    `/real-estate/projects/${projectId}/floor-plans/ai-parse`,
    fd,
    { headers: { "Content-Type": "multipart/form-data" }, timeout: 60000 }
  );
  return res.data.data;
}

export async function listRecentVisitorRadar(opportunityId?: number, limit = 15): Promise<VisitorRadarItem[]> {
  const res = await http.get<ApiResponse<VisitorRadarItem[]>>("/real-estate/radar/recent", {
    params: { opportunityId, limit }
  });
  return res.data.data || [];
}

export async function pingPublicShareRadar(
  token: string,
  payload: {
    phoneLast4?: string;
    eventType: string;
    unitId?: number;
    unitLabel?: string;
    floorPlanName?: string;
    staySeconds?: number;
    detailText?: string;
  }
): Promise<boolean> {
  const res = await http.post<ApiResponse<boolean>>(`/public/real-estate/shares/${encodeURIComponent(token)}/radar`, payload);
  return Boolean(res.data.data);
}

export async function batchImportOpportunities(payload: {
  rows: OpportunityBatchImportRow[];
  skipDuplicate?: boolean;
  defaultToPool?: boolean;
}): Promise<OpportunityBatchImportResponse> {
  const res = await http.post<ApiResponse<OpportunityBatchImportResponse>>(
    "/real-estate/opportunities/batch-import",
    payload,
    { timeout: 60000 }
  );
  return res.data.data;
}

export async function batchHandoverOpportunities(payload: {
  fromUserId: number;
  toUserId: number;
  opportunityIds?: number[];
  reason: string;
}): Promise<HandoverLogItem> {
  const res = await http.post<ApiResponse<HandoverLogItem>>("/real-estate/opportunities/batch-handover", payload);
  return res.data.data;
}

export async function listHandoverLogs(): Promise<HandoverLogItem[]> {
  const res = await http.get<ApiResponse<HandoverLogItem[]>>("/real-estate/opportunities/handover-logs");
  return res.data.data || [];
}

export async function listIntegrationChannels(): Promise<IntegrationChannelItem[]> {
  const res = await http.get<ApiResponse<IntegrationChannelItem[]>>("/real-estate/integrations/channels");
  return res.data.data || [];
}

export async function updateIntegrationChannel(
  channelType: string,
  payload: {
    channelName?: string;
    webhookUrl?: string;
    webhookSecret?: string;
    enabled?: boolean;
    autoAssignMode?: string;
    notifyEvents?: string[];
  }
): Promise<IntegrationChannelItem> {
  const res = await http.put<ApiResponse<IntegrationChannelItem>>(
    `/real-estate/integrations/channels/${encodeURIComponent(channelType)}`,
    payload
  );
  return res.data.data;
}

export async function testIntegrationChannel(channelType: string): Promise<IntegrationTestResult> {
  const res = await http.post<ApiResponse<IntegrationTestResult>>(
    `/real-estate/integrations/channels/${encodeURIComponent(channelType)}/test`
  );
  return res.data.data;
}

export interface PublicFloorPlanView {
  id: number;
  projectId: number;
  projectName: string;
  city?: string;
  district?: string;
  address?: string;
  layoutCode: string;
  layoutName: string;
  roomStructure: string;
  bedrooms: number;
  areaSqm?: number;
  orientation?: string;
  efficiencyRate?: number;
  balconyCount: number;
  priceMin?: number;
  priceMax?: number;
  highlights: string[];
  imageUrl?: string;
  aiPitchScript?: string;
  availableUnitCount: number;
  advisorUserId?: number;
  advisorName: string;
  disclaimerText: string;
}

export interface PublicFloorPlanInquiryResult {
  submitted: boolean;
  message: string;
  opportunityCode?: string;
  assignedAdvisorName?: string;
}

export interface LatestShareLink {
  shareToken: string;
  expiresAt?: string;
}

export async function issueFloorPlanPoster(projectId: number, floorPlanId: number) {
  const res = await http.post<ApiResponse<{ posterToken: string; expiresAt: string }>>(
    `/real-estate/projects/${projectId}/floor-plans/${floorPlanId}/poster`
  );
  if (!res.data.data?.posterToken) throw new Error("未生成预约链接，请重试");
  return res.data.data;
}

export async function getPublicFloorPlan(floorPlanId: number, posterToken?: string): Promise<PublicFloorPlanView> {
  const res = await http.get<ApiResponse<PublicFloorPlanView>>(
    `/public/real-estate/floor-plans/${floorPlanId}`,
    { params: posterToken ? { posterToken } : undefined }
  );
  return res.data.data;
}

export async function submitPublicFloorPlanInquiry(
  floorPlanId: number,
  payload: {
    customerName: string;
    mobile: string;
    visitDate?: string;
    remark?: string;
    posterToken?: string;
  }
): Promise<PublicFloorPlanInquiryResult> {
  const res = await http.post<ApiResponse<PublicFloorPlanInquiryResult>>(
    `/public/real-estate/floor-plans/${floorPlanId}/inquire`,
    payload
  );
  return res.data.data;
}

export async function getLatestOpportunityShare(opportunityId: number): Promise<LatestShareLink | null> {
  const res = await http.get<ApiResponse<LatestShareLink | null>>(
    `/real-estate/opportunities/${opportunityId}/latest-share`
  );
  return res.data.data || null;
}
