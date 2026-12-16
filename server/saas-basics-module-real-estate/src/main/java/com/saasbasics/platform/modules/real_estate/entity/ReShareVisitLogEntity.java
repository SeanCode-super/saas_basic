package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_share_visit_log")
public class ReShareVisitLogEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long shareGrantId;
    private String shareToken;
    private Long opportunityId;
    private Long advisorUserId;
    private String visitorLabel;
    private String eventType;
    private Long unitId;
    private String unitLabel;
    private String floorPlanName;
    private Integer staySeconds;
    private String detailText;
    private String clientIp;
    private LocalDateTime createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getShareGrantId() { return shareGrantId; }
    public void setShareGrantId(Long shareGrantId) { this.shareGrantId = shareGrantId; }
    public String getShareToken() { return shareToken; }
    public void setShareToken(String shareToken) { this.shareToken = shareToken; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getAdvisorUserId() { return advisorUserId; }
    public void setAdvisorUserId(Long advisorUserId) { this.advisorUserId = advisorUserId; }
    public String getVisitorLabel() { return visitorLabel; }
    public void setVisitorLabel(String visitorLabel) { this.visitorLabel = visitorLabel; }
    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }
    public Long getUnitId() { return unitId; }
    public void setUnitId(Long unitId) { this.unitId = unitId; }
    public String getUnitLabel() { return unitLabel; }
    public void setUnitLabel(String unitLabel) { this.unitLabel = unitLabel; }
    public String getFloorPlanName() { return floorPlanName; }
    public void setFloorPlanName(String floorPlanName) { this.floorPlanName = floorPlanName; }
    public Integer getStaySeconds() { return staySeconds; }
    public void setStaySeconds(Integer staySeconds) { this.staySeconds = staySeconds; }
    public String getDetailText() { return detailText; }
    public void setDetailText(String detailText) { this.detailText = detailText; }
    public String getClientIp() { return clientIp; }
    public void setClientIp(String clientIp) { this.clientIp = clientIp; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
