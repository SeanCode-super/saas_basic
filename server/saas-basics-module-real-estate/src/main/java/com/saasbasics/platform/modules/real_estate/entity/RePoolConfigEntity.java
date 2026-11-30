package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_pool_config")
public class RePoolConfigEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private String poolCode;
    private String poolName;
    private String scopeType;
    private Long scopeRefId;
    private Integer protectDays;
    private Integer claimLimitPerUser;
    private Integer requireEffectiveRenewal;
    private Integer excludedPrevOwnerDays;
    private LocalDateTime createdAt;
    private Long createdBy;
    private LocalDateTime updatedAt;
    private Long updatedBy;
    private Integer deleted;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public String getPoolCode() { return poolCode; }
    public void setPoolCode(String poolCode) { this.poolCode = poolCode; }
    public String getPoolName() { return poolName; }
    public void setPoolName(String poolName) { this.poolName = poolName; }
    public String getScopeType() { return scopeType; }
    public void setScopeType(String scopeType) { this.scopeType = scopeType; }
    public Long getScopeRefId() { return scopeRefId; }
    public void setScopeRefId(Long scopeRefId) { this.scopeRefId = scopeRefId; }
    public Integer getProtectDays() { return protectDays; }
    public void setProtectDays(Integer protectDays) { this.protectDays = protectDays; }
    public Integer getClaimLimitPerUser() { return claimLimitPerUser; }
    public void setClaimLimitPerUser(Integer claimLimitPerUser) { this.claimLimitPerUser = claimLimitPerUser; }
    public Integer getRequireEffectiveRenewal() { return requireEffectiveRenewal; }
    public void setRequireEffectiveRenewal(Integer requireEffectiveRenewal) { this.requireEffectiveRenewal = requireEffectiveRenewal; }
    public Integer getExcludedPrevOwnerDays() { return excludedPrevOwnerDays; }
    public void setExcludedPrevOwnerDays(Integer excludedPrevOwnerDays) { this.excludedPrevOwnerDays = excludedPrevOwnerDays; }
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
