package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_opportunity_assignment")
public class ReOpportunityAssignmentEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private String actionType;
    private Long poolId;
    private Long fromUserId;
    private Long toUserId;
    private String status;
    private LocalDateTime acceptDeadline;
    private LocalDateTime protectionUntil;
    private Integer excludePrevOwner;
    private String reason;
    private String unresolvedCommitmentsJson;
    private String visibleFieldsNotice;
    private LocalDateTime respondedAt;
    private LocalDateTime createdAt;
    private Long createdBy;
    private LocalDateTime updatedAt;
    private Long updatedBy;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public String getActionType() { return actionType; }
    public void setActionType(String actionType) { this.actionType = actionType; }
    public Long getPoolId() { return poolId; }
    public void setPoolId(Long poolId) { this.poolId = poolId; }
    public Long getFromUserId() { return fromUserId; }
    public void setFromUserId(Long fromUserId) { this.fromUserId = fromUserId; }
    public Long getToUserId() { return toUserId; }
    public void setToUserId(Long toUserId) { this.toUserId = toUserId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public LocalDateTime getAcceptDeadline() { return acceptDeadline; }
    public void setAcceptDeadline(LocalDateTime acceptDeadline) { this.acceptDeadline = acceptDeadline; }
    public LocalDateTime getProtectionUntil() { return protectionUntil; }
    public void setProtectionUntil(LocalDateTime protectionUntil) { this.protectionUntil = protectionUntil; }
    public Integer getExcludePrevOwner() { return excludePrevOwner; }
    public void setExcludePrevOwner(Integer excludePrevOwner) { this.excludePrevOwner = excludePrevOwner; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getUnresolvedCommitmentsJson() { return unresolvedCommitmentsJson; }
    public void setUnresolvedCommitmentsJson(String unresolvedCommitmentsJson) { this.unresolvedCommitmentsJson = unresolvedCommitmentsJson; }
    public String getVisibleFieldsNotice() { return visibleFieldsNotice; }
    public void setVisibleFieldsNotice(String visibleFieldsNotice) { this.visibleFieldsNotice = visibleFieldsNotice; }
    public LocalDateTime getRespondedAt() { return respondedAt; }
    public void setRespondedAt(LocalDateTime respondedAt) { this.respondedAt = respondedAt; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public Long getCreatedBy() { return createdBy; }
    public void setCreatedBy(Long createdBy) { this.createdBy = createdBy; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
    public Long getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(Long updatedBy) { this.updatedBy = updatedBy; }
}
