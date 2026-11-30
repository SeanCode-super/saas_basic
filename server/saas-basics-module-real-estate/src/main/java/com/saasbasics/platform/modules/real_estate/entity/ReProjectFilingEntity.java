package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_project_filing")
public class ReProjectFilingEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Long projectId;
    private Long submitterUserId;
    private String maskedMobile;
    private LocalDateTime expectedVisitAt;
    private String verificationCode;
    private String protectionRuleTemplate;
    private Integer protectionDays;
    private Long appliedPolicyId;
    public Integer getProtectionDays(){ return protectionDays; }
    public void setProtectionDays(Integer days){ this.protectionDays=days; }
    public Long getAppliedPolicyId(){ return appliedPolicyId; }
    public void setAppliedPolicyId(Long id){ this.appliedPolicyId=id; }
    private LocalDateTime protectUntil;
    private String filingStatus;
    private String evidenceRef;
    private String adjudicationBasis;
    private Long adjudicatedBy;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long projectId) { this.projectId = projectId; }
    public Long getSubmitterUserId() { return submitterUserId; }
    public void setSubmitterUserId(Long submitterUserId) { this.submitterUserId = submitterUserId; }
    public String getMaskedMobile() { return maskedMobile; }
    public void setMaskedMobile(String maskedMobile) { this.maskedMobile = maskedMobile; }
    public LocalDateTime getExpectedVisitAt() { return expectedVisitAt; }
    public void setExpectedVisitAt(LocalDateTime expectedVisitAt) { this.expectedVisitAt = expectedVisitAt; }
    public String getVerificationCode() { return verificationCode; }
    public void setVerificationCode(String verificationCode) { this.verificationCode = verificationCode; }
    public String getProtectionRuleTemplate() { return protectionRuleTemplate; }
    public void setProtectionRuleTemplate(String protectionRuleTemplate) { this.protectionRuleTemplate = protectionRuleTemplate; }
    public LocalDateTime getProtectUntil() { return protectUntil; }
    public void setProtectUntil(LocalDateTime protectUntil) { this.protectUntil = protectUntil; }
    public String getFilingStatus() { return filingStatus; }
    public void setFilingStatus(String filingStatus) { this.filingStatus = filingStatus; }
    public String getEvidenceRef() { return evidenceRef; }
    public void setEvidenceRef(String evidenceRef) { this.evidenceRef = evidenceRef; }
    public String getAdjudicationBasis() { return adjudicationBasis; }
    public void setAdjudicationBasis(String adjudicationBasis) { this.adjudicationBasis = adjudicationBasis; }
    public Long getAdjudicatedBy() { return adjudicatedBy; }
    public void setAdjudicatedBy(Long adjudicatedBy) { this.adjudicatedBy = adjudicatedBy; }
    public Integer getVersion() { return version; }
    public void setVersion(Integer version) { this.version = version; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
