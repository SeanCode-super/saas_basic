package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_receipt_record")
public class ReReceiptRecordEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long orderId;
    private Long projectId;
    private Long scheduleId;
    private String receiptKind;
    private String saleMode;
    private String receivingLegalEntity;
    private String settlementChannel;
    private BigDecimal amount;
    private String currency;
    private String payerName;
    private String payerAccountRef;
    public String getPayerName(){return payerName;}
    public void setPayerName(String value){payerName=value;}
    public String getPayerAccountRef(){return payerAccountRef;}
    public void setPayerAccountRef(String value){payerAccountRef=value;}
    private String voucherNo;
    private LocalDateTime receivedAt;
    private String status;
    private String idempotencyKey;
    private String accountingMonth;
    public String getAccountingMonth(){return accountingMonth;}
    public void setAccountingMonth(String value){accountingMonth=value;}
    private LocalDateTime createdAt;
    private Long createdBy;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOrderId() { return orderId; }
    public void setOrderId(Long orderId) { this.orderId = orderId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public Long getScheduleId() { return scheduleId; }
    public void setScheduleId(Long scheduleId) { this.scheduleId = scheduleId; }
    public String getReceiptKind() { return receiptKind; }
    public void setReceiptKind(String receiptKind) { this.receiptKind = receiptKind; }
    public String getSaleMode() { return saleMode; }
    public void setSaleMode(String saleMode) { this.saleMode = saleMode; }
    public String getReceivingLegalEntity() { return receivingLegalEntity; }
    public void setReceivingLegalEntity(String receivingLegalEntity) { this.receivingLegalEntity = receivingLegalEntity; }
    public String getSettlementChannel() { return settlementChannel; }
    public void setSettlementChannel(String settlementChannel) { this.settlementChannel = settlementChannel; }
    public BigDecimal getAmount() { return amount; }
    public void setAmount(BigDecimal amount) { this.amount = amount; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public String getVoucherNo() { return voucherNo; }
    public void setVoucherNo(String voucherNo) { this.voucherNo = voucherNo; }
    public LocalDateTime getReceivedAt() { return receivedAt; }
    public void setReceivedAt(LocalDateTime receivedAt) { this.receivedAt = receivedAt; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public Long getCreatedBy() { return createdBy; }
    public void setCreatedBy(Long createdBy) { this.createdBy = createdBy; }
}
