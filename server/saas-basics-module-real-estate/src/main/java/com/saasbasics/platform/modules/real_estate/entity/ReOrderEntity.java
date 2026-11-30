package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@TableName("biz_re_order")
public class ReOrderEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long commissionSchemeId;
    public Long getCommissionSchemeId(){return commissionSchemeId;}
    public void setCommissionSchemeId(Long value){commissionSchemeId=value;}
    private Long tenantId;
    private String orderNo;
    private Long opportunityId;
    private Long projectId;
    private Long unitId;
    private Long quoteId;
    private Long ownerUserId;
    private Long ownerDeptId;
    @com.baomidou.mybatisplus.annotation.TableField(updateStrategy=com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
    private Long pendingAmendmentId;
    public Long getPendingAmendmentId() {return pendingAmendmentId;}
    public void setPendingAmendmentId(Long value) {pendingAmendmentId=value;}
    private String saleMode;
    private String receivingLegalEntity;
    private String buyerInfoJson;
    private String complianceMaterialsJson;
    private String complianceMissingJson;
    private String paymentMethod;
    private BigDecimal agreedTotalPrice;
    private String currency;
    private String orderStatus;
    private LocalDate signDeadline;
    private String mortgageStage;
    @com.baomidou.mybatisplus.annotation.TableField(updateStrategy=com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
    private Long swapTargetUnitId;
    @com.baomidou.mybatisplus.annotation.TableField(updateStrategy=com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
    private Long swapTargetHoldId;
    private Long crmContractId;
    private LocalDateTime subscribedAt;
    private LocalDateTime signedAt;
    private String customFieldsJson;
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
    public String getOrderNo() { return orderNo; }
    public void setOrderNo(String orderNo) { this.orderNo = orderNo; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public Long getUnitId() { return unitId; }
    public void setUnitId(Long unitId) { this.unitId = unitId; }
    public Long getQuoteId() { return quoteId; }
    public void setQuoteId(Long quoteId) { this.quoteId = quoteId; }
    public Long getOwnerDeptId() { return ownerDeptId; }
    public void setOwnerDeptId(Long ownerDeptId) { this.ownerDeptId = ownerDeptId; }
    public Long getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(Long ownerUserId) { this.ownerUserId = ownerUserId; }
    public String getSaleMode() { return saleMode; }
    public void setSaleMode(String saleMode) { this.saleMode = saleMode; }
    public String getReceivingLegalEntity() { return receivingLegalEntity; }
    public void setReceivingLegalEntity(String receivingLegalEntity) { this.receivingLegalEntity = receivingLegalEntity; }
    public String getBuyerInfoJson() { return buyerInfoJson; }
    public void setBuyerInfoJson(String buyerInfoJson) { this.buyerInfoJson = buyerInfoJson; }
    public String getComplianceMaterialsJson() { return complianceMaterialsJson; }
    public void setComplianceMaterialsJson(String complianceMaterialsJson) { this.complianceMaterialsJson = complianceMaterialsJson; }
    public String getComplianceMissingJson() { return complianceMissingJson; }
    public void setComplianceMissingJson(String complianceMissingJson) { this.complianceMissingJson = complianceMissingJson; }
    public String getPaymentMethod() { return paymentMethod; }
    public void setPaymentMethod(String paymentMethod) { this.paymentMethod = paymentMethod; }
    public BigDecimal getAgreedTotalPrice() { return agreedTotalPrice; }
    public void setAgreedTotalPrice(BigDecimal agreedTotalPrice) { this.agreedTotalPrice = agreedTotalPrice; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public String getOrderStatus() { return orderStatus; }
    public void setOrderStatus(String orderStatus) { this.orderStatus = orderStatus; }
    public LocalDate getSignDeadline() { return signDeadline; }
    public void setSignDeadline(LocalDate signDeadline) { this.signDeadline = signDeadline; }
    public String getMortgageStage() { return mortgageStage; }
    public void setMortgageStage(String mortgageStage) { this.mortgageStage = mortgageStage; }
    public Long getSwapTargetUnitId() { return swapTargetUnitId; }
    public void setSwapTargetUnitId(Long swapTargetUnitId) { this.swapTargetUnitId = swapTargetUnitId; }
    public Long getSwapTargetHoldId() { return swapTargetHoldId; }
    public void setSwapTargetHoldId(Long swapTargetHoldId) { this.swapTargetHoldId = swapTargetHoldId; }
    public Long getCrmContractId() { return crmContractId; }
    public void setCrmContractId(Long crmContractId) { this.crmContractId = crmContractId; }
    public LocalDateTime getSubscribedAt() { return subscribedAt; }
    public void setSubscribedAt(LocalDateTime subscribedAt) { this.subscribedAt = subscribedAt; }
    public LocalDateTime getSignedAt() { return signedAt; }
    public void setSignedAt(LocalDateTime signedAt) { this.signedAt = signedAt; }
    public String getCustomFieldsJson() { return customFieldsJson; }
    public void setCustomFieldsJson(String customFieldsJson) { this.customFieldsJson = customFieldsJson; }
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
