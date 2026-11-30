package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_leave_delegation")
public class ReLeaveDelegationEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long applicantUserId;
    private LocalDateTime startAt;
    private LocalDateTime endAt;
    private String reason;
    private Long delegateUserId;
    private Integer recapGraceHours;
    private String affectedAppointmentIdsJson;
    private String affectedPlanIdsJson;
    private String status;
    private Long approvedBy;
    private LocalDateTime approvedAt;
    private LocalDateTime createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getApplicantUserId() { return applicantUserId; }
    public void setApplicantUserId(Long applicantUserId) { this.applicantUserId = applicantUserId; }
    public LocalDateTime getStartAt() { return startAt; }
    public void setStartAt(LocalDateTime startAt) { this.startAt = startAt; }
    public LocalDateTime getEndAt() { return endAt; }
    public void setEndAt(LocalDateTime endAt) { this.endAt = endAt; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public Long getDelegateUserId() { return delegateUserId; }
    public void setDelegateUserId(Long delegateUserId) { this.delegateUserId = delegateUserId; }
    public Integer getRecapGraceHours() { return recapGraceHours; }
    public void setRecapGraceHours(Integer recapGraceHours) { this.recapGraceHours = recapGraceHours; }
    public String getAffectedAppointmentIdsJson() { return affectedAppointmentIdsJson; }
    public void setAffectedAppointmentIdsJson(String affectedAppointmentIdsJson) { this.affectedAppointmentIdsJson = affectedAppointmentIdsJson; }
    public String getAffectedPlanIdsJson() { return affectedPlanIdsJson; }
    public void setAffectedPlanIdsJson(String affectedPlanIdsJson) { this.affectedPlanIdsJson = affectedPlanIdsJson; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Long getApprovedBy() { return approvedBy; }
    public void setApprovedBy(Long approvedBy) { this.approvedBy = approvedBy; }
    public LocalDateTime getApprovedAt() { return approvedAt; }
    public void setApprovedAt(LocalDateTime approvedAt) { this.approvedAt = approvedAt; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
