package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@TableName("biz_re_opportunity")
public class ReOpportunityEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private String opportunityCode;
    private String title;
    private Long crmBusinessId;
    private Long primaryCustomerId;
    private Long familyId;
    private Long ownerUserId;
    private String ownerUserName;
    private Long deptId;
    private String sourceType;
    private String originChannel;
    private String originalSource;
    private String sourceEvidenceNo;
    private String visibilityScope;
    private Integer inPool;
    private Long currentPoolId;
    private LocalDateTime protectionUntil;
    private Long excludedReclaimUserId;
    private LocalDateTime excludedReclaimUntil;
    private String stage;
    private Integer intentLevel;
    private String intentBasis;
    private String purpose;
    private String paymentMethod;
    private String budgetCurrency;
    private BigDecimal budgetMin;
    private BigDecimal budgetMax;
    private BigDecimal downPaymentMin;
    private BigDecimal downPaymentMax;
    private BigDecimal monthlyPayMin;
    private BigDecimal monthlyPayMax;
    private LocalDate plannedMoveInDate;
    private LocalDate plannedDecisionDate;
    private Integer oldHomeSaleDependent;
    private String oldHomeNotes;
    private String competingProjectsJson;
    private String blockersText;
    private String nextAction;
    private LocalDateTime nextActionDueAt;
    private String deferReason;
    private String customFieldsJson;
    private Integer version;
    private LocalDateTime createdAt;
    private Long createdBy;
    private LocalDateTime updatedAt;
    private Long updatedBy;
    private Integer deleted;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public String getOpportunityCode() { return opportunityCode; }
    public void setOpportunityCode(String opportunityCode) { this.opportunityCode = opportunityCode; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public Long getCrmBusinessId() { return crmBusinessId; }
    public void setCrmBusinessId(Long crmBusinessId) { this.crmBusinessId = crmBusinessId; }
    public Long getPrimaryCustomerId() { return primaryCustomerId; }
    public void setPrimaryCustomerId(Long primaryCustomerId) { this.primaryCustomerId = primaryCustomerId; }
    public Long getFamilyId() { return familyId; }
    public void setFamilyId(Long familyId) { this.familyId = familyId; }
    public Long getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(Long ownerUserId) { this.ownerUserId = ownerUserId; }
    public String getOwnerUserName() { return ownerUserName; }
    public void setOwnerUserName(String ownerUserName) { this.ownerUserName = ownerUserName; }
    public Long getDeptId() { return deptId; }
    public void setDeptId(Long deptId) { this.deptId = deptId; }
    public String getOriginChannel() { return originChannel; }
    public void setOriginChannel(String originChannel) { this.originChannel = originChannel; }
    public String getSourceType() { return sourceType; }
    public void setSourceType(String sourceType) { this.sourceType = sourceType; }
    public String getOriginalSource() { return originalSource; }
    public void setOriginalSource(String originalSource) { this.originalSource = originalSource; }
    public String getSourceEvidenceNo() { return sourceEvidenceNo; }
    public void setSourceEvidenceNo(String sourceEvidenceNo) { this.sourceEvidenceNo = sourceEvidenceNo; }
    public String getVisibilityScope() { return visibilityScope; }
    public void setVisibilityScope(String visibilityScope) { this.visibilityScope = visibilityScope; }
    public Integer getInPool() { return inPool; }
    public void setInPool(Integer inPool) { this.inPool = inPool; }
    public Long getCurrentPoolId() { return currentPoolId; }
    public void setCurrentPoolId(Long currentPoolId) { this.currentPoolId = currentPoolId; }
    public LocalDateTime getProtectionUntil() { return protectionUntil; }
    public void setProtectionUntil(LocalDateTime protectionUntil) { this.protectionUntil = protectionUntil; }
    public Long getExcludedReclaimUserId() { return excludedReclaimUserId; }
    public void setExcludedReclaimUserId(Long excludedReclaimUserId) { this.excludedReclaimUserId = excludedReclaimUserId; }
    public LocalDateTime getExcludedReclaimUntil() { return excludedReclaimUntil; }
    public void setExcludedReclaimUntil(LocalDateTime excludedReclaimUntil) { this.excludedReclaimUntil = excludedReclaimUntil; }
    public String getStage() { return stage; }
    public void setStage(String stage) { this.stage = stage; }
    public Integer getIntentLevel() { return intentLevel; }
    public void setIntentLevel(Integer intentLevel) { this.intentLevel = intentLevel; }
    public String getIntentBasis() { return intentBasis; }
    public void setIntentBasis(String intentBasis) { this.intentBasis = intentBasis; }
    public String getPurpose() { return purpose; }
    public void setPurpose(String purpose) { this.purpose = purpose; }
    public String getPaymentMethod() { return paymentMethod; }
    public void setPaymentMethod(String paymentMethod) { this.paymentMethod = paymentMethod; }
    public String getBudgetCurrency() { return budgetCurrency; }
    public void setBudgetCurrency(String budgetCurrency) { this.budgetCurrency = budgetCurrency; }
    public BigDecimal getBudgetMin() { return budgetMin; }
    public void setBudgetMin(BigDecimal budgetMin) { this.budgetMin = budgetMin; }
    public BigDecimal getBudgetMax() { return budgetMax; }
    public void setBudgetMax(BigDecimal budgetMax) { this.budgetMax = budgetMax; }
    public BigDecimal getDownPaymentMin() { return downPaymentMin; }
    public void setDownPaymentMin(BigDecimal downPaymentMin) { this.downPaymentMin = downPaymentMin; }
    public BigDecimal getDownPaymentMax() { return downPaymentMax; }
    public void setDownPaymentMax(BigDecimal downPaymentMax) { this.downPaymentMax = downPaymentMax; }
    public BigDecimal getMonthlyPayMin() { return monthlyPayMin; }
    public void setMonthlyPayMin(BigDecimal monthlyPayMin) { this.monthlyPayMin = monthlyPayMin; }
    public BigDecimal getMonthlyPayMax() { return monthlyPayMax; }
    public void setMonthlyPayMax(BigDecimal monthlyPayMax) { this.monthlyPayMax = monthlyPayMax; }
    public LocalDate getPlannedMoveInDate() { return plannedMoveInDate; }
    public void setPlannedMoveInDate(LocalDate plannedMoveInDate) { this.plannedMoveInDate = plannedMoveInDate; }
    public LocalDate getPlannedDecisionDate() { return plannedDecisionDate; }
    public void setPlannedDecisionDate(LocalDate plannedDecisionDate) { this.plannedDecisionDate = plannedDecisionDate; }
    public Integer getOldHomeSaleDependent() { return oldHomeSaleDependent; }
    public void setOldHomeSaleDependent(Integer oldHomeSaleDependent) { this.oldHomeSaleDependent = oldHomeSaleDependent; }
    public String getOldHomeNotes() { return oldHomeNotes; }
    public void setOldHomeNotes(String oldHomeNotes) { this.oldHomeNotes = oldHomeNotes; }
    public String getCompetingProjectsJson() { return competingProjectsJson; }
    public void setCompetingProjectsJson(String competingProjectsJson) { this.competingProjectsJson = competingProjectsJson; }
    public String getBlockersText() { return blockersText; }
    public void setBlockersText(String blockersText) { this.blockersText = blockersText; }
    public String getNextAction() { return nextAction; }
    public void setNextAction(String nextAction) { this.nextAction = nextAction; }
    public LocalDateTime getNextActionDueAt() { return nextActionDueAt; }
    public void setNextActionDueAt(LocalDateTime nextActionDueAt) { this.nextActionDueAt = nextActionDueAt; }
    public String getDeferReason() { return deferReason; }
    public void setDeferReason(String deferReason) { this.deferReason = deferReason; }
    public String getCustomFieldsJson() { return customFieldsJson; }
    public void setCustomFieldsJson(String customFieldsJson) { this.customFieldsJson = customFieldsJson; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public Long getCreatedBy() { return createdBy; }
    public void setCreatedBy(Long createdBy) { this.createdBy = createdBy; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
    public Long getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(Long updatedBy) { this.updatedBy = updatedBy; }
    public Integer getDeleted() { return deleted; }
    public void setDeleted(Integer deleted) { this.deleted = deleted; }
}
