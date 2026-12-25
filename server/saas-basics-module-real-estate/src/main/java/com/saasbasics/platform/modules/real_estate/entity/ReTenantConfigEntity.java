package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_tenant_config")
public class ReTenantConfigEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Integer defaultPoolProtectDays;
    private Integer plainPhoneDailyLimit;
    private Integer plainPhoneHourlyLimit;
    private Integer lateGraceMinutes;
    private Integer delegateRecapGraceHours;
    private Integer travelBufferMinutes;
    private String summaryRequiredFieldsJson;
    private Integer requireConsentBeforeContact;
    private Integer audioRecordingEnabled;
    private String mapProvider;
    private String mapApiKey;
    private String mapJsKey;
    private String mapJsSecurityCode;
    private Integer configVersion;
    private LocalDateTime createdAt;
    private Long createdBy;
    private LocalDateTime updatedAt;
    private Long updatedBy;
    private Integer deleted;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Integer getDefaultPoolProtectDays() { return defaultPoolProtectDays; }
    public void setDefaultPoolProtectDays(Integer defaultPoolProtectDays) { this.defaultPoolProtectDays = defaultPoolProtectDays; }
    public Integer getPlainPhoneDailyLimit() { return plainPhoneDailyLimit; }
    public void setPlainPhoneDailyLimit(Integer plainPhoneDailyLimit) { this.plainPhoneDailyLimit = plainPhoneDailyLimit; }
    public Integer getPlainPhoneHourlyLimit() { return plainPhoneHourlyLimit; }
    public void setPlainPhoneHourlyLimit(Integer plainPhoneHourlyLimit) { this.plainPhoneHourlyLimit = plainPhoneHourlyLimit; }
    public Integer getLateGraceMinutes() { return lateGraceMinutes; }
    public void setLateGraceMinutes(Integer lateGraceMinutes) { this.lateGraceMinutes = lateGraceMinutes; }
    public Integer getDelegateRecapGraceHours() { return delegateRecapGraceHours; }
    public void setDelegateRecapGraceHours(Integer delegateRecapGraceHours) { this.delegateRecapGraceHours = delegateRecapGraceHours; }
    public Integer getTravelBufferMinutes() { return travelBufferMinutes; }
    public void setTravelBufferMinutes(Integer travelBufferMinutes) { this.travelBufferMinutes = travelBufferMinutes; }
    public String getSummaryRequiredFieldsJson() { return summaryRequiredFieldsJson; }
    public void setSummaryRequiredFieldsJson(String summaryRequiredFieldsJson) { this.summaryRequiredFieldsJson = summaryRequiredFieldsJson; }
    public Integer getRequireConsentBeforeContact() { return requireConsentBeforeContact; }
    public void setRequireConsentBeforeContact(Integer requireConsentBeforeContact) { this.requireConsentBeforeContact = requireConsentBeforeContact; }
    public Integer getAudioRecordingEnabled() { return audioRecordingEnabled; }
    public void setAudioRecordingEnabled(Integer audioRecordingEnabled) { this.audioRecordingEnabled = audioRecordingEnabled; }
    public String getMapProvider() { return mapProvider; }
    public void setMapProvider(String mapProvider) { this.mapProvider = mapProvider; }
    public String getMapApiKey() { return mapApiKey; }
    public void setMapApiKey(String mapApiKey) { this.mapApiKey = mapApiKey; }
    public String getMapJsKey() { return mapJsKey; }
    public void setMapJsKey(String mapJsKey) { this.mapJsKey = mapJsKey; }
    public String getMapJsSecurityCode() { return mapJsSecurityCode; }
    public void setMapJsSecurityCode(String mapJsSecurityCode) { this.mapJsSecurityCode = mapJsSecurityCode; }
    public Integer getConfigVersion() { return configVersion; }
    public void setConfigVersion(Integer configVersion) { this.configVersion = configVersion; }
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
