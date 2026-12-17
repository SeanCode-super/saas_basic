package com.saasbasics.platform.modules.ai.infrastructure.rag;

import com.saasbasics.platform.modules.ai.domain.HybridRagScoring.RankedChunk;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeBaseEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeChunkEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeDocEntity;
import java.util.List;

/**
 * Pluggable Vector Store SPI for Enterprise RAG.
 * Implementations: MYSQL_HYBRID (default zero-dependency), QDRANT (REST HNSW), PGVECTOR.
 */
public interface RagVectorStore {

    record VectorStoreHealthResult(
            boolean reachable,
            String driverType,
            String endpoint,
            String collection,
            long latencyMs,
            String message
    ) {}

    String driverType();

    void upsertDocChunks(KnowledgeBaseEntity kb, KnowledgeDocEntity doc, List<KnowledgeChunkEntity> chunks);

    void deleteDocChunks(KnowledgeBaseEntity kb, Long docId);

    List<RankedChunk> search(
            KnowledgeBaseEntity kb,
            String query,
            double[] queryVector,
            List<KnowledgeDocEntity> authorizedDocs,
            List<KnowledgeChunkEntity> fallbackChunks,
            int topK
    );

    VectorStoreHealthResult testConnection(String endpoint, String collection, String rawApiKey);
}
