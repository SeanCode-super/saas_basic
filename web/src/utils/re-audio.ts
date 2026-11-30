import { http } from "@/api/http";

export interface CaptureVisit {
  id: number;
  projectCode?: string;
  scheduledStartAt: string;
  unitLabels: string[];
  participants: string[];
}
export interface RecordingSegment {
  startSec: number;
  endSec: number;
  speakerLabel: string;
  linkedMemberId?: number;
  unitLabel?: string;
  content: string;
}
export interface VisitRecording {
  id: number;
  visitAppointmentId: number;
  durationSeconds: number;
  transcriptionStatus: string;
  audioFileRef?: string;
  consentWithdrawn: boolean;
  failureNote?: string;
  segments: RecordingSegment[];
}
export const recordingStatus: Record<string, string> = {
  AWAITING_AUDIO: "待上传原声", QUEUED: "等待转写", TRANSCRIBING: "正在转写", AWAITING_REVIEW: "待顾问核对",
  FAILED: "转写失败", CONFIRMED: "已确认入档", CONSENT_WITHDRAWN: "已撤回", LEGACY_REVIEW: "旧记录，来源待核"
};
export async function captureCapability(id: number) {
  return (await http.get<{data: {enabled: boolean; reason?: string; visits: CaptureVisit[]}}>(
    `/real-estate/opportunities/${id}/recording-capability`)).data.data;
}
export async function startCapture(opportunityId: number, visitAppointmentId: number, consentParticipants: string[], captureKey: string) {
  return (await http.post<{data: VisitRecording}>("/real-estate/visit-recordings", {
    opportunityId, visitAppointmentId, consentConfirmed: true, consentParticipants, captureKey
  })).data.data;
}
export async function uploadVisitClip(id: number, clip: Blob, duration: number) {
  const form = new FormData();
  form.append("file", clip, "visit-audio");
  form.append("durationSeconds", String(duration));
  await http.post(`/real-estate/visit-recordings/${id}/audio`, form, { timeout: 120000 });
}
export async function playVisitClip(id: number) {
  return (await http.get<Blob>(`/real-estate/visit-recordings/${id}/audio`, { responseType: "blob" })).data;
}
export async function reviewClip(id: number, action: "confirm" | "retry" | "withdraw-consent", body?: unknown) {
  await http.post(`/real-estate/visit-recordings/${id}/${action}`, body);
}
