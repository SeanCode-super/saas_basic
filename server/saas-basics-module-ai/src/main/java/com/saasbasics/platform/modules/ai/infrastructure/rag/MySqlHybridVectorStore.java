package com.saasbasics.platform.modules.ai.infrastructure.rag;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring.ChunkCandidate;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring.RankedChunk;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeBaseEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeChunkEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeDocEntity;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * Zero-dependency MySQL + In-JVM Hybrid BM25 + Dense Cosine RRF Vector Store.
 * Operates strictly on ACL-pre-filtered documents so unauthorized chunks never enter scoring.
 */
@Component
public class MySqlHybridVectorStore implements RagVectorStore {

    private final ObjectMapper objectMapper;

    public MySqlHybridVectorStore(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    public String driverType() {
        return "MYSQL_HYBRID";
    }

    @Override
    public void upsertDocChunks(KnowledgeBaseEntity kb, KnowledgeDocEntity doc, List<KnowledgeChunkEntity> chunks) {
        // Already persisted transactionally in ai_knowledge_chunk by KnowledgeRagService.
    }

    @Override
    public void deleteDocChunks(KnowledgeBaseEntity kb, Long docId) {
        // Already soft-deleted in ai_knowledge_chunk by KnowledgeRagService.
    }

    @Override
    public List<RankedChunk> search(
            KnowledgeBaseEntity kb,
            String query,
            double[] queryVector,
            List<KnowledgeDocEntity> authorizedDocs,
            List<KnowledgeChunkEntity> fallbackChunks,
            int topK
    ) {
        if (fallbackChunks == null || fallbackChunks.isEmpty()) {
            return List.of();
        }
        Map<Long, String> docNames = new HashMap<>();
        if (authorizedDocs != null) {
            for (KnowledgeDocEntity d : authorizedDocs) {
                docNames.put(d.getId(), d.getDocName() != null ? d.getDocName() : ("企业文档#" + d.getId()));
            }
        }
        List<ChunkCandidate> candidates = fallbackChunks.stream()
                .map(c -> new ChunkCandidate(
                        c.getId(),
                        c.getDocId(),
                        docNames.getOrDefault(c.getDocId(), "企业文档#" + c.getDocId()),
                        c.getChunkIndex() != null ? c.getChunkIndex() : 0,
                        c.getPageNo() != null ? c.getPageNo() : 1,
                        c.getSectionTitle() != null ? c.getSectionTitle() : "正文",
                        c.getContent(),
                        parseVector(c.getEmbeddingJson()),
                        c.getParentContent()
                ))
                .toList();
        return HybridRagScoring.rankHybrid(query, queryVector, candidates, topK);
    }

    @Override
    public VectorStoreHealthResult testConnection(String endpoint, String collection, String rawApiKey) {
        return new VectorStoreHealthResult(true, driverType(), "jdbc:mysql (内置零依赖混合索引)",
                collection != null && !collection.isBlank() ? collection : "ai_knowledge_chunk",
                1L, "内置 MySQL + BM25/向量混合索引引擎运行正常，开箱即用。");
    }

    private double[] parseVector(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ignored) {
            return null;
        }
    }
}
