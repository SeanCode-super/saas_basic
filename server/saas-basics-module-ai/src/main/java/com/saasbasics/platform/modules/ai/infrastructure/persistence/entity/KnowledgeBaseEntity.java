package com.saasbasics.platform.modules.ai.infrastructure.persistence.entity;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import com.saasbasics.platform.common.model.BaseTenantEntity;
import java.time.LocalDateTime;

@TableName("ai_knowledge_base")
public class KnowledgeBaseEntity extends BaseTenantEntity {

    @TableField("kb_code")
    private String kbCode;

    @TableField("kb_name")
    private String kbName;

    @TableField("category")
    private String category;

    @TableField("embedding_model")
    private String embeddingModel;

    @TableField("rerank_model")
    private String rerankModel;

    @TableField("vector_store_type")
    private String vectorStoreType;

    @TableField("vector_endpoint")
    private String vectorEndpoint;

    @TableField("vector_collection")
    private String vectorCollection;

    @TableField("vector_api_key")
    private String vectorApiKey;

    @TableField("default_security_level")
    private String defaultSecurityLevel;

    @TableField("enable_ocr")
    private Integer enableOcr;

    @TableField("enable_query_rewrite")
    private Integer enableQueryRewrite;

    @TableField("enable_hallucination_guard")
    private Integer enableHallucinationGuard;

    @TableField("last_synced_at")
    private LocalDateTime lastSyncedAt;

    @TableField("chunk_size")
    private Integer chunkSize;

    @TableField("chunk_overlap")
    private Integer chunkOverlap;

    @TableField("chunk_strategy")
    private String chunkStrategy;

    @TableField("doc_count")
    private Integer docCount;

    @TableField("chunk_count")
    private Integer chunkCount;

    @TableField("status")
    private String status;

    public String getKbCode() { return kbCode; }
    public void setKbCode(String kbCode) { this.kbCode = kbCode; }
    public String getKbName() { return kbName; }
    public void setKbName(String kbName) { this.kbName = kbName; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getEmbeddingModel() { return embeddingModel; }
    public void setEmbeddingModel(String embeddingModel) { this.embeddingModel = embeddingModel; }
    public String getRerankModel() { return rerankModel; }
    public void setRerankModel(String rerankModel) { this.rerankModel = rerankModel; }
    public String getVectorStoreType() { return vectorStoreType; }
    public void setVectorStoreType(String vectorStoreType) { this.vectorStoreType = vectorStoreType; }
    public String getVectorEndpoint() { return vectorEndpoint; }
    public void setVectorEndpoint(String vectorEndpoint) { this.vectorEndpoint = vectorEndpoint; }
    public String getVectorCollection() { return vectorCollection; }
    public void setVectorCollection(String vectorCollection) { this.vectorCollection = vectorCollection; }
    public String getVectorApiKey() { return vectorApiKey; }
    public void setVectorApiKey(String vectorApiKey) { this.vectorApiKey = vectorApiKey; }
    public String getDefaultSecurityLevel() { return defaultSecurityLevel; }
    public void setDefaultSecurityLevel(String defaultSecurityLevel) { this.defaultSecurityLevel = defaultSecurityLevel; }
    public Integer getEnableOcr() { return enableOcr; }
    public void setEnableOcr(Integer enableOcr) { this.enableOcr = enableOcr; }
    public Integer getEnableQueryRewrite() { return enableQueryRewrite; }
    public void setEnableQueryRewrite(Integer enableQueryRewrite) { this.enableQueryRewrite = enableQueryRewrite; }
    public Integer getEnableHallucinationGuard() { return enableHallucinationGuard; }
    public void setEnableHallucinationGuard(Integer enableHallucinationGuard) { this.enableHallucinationGuard = enableHallucinationGuard; }
    public LocalDateTime getLastSyncedAt() { return lastSyncedAt; }
    public void setLastSyncedAt(LocalDateTime lastSyncedAt) { this.lastSyncedAt = lastSyncedAt; }
    public Integer getChunkSize() { return chunkSize; }
    public void setChunkSize(Integer chunkSize) { this.chunkSize = chunkSize; }
    public Integer getChunkOverlap() { return chunkOverlap; }
    public void setChunkOverlap(Integer chunkOverlap) { this.chunkOverlap = chunkOverlap; }
    public String getChunkStrategy() { return chunkStrategy; }
    public void setChunkStrategy(String chunkStrategy) { this.chunkStrategy = chunkStrategy; }
    public Integer getDocCount() { return docCount; }
    public void setDocCount(Integer docCount) { this.docCount = docCount; }
    public Integer getChunkCount() { return chunkCount; }
    public void setChunkCount(Integer chunkCount) { this.chunkCount = chunkCount; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
}
