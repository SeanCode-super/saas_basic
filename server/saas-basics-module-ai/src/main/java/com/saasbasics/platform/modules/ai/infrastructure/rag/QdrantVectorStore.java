package com.saasbasics.platform.modules.ai.infrastructure.rag;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.security.SsrfProtectionValidator;
import com.saasbasics.platform.modules.ai.domain.CredentialResolver;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring.ChunkCandidate;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring.RankedChunk;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeBaseEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeChunkEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeDocEntity;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Production Qdrant Vector Store REST adapter:
 * - Auto-creates Cosine HNSW collection with matching vector dimensions
 * - Upserts chunk points with tenant_id, kb_id, doc_id and ACL metadata payloads
 * - Executes pre-filtered ANN vector search with native Qdrant payload filters
 * - Gracefully degrades to MySqlHybridVectorStore when unreachable
 */
@Component
public class QdrantVectorStore implements RagVectorStore {

    private static final Logger log = LoggerFactory.getLogger(QdrantVectorStore.class);

    private final ObjectMapper objectMapper;
    private final ObjectProvider<CredentialResolver> credentialResolverProvider;
    private final MySqlHybridVectorStore fallbackStore;
    private final Environment environment;
    private final HttpClient httpClient;

    public QdrantVectorStore(
            ObjectMapper objectMapper,
            ObjectProvider<CredentialResolver> credentialResolverProvider,
            MySqlHybridVectorStore fallbackStore,
            Environment environment
    ) {
        this.objectMapper = objectMapper;
        this.credentialResolverProvider = credentialResolverProvider;
        this.fallbackStore = fallbackStore;
        this.environment = environment;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(4))
                .build();
    }

    @Override
    public String driverType() {
        return "QDRANT";
    }

    @Override
    public void upsertDocChunks(KnowledgeBaseEntity kb, KnowledgeDocEntity doc, List<KnowledgeChunkEntity> chunks) {
        if (kb == null || kb.getVectorEndpoint() == null || kb.getVectorEndpoint().isBlank() || chunks == null || chunks.isEmpty()) {
            return;
        }
        try {
            String base = normalizeEndpoint(kb.getVectorEndpoint());
            String col = resolveCollection(kb);
            String apiKey = unsealApiKey(kb);
            double[] firstVec = parseVector(chunks.get(0).getEmbeddingJson());
            int dims = firstVec != null && firstVec.length > 0 ? firstVec.length : HybridRagScoring.DEFAULT_VECTOR_DIMS;

            ensureCollection(base, col, dims, apiKey);

            List<Map<String, Object>> points = new ArrayList<>(chunks.size());
            for (KnowledgeChunkEntity c : chunks) {
                double[] vec = parseVector(c.getEmbeddingJson());
                if (vec == null || vec.length != dims) {
                    vec = HybridRagScoring.computeDenseVector(c.getContent(), dims);
                }
                Map<String, Object> payload = buildChunkPayload(kb, doc, c);
                Map<String, Object> pt = new LinkedHashMap<>();
                pt.put("id", c.getId());
                pt.put("vector", vec);
                pt.put("payload", payload);
                points.add(pt);
            }
            sendJson("PUT", base + "/collections/" + col + "/points?wait=true", apiKey, Map.of("points", points));
        } catch (Exception ex) {
            log.warn("Qdrant upsert skipped for doc {}: {}", doc != null ? doc.getId() : null, ex.getMessage());
        }
    }

    @Override
    public void deleteDocChunks(KnowledgeBaseEntity kb, Long docId) {
        if (kb == null || kb.getVectorEndpoint() == null || kb.getVectorEndpoint().isBlank() || docId == null) {
            return;
        }
        try {
            String base = normalizeEndpoint(kb.getVectorEndpoint());
            String col = resolveCollection(kb);
            String apiKey = unsealApiKey(kb);
            Map<String, Object> filter = Map.of(
                    "must", List.of(
                            Map.of("key", "tenant_id", "match", Map.of("value", kb.getTenantId())),
                            Map.of("key", "doc_id", "match", Map.of("value", docId))
                    )
            );
            sendJson("POST", base + "/collections/" + col + "/points/delete?wait=true", apiKey, Map.of("filter", filter));
        } catch (Exception ex) {
            log.warn("Qdrant delete skipped for doc {}: {}", docId, ex.getMessage());
        }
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
        if (kb == null || kb.getVectorEndpoint() == null || kb.getVectorEndpoint().isBlank()
                || authorizedDocs == null || authorizedDocs.isEmpty()) {
            return fallbackStore.search(kb, query, queryVector, authorizedDocs, fallbackChunks, topK);
        }
        try {
            String base = normalizeEndpoint(kb.getVectorEndpoint());
            String col = resolveCollection(kb);
            String apiKey = unsealApiKey(kb);
            double[] qVec = (queryVector != null && queryVector.length > 0)
                    ? queryVector : HybridRagScoring.computeDenseVector(query, HybridRagScoring.DEFAULT_VECTOR_DIMS);

            List<Long> allowedDocIds = authorizedDocs.stream().map(KnowledgeDocEntity::getId).toList();
            Map<String, Object> body = buildSearchRequest(kb.getTenantId(), kb.getId(), allowedDocIds, qVec, Math.max(topK * 3, 12));
            HttpResponse<String> resp = sendJson("POST", base + "/collections/" + col + "/points/search", apiKey, body);
            if (resp.statusCode() != 200) {
                throw new IllegalStateException("Qdrant search HTTP " + resp.statusCode());
            }
            JsonNode results = objectMapper.readTree(resp.body()).path("result");
            if (!results.isArray() || results.isEmpty()) {
                return fallbackStore.search(kb, query, queryVector, authorizedDocs, fallbackChunks, topK);
            }
            List<ChunkCandidate> qdrantCandidates = new ArrayList<>();
            for (JsonNode hit : results) {
                JsonNode p = hit.path("payload");
                qdrantCandidates.add(new ChunkCandidate(
                        hit.path("id").asLong(),
                        p.path("doc_id").asLong(),
                        p.path("doc_name").asText("企业文档"),
                        p.path("chunk_index").asInt(0),
                        p.path("page_no").asInt(1),
                        p.path("section_title").asText("正文"),
                        p.path("content").asText(""),
                        qVec,
                        p.has("parent_content") ? p.path("parent_content").asText(null) : null
                ));
            }
            return HybridRagScoring.rankHybrid(query, qVec, qdrantCandidates, topK);
        } catch (Exception ex) {
            log.debug("Qdrant search degraded to MySQL hybrid store: {}", ex.getMessage());
            return fallbackStore.search(kb, query, queryVector, authorizedDocs, fallbackChunks, topK);
        }
    }

    @Override
    public VectorStoreHealthResult testConnection(String endpoint, String collection, String rawApiKey) {
        long start = System.currentTimeMillis();
        if (endpoint == null || endpoint.isBlank()) {
            return new VectorStoreHealthResult(false, driverType(), "", collection, 0,
                    "请先填写 Qdrant 服务地址（例如 http://127.0.0.1:6333）");
        }
        try {
            String base = normalizeEndpoint(endpoint);
            String target = (collection != null && !collection.isBlank())
                    ? base + "/collections/" + collection.trim()
                    : base + "/collections";
            HttpResponse<String> resp = sendJson("GET", target, rawApiKey, null);
            long latency = Math.max(1L, System.currentTimeMillis() - start);
            if (resp.statusCode() == 200) {
                return new VectorStoreHealthResult(true, driverType(), base, collection, latency,
                        "Qdrant 向量库连接正常，目标集合可读写。");
            }
            if (resp.statusCode() == 404 && collection != null && !collection.isBlank()) {
                HttpResponse<String> rootResp = sendJson("GET", base + "/collections", rawApiKey, null);
                if (rootResp.statusCode() == 200) {
                    return new VectorStoreHealthResult(true, driverType(), base, collection, latency,
                            "Qdrant 服务在线（集合「" + collection + "」将在首次写入或重建索引时自动创建）。");
                }
            }
            return new VectorStoreHealthResult(false, driverType(), base, collection, latency,
                    "Qdrant 响应 HTTP " + resp.statusCode());
        } catch (Exception ex) {
            return new VectorStoreHealthResult(false, driverType(), endpoint, collection,
                    Math.max(1L, System.currentTimeMillis() - start),
                    "无法连接 Qdrant 向量服务：" + ex.getMessage());
        }
    }

    public static Map<String, Object> buildChunkPayload(
            KnowledgeBaseEntity kb, KnowledgeDocEntity doc, KnowledgeChunkEntity chunk) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("tenant_id", kb.getTenantId());
        payload.put("kb_id", kb.getId());
        payload.put("doc_id", doc.getId());
        payload.put("doc_name", doc.getDocName());
        payload.put("chunk_index", chunk.getChunkIndex() != null ? chunk.getChunkIndex() : 0);
        payload.put("page_no", chunk.getPageNo() != null ? chunk.getPageNo() : 1);
        payload.put("section_title", chunk.getSectionTitle() != null ? chunk.getSectionTitle() : "正文");
        payload.put("content", chunk.getContent());
        if (chunk.getParentContent() != null) {
            payload.put("parent_content", chunk.getParentContent());
        }
        payload.put("visibility_scope", doc.getVisibilityScope() != null ? doc.getVisibilityScope() : "ALL");
        payload.put("security_level", doc.getSecurityLevel() != null ? doc.getSecurityLevel() : "INTERNAL");
        return payload;
    }

    public static Map<String, Object> buildSearchRequest(
            Long tenantId, Long kbId, List<Long> allowedDocIds, double[] queryVector, int limit) {
        List<Map<String, Object>> must = List.of(
                Map.of("key", "tenant_id", "match", Map.of("value", tenantId)),
                Map.of("key", "kb_id", "match", Map.of("value", kbId)),
                Map.of("key", "doc_id", "match", Map.of("any", allowedDocIds))
        );
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("vector", queryVector);
        body.put("limit", limit);
        body.put("with_payload", true);
        body.put("filter", Map.of("must", must));
        return body;
    }

    private void ensureCollection(String base, String col, int dims, String apiKey) throws Exception {
        HttpResponse<String> check = sendJson("GET", base + "/collections/" + col, apiKey, null);
        if (check.statusCode() == 200) return;
        Map<String, Object> create = Map.of("vectors", Map.of("size", dims, "distance", "Cosine"));
        sendJson("PUT", base + "/collections/" + col, apiKey, create);
    }

    private HttpResponse<String> sendJson(String method, String url, String apiKey, Object body) throws Exception {
        boolean allowPrivate = environment == null || !environment.matchesProfiles("prod");
        URI uri = SsrfProtectionValidator.validateOutboundUri(url, allowPrivate);
        HttpRequest.Builder b = HttpRequest.newBuilder()
                .uri(uri)
                .timeout(Duration.ofSeconds(6));
        if (apiKey != null && !apiKey.isBlank()) {
            b.header("api-key", apiKey.trim());
        }
        if ("GET".equals(method)) {
            b.GET();
        } else {
            b.header("Content-Type", "application/json");
            String payload = body == null ? "{}" : objectMapper.writeValueAsString(body);
            b.method(method, HttpRequest.BodyPublishers.ofString(payload));
        }
        return httpClient.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    private String unsealApiKey(KnowledgeBaseEntity kb) {
        if (kb.getVectorApiKey() == null || kb.getVectorApiKey().isBlank()) return "";
        CredentialResolver resolver = credentialResolverProvider.getIfAvailable();
        return resolver != null ? resolver.resolvePlainSecret(kb.getTenantId(), kb.getId(), kb.getVectorApiKey()) : kb.getVectorApiKey();
    }

    private static String normalizeEndpoint(String raw) {
        String clean = raw.trim();
        while (clean.endsWith("/")) clean = clean.substring(0, clean.length() - 1);
        return clean;
    }

    private static String resolveCollection(KnowledgeBaseEntity kb) {
        if (kb.getVectorCollection() != null && !kb.getVectorCollection().isBlank()) {
            return kb.getVectorCollection().trim();
        }
        return "tianshu_kb_" + kb.getTenantId() + "_" + kb.getId();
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
