package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_ai_recommendation")
public class ReAiRecommendationEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Integer needVersion;
    private Integer inventoryVersion;
    private String triggerSource;
    private String status;
    private String recommendationsJson;
    private String followUpQuestionsJson;
    private String invalidReason;
    private LocalDateTime createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Integer getNeedVersion() { return needVersion; }
    public void setNeedVersion(Integer needVersion) { this.needVersion = needVersion; }
    public Integer getInventoryVersion() { return inventoryVersion; }
    public void setInventoryVersion(Integer inventoryVersion) { this.inventoryVersion = inventoryVersion; }
    public String getTriggerSource() { return triggerSource; }
    public void setTriggerSource(String triggerSource) { this.triggerSource = triggerSource; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getRecommendationsJson() { return recommendationsJson; }
    public void setRecommendationsJson(String recommendationsJson) { this.recommendationsJson = recommendationsJson; }
    public String getFollowUpQuestionsJson() { return followUpQuestionsJson; }
    public void setFollowUpQuestionsJson(String followUpQuestionsJson) { this.followUpQuestionsJson = followUpQuestionsJson; }
    public String getInvalidReason() { return invalidReason; }
    public void setInvalidReason(String invalidReason) { this.invalidReason = invalidReason; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
