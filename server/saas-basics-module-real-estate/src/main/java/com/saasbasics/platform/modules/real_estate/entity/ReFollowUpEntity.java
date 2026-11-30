package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_follow_up")
public class ReFollowUpEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Long crmFollowUpId;
    private LocalDateTime occurredAt;
    private LocalDateTime recordedAt;
    private Long operatorUserId;
    private String operatorUserName;
    private String communicatedMemberIdsJson;
    private String channel;
    @com.baomidou.mybatisplus.annotation.TableField(exist=false) private String projectName;
    @com.baomidou.mybatisplus.annotation.TableField(exist=false) private String nextOwnerName;
    public String getProjectName(){return projectName;}
    public void setProjectName(String value){projectName=value;}
    public String getNextOwnerName(){return nextOwnerName;}
    public void setNextOwnerName(String value){nextOwnerName=value;}
    private String projectCode;
    private String unitLabel;
    private Integer effectiveComm;
    private String quoteOrSummary;
    private String interestsAndObjections;
    private String stageBefore;
    private String stageAfter;
    private Integer intentLevel;
    private String intentBasis;
    private String nextAction;
    private Long nextOwnerUserId;
    private LocalDateTime nextDueAt;
    private Integer deferred;
    private String deferReason;
    private Integer isBackfill;
    private Integer renewsProtection;
    private LocalDateTime createdAt;
    private Integer deleted;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getCrmFollowUpId() { return crmFollowUpId; }
    public void setCrmFollowUpId(Long crmFollowUpId) { this.crmFollowUpId = crmFollowUpId; }
    public LocalDateTime getOccurredAt() { return occurredAt; }
    public void setOccurredAt(LocalDateTime occurredAt) { this.occurredAt = occurredAt; }
    public LocalDateTime getRecordedAt() { return recordedAt; }
    public void setRecordedAt(LocalDateTime recordedAt) { this.recordedAt = recordedAt; }
    public Long getOperatorUserId() { return operatorUserId; }
    public void setOperatorUserId(Long operatorUserId) { this.operatorUserId = operatorUserId; }
    public String getOperatorUserName() { return operatorUserName; }
    public void setOperatorUserName(String operatorUserName) { this.operatorUserName = operatorUserName; }
    public String getCommunicatedMemberIdsJson() { return communicatedMemberIdsJson; }
    public void setCommunicatedMemberIdsJson(String communicatedMemberIdsJson) { this.communicatedMemberIdsJson = communicatedMemberIdsJson; }
    public String getChannel() { return channel; }
    public void setChannel(String channel) { this.channel = channel; }
    public String getProjectCode() { return projectCode; }
    public void setProjectCode(String projectCode) { this.projectCode = projectCode; }
    public String getUnitLabel() { return unitLabel; }
    public void setUnitLabel(String unitLabel) { this.unitLabel = unitLabel; }
    public Integer getEffectiveComm() { return effectiveComm; }
    public void setEffectiveComm(Integer effectiveComm) { this.effectiveComm = effectiveComm; }
    public String getQuoteOrSummary() { return quoteOrSummary; }
    public void setQuoteOrSummary(String quoteOrSummary) { this.quoteOrSummary = quoteOrSummary; }
    public String getInterestsAndObjections() { return interestsAndObjections; }
    public void setInterestsAndObjections(String interestsAndObjections) { this.interestsAndObjections = interestsAndObjections; }
    public String getStageBefore() { return stageBefore; }
    public void setStageBefore(String stageBefore) { this.stageBefore = stageBefore; }
    public String getStageAfter() { return stageAfter; }
    public void setStageAfter(String stageAfter) { this.stageAfter = stageAfter; }
    public Integer getIntentLevel() { return intentLevel; }
    public void setIntentLevel(Integer intentLevel) { this.intentLevel = intentLevel; }
    public String getIntentBasis() { return intentBasis; }
    public void setIntentBasis(String intentBasis) { this.intentBasis = intentBasis; }
    public String getNextAction() { return nextAction; }
    public void setNextAction(String nextAction) { this.nextAction = nextAction; }
    public Long getNextOwnerUserId() { return nextOwnerUserId; }
    public void setNextOwnerUserId(Long nextOwnerUserId) { this.nextOwnerUserId = nextOwnerUserId; }
    public LocalDateTime getNextDueAt() { return nextDueAt; }
    public void setNextDueAt(LocalDateTime nextDueAt) { this.nextDueAt = nextDueAt; }
    public Integer getDeferred() { return deferred; }
    public void setDeferred(Integer deferred) { this.deferred = deferred; }
    public String getDeferReason() { return deferReason; }
    public void setDeferReason(String deferReason) { this.deferReason = deferReason; }
    public Integer getIsBackfill() { return isBackfill; }
    public void setIsBackfill(Integer isBackfill) { this.isBackfill = isBackfill; }
    public Integer getRenewsProtection() { return renewsProtection; }
    public void setRenewsProtection(Integer renewsProtection) { this.renewsProtection = renewsProtection; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public Integer getDeleted() { return deleted; }
    public void setDeleted(Integer deleted) { this.deleted = deleted; }
}
