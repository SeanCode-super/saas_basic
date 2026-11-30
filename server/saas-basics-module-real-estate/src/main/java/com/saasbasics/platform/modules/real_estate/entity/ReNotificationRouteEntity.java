package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_notification_route")
public class ReNotificationRouteEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private String eventType;
    private Long targetUserId;
    private Long opportunityId;
    private Integer bizVersion;
    private String title;
    private String sanitizedBody;
    private Integer criticalFlag;
    private Integer readFlag;
    private Integer escalated;
    private Long escalatedToUserId;
    private LocalDateTime escalateDeadlineAt;
    private LocalDateTime createdAt;
    private LocalDateTime readAt;
    @TableField(exist=false) private Long queuedEpoch;
    public Long getQueuedEpoch(){return queuedEpoch;}
    public void setQueuedEpoch(Long queuedEpoch){this.queuedEpoch=queuedEpoch;}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }
    public Long getTargetUserId() { return targetUserId; }
    public void setTargetUserId(Long targetUserId) { this.targetUserId = targetUserId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Integer getBizVersion() { return bizVersion; }
    public void setBizVersion(Integer bizVersion) { this.bizVersion = bizVersion; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getSanitizedBody() { return sanitizedBody; }
    public void setSanitizedBody(String sanitizedBody) { this.sanitizedBody = sanitizedBody; }
    public Integer getCriticalFlag() { return criticalFlag; }
    public void setCriticalFlag(Integer criticalFlag) { this.criticalFlag = criticalFlag; }
    public Integer getReadFlag() { return readFlag; }
    public void setReadFlag(Integer readFlag) { this.readFlag = readFlag; }
    public Integer getEscalated() { return escalated; }
    public void setEscalated(Integer escalated) { this.escalated = escalated; }
    public Long getEscalatedToUserId() { return escalatedToUserId; }
    public void setEscalatedToUserId(Long escalatedToUserId) { this.escalatedToUserId = escalatedToUserId; }
    public LocalDateTime getEscalateDeadlineAt() { return escalateDeadlineAt; }
    public void setEscalateDeadlineAt(LocalDateTime escalateDeadlineAt) { this.escalateDeadlineAt = escalateDeadlineAt; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getReadAt() { return readAt; }
    public void setReadAt(LocalDateTime readAt) { this.readAt = readAt; }
}
