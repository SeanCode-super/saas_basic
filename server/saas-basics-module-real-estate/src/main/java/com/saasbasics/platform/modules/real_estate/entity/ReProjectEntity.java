package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_project")
public class ReProjectEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private String projectCode;
    private String projectName;
    private String registeredName;
    private String city;
    private String district;
    private String address;
    private String salesOfficeAddress;
    private BigDecimal longitude;
    private BigDecimal latitude;
    private String coordSystem;
    private String panoramaUrl;
    private String businessHours;
    private String developerName;
    private String agencyName;
    private String filingContactName;
    private String filingContactPhone;
    private String propertyCompany;
    private String saleMode;
    private String saleStatus;
    private Integer inventoryFreshnessHours;
    private LocalDateTime lastInventoryVerifiedAt;
    private String contactsJson;
    private String faqWhitelistJson;
    private String receivingLegalEntity;
    private String dossierJson;
    private Long sandtableId;
    private Integer version;
    private LocalDateTime createdAt;
    private Long createdBy;
    private LocalDateTime updatedAt;
    private Long updatedBy;
    private Integer deleted;

    public String getDossierJson() { return dossierJson; }
    public void setDossierJson(String value) { this.dossierJson = value; }
    public Long getSandtableId() { return sandtableId; }
    public void setSandtableId(Long value) { this.sandtableId = value; }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public String getProjectCode() { return projectCode; }
    public void setProjectCode(String projectCode) { this.projectCode = projectCode; }
    public String getProjectName() { return projectName; }
    public void setProjectName(String projectName) { this.projectName = projectName; }
    public String getRegisteredName() { return registeredName; }
    public void setRegisteredName(String registeredName) { this.registeredName = registeredName; }
    public String getCity() { return city; }
    public void setCity(String city) { this.city = city; }
    public String getDistrict() { return district; }
    public void setDistrict(String district) { this.district = district; }
    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }
    public String getSalesOfficeAddress() { return salesOfficeAddress; }
    public void setSalesOfficeAddress(String salesOfficeAddress) { this.salesOfficeAddress = salesOfficeAddress; }
    public BigDecimal getLongitude() { return longitude; }
    public void setLongitude(BigDecimal longitude) { this.longitude = longitude; }
    public BigDecimal getLatitude() { return latitude; }
    public void setLatitude(BigDecimal latitude) { this.latitude = latitude; }
    public String getCoordSystem() { return coordSystem; }
    public void setCoordSystem(String coordSystem) { this.coordSystem = coordSystem; }
    public String getPanoramaUrl() { return panoramaUrl; }
    public void setPanoramaUrl(String panoramaUrl) { this.panoramaUrl = panoramaUrl; }
    public String getBusinessHours() { return businessHours; }
    public void setBusinessHours(String businessHours) { this.businessHours = businessHours; }
    public String getDeveloperName() { return developerName; }
    public void setDeveloperName(String developerName) { this.developerName = developerName; }
    public String getAgencyName() { return agencyName; }
    public void setAgencyName(String agencyName) { this.agencyName = agencyName; }
    public String getFilingContactName() { return filingContactName; }
    public void setFilingContactName(String filingContactName) { this.filingContactName = filingContactName; }
    public String getFilingContactPhone() { return filingContactPhone; }
    public void setFilingContactPhone(String filingContactPhone) { this.filingContactPhone = filingContactPhone; }
    public String getPropertyCompany() { return propertyCompany; }
    public void setPropertyCompany(String propertyCompany) { this.propertyCompany = propertyCompany; }
    public String getSaleMode() { return saleMode; }
    public void setSaleMode(String saleMode) { this.saleMode = saleMode; }
    public String getSaleStatus() { return saleStatus; }
    public void setSaleStatus(String saleStatus) { this.saleStatus = saleStatus; }
    public Integer getInventoryFreshnessHours() { return inventoryFreshnessHours; }
    public void setInventoryFreshnessHours(Integer inventoryFreshnessHours) { this.inventoryFreshnessHours = inventoryFreshnessHours; }
    public LocalDateTime getLastInventoryVerifiedAt() { return lastInventoryVerifiedAt; }
    public void setLastInventoryVerifiedAt(LocalDateTime lastInventoryVerifiedAt) { this.lastInventoryVerifiedAt = lastInventoryVerifiedAt; }
    public String getContactsJson() { return contactsJson; }
    public void setContactsJson(String contactsJson) { this.contactsJson = contactsJson; }
    public String getFaqWhitelistJson() { return faqWhitelistJson; }
    public void setFaqWhitelistJson(String faqWhitelistJson) { this.faqWhitelistJson = faqWhitelistJson; }
    public String getReceivingLegalEntity() { return receivingLegalEntity; }
    public void setReceivingLegalEntity(String receivingLegalEntity) { this.receivingLegalEntity = receivingLegalEntity; }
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
