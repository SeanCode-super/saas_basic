package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_visit_appointment")
public class ReVisitAppointmentEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long chainId;
    private Long opportunityId;
    private Long invitationId;
    private Long ownerUserId;
    private String ownerUserName;
    private Long hostUserId;
    private Long delegateUserId;
    private LocalDateTime delegateEndAt;
    private LocalDateTime recapGraceUntil;
    private String projectCode;
    private String exclusiveVenueCode;
    private LocalDateTime scheduledStartAt;
    private LocalDateTime scheduledEndAt;
    private String visitMode;
    private String participantMemberIdsJson;
    private String unitLabelsJson;
    private String status;
    private Long rescheduledFromId;
    private String rescheduleReason;
    private LocalDateTime actualStartAt;
    private LocalDateTime actualEndAt;
    private Integer actualAttendeeCount;
    private String feedbackItemsJson;
    private String pendingQuestionsJson;
    private String nextPromise;
    private Integer version;
    private LocalDateTime createdAt;
    private Long createdBy;
    private LocalDateTime updatedAt;
    private Long updatedBy;
    private Integer deleted;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getChainId() { return chainId; }
    public void setChainId(Long chainId) { this.chainId = chainId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getInvitationId() { return invitationId; }
    public void setInvitationId(Long invitationId) { this.invitationId = invitationId; }
    public Long getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(Long ownerUserId) { this.ownerUserId = ownerUserId; }
    public String getOwnerUserName() { return ownerUserName; }
    public void setOwnerUserName(String ownerUserName) { this.ownerUserName = ownerUserName; }
    public Long getHostUserId() { return hostUserId; }
    public void setHostUserId(Long hostUserId) { this.hostUserId = hostUserId; }
    public Long getDelegateUserId() { return delegateUserId; }
    public void setDelegateUserId(Long delegateUserId) { this.delegateUserId = delegateUserId; }
    public LocalDateTime getDelegateEndAt() { return delegateEndAt; }
    public void setDelegateEndAt(LocalDateTime delegateEndAt) { this.delegateEndAt = delegateEndAt; }
    public LocalDateTime getRecapGraceUntil() { return recapGraceUntil; }
    public void setRecapGraceUntil(LocalDateTime recapGraceUntil) { this.recapGraceUntil = recapGraceUntil; }
    public String getProjectCode() { return projectCode; }
    public void setProjectCode(String projectCode) { this.projectCode = projectCode; }
    public String getExclusiveVenueCode() { return exclusiveVenueCode; }
    public void setExclusiveVenueCode(String exclusiveVenueCode) { this.exclusiveVenueCode = exclusiveVenueCode; }
    public LocalDateTime getScheduledStartAt() { return scheduledStartAt; }
    public void setScheduledStartAt(LocalDateTime scheduledStartAt) { this.scheduledStartAt = scheduledStartAt; }
    public LocalDateTime getScheduledEndAt() { return scheduledEndAt; }
    public void setScheduledEndAt(LocalDateTime scheduledEndAt) { this.scheduledEndAt = scheduledEndAt; }
    public String getVisitMode() { return visitMode; }
    public void setVisitMode(String visitMode) { this.visitMode = visitMode; }
    public String getParticipantMemberIdsJson() { return participantMemberIdsJson; }
    public void setParticipantMemberIdsJson(String participantMemberIdsJson) { this.participantMemberIdsJson = participantMemberIdsJson; }
    public String getUnitLabelsJson() { return unitLabelsJson; }
    public void setUnitLabelsJson(String unitLabelsJson) { this.unitLabelsJson = unitLabelsJson; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Long getRescheduledFromId() { return rescheduledFromId; }
    public void setRescheduledFromId(Long rescheduledFromId) { this.rescheduledFromId = rescheduledFromId; }
    public String getRescheduleReason() { return rescheduleReason; }
    public void setRescheduleReason(String rescheduleReason) { this.rescheduleReason = rescheduleReason; }
    public LocalDateTime getActualStartAt() { return actualStartAt; }
    public void setActualStartAt(LocalDateTime actualStartAt) { this.actualStartAt = actualStartAt; }
    public LocalDateTime getActualEndAt() { return actualEndAt; }
    public void setActualEndAt(LocalDateTime actualEndAt) { this.actualEndAt = actualEndAt; }
    public Integer getActualAttendeeCount() { return actualAttendeeCount; }
    public void setActualAttendeeCount(Integer actualAttendeeCount) { this.actualAttendeeCount = actualAttendeeCount; }
    public String getFeedbackItemsJson() { return feedbackItemsJson; }
    public void setFeedbackItemsJson(String feedbackItemsJson) { this.feedbackItemsJson = feedbackItemsJson; }
    public String getPendingQuestionsJson() { return pendingQuestionsJson; }
    public void setPendingQuestionsJson(String pendingQuestionsJson) { this.pendingQuestionsJson = pendingQuestionsJson; }
    public String getNextPromise() { return nextPromise; }
    public void setNextPromise(String nextPromise) { this.nextPromise = nextPromise; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public Long getCreatedBy() { return createdBy; }
    public void setCreatedBy(Long createdBy) { this.createdBy = createdBy; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
    public Long getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(Long updatedBy) { this.updatedBy = updatedBy; }
    public Integer getDeleted() { return deleted; }
    public void setDeleted(Integer deleted) { this.deleted = deleted; }
}
