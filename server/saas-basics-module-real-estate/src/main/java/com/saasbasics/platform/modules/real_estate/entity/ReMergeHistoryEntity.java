package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_merge_history")
public class ReMergeHistoryEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long sourceCustomerId;
    private Long targetCustomerId;
    private String relationChoice;
    private String status;
    private String snapshotJson;
    private Long operatorUserId;
    private Long unmergedBy;
    private LocalDateTime unmergedAt;
    private String reason;
    private LocalDateTime createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getSourceCustomerId() { return sourceCustomerId; }
    public void setSourceCustomerId(Long sourceCustomerId) { this.sourceCustomerId = sourceCustomerId; }
    public Long getTargetCustomerId() { return targetCustomerId; }
    public void setTargetCustomerId(Long targetCustomerId) { this.targetCustomerId = targetCustomerId; }
    public String getRelationChoice() { return relationChoice; }
    public void setRelationChoice(String relationChoice) { this.relationChoice = relationChoice; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getSnapshotJson() { return snapshotJson; }
    public void setSnapshotJson(String snapshotJson) { this.snapshotJson = snapshotJson; }
    public Long getOperatorUserId() { return operatorUserId; }
    public void setOperatorUserId(Long operatorUserId) { this.operatorUserId = operatorUserId; }
    public Long getUnmergedBy() { return unmergedBy; }
    public void setUnmergedBy(Long unmergedBy) { this.unmergedBy = unmergedBy; }
    public LocalDateTime getUnmergedAt() { return unmergedAt; }
    public void setUnmergedAt(LocalDateTime unmergedAt) { this.unmergedAt = unmergedAt; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
