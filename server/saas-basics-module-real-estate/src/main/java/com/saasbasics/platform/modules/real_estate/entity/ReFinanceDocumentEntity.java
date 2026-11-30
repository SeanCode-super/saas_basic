package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.*;
import java.math.BigDecimal;
import java.time.*;

@TableName("biz_re_finance_document")
public class ReFinanceDocumentEntity {
    @TableId(type=IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long orderId;
    private Long projectId;
    private String legalEntity;
    private String documentKind;
    private String documentNo;
    private String counterparty;
    private BigDecimal amount;
    private String currency;
    private LocalDate dueDate;
    private Long sourceReceiptId;
    private String status;
    private String evidence;
    private Long createdBy;
    private Long reviewedBy;
    private String paymentVoucher;
    private Long paidBy;
    private LocalDateTime paidAt;
    public String getPaymentVoucher(){return paymentVoucher;}
    public void setPaymentVoucher(String value){paymentVoucher=value;}
    public Long getPaidBy(){return paidBy;}
    public void setPaidBy(Long value){paidBy=value;}
    public LocalDateTime getPaidAt(){return paidAt;}
    public void setPaidAt(LocalDateTime value){paidAt=value;}
    private String refundRoute;
    private String refundAccountRef;
    private String refundAuthorizationRef;
    public String getRefundRoute(){return refundRoute;}
    public void setRefundRoute(String value){refundRoute=value;}
    public String getRefundAccountRef(){return refundAccountRef;}
    public void setRefundAccountRef(String value){refundAccountRef=value;}
    public String getRefundAuthorizationRef(){return refundAuthorizationRef;}
    public void setRefundAuthorizationRef(String value){refundAuthorizationRef=value;}
    private String accountingMonth;
    public String getAccountingMonth(){return accountingMonth;}
    public void setAccountingMonth(String value){accountingMonth=value;}
    private LocalDateTime createdAt;
    public Long getId() { return id; }
    public void setId(Long value) { id=value; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long value) { tenantId=value; }
    public Long getOrderId() { return orderId; }
    public void setOrderId(Long value) { orderId=value; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long value) { projectId=value; }
    public String getLegalEntity() { return legalEntity; }
    public void setLegalEntity(String value) { legalEntity=value; }
    public String getDocumentKind() { return documentKind; }
    public void setDocumentKind(String value) { documentKind=value; }
    public String getDocumentNo() { return documentNo; }
    public void setDocumentNo(String value) { documentNo=value; }
    public String getCounterparty() { return counterparty; }
    public void setCounterparty(String value) { counterparty=value; }
    public BigDecimal getAmount() { return amount; }
    public void setAmount(BigDecimal value) { amount=value; }
    public String getCurrency() { return currency; }
    public void setCurrency(String value) { currency=value; }
    public LocalDate getDueDate() { return dueDate; }
    public void setDueDate(LocalDate value) { dueDate=value; }
    public Long getSourceReceiptId() { return sourceReceiptId; }
    public void setSourceReceiptId(Long value) { sourceReceiptId=value; }
    public String getStatus() { return status; }
    public void setStatus(String value) { status=value; }
    public String getEvidence() { return evidence; }
    public void setEvidence(String value) { evidence=value; }
    public Long getCreatedBy() { return createdBy; }
    public void setCreatedBy(Long value) { createdBy=value; }
    public Long getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(Long value) { reviewedBy=value; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime value) { createdAt=value; }
}
