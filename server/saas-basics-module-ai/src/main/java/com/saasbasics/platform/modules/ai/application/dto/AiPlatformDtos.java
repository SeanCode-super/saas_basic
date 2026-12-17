package com.saasbasics.platform.modules.ai.application.dto;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * Enterprise Knowledge Base RAG, Agent Studio & Fine-Tuning Workbench DTOs.
 */
public final class AiPlatformDtos {

    private AiPlatformDtos() {
    }

    // --- Knowledge Base & RAG ---
    public record KnowledgeBaseDTO(
            Long id,
            String kbCode,
            String kbName,
            String category,
            String embeddingModel,
            int chunkSize,
            int chunkOverlap,
            int docCount,
            int chunkCount,
            String status,
            String remark,
            LocalDateTime updatedAt,
            String chunkStrategy,
            String rerankModel,
            String vectorStoreType,
            String vectorEndpoint,
            String vectorCollection,
            boolean hasVectorApiKey,
            String defaultSecurityLevel,
            boolean enableOcr,
            boolean enableQueryRewrite,
            boolean enableHallucinationGuard,
            LocalDateTime lastSyncedAt
    ) {
        public KnowledgeBaseDTO(Long id, String kbCode, String kbName, String category, String embeddingModel,
                                int chunkSize, int chunkOverlap, int docCount, int chunkCount,
                                String status, String remark, LocalDateTime updatedAt) {
            this(id, kbCode, kbName, category, embeddingModel, chunkSize, chunkOverlap, docCount, chunkCount,
                    status, remark, updatedAt, "LAYOUT_AWARE", "local-cross-rerank", "MYSQL_HYBRID",
                    null, null, false, "INTERNAL", true, true, true, null);
        }
    }

    public record KnowledgeBaseSaveRequest(
            Long id,
            String kbCode,
            String kbName,
            String category,
            String embeddingModel,
            Integer chunkSize,
            Integer chunkOverlap,
            String remark,
            String chunkStrategy,
            String rerankModel,
            String vectorStoreType,
            String vectorEndpoint,
            String vectorCollection,
            String vectorApiKey,
            String defaultSecurityLevel,
            Boolean enableOcr,
            Boolean enableQueryRewrite,
            Boolean enableHallucinationGuard
    ) {
        public KnowledgeBaseSaveRequest(Long id, String kbCode, String kbName, String category,
                                        String embeddingModel, Integer chunkSize, Integer chunkOverlap, String remark) {
            this(id, kbCode, kbName, category, embeddingModel, chunkSize, chunkOverlap, remark,
                    null, null, null, null, null, null, null, null, null, null);
        }
    }

    public record KnowledgeDocDTO(
            Long id,
            Long kbId,
            String docName,
            String fileType,
            long fileSize,
            String parseStatus,
            int chunkCount,
            int charCount,
            String summary,
            LocalDateTime createdAt,
            String parseMode,
            String sourceType,
            String sourceRef,
            String visibilityScope,
            String securityLevel,
            String allowedDeptIds,
            String allowedRoleCodes,
            int docVersion,
            String contentSha256
    ) {
        public KnowledgeDocDTO(Long id, Long kbId, String docName, String fileType, long fileSize,
                               String parseStatus, int chunkCount, int charCount, String summary,
                               LocalDateTime createdAt) {
            this(id, kbId, docName, fileType, fileSize, parseStatus, chunkCount, charCount, summary, createdAt,
                    "TEXT", "MANUAL", null, "ALL", "INTERNAL", null, null, 1, null);
        }
    }

    public record KnowledgeChunkDTO(
            Long id,
            Long docId,
            int chunkIndex,
            int pageNo,
            String sectionTitle,
            String content,
            String keywords,
            Integer parentChunkIndex,
            String parentContent,
            String embeddingModel,
            int embeddingDims
    ) {
        public KnowledgeChunkDTO(Long id, Long docId, int chunkIndex, int pageNo,
                                 String sectionTitle, String content, String keywords) {
            this(id, docId, chunkIndex, pageNo, sectionTitle, content, keywords, null, null, null, 128);
        }
    }

    public record KnowledgeTextIngestRequest(
            Long kbId,
            String docName,
            String content,
            String fileType,
            String visibilityScope,
            String securityLevel,
            String allowedDeptIds,
            String allowedRoleCodes,
            String sourceRef
    ) {
        public KnowledgeTextIngestRequest(Long kbId, String docName, String content, String fileType) {
            this(kbId, docName, content, fileType, null, null, null, null, null);
        }
    }

    public record KnowledgeDocAclUpdateRequest(
            String visibilityScope,
            String securityLevel,
            String allowedDeptIds,
            String allowedRoleCodes
    ) {}

    public record KnowledgeQueryRequest(
            Long kbId,
            String question,
            Integer topK,
            String modelId,
            List<String> conversationHistory,
            Boolean enableQueryRewrite,
            Boolean enableRerank
    ) {
        public KnowledgeQueryRequest(Long kbId, String question, Integer topK, String modelId) {
            this(kbId, question, topK, modelId, null, null, null);
        }
    }

    public record KnowledgeCitationDTO(
            int citationNo,
            Long chunkId,
            Long docId,
            String docName,
            int pageNo,
            String sectionTitle,
            String excerpt,
            double score
    ) {}

