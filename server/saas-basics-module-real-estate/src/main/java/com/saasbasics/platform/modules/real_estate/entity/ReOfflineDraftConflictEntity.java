package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_offline_draft_conflict")
public class ReOfflineDraftConflictEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private String serverPayloadJson;
    public String getServerPayloadJson() { return serverPayloadJson; }
    public void setServerPayloadJson(String value) { serverPayloadJson = value; }
    private Long tenantId;
    private Long userId;
    private String draftType;
    private Long targetId;
    private Integer clientVersion;
    private Integer serverVersion;
    private String localPayloadJson;
    private String conflictReason;
    private String resolutionStatus;
    private LocalDateTime createdAt;
    private LocalDateTime resolvedAt;
    private String clientDraftKey;
    private Long opportunityId;
    private Long assignedNewOwnerId;
    private Long appliedRecordId;
    public String getClientDraftKey(){return clientDraftKey;}
    public void setClientDraftKey(String value){clientDraftKey=value;}
    public Long getOpportunityId(){return opportunityId;}
    public void setOpportunityId(Long value){opportunityId=value;}
    public Long getAssignedNewOwnerId(){return assignedNewOwnerId;}
    public void setAssignedNewOwnerId(Long value){assignedNewOwnerId=value;}
    public Long getAppliedRecordId(){return appliedRecordId;}
    public void setAppliedRecordId(Long value){appliedRecordId=value;}


    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public String getDraftType() { return draftType; }
    public void setDraftType(String draftType) { this.draftType = draftType; }
    public Long getTargetId() { return targetId; }
    public void setTargetId(Long targetId) { this.targetId = targetId; }
    public Integer getClientVersion() { return clientVersion; }
    public void setClientVersion(Integer clientVersion) { this.clientVersion = clientVersion; }
    public Integer getServerVersion() { return serverVersion; }
    public void setServerVersion(Integer serverVersion) { this.serverVersion = serverVersion; }
    public String getLocalPayloadJson() { return localPayloadJson; }
    public void setLocalPayloadJson(String localPayloadJson) { this.localPayloadJson = localPayloadJson; }
    public String getConflictReason() { return conflictReason; }
    public void setConflictReason(String conflictReason) { this.conflictReason = conflictReason; }
    public String getResolutionStatus() { return resolutionStatus; }
    public void setResolutionStatus(String resolutionStatus) { this.resolutionStatus = resolutionStatus; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getResolvedAt() { return resolvedAt; }
    public void setResolvedAt(LocalDateTime resolvedAt) { this.resolvedAt = resolvedAt; }
}
