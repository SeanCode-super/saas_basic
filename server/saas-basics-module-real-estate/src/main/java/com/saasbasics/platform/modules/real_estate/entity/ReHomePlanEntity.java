package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.*;
import java.math.BigDecimal;
import java.time.*;

@TableName("biz_re_home_plan")
public class ReHomePlanEntity {
    @TableId(type=IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Long ownerUserId;
    private String planKind;
    private String title;
    private LocalDate dueDate;
    private LocalDate oldHomeFundsDate;
    private String fundsDateCertainty;
    private Long holdRequestId;
    private LocalDate deadlineSnapshot;
    private String timelineEvidence;
    private Long targetProjectId;
    private Long targetUnitId;
    private String targetUnitLabel;
    public LocalDate getOldHomeFundsDate(){return oldHomeFundsDate;}
    public void setOldHomeFundsDate(LocalDate value){oldHomeFundsDate=value;}
    public String getFundsDateCertainty(){return fundsDateCertainty;}
    public void setFundsDateCertainty(String value){fundsDateCertainty=value;}
    public Long getHoldRequestId(){return holdRequestId;}
    public void setHoldRequestId(Long value){holdRequestId=value;}
    public LocalDate getDeadlineSnapshot(){return deadlineSnapshot;}
    public void setDeadlineSnapshot(LocalDate value){deadlineSnapshot=value;}
    public String getTimelineEvidence(){return timelineEvidence;}
    public void setTimelineEvidence(String value){timelineEvidence=value;}
    public Long getTargetProjectId(){return targetProjectId;}
    public void setTargetProjectId(Long value){targetProjectId=value;}
    public Long getTargetUnitId(){return targetUnitId;}
    public void setTargetUnitId(Long value){targetUnitId=value;}
    public String getTargetUnitLabel(){return targetUnitLabel;}
    public void setTargetUnitLabel(String value){targetUnitLabel=value;}
    private String status;
    private LocalDateTime createdAt;
    public Long getId() { return id; }
    public void setId(Long value) { id=value; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long value) { tenantId=value; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long value) { opportunityId=value; }
    public Long getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(Long value) { ownerUserId=value; }
    public String getPlanKind() { return planKind; }
    public void setPlanKind(String value) { planKind=value; }
    public String getTitle() { return title; }
    public void setTitle(String value) { title=value; }
    public LocalDate getDueDate() { return dueDate; }
    public void setDueDate(LocalDate value) { dueDate=value; }
    public String getStatus() { return status; }
    public void setStatus(String value) { status=value; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime value) { createdAt=value; }
}
