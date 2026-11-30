package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_ai_recap_draft")
public class ReAiRecapDraftEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Long visitAppointmentId;
    private Long authorUserId;
    private String inputMode;
    private Integer recordingConsentVerified;
    private String rawTranscript;
    private String extractedJson;
    private String editedJson;
    private String modelId;
    private String promptVersion;
    private String runNo;
    private String status;
    private LocalDateTime confirmedAt;
    private Long confirmedFollowUpId;
    private String idempotencyKey;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getVisitAppointmentId() { return visitAppointmentId; }
    public void setVisitAppointmentId(Long visitAppointmentId) { this.visitAppointmentId = visitAppointmentId; }
    public Long getAuthorUserId() { return authorUserId; }
    public void setAuthorUserId(Long authorUserId) { this.authorUserId = authorUserId; }
    public String getInputMode() { return inputMode; }
    public void setInputMode(String inputMode) { this.inputMode = inputMode; }
    public Integer getRecordingConsentVerified() { return recordingConsentVerified; }
    public void setRecordingConsentVerified(Integer recordingConsentVerified) { this.recordingConsentVerified = recordingConsentVerified; }
    public String getRawTranscript() { return rawTranscript; }
    public void setRawTranscript(String rawTranscript) { this.rawTranscript = rawTranscript; }
    public String getExtractedJson() { return extractedJson; }
    public void setExtractedJson(String extractedJson) { this.extractedJson = extractedJson; }
    public String getEditedJson() { return editedJson; }
    public void setEditedJson(String editedJson) { this.editedJson = editedJson; }
    public String getModelId() { return modelId; }
    public void setModelId(String modelId) { this.modelId = modelId; }
    public String getPromptVersion() { return promptVersion; }
    public void setPromptVersion(String promptVersion) { this.promptVersion = promptVersion; }
    public String getRunNo() { return runNo; }
    public void setRunNo(String runNo) { this.runNo = runNo; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public LocalDateTime getConfirmedAt() { return confirmedAt; }
    public void setConfirmedAt(LocalDateTime confirmedAt) { this.confirmedAt = confirmedAt; }
    public Long getConfirmedFollowUpId() { return confirmedFollowUpId; }
    public void setConfirmedFollowUpId(Long confirmedFollowUpId) { this.confirmedFollowUpId = confirmedFollowUpId; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