    public record KnowledgeAskResponse(
            String question,
            String answer,
            String engine,
            long latencyMs,
            List<KnowledgeCitationDTO> citations,
            String rewrittenQuestion,
            String aclFilterSummary,
            String embeddingEngine,
            String rerankEngine,
            String vectorStoreType,
            long rewriteMs,
            long retrieveMs,
            long rerankMs,
            long llmMs,
            double faithfulnessScore,
            boolean injectionBlocked,
            boolean hallucinationFlagged,
            Long traceId
    ) {
        public KnowledgeAskResponse(String question, String answer, String engine,
                                    long latencyMs, List<KnowledgeCitationDTO> citations) {
            this(question, answer, engine, latencyMs, citations, question, "",
                    "LOCAL_PROJECTION_128D", "LOCAL_CROSS_RERANK", "MYSQL_HYBRID",
                    0L, latencyMs, 0L, 0L, 1.0, false, false, null);
        }
    }

    public record VectorStoreTestRequest(
            String vectorStoreType,
            String vectorEndpoint,
            String vectorCollection,
            String vectorApiKey
    ) {}

    public record RagReindexResultDTO(
            Long kbId,
            int reindexedDocs,
            int reindexedChunks,
            String embeddingEngine,
            String vectorStoreType,
            long durationMs
    ) {}

    public record RagQueryTraceDTO(
            Long id,
            Long kbId,
            String username,
            String rawQuestion,
            String rewrittenQuestion,
            String aclFilterSummary,
            String retrievalEngine,
            String embeddingEngine,
            String rerankEngine,
            String vectorStoreType,
            long rewriteMs,
            long retrieveMs,
            long rerankMs,
            long llmMs,
            long totalMs,
            int hitCount,
            double faithfulnessScore,
            boolean injectionBlocked,
            boolean hallucinationFlagged,
            int feedbackRating,
            String feedbackNote,
            LocalDateTime createdAt
    ) {}

    public record RagTraceFeedbackRequest(
            Integer rating,
            String note
    ) {}

    public record RagEvalCaseDTO(
            Long id,
            Long kbId,
            String caseName,
            String question,
            List<Long> expectedDocIds,
            List<String> expectedKeywords,
            String referenceAnswer,
            String category,
            boolean enabled,
            LocalDateTime updatedAt
    ) {}

    public record RagEvalCaseSaveRequest(
            Long id,
            Long kbId,
            String caseName,
            String question,
            List<Long> expectedDocIds,
            List<String> expectedKeywords,
            String referenceAnswer,
            String category,
            Boolean enabled
    ) {}

    public record DocumentReviewRequest(
            Long kbId,
            String documentTitle,
            String documentText,
            String modelId
    ) {}

    public record DocumentRiskItemDTO(
            String riskLevel,
            String category,
            String clauseExcerpt,
            String issueSummary,
            String policyCitation,
            String suggestedRevision
    ) {}

    public record DocumentReviewResponse(
            String documentTitle,
            int complianceScore,
            int highRiskCount,
            int mediumRiskCount,
            String summary,
            List<DocumentRiskItemDTO> risks,
            List<KnowledgeCitationDTO> references
    ) {}

    // --- Agent Studio ---
    public record AiAgentDTO(
            Long id,
            String agentCode,
            String agentName,
            String avatar,
            String roleTitle,
            String systemPrompt,
            String modelId,
            List<Long> kbIds,
            List<String> toolCodes,
            String channelTypes,
            double temperature,
            String welcomeMessage,
            String status,
            int runCount,
            String remark
    ) {}

    public record AiAgentSaveRequest(
            Long id,
            String agentCode,
            String agentName,
            String avatar,
            String roleTitle,
            String systemPrompt,
            String modelId,
            List<Long> kbIds,
            List<String> toolCodes,
            String channelTypes,
            Double temperature,
            String welcomeMessage,
            String status,
            String remark
    ) {}

    public record AiToolOptionDTO(
            String toolCode,
            String toolName,
            String category,
            String riskLevel,
            String description
    ) {}

    public record AgentChatRequest(
            Long agentId,
            Long sessionId,
            String message
    ) {}

    public record AgentChatResponse(
            Long agentId,
            Long sessionId,
            String agentName,
            String reply,
            String engine,
            List<String> toolTraces,
            List<KnowledgeCitationDTO> citations,
            long latencyMs
    ) {}

    // --- Fine-tuning Workbench ---
    public record FinetuneDatasetDTO(
            Long id,
            String datasetCode,
            String datasetName,
            String taskType,
            int sampleCount,
            int approvedCount,
            String formatType,
            String status,
            String remark
    ) {}

    public record FinetuneDatasetSaveRequest(
            Long id,
            String datasetCode,
            String datasetName,
            String taskType,
            String formatType,
            String remark
    ) {}

    public record FinetuneSampleDTO(
            Long id,
            Long datasetId,
            String instruction,
            String inputText,
            String outputText,
            String sourceType,
            double qualityScore,
            String reviewStatus,
            boolean desensitized,
            LocalDateTime createdAt
    ) {}

    public record FinetuneSampleAddRequest(
            Long datasetId,
            String instruction,
            String inputText,
            String outputText,
            String sourceType,
            Boolean desensitize
    ) {}

    public record FinetuneSampleReviewRequest(
            String reviewStatus
    ) {}

    public record FinetuneJobDTO(
            Long id,
            String jobCode,
            String jobName,
            Long datasetId,
            String baseModel,
            String tuningMethod,
            int epochs,
            String learningRate,
            int loraRank,
            String status,
            int progressPercent,
            double trainLoss,
            double evalAccuracy,
            double baselineAccuracy,
            String outputModelId,
            Map<String, Object> metrics,
            LocalDateTime createdAt
    ) {}

    public record FinetuneJobCreateRequest(
            String jobName,
            Long datasetId,
            String baseModel,
            String tuningMethod,
            Integer epochs,
            String learningRate,
            Integer loraRank
    ) {}
}
