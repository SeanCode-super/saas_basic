package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_unit_hold_request")
public class ReUnitHoldRequestEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long unitId;
    private Long projectId;
    private Long opportunityId;
    private Long quoteVersionId;
    private Long applicantUserId;
    private String requestMode;
    private String requestStatus;
    private LocalDateTime requestedUntil;
    private LocalDateTime confirmedUntil;
    private String confirmEvidence;
    private Long confirmedBy;
    private Integer inventoryVersionAtReq;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getUnitId() { return unitId; }
    public void setUnitId(Long unitId) { this.unitId = unitId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getQuoteVersionId() { return quoteVersionId; }
    public void setQuoteVersionId(Long quoteVersionId) { this.quoteVersionId = quoteVersionId; }
    public Long getApplicantUserId() { return applicantUserId; }
    public void setApplicantUserId(Long applicantUserId) { this.applicantUserId = applicantUserId; }
    public String getRequestMode() { return requestMode; }
    public void setRequestMode(String requestMode) { this.requestMode = requestMode; }
    public String getRequestStatus() { return requestStatus; }
    public void setRequestStatus(String requestStatus) { this.requestStatus = requestStatus; }
    public LocalDateTime getRequestedUntil() { return requestedUntil; }
    public void setRequestedUntil(LocalDateTime requestedUntil) { this.requestedUntil = requestedUntil; }
    public LocalDateTime getConfirmedUntil() { return confirmedUntil; }
    public void setConfirmedUntil(LocalDateTime confirmedUntil) { this.confirmedUntil = confirmedUntil; }
    public String getConfirmEvidence() { return confirmEvidence; }
    public void setConfirmEvidence(String confirmEvidence) { this.confirmEvidence = confirmEvidence; }
    public Long getConfirmedBy() { return confirmedBy; }
    public void setConfirmedBy(Long confirmedBy) { this.confirmedBy = confirmedBy; }
    public Integer getInventoryVersionAtReq() { return inventoryVersionAtReq; }
    public void setInventoryVersionAtReq(Integer inventoryVersionAtReq) { this.inventoryVersionAtReq = inventoryVersionAtReq; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
