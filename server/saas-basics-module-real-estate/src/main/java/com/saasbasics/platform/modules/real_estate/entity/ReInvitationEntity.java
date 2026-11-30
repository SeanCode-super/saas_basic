package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_invitation")
public class ReInvitationEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private String visitKind;
    private String participantMemberIdsJson;
    private String selectedUnitLabelsJson;
    private String channel;
    private String purpose;
    private LocalDateTime candidateTime;
    private String location;
    private Long hostUserId;
    private String projectCode;
    private String exclusiveVenueCode;
    private String status;
    private String decisionReason;
    private LocalDateTime nextContactAt;
    private Long nextOwnerUserId;
    private Long appointmentChainId;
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
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public String getVisitKind() { return visitKind; }
    public void setVisitKind(String visitKind) { this.visitKind = visitKind; }
    public String getSelectedUnitLabelsJson() { return selectedUnitLabelsJson; }
    public void setSelectedUnitLabelsJson(String value) { this.selectedUnitLabelsJson = value; }
    public String getParticipantMemberIdsJson() { return participantMemberIdsJson; }
    public void setParticipantMemberIdsJson(String participantMemberIdsJson) { this.participantMemberIdsJson = participantMemberIdsJson; }
    public String getChannel() { return channel; }
    public void setChannel(String channel) { this.channel = channel; }
    public String getPurpose() { return purpose; }
    public void setPurpose(String purpose) { this.purpose = purpose; }
    public LocalDateTime getCandidateTime() { return candidateTime; }
    public void setCandidateTime(LocalDateTime candidateTime) { this.candidateTime = candidateTime; }
    public String getLocation() { return location; }
    public void setLocation(String location) { this.location = location; }
    public Long getHostUserId() { return hostUserId; }
    public void setHostUserId(Long hostUserId) { this.hostUserId = hostUserId; }
    public String getProjectCode() { return projectCode; }
    public void setProjectCode(String projectCode) { this.projectCode = projectCode; }
    public String getExclusiveVenueCode() { return exclusiveVenueCode; }
    public void setExclusiveVenueCode(String exclusiveVenueCode) { this.exclusiveVenueCode = exclusiveVenueCode; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getDecisionReason() { return decisionReason; }
    public void setDecisionReason(String decisionReason) { this.decisionReason = decisionReason; }
    public LocalDateTime getNextContactAt() { return nextContactAt; }
    public void setNextContactAt(LocalDateTime nextContactAt) { this.nextContactAt = nextContactAt; }
    public Long getNextOwnerUserId() { return nextOwnerUserId; }
    public void setNextOwnerUserId(Long nextOwnerUserId) { this.nextOwnerUserId = nextOwnerUserId; }
    public Long getAppointmentChainId() { return appointmentChainId; }
    public void setAppointmentChainId(Long appointmentChainId) { this.appointmentChainId = appointmentChainId; }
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
