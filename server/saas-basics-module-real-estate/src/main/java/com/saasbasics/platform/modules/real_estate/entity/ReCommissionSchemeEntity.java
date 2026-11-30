package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_commission_scheme")
public class ReCommissionSchemeEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long projectId;
    private String schemeName;
    private String productType;
    public String getProductType() { return productType; }
    public void setProductType(String value) { productType=value; }
    private BigDecimal commissionRatePct;
    private BigDecimal developerSplitPct;
    private BigDecimal visitSplitPct;
    private BigDecimal closerSplitPct;
    private BigDecimal collectionTriggerPct;
    private BigDecimal penaltySplitPct;
    private String barterSettleMode;
    private Integer active;
    private LocalDateTime createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public String getSchemeName() { return schemeName; }
    public void setSchemeName(String schemeName) { this.schemeName = schemeName; }
    public BigDecimal getCommissionRatePct() { return commissionRatePct; }
    public void setCommissionRatePct(BigDecimal commissionRatePct) { this.commissionRatePct = commissionRatePct; }
    public BigDecimal getDeveloperSplitPct() { return developerSplitPct; }
    public void setDeveloperSplitPct(BigDecimal developerSplitPct) { this.developerSplitPct = developerSplitPct; }
    public BigDecimal getVisitSplitPct() { return visitSplitPct; }
    public void setVisitSplitPct(BigDecimal visitSplitPct) { this.visitSplitPct = visitSplitPct; }
    public BigDecimal getCloserSplitPct() { return closerSplitPct; }
    public void setCloserSplitPct(BigDecimal closerSplitPct) { this.closerSplitPct = closerSplitPct; }
    public BigDecimal getCollectionTriggerPct() { return collectionTriggerPct; }
    public void setCollectionTriggerPct(BigDecimal collectionTriggerPct) { this.collectionTriggerPct = collectionTriggerPct; }
    public BigDecimal getPenaltySplitPct() { return penaltySplitPct; }
    public void setPenaltySplitPct(BigDecimal penaltySplitPct) { this.penaltySplitPct = penaltySplitPct; }
    public String getBarterSettleMode() { return barterSettleMode; }
    public void setBarterSettleMode(String barterSettleMode) { this.barterSettleMode = barterSettleMode; }
    public Integer getActive() { return active; }
    public void setActive(Integer active) { this.active = active; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
