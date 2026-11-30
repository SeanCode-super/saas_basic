package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_cross_store_coop")
public class ReCrossStoreCoopEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Long orderId;
    private Long initiatorDeptId;
    private Long initiatorUserId;
    private Long partnerDeptId;
    private Long partnerUserId;
    private BigDecimal partnerSplitPct;
    private String coopStatus;
    private String disputeReason;
    private String adjudicationNote;
    private Long adjudicatedBy;
    private LocalDateTime expireAt;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getOrderId() { return orderId; }
    public void setOrderId(Long orderId) { this.orderId = orderId; }
    public Long getInitiatorDeptId() { return initiatorDeptId; }
    public void setInitiatorDeptId(Long initiatorDeptId) { this.initiatorDeptId = initiatorDeptId; }
    public Long getInitiatorUserId() { return initiatorUserId; }
    public void setInitiatorUserId(Long initiatorUserId) { this.initiatorUserId = initiatorUserId; }
    public Long getPartnerDeptId() { return partnerDeptId; }
    public void setPartnerDeptId(Long partnerDeptId) { this.partnerDeptId = partnerDeptId; }
    public Long getPartnerUserId() { return partnerUserId; }
    public void setPartnerUserId(Long partnerUserId) { this.partnerUserId = partnerUserId; }
    public BigDecimal getPartnerSplitPct() { return partnerSplitPct; }
    public void setPartnerSplitPct(BigDecimal partnerSplitPct) { this.partnerSplitPct = partnerSplitPct; }
    public String getCoopStatus() { return coopStatus; }
    public void setCoopStatus(String coopStatus) { this.coopStatus = coopStatus; }
    public String getDisputeReason() { return disputeReason; }
    public void setDisputeReason(String disputeReason) { this.disputeReason = disputeReason; }
    public String getAdjudicationNote() { return adjudicationNote; }
    public void setAdjudicationNote(String adjudicationNote) { this.adjudicationNote = adjudicationNote; }
    public Long getAdjudicatedBy() { return adjudicatedBy; }
    public void setAdjudicatedBy(Long adjudicatedBy) { this.adjudicatedBy = adjudicatedBy; }
    public LocalDateTime getExpireAt() { return expireAt; }
    public void setExpireAt(LocalDateTime expireAt) { this.expireAt = expireAt; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
