package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_appointment_chain")
public class ReAppointmentChainEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private String chainCode;
    private Long opportunityId;
    private String projectCode;
    private String status;
    private Long activeAppointmentId;
    private Long overdueCorrectedBy;
    private String overdueCorrectionReason;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public String getChainCode() { return chainCode; }
    public void setChainCode(String chainCode) { this.chainCode = chainCode; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public String getProjectCode() { return projectCode; }
    public void setProjectCode(String projectCode) { this.projectCode = projectCode; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Long getActiveAppointmentId() { return activeAppointmentId; }
    public void setActiveAppointmentId(Long activeAppointmentId) { this.activeAppointmentId = activeAppointmentId; }
    public Long getOverdueCorrectedBy() { return overdueCorrectedBy; }
    public void setOverdueCorrectedBy(Long overdueCorrectedBy) { this.overdueCorrectedBy = overdueCorrectedBy; }
    public String getOverdueCorrectionReason() { return overdueCorrectionReason; }
    public void setOverdueCorrectionReason(String overdueCorrectionReason) { this.overdueCorrectionReason = overdueCorrectionReason; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
