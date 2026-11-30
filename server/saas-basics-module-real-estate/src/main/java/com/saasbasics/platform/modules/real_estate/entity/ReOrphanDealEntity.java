package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_orphan_deal")
public class ReOrphanDealEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long projectId;
    private String externalDealRef;
    private String buyerMaskedName;
    private String unitLabel;
    private BigDecimal dealAmount;
    private Long claimUserId;
    private Long claimOpportunityId;
    private String claimEvidence;
    private String claimStatus;
    private Long approvedBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public String getExternalDealRef() { return externalDealRef; }
    public void setExternalDealRef(String externalDealRef) { this.externalDealRef = externalDealRef; }
    public String getBuyerMaskedName() { return buyerMaskedName; }
    public void setBuyerMaskedName(String buyerMaskedName) { this.buyerMaskedName = buyerMaskedName; }
    public String getUnitLabel() { return unitLabel; }
    public void setUnitLabel(String unitLabel) { this.unitLabel = unitLabel; }
    public BigDecimal getDealAmount() { return dealAmount; }
    public void setDealAmount(BigDecimal dealAmount) { this.dealAmount = dealAmount; }
    public Long getClaimUserId() { return claimUserId; }
    public void setClaimUserId(Long claimUserId) { this.claimUserId = claimUserId; }
    public Long getClaimOpportunityId() { return claimOpportunityId; }
    public void setClaimOpportunityId(Long claimOpportunityId) { this.claimOpportunityId = claimOpportunityId; }
    public String getClaimEvidence() { return claimEvidence; }
    public void setClaimEvidence(String claimEvidence) { this.claimEvidence = claimEvidence; }
    public String getClaimStatus() { return claimStatus; }
    public void setClaimStatus(String claimStatus) { this.claimStatus = claimStatus; }
    public Long getApprovedBy() { return approvedBy; }
    public void setApprovedBy(Long approvedBy) { this.approvedBy = approvedBy; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
