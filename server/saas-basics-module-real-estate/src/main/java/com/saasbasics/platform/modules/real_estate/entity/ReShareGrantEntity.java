package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_share_grant")
public class ReShareGrantEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long opportunityId;
    private Long creatorUserId;
    private String shareToken;
    private String recipientPhoneLast4;
    private String unitIdsJson;
    private String memberFeedbackJson;
    private String feedbackScope;
    private String disclaimerText;
    private Integer revoked;
    private Integer includeTour;
    private String selectionChannel;
    private Integer selectionRevision;
    private String selectionPricesJson;
    private String channelMemberDigest;
    private LocalDateTime channelGrantedAt;
    private LocalDateTime channelRevokedAt;
    private String issueKey;
    private String issueHash;
    private String publicStockHash;

    public String getIssueKey() { return issueKey; }
    public void setIssueKey(String value) { issueKey=value; }
    public String getIssueHash() { return issueHash; }
    public void setIssueHash(String value) { issueHash=value; }
    public String getPublicStockHash() { return publicStockHash; }
    public void setPublicStockHash(String value) { publicStockHash=value; }

    public String getSelectionChannel() { return selectionChannel; }
    public void setSelectionChannel(String value) { selectionChannel=value; }
    public Integer getSelectionRevision() { return selectionRevision; }
    public void setSelectionRevision(Integer value) { selectionRevision=value; }
    public String getSelectionPricesJson() { return selectionPricesJson; }
    public void setSelectionPricesJson(String value) { selectionPricesJson=value; }
    public String getChannelMemberDigest() { return channelMemberDigest; }
    public void setChannelMemberDigest(String value) { channelMemberDigest=value; }
    public LocalDateTime getChannelGrantedAt() { return channelGrantedAt; }
    public void setChannelGrantedAt(LocalDateTime value) { channelGrantedAt=value; }
    public LocalDateTime getChannelRevokedAt() { return channelRevokedAt; }
    public void setChannelRevokedAt(LocalDateTime value) { channelRevokedAt=value; }

    public Integer getIncludeTour() { return includeTour; }
    public void setIncludeTour(Integer value) { includeTour=value; }
    private LocalDateTime expiresAt;
    private LocalDateTime createdAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getOpportunityId() { return opportunityId; }
    public void setOpportunityId(Long opportunityId) { this.opportunityId = opportunityId; }
    public Long getCreatorUserId() { return creatorUserId; }
    public void setCreatorUserId(Long creatorUserId) { this.creatorUserId = creatorUserId; }
    public String getShareToken() { return shareToken; }
    public void setShareToken(String shareToken) { this.shareToken = shareToken; }
    public String getRecipientPhoneLast4() { return recipientPhoneLast4; }
    public void setRecipientPhoneLast4(String recipientPhoneLast4) { this.recipientPhoneLast4 = recipientPhoneLast4; }
    public String getUnitIdsJson() { return unitIdsJson; }
    public void setUnitIdsJson(String unitIdsJson) { this.unitIdsJson = unitIdsJson; }
    public String getMemberFeedbackJson() { return memberFeedbackJson; }
    public void setMemberFeedbackJson(String memberFeedbackJson) { this.memberFeedbackJson = memberFeedbackJson; }
    public String getFeedbackScope() { return feedbackScope; }
    public void setFeedbackScope(String feedbackScope) { this.feedbackScope = feedbackScope; }
    public String getDisclaimerText() { return disclaimerText; }
    public void setDisclaimerText(String disclaimerText) { this.disclaimerText = disclaimerText; }
    public Integer getRevoked() { return revoked; }
    public void setRevoked(Integer revoked) { this.revoked = revoked; }
    public LocalDateTime getExpiresAt() { return expiresAt; }
    public void setExpiresAt(LocalDateTime expiresAt) { this.expiresAt = expiresAt; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
