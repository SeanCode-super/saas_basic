package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@TableName("biz_re_lottery_chip")
public class ReLotteryChipEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long projectId;
    private String batchCode;
    private Long opportunityId;
    private String chipNo;
    private String intentLayout;
    private BigDecimal earnestAmount;
    private String earnestStatus;
    private Integer lotteryRank;
    private String lotterySnapshotHash;
    private String selectionStatus;
    private Long selectedUnitId;
    private LocalDateTime callExpiresAt;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public String getBatchCode() { return batchCode; }
    public void setBatchCode(String batchCode) { this.batchCode = batchCode; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public String getChipNo() { return chipNo; }
    public void setChipNo(String chipNo) { this.chipNo = chipNo; }
    public String getIntentLayout() { return intentLayout; }
    public void setIntentLayout(String intentLayout) { this.intentLayout = intentLayout; }
    public BigDecimal getEarnestAmount() { return earnestAmount; }
    public void setEarnestAmount(BigDecimal earnestAmount) { this.earnestAmount = earnestAmount; }
    public String getEarnestStatus() { return earnestStatus; }
    public void setEarnestStatus(String earnestStatus) { this.earnestStatus = earnestStatus; }
    public Integer getLotteryRank() { return lotteryRank; }
    public void setLotteryRank(Integer lotteryRank) { this.lotteryRank = lotteryRank; }
    public String getLotterySnapshotHash() { return lotterySnapshotHash; }
    public void setLotterySnapshotHash(String lotterySnapshotHash) { this.lotterySnapshotHash = lotterySnapshotHash; }
    public String getSelectionStatus() { return selectionStatus; }
    public void setSelectionStatus(String selectionStatus) { this.selectionStatus = selectionStatus; }
    public Long getSelectedUnitId() { return selectedUnitId; }
    public void setSelectedUnitId(Long selectedUnitId) { this.selectedUnitId = selectedUnitId; }
    public LocalDateTime getCallExpiresAt() { return callExpiresAt; }
    public void setCallExpiresAt(LocalDateTime callExpiresAt) { this.callExpiresAt = callExpiresAt; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
