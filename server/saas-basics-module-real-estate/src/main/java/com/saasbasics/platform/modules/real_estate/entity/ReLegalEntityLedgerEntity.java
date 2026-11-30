package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_legal_entity_ledger")
public class ReLegalEntityLedgerEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private String batchNo;
    private String legalEntityName;
    private String appliedPoliciesJson;
    public String getAppliedPoliciesJson(){return appliedPoliciesJson;}
    public void setAppliedPoliciesJson(String value){appliedPoliciesJson=value;}
    private String settlementMonth;
    @com.baomidou.mybatisplus.annotation.TableField(updateStrategy=com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
    private BigDecimal totalCommissionAmount;
    @com.baomidou.mybatisplus.annotation.TableField(updateStrategy=com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
    private BigDecimal totalReceiptAmount;
    private String reconcileStatus;
    private String voucherPayloadJson;
    private Integer retryCount;
    @com.baomidou.mybatisplus.annotation.TableField(exist=false) private String latestAttemptKey;
    public String getLatestAttemptKey(){return latestAttemptKey;}
    public void setLatestAttemptKey(String value){latestAttemptKey=value;}
    private String voucherKey;
    private String totalsByCurrencyJson;
    private String externalPostingRef;
    public String getVoucherKey(){return voucherKey;}
    public void setVoucherKey(String value){voucherKey=value;}
    public String getTotalsByCurrencyJson(){return totalsByCurrencyJson;}
    public void setTotalsByCurrencyJson(String value){totalsByCurrencyJson=value;}
    public String getExternalPostingRef(){return externalPostingRef;}
    public void setExternalPostingRef(String value){externalPostingRef=value;}
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public String getBatchNo() { return batchNo; }
    public void setBatchNo(String batchNo) { this.batchNo = batchNo; }
    public String getLegalEntityName() { return legalEntityName; }
    public void setLegalEntityName(String legalEntityName) { this.legalEntityName = legalEntityName; }
    public String getSettlementMonth() { return settlementMonth; }
    public void setSettlementMonth(String settlementMonth) { this.settlementMonth = settlementMonth; }
    public BigDecimal getTotalCommissionAmount() { return totalCommissionAmount; }
    public void setTotalCommissionAmount(BigDecimal totalCommissionAmount) { this.totalCommissionAmount = totalCommissionAmount; }
    public BigDecimal getTotalReceiptAmount() { return totalReceiptAmount; }
    public void setTotalReceiptAmount(BigDecimal totalReceiptAmount) { this.totalReceiptAmount = totalReceiptAmount; }
    public String getReconcileStatus() { return reconcileStatus; }
    public void setReconcileStatus(String reconcileStatus) { this.reconcileStatus = reconcileStatus; }
    public String getVoucherPayloadJson() { return voucherPayloadJson; }
    public void setVoucherPayloadJson(String voucherPayloadJson) { this.voucherPayloadJson = voucherPayloadJson; }
    public Integer getRetryCount() { return retryCount; }
    public void setRetryCount(Integer retryCount) { this.retryCount = retryCount; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
