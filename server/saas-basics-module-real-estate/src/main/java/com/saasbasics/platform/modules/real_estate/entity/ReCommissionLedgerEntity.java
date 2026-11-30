package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_commission_ledger")
public class ReCommissionLedgerEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long commissionSchemeId;
    public Long getCommissionSchemeId(){return commissionSchemeId;}
    public void setCommissionSchemeId(Long value){commissionSchemeId=value;}
    private Long tenantId;
    private Long orderId;
    private Long projectId;
    private Long beneficiaryUserId;
    private String contributionRole;
    private String ledgerType;
    private BigDecimal baseAmount;
    private BigDecimal splitPct;
    private BigDecimal commissionAmount;
    private String currency;
    private String settlementMonth;
    private String settlementStatus;
    private Long sourceReceiptId;
    private Long sourceLedgerId;
    @com.baomidou.mybatisplus.annotation.TableField(exist=false) private BigDecimal tierEligibleAmount;
    public BigDecimal getTierEligibleAmount(){return tierEligibleAmount;}
    public void setTierEligibleAmount(BigDecimal value){tierEligibleAmount=value;}
    private Long tierRuleId;
    private String tierBaseMonth;
    public Long getTierRuleId() { return tierRuleId; }
    public void setTierRuleId(Long value) { tierRuleId=value; }
    public String getTierBaseMonth() { return tierBaseMonth; }
    public void setTierBaseMonth(String value) { tierBaseMonth=value; }
    private Long refundDocumentId;
    private BigDecimal paidCommissionAmount;
    public Long getSourceLedgerId() {return sourceLedgerId;}
    public void setSourceLedgerId(Long value) {sourceLedgerId=value;}
    public Long getRefundDocumentId() {return refundDocumentId;}
    public void setRefundDocumentId(Long value) {refundDocumentId=value;}
    public BigDecimal getPaidCommissionAmount() {return paidCommissionAmount;}
    public void setPaidCommissionAmount(BigDecimal value) {paidCommissionAmount=value;}
    private String note;
    private LocalDateTime createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOrderId() { return orderId; }
    public void setOrderId(Long orderId) { this.orderId = orderId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public Long getBeneficiaryUserId() { return beneficiaryUserId; }
    public void setBeneficiaryUserId(Long beneficiaryUserId) { this.beneficiaryUserId = beneficiaryUserId; }
    public String getContributionRole() { return contributionRole; }
    public void setContributionRole(String contributionRole) { this.contributionRole = contributionRole; }
    public String getLedgerType() { return ledgerType; }
    public void setLedgerType(String ledgerType) { this.ledgerType = ledgerType; }
    public BigDecimal getBaseAmount() { return baseAmount; }
    public void setBaseAmount(BigDecimal baseAmount) { this.baseAmount = baseAmount; }
    public BigDecimal getSplitPct() { return splitPct; }
    public void setSplitPct(BigDecimal splitPct) { this.splitPct = splitPct; }
    public BigDecimal getCommissionAmount() { return commissionAmount; }
    public void setCommissionAmount(BigDecimal commissionAmount) { this.commissionAmount = commissionAmount; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public String getSettlementMonth() { return settlementMonth; }
    public void setSettlementMonth(String settlementMonth) { this.settlementMonth = settlementMonth; }
    public String getSettlementStatus() { return settlementStatus; }
    public void setSettlementStatus(String settlementStatus) { this.settlementStatus = settlementStatus; }
    public Long getSourceReceiptId() { return sourceReceiptId; }
    public void setSourceReceiptId(Long sourceReceiptId) { this.sourceReceiptId = sourceReceiptId; }
    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
