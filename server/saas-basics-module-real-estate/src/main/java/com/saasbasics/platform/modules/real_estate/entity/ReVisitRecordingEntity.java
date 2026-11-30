package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_visit_recording")
public class ReVisitRecordingEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Long visitAppointmentId;
    private Long recorderUserId;
    private String audioFileRef;
    private Integer durationSeconds;
    private Integer consentConfirmed;
    private Integer consentWithdrawn;
    private String transcriptSegmentsJson;
    private String transcriptionStatus;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    private String captureKey;
    private String consentParticipantsJson;
    private String audioKeyCipher;
    private String audioMime;
    private String audioDigest;
    private String attemptToken;
    private String failureNote;
    private Long confirmedFollowUpId;

    public String getCaptureKey() { return captureKey; }
    public void setCaptureKey(String value) { this.captureKey = value; }
    public String getConsentParticipantsJson() { return consentParticipantsJson; }
    public void setConsentParticipantsJson(String value) { this.consentParticipantsJson = value; }
    public String getAudioKeyCipher() { return audioKeyCipher; }
    public void setAudioKeyCipher(String value) { this.audioKeyCipher = value; }
    public String getAudioMime() { return audioMime; }
    public void setAudioMime(String value) { this.audioMime = value; }
    public String getAudioDigest() { return audioDigest; }
    public void setAudioDigest(String value) { this.audioDigest = value; }
    public String getAttemptToken() { return attemptToken; }
    public void setAttemptToken(String value) { this.attemptToken = value; }
    public String getFailureNote() { return failureNote; }
    public void setFailureNote(String value) { this.failureNote = value; }
    public Long getConfirmedFollowUpId() { return confirmedFollowUpId; }
    public void setConfirmedFollowUpId(Long value) { this.confirmedFollowUpId = value; }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getVisitAppointmentId() { return visitAppointmentId; }
    public void setVisitAppointmentId(Long visitAppointmentId) { this.visitAppointmentId = visitAppointmentId; }
    public Long getRecorderUserId() { return recorderUserId; }
    public void setRecorderUserId(Long recorderUserId) { this.recorderUserId = recorderUserId; }
    public String getAudioFileRef() { return audioFileRef; }
    public void setAudioFileRef(String audioFileRef) { this.audioFileRef = audioFileRef; }
    public Integer getDurationSeconds() { return durationSeconds; }
    public void setDurationSeconds(Integer durationSeconds) { this.durationSeconds = durationSeconds; }
    public Integer getConsentConfirmed() { return consentConfirmed; }
    public void setConsentConfirmed(Integer consentConfirmed) { this.consentConfirmed = consentConfirmed; }
    public Integer getConsentWithdrawn() { return consentWithdrawn; }
    public void setConsentWithdrawn(Integer consentWithdrawn) { this.consentWithdrawn = consentWithdrawn; }
    public String getTranscriptSegmentsJson() { return transcriptSegmentsJson; }
    public void setTranscriptSegmentsJson(String transcriptSegmentsJson) { this.transcriptSegmentsJson = transcriptSegmentsJson; }
    public String getTranscriptionStatus() { return transcriptionStatus; }
    public void setTranscriptionStatus(String transcriptionStatus) { this.transcriptionStatus = transcriptionStatus; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
