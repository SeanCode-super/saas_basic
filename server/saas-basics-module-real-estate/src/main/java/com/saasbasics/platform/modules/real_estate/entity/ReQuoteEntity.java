package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_quote")
public class ReQuoteEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Long projectId;
    private Long unitId;
    private String currency;
    private BigDecimal listTotalPrice;
    private BigDecimal discountAmount;
    private BigDecimal payableTotalPrice;
    private String benefitsJson;
    private BigDecimal storeSubsidyCost;
    private String costBearer;
    private String approvalStatus;
    private String workflowInstanceId;
    private LocalDateTime validUntil;
    private Integer priceVersionAtQuote;
    private Integer version;
    private LocalDateTime createdAt;
    @com.baomidou.mybatisplus.annotation.TableField(exist=false) private String productType;
    @com.baomidou.mybatisplus.annotation.TableField(exist=false) private String unitLabel;
    @com.baomidou.mybatisplus.annotation.TableField(exist=false) private Boolean subscribable;
    public Boolean getSubscribable(){return subscribable;}
    public void setSubscribable(Boolean value){subscribable=value;}
    public String getProductType(){return productType;}
    public void setProductType(String value){productType=value;}
    public String getUnitLabel(){return unitLabel;}
    public void setUnitLabel(String value){unitLabel=value;}
    private Long createdBy;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public Long getUnitId() { return unitId; }
    public void setUnitId(Long unitId) { this.unitId = unitId; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public BigDecimal getListTotalPrice() { return listTotalPrice; }
    public void setListTotalPrice(BigDecimal listTotalPrice) { this.listTotalPrice = listTotalPrice; }
    public BigDecimal getDiscountAmount() { return discountAmount; }
    public void setDiscountAmount(BigDecimal discountAmount) { this.discountAmount = discountAmount; }
    public BigDecimal getPayableTotalPrice() { return payableTotalPrice; }
    public void setPayableTotalPrice(BigDecimal payableTotalPrice) { this.payableTotalPrice = payableTotalPrice; }
    public String getBenefitsJson() { return benefitsJson; }
    public void setBenefitsJson(String benefitsJson) { this.benefitsJson = benefitsJson; }
    public BigDecimal getStoreSubsidyCost() { return storeSubsidyCost; }
    public void setStoreSubsidyCost(BigDecimal storeSubsidyCost) { this.storeSubsidyCost = storeSubsidyCost; }
    public String getCostBearer() { return costBearer; }
    public void setCostBearer(String costBearer) { this.costBearer = costBearer; }
    public String getApprovalStatus() { return approvalStatus; }
    public void setApprovalStatus(String approvalStatus) { this.approvalStatus = approvalStatus; }
    public String getWorkflowInstanceId() { return workflowInstanceId; }
    public void setWorkflowInstanceId(String workflowInstanceId) { this.workflowInstanceId = workflowInstanceId; }
    public LocalDateTime getValidUntil() { return validUntil; }
    public void setValidUntil(LocalDateTime validUntil) { this.validUntil = validUntil; }
    public Integer getPriceVersionAtQuote() { return priceVersionAtQuote; }
    public void setPriceVersionAtQuote(Integer priceVersionAtQuote) { this.priceVersionAtQuote = priceVersionAtQuote; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public Long getCreatedBy() { return createdBy; }
    public void setCreatedBy(Long createdBy) { this.createdBy = createdBy; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
