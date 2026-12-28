import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";

export interface WorkphoneConfigDto {
  providerMode: "EC_DUAL_SYNC" | "CUSTOM_WORKPHONE" | "WECOM_DIRECT" | string;
  ecEnabled: boolean;
  ecCorpId: string;
  ecAppId: string;
  ecAppSecretMasked: string;
  ecApiBaseUrl: string;
  webhookSecret: string;
  dualForwardEnabled: boolean;
  dualForwardUrl: string;
  validCallMinSeconds: number;
  autoWriteFollowup: boolean;
  riskKeywords: string[];
  lastSyncAt?: string;
  ecWebhookUrl: string;
  callWebhookUrl: string;
  wechatWebhookUrl: string;
}

export interface WorkphoneConfigUpdateInput {
  providerMode?: string;
  ecEnabled?: boolean;
  ecCorpId?: string;
  ecAppId?: string;
  ecAppSecret?: string;
  ecApiBaseUrl?: string;
  webhookSecret?: string;
  dualForwardEnabled?: boolean;
  dualForwardUrl?: string;
  validCallMinSeconds?: number;
  autoWriteFollowup?: boolean;
  riskKeywords?: string[];
}

export interface WorkphoneDeviceDto {
  id: number;
  deviceCode: string;
  deviceModel: string;
  workPhone: string;
  wechatId: string;
  wechatNickname: string;
  ecUserId: string;
  boundUserId?: number;
  boundUserName: string;
  boundDeptName: string;
  deviceStatus: string;
  lastHeartbeatAt?: string;
  remark: string;
  callCount: number;
  wechatCount: number;
}

export interface WorkphoneDeviceSaveInput {
  id?: number;
  deviceCode: string;
  deviceModel?: string;
  workPhone?: string;
  wechatId?: string;
  wechatNickname?: string;
  ecUserId?: string;
  boundUserId?: number;
  deviceStatus?: string;
  remark?: string;
}

export interface CallRecordDto {
  id: number;
  externalCallId: string;
  sourceChannel: string;
  sceneType?: "CALL" | "VISIT_ONSITE" | "NEGOTIATION" | string;
  projectName?: string;
  opportunityId?: number;
  customerName: string;
  customerPhoneMasked: string;
  advisorUserId?: number;
  advisorName: string;
  deviceCode: string;
  workPhone: string;
  direction: "OUTBOUND" | "INBOUND" | string;
  connectStatus: string;
  durationSec: number;
  validCall: boolean;
  recordingUrl: string;
  transcriptText: string;
  aiSummary: string;
  riskFlag: boolean;
  riskReason: string;
  dualForwarded: boolean;
  autoFollowupWritten: boolean;
  startedAt?: string;
}

export interface PagedCallRecordsResponse {
  totalCalls: number;
  connectedCalls: number;
  validCalls: number;
  totalDurationSec: number;
  riskCallCount: number;
  validCallMinSeconds: number;
  total: number;
  page: number;
  size: number;
  items: CallRecordDto[];
}

export interface WechatMessageDto {
  id: number;
  externalMsgId: string;
  sourceChannel: string;
  opportunityId?: number;
  customerName: string;
  customerWechatId: string;
  customerWechatNick: string;
  customerPhoneMasked: string;
  advisorUserId?: number;
  advisorName: string;
  workWechatId: string;
  deviceCode: string;
  senderRole: "ADVISOR" | "CUSTOMER" | string;
  msgType: string;
  contentText: string;
  mediaUrl: string;
  recalled: boolean;
  riskFlag: boolean;
  riskReason: string;
  dualForwarded: boolean;
  sentAt?: string;
}

export interface PagedWechatMessagesResponse {
  totalMessages: number;
  riskMessageCount: number;
  recalledCount: number;
  total: number;
  page: number;
  size: number;
  items: WechatMessageDto[];
}

export interface AdvisorCommStatDto {
  advisorUserId: number;
  advisorName: string;
  deptName: string;
  deviceCode: string;
  workPhone: string;
  wechatNickname: string;
  totalCalls: number;
  connectedCalls: number;
  validCalls: number;
  totalDurationSec: number;
  wechatMsgCount: number;
  riskCount: number;
}

export interface CustomerCommTimelineResponse {
  opportunityId: number;
  customerName: string;
  validCallMinSeconds: number;
  totalCalls: number;
  validCalls: number;
  totalDurationSec: number;
  totalWechatMsgs: number;
  riskCount: number;
  calls: CallRecordDto[];
  wechatMessages: WechatMessageDto[];
}

export interface EcSyncResult {
  success: boolean;
  mode: string;
  syncedCalls: number;
  syncedWechatMsgs: number;
  riskAlertsTriggered: number;
  dualForwardActive: boolean;
  message: string;
  detail: Record<string, unknown>;
}

