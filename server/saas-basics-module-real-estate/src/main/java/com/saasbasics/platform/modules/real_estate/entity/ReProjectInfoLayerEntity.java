package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDate;
import java.time.LocalDateTime;

@TableName("biz_re_project_info_layer")
public class ReProjectInfoLayerEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long projectId;
    private String scopeLevel;
    private String scopeRefCode;
    private String infoCategory;
    private String deliveryStatus;
    private LocalDate expectedDeliveryDate;
    private LocalDate contractDeliveryDate;
    private LocalDate actualDeliveryDate;
    private String decorationType;
    private String decorationChecklistJson;
    private String landUsage;
    private String rightNature;
    private LocalDate termStartDate;
    private LocalDate termEndDate;
    private String certNo;
    private String verifyStatus;
    private Long verifiedBy;
    private LocalDateTime verifiedAt;
    private String sourceRef;
    private Integer version;
    private LocalDateTime createdAt;
    private Integer deleted;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public String getScopeLevel() { return scopeLevel; }
    public void setScopeLevel(String scopeLevel) { this.scopeLevel = scopeLevel; }
    public String getScopeRefCode() { return scopeRefCode; }
    public void setScopeRefCode(String scopeRefCode) { this.scopeRefCode = scopeRefCode; }
    public String getInfoCategory() { return infoCategory; }
    public void setInfoCategory(String infoCategory) { this.infoCategory = infoCategory; }
    public String getDeliveryStatus() { return deliveryStatus; }
    public void setDeliveryStatus(String deliveryStatus) { this.deliveryStatus = deliveryStatus; }
    public LocalDate getExpectedDeliveryDate() { return expectedDeliveryDate; }
    public void setExpectedDeliveryDate(LocalDate expectedDeliveryDate) { this.expectedDeliveryDate = expectedDeliveryDate; }
    public LocalDate getContractDeliveryDate() { return contractDeliveryDate; }
    public void setContractDeliveryDate(LocalDate contractDeliveryDate) { this.contractDeliveryDate = contractDeliveryDate; }
    public LocalDate getActualDeliveryDate() { return actualDeliveryDate; }
    public void setActualDeliveryDate(LocalDate actualDeliveryDate) { this.actualDeliveryDate = actualDeliveryDate; }
    public String getDecorationType() { return decorationType; }
    public void setDecorationType(String decorationType) { this.decorationType = decorationType; }
    public String getDecorationChecklistJson() { return decorationChecklistJson; }
    public void setDecorationChecklistJson(String decorationChecklistJson) { this.decorationChecklistJson = decorationChecklistJson; }
    public String getLandUsage() { return landUsage; }
    public void setLandUsage(String landUsage) { this.landUsage = landUsage; }
    public String getRightNature() { return rightNature; }
    public void setRightNature(String rightNature) { this.rightNature = rightNature; }
    public LocalDate getTermStartDate() { return termStartDate; }
    public void setTermStartDate(LocalDate termStartDate) { this.termStartDate = termStartDate; }
    public LocalDate getTermEndDate() { return termEndDate; }
    public void setTermEndDate(LocalDate termEndDate) { this.termEndDate = termEndDate; }
    public String getCertNo() { return certNo; }
    public void setCertNo(String certNo) { this.certNo = certNo; }
    public String getVerifyStatus() { return verifyStatus; }
    public void setVerifyStatus(String verifyStatus) { this.verifyStatus = verifyStatus; }
    public Long getVerifiedBy() { return verifiedBy; }
    public void setVerifiedBy(Long verifiedBy) { this.verifiedBy = verifiedBy; }
    public LocalDateTime getVerifiedAt() { return verifiedAt; }
    public void setVerifiedAt(LocalDateTime verifiedAt) { this.verifiedAt = verifiedAt; }
    public String getSourceRef() { return sourceRef; }
    public void setSourceRef(String sourceRef) { this.sourceRef = sourceRef; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public Integer getDeleted() { return deleted; }
    public void setDeleted(Integer deleted) { this.deleted = deleted; }
}
