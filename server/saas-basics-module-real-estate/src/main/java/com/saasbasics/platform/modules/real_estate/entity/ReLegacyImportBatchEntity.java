package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_legacy_import_batch")
public class ReLegacyImportBatchEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private String importKind;
    private Integer totalCount;
    private Integer successCount;
    private Integer skippedCount;
    private java.math.BigDecimal reconciledAmount;
    public Integer getSkippedCount() { return skippedCount; }
    public void setSkippedCount(Integer value) { skippedCount=value; }
    public java.math.BigDecimal getReconciledAmount() { return reconciledAmount; }
    public void setReconciledAmount(java.math.BigDecimal value) { reconciledAmount=value; }
    private String errorSummary;
    private String status;
    private Long createdBy;
    private LocalDateTime createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public String getImportKind() { return importKind; }
    public void setImportKind(String importKind) { this.importKind = importKind; }
    public Integer getTotalCount() { return totalCount; }
    public void setTotalCount(Integer totalCount) { this.totalCount = totalCount; }
    public Integer getSuccessCount() { return successCount; }
    public void setSuccessCount(Integer successCount) { this.successCount = successCount; }
    public String getErrorSummary() { return errorSummary; }
    public void setErrorSummary(String errorSummary) { this.errorSummary = errorSummary; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Long getCreatedBy() { return createdBy; }
    public void setCreatedBy(Long createdBy) { this.createdBy = createdBy; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
