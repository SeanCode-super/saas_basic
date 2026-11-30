package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_commission_dispute")
public class ReCommissionDisputeEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long ledgerId;
    private Long orderId;
    private Long appellantUserId;
    private String reasonCode;
    private String detailText;
    private String disputeStatus;
    private LocalDateTime slaDueAt;
    private String financeReply;
    private Long adjustmentLedgerId;
    private Long resolvedBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getLedgerId() { return ledgerId; }
    public void setLedgerId(Long ledgerId) { this.ledgerId = ledgerId; }
    public Long getOrderId() { return orderId; }
    public void setOrderId(Long orderId) { this.orderId = orderId; }
    public Long getAppellantUserId() { return appellantUserId; }
    public void setAppellantUserId(Long appellantUserId) { this.appellantUserId = appellantUserId; }
    public String getReasonCode() { return reasonCode; }
    public void setReasonCode(String reasonCode) { this.reasonCode = reasonCode; }
    public String getDetailText() { return detailText; }
    public void setDetailText(String detailText) { this.detailText = detailText; }
    public String getDisputeStatus() { return disputeStatus; }
    public void setDisputeStatus(String disputeStatus) { this.disputeStatus = disputeStatus; }
    public LocalDateTime getSlaDueAt() { return slaDueAt; }
    public void setSlaDueAt(LocalDateTime slaDueAt) { this.slaDueAt = slaDueAt; }
    public String getFinanceReply() { return financeReply; }
    public void setFinanceReply(String financeReply) { this.financeReply = financeReply; }
    public Long getAdjustmentLedgerId() { return adjustmentLedgerId; }
    public void setAdjustmentLedgerId(Long adjustmentLedgerId) { this.adjustmentLedgerId = adjustmentLedgerId; }
    public Long getResolvedBy() { return resolvedBy; }
    public void setResolvedBy(Long resolvedBy) { this.resolvedBy = resolvedBy; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
