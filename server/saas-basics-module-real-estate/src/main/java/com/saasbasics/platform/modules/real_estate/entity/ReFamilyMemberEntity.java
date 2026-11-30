package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_family_member")
public class ReFamilyMemberEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long familyId;
    private Long opportunityId;
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long value) { opportunityId = value; }
    private Long customerId;
    private String salutation;
    private String fullName;
    private String rolesJson;
    private Integer isResident;
    private Integer isPrimaryContact;
    private String mobileCipher;
    private String mobileMasked;
    private String mobileHash;
    private String preferredChannel;
    private String contactWindow;
    private Integer dndEnabled;
    private String dndChannelsJson;
    private String dndScope;
    private LocalDateTime dndEffectiveAt;
    private LocalDateTime dndResumeAt;
    private String sourceType;
    private LocalDateTime lastVerifiedAt;
    private LocalDateTime createdAt;
    private Long createdBy;
    private LocalDateTime updatedAt;
    private Long updatedBy;
    private Integer deleted;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = familyId; }
    public Long getCustomerId() { return customerId; }
    public void setCustomerId(Long customerId) { this.customerId = customerId; }
    public String getSalutation() { return salutation; }
    public void setSalutation(String salutation) { this.salutation = salutation; }
    public String getFullName() { return fullName; }
    public void setFullName(String fullName) { this.fullName = fullName; }
    public String getRolesJson() { return rolesJson; }
    public void setRolesJson(String rolesJson) { this.rolesJson = rolesJson; }
    public Integer getIsResident() { return isResident; }
    public void setIsResident(Integer isResident) { this.isResident = isResident; }
    public Integer getIsPrimaryContact() { return isPrimaryContact; }
    public void setIsPrimaryContact(Integer isPrimaryContact) { this.isPrimaryContact = isPrimaryContact; }
    public String getMobileCipher() { return mobileCipher; }
    public void setMobileCipher(String mobileCipher) { this.mobileCipher = mobileCipher; }
    public String getMobileMasked() { return mobileMasked; }
    public void setMobileMasked(String mobileMasked) { this.mobileMasked = mobileMasked; }
    public String getMobileHash() { return mobileHash; }
    public void setMobileHash(String mobileHash) { this.mobileHash = mobileHash; }
    public String getPreferredChannel() { return preferredChannel; }
    public void setPreferredChannel(String preferredChannel) { this.preferredChannel = preferredChannel; }
    public String getContactWindow() { return contactWindow; }
    public void setContactWindow(String contactWindow) { this.contactWindow = contactWindow; }
    public Integer getDndEnabled() { return dndEnabled; }
    public void setDndEnabled(Integer dndEnabled) { this.dndEnabled = dndEnabled; }
    public String getDndChannelsJson() { return dndChannelsJson; }
    public void setDndChannelsJson(String dndChannelsJson) { this.dndChannelsJson = dndChannelsJson; }
    public String getDndScope() { return dndScope; }
    public void setDndScope(String dndScope) { this.dndScope = dndScope; }
    public LocalDateTime getDndEffectiveAt() { return dndEffectiveAt; }
    public void setDndEffectiveAt(LocalDateTime dndEffectiveAt) { this.dndEffectiveAt = dndEffectiveAt; }
    public LocalDateTime getDndResumeAt() { return dndResumeAt; }
    public void setDndResumeAt(LocalDateTime dndResumeAt) { this.dndResumeAt = dndResumeAt; }
    public String getSourceType() { return sourceType; }
    public void setSourceType(String sourceType) { this.sourceType = sourceType; }
    public LocalDateTime getLastVerifiedAt() { return lastVerifiedAt; }
    public void setLastVerifiedAt(LocalDateTime lastVerifiedAt) { this.lastVerifiedAt = lastVerifiedAt; }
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
