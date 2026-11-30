package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_preference")
public class RePreferenceEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Long proposerMemberId;
    private String proposerLabel;
    private Integer isJointRequirement;
    private String category;
    private String requirementLevel;
    private String sourceKind;
    private String content;
    private Integer confirmedJoint;
    private String conflictGroupKey;
    private LocalDateTime createdAt;
    private Long createdBy;
    private LocalDateTime updatedAt;
    private Long updatedBy;
    private Integer deleted;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getProposerMemberId() { return proposerMemberId; }
    public void setProposerMemberId(Long proposerMemberId) { this.proposerMemberId = proposerMemberId; }
    public String getProposerLabel() { return proposerLabel; }
    public void setProposerLabel(String proposerLabel) { this.proposerLabel = proposerLabel; }
    public Integer getIsJointRequirement() { return isJointRequirement; }
    public void setIsJointRequirement(Integer isJointRequirement) { this.isJointRequirement = isJointRequirement; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getRequirementLevel() { return requirementLevel; }
    public void setRequirementLevel(String requirementLevel) { this.requirementLevel = requirementLevel; }
    public String getSourceKind() { return sourceKind; }
    public void setSourceKind(String sourceKind) { this.sourceKind = sourceKind; }
    public String getContent() { return content; }
    public void setContent(String content) { this.content = content; }
    public Integer getConfirmedJoint() { return confirmedJoint; }
    public void setConfirmedJoint(Integer confirmedJoint) { this.confirmedJoint = confirmedJoint; }
    public String getConflictGroupKey() { return conflictGroupKey; }
    public void setConflictGroupKey(String conflictGroupKey) { this.conflictGroupKey = conflictGroupKey; }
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