export function resolveWorkphoneAudioUrl(recordingUrl?: string): string {
  if (!recordingUrl) return "";
  if (/^https?:\/\//i.test(recordingUrl)) return recordingUrl;
  const apiBase = "/api";
  let resolved = recordingUrl.startsWith("/api/")
    ? (apiBase.endsWith("/api") && apiBase.length > 4 ? `${apiBase.slice(0, -4)}${recordingUrl}` : recordingUrl)
    : `${apiBase}${recordingUrl.startsWith("/") ? "" : "/"}${recordingUrl}`;
  if (resolved.includes("/api/real-estate/workphone/calls/") && resolved.endsWith("/audio") && !resolved.includes("token=")) {
    const token = typeof window !== "undefined" ? window.localStorage.getItem("sb-access-token") : null;
    if (token) {
      resolved += `${resolved.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;
    }
  }
  return resolved;
}

export async function getWorkphoneConfig(): Promise<WorkphoneConfigDto> {
  const res = await http.get<ApiResponse<WorkphoneConfigDto>>("/real-estate/workphone/config");
  return res.data.data;
}

export async function updateWorkphoneConfig(payload: WorkphoneConfigUpdateInput): Promise<WorkphoneConfigDto> {
  const res = await http.put<ApiResponse<WorkphoneConfigDto>>("/real-estate/workphone/config", payload);
  return res.data.data;
}

export async function listWorkphoneDevices(keyword?: string): Promise<WorkphoneDeviceDto[]> {
  const res = await http.get<ApiResponse<WorkphoneDeviceDto[]>>("/real-estate/workphone/devices", {
    params: keyword ? { keyword } : undefined
  });
  return res.data.data ?? [];
}

export async function saveWorkphoneDevice(payload: WorkphoneDeviceSaveInput): Promise<WorkphoneDeviceDto> {
  const res = await http.post<ApiResponse<WorkphoneDeviceDto>>("/real-estate/workphone/devices", payload);
  return res.data.data;
}

export async function handoverWorkphoneDevice(
  deviceId: number,
  payload: { targetUserId: number; transferOpportunities?: boolean; remark?: string }
): Promise<{ deviceId: number; deviceCode: string; previousUserName: string; newUserName: string; transferredOpportunityCount: number }> {
  const res = await http.post(`/real-estate/workphone/devices/${deviceId}/handover`, payload);
  return res.data.data;
}

export async function listWorkphoneCallsPaged(params: {
  opportunityId?: number;
  advisorUserId?: number;
  filterType?: string;
  sceneType?: string;
  keyword?: string;
  page?: number;
  size?: number;
}): Promise<PagedCallRecordsResponse> {
  const res = await http.get<ApiResponse<PagedCallRecordsResponse>>("/real-estate/workphone/calls/paged", { params });
  return res.data.data;
}

export async function recordWorkphoneCall(payload: {
  opportunityId?: number;
  sceneType?: string;
  projectName?: string;
  customerName?: string;
  customerPhone?: string;
  durationSec: number;
  direction?: string;
  connectStatus?: string;
  transcriptText?: string;
  sourceChannel?: string;
}): Promise<CallRecordDto> {
  const res = await http.post<ApiResponse<CallRecordDto>>("/real-estate/workphone/calls", payload);
  return res.data.data;
}

export async function uploadWorkphoneCallAudio(formData: FormData): Promise<CallRecordDto> {
  const res = await http.post<ApiResponse<CallRecordDto>>("/real-estate/workphone/calls/upload-audio", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 90000
  });
  return res.data.data;
}

export async function transcribeWorkphoneCall(callId: number): Promise<CallRecordDto> {
  const res = await http.post<ApiResponse<CallRecordDto>>(`/real-estate/workphone/calls/${callId}/transcribe`, undefined, {
    timeout: 90000
  });
  return res.data.data;
}

export async function listWorkphoneWechatPaged(params: {
  opportunityId?: number;
  advisorUserId?: number;
  filterType?: string;
  keyword?: string;
  page?: number;
  size?: number;
}): Promise<PagedWechatMessagesResponse> {
  const res = await http.get<ApiResponse<PagedWechatMessagesResponse>>("/real-estate/workphone/wechat/paged", { params });
  return res.data.data;
}

export async function importBatchWorkphoneWechat(payload: {
  opportunityId?: number;
  rawChatText: string;
  sourceChannel?: string;
}): Promise<WechatMessageDto[]> {
  const res = await http.post<ApiResponse<WechatMessageDto[]>>("/real-estate/workphone/wechat/import-batch", payload);
  return res.data.data ?? [];
}

export async function uploadWechatScreenshot(formData: FormData): Promise<WechatMessageDto[]> {
  const res = await http.post<ApiResponse<WechatMessageDto[]>>(
    "/real-estate/workphone/wechat/upload-screenshot",
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 90000
    }
  );
  return res.data.data ?? [];
}

export async function listAdvisorWorkphoneStats(): Promise<AdvisorCommStatDto[]> {
  const res = await http.get<ApiResponse<AdvisorCommStatDto[]>>("/real-estate/workphone/stats/advisors");
  return res.data.data ?? [];
}

export async function getCustomerWorkphoneTimeline(opportunityId: number): Promise<CustomerCommTimelineResponse> {
  const res = await http.get<ApiResponse<CustomerCommTimelineResponse>>(
    `/real-estate/workphone/opportunities/${opportunityId}/timeline`
  );
  return res.data.data;
}

export async function triggerEcDualSync(payload?: {
  opportunityId?: number;
  scenario?: "STANDARD" | "RISK_DEMO";
}): Promise<EcSyncResult> {
  const res = await http.post<ApiResponse<EcSyncResult>>("/real-estate/workphone/ec/sync", payload ?? {});
  return res.data.data;
}
