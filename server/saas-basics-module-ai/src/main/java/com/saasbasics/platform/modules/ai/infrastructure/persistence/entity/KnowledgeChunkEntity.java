package com.saasbasics.platform.modules.ai.infrastructure.persistence.entity;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import com.saasbasics.platform.common.model.BaseTenantEntity;

@TableName("ai_knowledge_chunk")
public class KnowledgeChunkEntity extends BaseTenantEntity {

    @TableField("kb_id")
    private Long kbId;

    @TableField("doc_id")
    private Long docId;

    @TableField("chunk_index")
    private Integer chunkIndex;

    @TableField("parent_chunk_index")
    private Integer parentChunkIndex;

    @TableField("page_no")
    private Integer pageNo;

    @TableField("section_title")
    private String sectionTitle;

    @TableField("content")
    private String content;

    @TableField("parent_content")
    private String parentContent;

    @TableField("token_count")
    private Integer tokenCount;

    @TableField("embedding_json")
    private String embeddingJson;

    @TableField("embedding_model")
    private String embeddingModel;

    @TableField("embedding_dims")
    private Integer embeddingDims;

    @TableField("content_sha256")
    private String contentSha256;

    @TableField("keywords")
    private String keywords;

    public Long getKbId() { return kbId; }
    public void setKbId(Long kbId) { this.kbId = kbId; }
    public Long getDocId() { return docId; }
    public void setDocId(Long docId) { this.docId = docId; }
    public Integer getChunkIndex() { return chunkIndex; }
    public void setChunkIndex(Integer chunkIndex) { this.chunkIndex = chunkIndex; }
    public Integer getParentChunkIndex() { return parentChunkIndex; }
    public void setParentChunkIndex(Integer parentChunkIndex) { this.parentChunkIndex = parentChunkIndex; }
    public Integer getPageNo() { return pageNo; }
    public void setPageNo(Integer pageNo) { this.pageNo = pageNo; }
    public String getSectionTitle() { return sectionTitle; }
    public void setSectionTitle(String sectionTitle) { this.sectionTitle = sectionTitle; }
    public String getContent() { return content; }
    public void setContent(String content) { this.content = content; }
    public String getParentContent() { return parentContent; }
    public void setParentContent(String parentContent) { this.parentContent = parentContent; }
    public Integer getTokenCount() { return tokenCount; }
    public void setTokenCount(Integer tokenCount) { this.tokenCount = tokenCount; }
    public String getEmbeddingJson() { return embeddingJson; }
    public void setEmbeddingJson(String embeddingJson) { this.embeddingJson = embeddingJson; }
    public String getEmbeddingModel() { return embeddingModel; }
    public void setEmbeddingModel(String embeddingModel) { this.embeddingModel = embeddingModel; }
    public Integer getEmbeddingDims() { return embeddingDims; }
    public void setEmbeddingDims(Integer embeddingDims) { this.embeddingDims = embeddingDims; }
    public String getContentSha256() { return contentSha256; }
    public void setContentSha256(String contentSha256) { this.contentSha256 = contentSha256; }
    public String getKeywords() { return keywords; }
    public void setKeywords(String keywords) { this.keywords = keywords; }
}
