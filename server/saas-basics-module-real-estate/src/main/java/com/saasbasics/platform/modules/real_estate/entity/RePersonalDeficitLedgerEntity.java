package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_personal_deficit_ledger")
public class RePersonalDeficitLedgerEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long projectId;
    private Long orderId;
    private Long beneficiaryUserId;
    private Long sourceLedgerId;
    private String triggerReason;
    private BigDecimal deficitAmount;
    private BigDecimal remainingDeficitAmount;
    private String settlementMonth;
    private String status;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public Long getOrderId() { return orderId; }
    public void setOrderId(Long orderId) { this.orderId = orderId; }
    public Long getBeneficiaryUserId() { return beneficiaryUserId; }
    public void setBeneficiaryUserId(Long beneficiaryUserId) { this.beneficiaryUserId = beneficiaryUserId; }
    public Long getSourceLedgerId() { return sourceLedgerId; }
    public void setSourceLedgerId(Long sourceLedgerId) { this.sourceLedgerId = sourceLedgerId; }
    public String getTriggerReason() { return triggerReason; }
    public void setTriggerReason(String triggerReason) { this.triggerReason = triggerReason; }
    public BigDecimal getDeficitAmount() { return deficitAmount; }
    public void setDeficitAmount(BigDecimal deficitAmount) { this.deficitAmount = deficitAmount; }
    public BigDecimal getRemainingDeficitAmount() { return remainingDeficitAmount; }
    public void setRemainingDeficitAmount(BigDecimal remainingDeficitAmount) { this.remainingDeficitAmount = remainingDeficitAmount; }
    public String getSettlementMonth() { return settlementMonth; }
    public void setSettlementMonth(String settlementMonth) { this.settlementMonth = settlementMonth; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
