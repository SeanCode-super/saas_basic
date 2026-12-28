/** Match VisitRecordingResponse before accepting a microphone or pending audio upload. */
export interface CaptureConsent {
  id: number
  opportunityId: number
  visitAppointmentId: number
  consentConfirmed: boolean
  consentWithdrawn: boolean
  transcriptionStatus: string
}

export function recordingParticipants(names: string): string[] {
  const labels = names.split(/[,，、\n]/).map((s) => s.trim()).filter(Boolean)
  if (labels.length > 80 || labels.some((s) => s.length > 80)) return []
  return [...new Set(labels)]
}

export function canCapture(row: CaptureConsent | undefined, id: number, opportunityId: number, visit: number): boolean {
  return Boolean(row && id && row.id === id && row.opportunityId === opportunityId && row.visitAppointmentId === visit &&
    row.consentConfirmed === true && row.consentWithdrawn === false && row.transcriptionStatus === "AWAITING_AUDIO")
}
