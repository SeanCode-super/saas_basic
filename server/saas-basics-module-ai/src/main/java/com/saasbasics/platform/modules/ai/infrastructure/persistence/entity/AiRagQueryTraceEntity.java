package com.saasbasics.platform.modules.ai.infrastructure.persistence.entity;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import com.saasbasics.platform.common.model.BaseTenantEntity;
import java.math.BigDecimal;

@TableName("ai_rag_query_trace")
public class AiRagQueryTraceEntity extends BaseTenantEntity {

    @TableField("kb_id")
    private Long kbId;
    @TableField("user_id")
    private Long userId;
    @TableField("username")
    private String username;
    @TableField("raw_question")
    private String rawQuestion;
    @TableField("rewritten_question")
    private String rewrittenQuestion;
    @TableField("acl_filter_summary")
    private String aclFilterSummary;
    @TableField("retrieval_engine")
    private String retrievalEngine;
    @TableField("embedding_engine")
    private String embeddingEngine;
    @TableField("rerank_engine")
    private String rerankEngine;
    @TableField("vector_store_type")
    private String vectorStoreType;
    @TableField("rewrite_ms")
    private Long rewriteMs;
    @TableField("retrieve_ms")
    private Long retrieveMs;
    @TableField("rerank_ms")
    private Long rerankMs;
    @TableField("llm_ms")
    private Long llmMs;
    @TableField("total_ms")
    private Long totalMs;
    @TableField("hit_count")
    private Integer hitCount;
    @TableField("faithfulness_score")
    private BigDecimal faithfulnessScore;
    @TableField("injection_blocked")
    private Integer injectionBlocked;
    @TableField("hallucination_flagged")
    private Integer hallucinationFlagged;
    @TableField("feedback_rating")
    private Integer feedbackRating;
    @TableField("feedback_note")
    private String feedbackNote;

    public Long getKbId() { return kbId; }
    public void setKbId(Long kbId) { this.kbId = kbId; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }
    public String getRawQuestion() { return rawQuestion; }
    public void setRawQuestion(String rawQuestion) { this.rawQuestion = rawQuestion; }
    public String getRewrittenQuestion() { return rewrittenQuestion; }
    public void setRewrittenQuestion(String rewrittenQuestion) { this.rewrittenQuestion = rewrittenQuestion; }
    public String getAclFilterSummary() { return aclFilterSummary; }
    public void setAclFilterSummary(String aclFilterSummary) { this.aclFilterSummary = aclFilterSummary; }
    public String getRetrievalEngine() { return retrievalEngine; }
    public void setRetrievalEngine(String retrievalEngine) { this.retrievalEngine = retrievalEngine; }
    public String getEmbeddingEngine() { return embeddingEngine; }
    public void setEmbeddingEngine(String embeddingEngine) { this.embeddingEngine = embeddingEngine; }
    public String getRerankEngine() { return rerankEngine; }
    public void setRerankEngine(String rerankEngine) { this.rerankEngine = rerankEngine; }
    public String getVectorStoreType() { return vectorStoreType; }
    public void setVectorStoreType(String vectorStoreType) { this.vectorStoreType = vectorStoreType; }
    public Long getRewriteMs() { return rewriteMs; }
    public void setRewriteMs(Long rewriteMs) { this.rewriteMs = rewriteMs; }
    public Long getRetrieveMs() { return retrieveMs; }
    public void setRetrieveMs(Long retrieveMs) { this.retrieveMs = retrieveMs; }
    public Long getRerankMs() { return rerankMs; }
    public void setRerankMs(Long rerankMs) { this.rerankMs = rerankMs; }
    public Long getLlmMs() { return llmMs; }
    public void setLlmMs(Long llmMs) { this.llmMs = llmMs; }
    public Long getTotalMs() { return totalMs; }
    public void setTotalMs(Long totalMs) { this.totalMs = totalMs; }
    public Integer getHitCount() { return hitCount; }
    public void setHitCount(Integer hitCount) { this.hitCount = hitCount; }
    public BigDecimal getFaithfulnessScore() { return faithfulnessScore; }
    public void setFaithfulnessScore(BigDecimal faithfulnessScore) { this.faithfulnessScore = faithfulnessScore; }
    public Integer getInjectionBlocked() { return injectionBlocked; }
    public void setInjectionBlocked(Integer injectionBlocked) { this.injectionBlocked = injectionBlocked; }
    public Integer getHallucinationFlagged() { return hallucinationFlagged; }
    public void setHallucinationFlagged(Integer hallucinationFlagged) { this.hallucinationFlagged = hallucinationFlagged; }
    public Integer getFeedbackRating() { return feedbackRating; }
    public void setFeedbackRating(Integer feedbackRating) { this.feedbackRating = feedbackRating; }
    public String getFeedbackNote() { return feedbackNote; }
    public void setFeedbackNote(String feedbackNote) { this.feedbackNote = feedbackNote; }
}
