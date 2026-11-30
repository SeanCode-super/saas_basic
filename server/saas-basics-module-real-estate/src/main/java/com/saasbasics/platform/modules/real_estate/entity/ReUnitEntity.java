package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_unit")
public class ReUnitEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long projectId;
    private String phaseCode;
    private String buildingCode;
    private String unitNo;
    private Integer floorNo;
    private String roomNo;
    private String unitLabel;
    private String productType;
    private String layoutText;
    private String orientation;
    private BigDecimal areaSqm;
    private String areaBasis;
    private String currency;
    private BigDecimal unitPrice;
    private BigDecimal totalPrice;
    private BigDecimal filedPrice;
    private BigDecimal maxDiscountPct;
    private Integer priceVersion;
    private String batchCode;
    private String unitStatus;
    private Integer externalConflictFlag;
    private String conflictNote;
    private String sourceType;
    private LocalDateTime lastVerifiedAt;
    private BigDecimal interiorArea;
    private BigDecimal sharedArea;
    private BigDecimal clearHeight;
    private String registryNo;
    private String titleRestriction;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private Integer deleted;

    public BigDecimal getInteriorArea() { return interiorArea; }
    public void setInteriorArea(BigDecimal value) { interiorArea=value; }
    public BigDecimal getSharedArea() { return sharedArea; }
    public void setSharedArea(BigDecimal value) { sharedArea=value; }
    public BigDecimal getClearHeight() { return clearHeight; }
    public void setClearHeight(BigDecimal value) { clearHeight=value; }
    public String getRegistryNo() { return registryNo; }
    public void setRegistryNo(String value) { registryNo=value; }
    public String getTitleRestriction() { return titleRestriction; }
    public void setTitleRestriction(String value) { titleRestriction=value; }
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public String getPhaseCode() { return phaseCode; }
    public void setPhaseCode(String phaseCode) { this.phaseCode = phaseCode; }
    public String getBuildingCode() { return buildingCode; }
    public void setBuildingCode(String buildingCode) { this.buildingCode = buildingCode; }
    public String getUnitNo() { return unitNo; }
    public void setUnitNo(String unitNo) { this.unitNo = unitNo; }
    public Integer getFloorNo() { return floorNo; }
    public void setFloorNo(Integer floorNo) { this.floorNo = floorNo; }
    public String getRoomNo() { return roomNo; }
    public void setRoomNo(String roomNo) { this.roomNo = roomNo; }
    public String getUnitLabel() { return unitLabel; }
    public void setUnitLabel(String unitLabel) { this.unitLabel = unitLabel; }
    public String getProductType() { return productType; }
    public void setProductType(String productType) { this.productType = productType; }
    public String getLayoutText() { return layoutText; }
    public void setLayoutText(String layoutText) { this.layoutText = layoutText; }
    public String getOrientation() { return orientation; }
    public void setOrientation(String orientation) { this.orientation = orientation; }
    public BigDecimal getAreaSqm() { return areaSqm; }
    public void setAreaSqm(BigDecimal areaSqm) { this.areaSqm = areaSqm; }
    public String getAreaBasis() { return areaBasis; }
    public void setAreaBasis(String areaBasis) { this.areaBasis = areaBasis; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public BigDecimal getUnitPrice() { return unitPrice; }
    public void setUnitPrice(BigDecimal unitPrice) { this.unitPrice = unitPrice; }
    public BigDecimal getTotalPrice() { return totalPrice; }
    public void setTotalPrice(BigDecimal totalPrice) { this.totalPrice = totalPrice; }
    public BigDecimal getFiledPrice() { return filedPrice; }
    public void setFiledPrice(BigDecimal filedPrice) { this.filedPrice = filedPrice; }
    public BigDecimal getMaxDiscountPct() { return maxDiscountPct; }
    public void setMaxDiscountPct(BigDecimal maxDiscountPct) { this.maxDiscountPct = maxDiscountPct; }
    public Integer getPriceVersion() { return priceVersion; }
    public void setPriceVersion(Integer priceVersion) { this.priceVersion = priceVersion; }
    public String getBatchCode() { return batchCode; }
    public void setBatchCode(String batchCode) { this.batchCode = batchCode; }
    public String getUnitStatus() { return unitStatus; }
    public void setUnitStatus(String unitStatus) { this.unitStatus = unitStatus; }
    public Integer getExternalConflictFlag() { return externalConflictFlag; }
    public void setExternalConflictFlag(Integer externalConflictFlag) { this.externalConflictFlag = externalConflictFlag; }
    public String getConflictNote() { return conflictNote; }
    public void setConflictNote(String conflictNote) { this.conflictNote = conflictNote; }
    public String getSourceType() { return sourceType; }
    public void setSourceType(String sourceType) { this.sourceType = sourceType; }
    public LocalDateTime getLastVerifiedAt() { return lastVerifiedAt; }
    public void setLastVerifiedAt(LocalDateTime lastVerifiedAt) { this.lastVerifiedAt = lastVerifiedAt; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
    public Integer getDeleted() { return deleted; }
    public void setDeleted(Integer deleted) { this.deleted = deleted; }
}
