package com.saasbasics.platform.modules.ai.infrastructure.persistence.entity;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import com.saasbasics.platform.common.model.BaseTenantEntity;

@TableName("ai_knowledge_doc")
public class KnowledgeDocEntity extends BaseTenantEntity {

    @TableField("kb_id")
    private Long kbId;

    @TableField("doc_name")
    private String docName;

    @TableField("file_type")
    private String fileType;

    @TableField("file_size")
    private Long fileSize;

    @TableField("object_key")
    private String objectKey;

    @TableField("content_sha256")
    private String contentSha256;

    @TableField("source_type")
    private String sourceType;

    @TableField("source_ref")
    private String sourceRef;

    @TableField("visibility_scope")
    private String visibilityScope;

    @TableField("security_level")
    private String securityLevel;

    @TableField("allowed_dept_ids")
    private String allowedDeptIds;

    @TableField("allowed_role_codes")
    private String allowedRoleCodes;

    @TableField("parse_status")
    private String parseStatus;

    @TableField("parse_mode")
    private String parseMode;

    @TableField("doc_version")
    private Integer docVersion;

    @TableField("chunk_count")
    private Integer chunkCount;

    @TableField("char_count")
    private Integer charCount;

    @TableField("summary")
    private String summary;

    @TableField("raw_text")
    private String rawText;

    public Long getKbId() { return kbId; }
    public void setKbId(Long kbId) { this.kbId = kbId; }
    public String getDocName() { return docName; }
    public void setDocName(String docName) { this.docName = docName; }
    public String getFileType() { return fileType; }
    public void setFileType(String fileType) { this.fileType = fileType; }
    public Long getFileSize() { return fileSize; }
    public void setFileSize(Long fileSize) { this.fileSize = fileSize; }
    public String getObjectKey() { return objectKey; }
    public void setObjectKey(String objectKey) { this.objectKey = objectKey; }
    public String getContentSha256() { return contentSha256; }
    public void setContentSha256(String contentSha256) { this.contentSha256 = contentSha256; }
    public String getSourceType() { return sourceType; }
    public void setSourceType(String sourceType) { this.sourceType = sourceType; }
    public String getSourceRef() { return sourceRef; }
    public void setSourceRef(String sourceRef) { this.sourceRef = sourceRef; }
    public String getVisibilityScope() { return visibilityScope; }
    public void setVisibilityScope(String visibilityScope) { this.visibilityScope = visibilityScope; }
    public String getSecurityLevel() { return securityLevel; }
    public void setSecurityLevel(String securityLevel) { this.securityLevel = securityLevel; }
    public String getAllowedDeptIds() { return allowedDeptIds; }
    public void setAllowedDeptIds(String allowedDeptIds) { this.allowedDeptIds = allowedDeptIds; }
    public String getAllowedRoleCodes() { return allowedRoleCodes; }
    public void setAllowedRoleCodes(String allowedRoleCodes) { this.allowedRoleCodes = allowedRoleCodes; }
    public String getParseStatus() { return parseStatus; }
    public void setParseStatus(String parseStatus) { this.parseStatus = parseStatus; }
    public String getParseMode() { return parseMode; }
    public void setParseMode(String parseMode) { this.parseMode = parseMode; }
    public Integer getDocVersion() { return docVersion; }
    public void setDocVersion(Integer docVersion) { this.docVersion = docVersion; }
    public Integer getChunkCount() { return chunkCount; }
    public void setChunkCount(Integer chunkCount) { this.chunkCount = chunkCount; }
    public Integer getCharCount() { return charCount; }
    public void setCharCount(Integer charCount) { this.charCount = charCount; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getRawText() { return rawText; }
    public void setRawText(String rawText) { this.rawText = rawText; }
}
