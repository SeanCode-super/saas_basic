package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDate;
import java.time.LocalDateTime;

@TableName("biz_re_group_policy")
public class ReGroupPolicyEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private String scopeLevel;
    private Long orgNodeId;
    private Long parentPolicyId;
    private String policyKey;
    private String policyJson;
    private LocalDate effectiveFrom;
    private Integer version;
    private Long createdBy;
    private LocalDateTime createdAt;

    private String approvalStatus;
    public String getApprovalStatus() { return approvalStatus; }
    public void setApprovalStatus(String value) { approvalStatus=value; }
    private LocalDate effectiveUntil;
    public LocalDate getEffectiveUntil() { return effectiveUntil; }
    public void setEffectiveUntil(LocalDate value) { effectiveUntil=value; }
    private String reason;
    public String getReason() { return reason; }
    public void setReason(String value) { reason=value; }
    private Long reviewedBy;
    public Long getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(Long value) { reviewedBy=value; }
    private LocalDateTime reviewedAt;
    public LocalDateTime getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(LocalDateTime value) { reviewedAt=value; }
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public String getScopeLevel() { return scopeLevel; }
    public void setScopeLevel(String scopeLevel) { this.scopeLevel = scopeLevel; }
    public Long getOrgNodeId() { return orgNodeId; }
    public void setOrgNodeId(Long orgNodeId) { this.orgNodeId = orgNodeId; }
    public Long getParentPolicyId() { return parentPolicyId; }
    public void setParentPolicyId(Long parentPolicyId) { this.parentPolicyId = parentPolicyId; }
    public String getPolicyKey() { return policyKey; }
    public void setPolicyKey(String policyKey) { this.policyKey = policyKey; }
    public String getPolicyJson() { return policyJson; }
    public void setPolicyJson(String policyJson) { this.policyJson = policyJson; }
    public LocalDate getEffectiveFrom() { return effectiveFrom; }
    public void setEffectiveFrom(LocalDate effectiveFrom) { this.effectiveFrom = effectiveFrom; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public Long getCreatedBy() { return createdBy; }
    public void setCreatedBy(Long createdBy) { this.createdBy = createdBy; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
