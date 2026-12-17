package com.saasbasics.platform.modules.ai.infrastructure.rag;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.security.SsrfProtectionValidator;
import com.saasbasics.platform.modules.ai.domain.CredentialResolver;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring.RankedChunk;
import com.saasbasics.platform.modules.ai.infrastructure.adapter.AiVendorPresetRegistry;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.AiModelConfigEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.AiProviderEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.mapper.AiModelConfigMapper;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.mapper.AiProviderMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

/**
 * Cross-Encoder Rerank Gateway supporting DashScope / Cohere / Jina / vLLM (/rerank) APIs
 * with automatic fallback to local domain cross-term reranking.
 */
@Service
public class RagRerankGateway {

    private static final Logger log = LoggerFactory.getLogger(RagRerankGateway.class);

    public record RerankResult(
            List<RankedChunk> chunks,
            String engine,
            boolean remoteUsed
    ) {}

    private final ObjectProvider<AiProviderMapper> providerMapperProvider;
    private final ObjectProvider<AiModelConfigMapper> modelConfigMapperProvider;
    private final ObjectProvider<CredentialResolver> credentialResolverProvider;
    private final ObjectMapper objectMapper;
    private final Environment environment;
    private final HttpClient httpClient;

    public RagRerankGateway(
            ObjectProvider<AiProviderMapper> providerMapperProvider,
            ObjectProvider<AiModelConfigMapper> modelConfigMapperProvider,
            ObjectProvider<CredentialResolver> credentialResolverProvider,
            ObjectMapper objectMapper,
            Environment environment
    ) {
        this.providerMapperProvider = providerMapperProvider;
        this.modelConfigMapperProvider = modelConfigMapperProvider;
        this.credentialResolverProvider = credentialResolverProvider;
        this.objectMapper = objectMapper;
        this.environment = environment;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public RerankResult rerank(Long tenantId, String rerankModel, String query,
                               List<RankedChunk> candidates, int topK) {
        if (candidates == null || candidates.isEmpty()) {
            return new RerankResult(List.of(), "NONE", false);
        }
        String modelHint = rerankModel == null ? "" : rerankModel.trim();
        if (!modelHint.isEmpty() && !"local-cross-rerank".equalsIgnoreCase(modelHint) && !"NONE".equalsIgnoreCase(modelHint)) {
            try {
                List<RankedChunk> remote = callRemoteRerankIfConfigured(tenantId, modelHint, query, candidates, topK);
                if (remote != null && !remote.isEmpty()) {
                    return new RerankResult(remote, "REMOTE_RERANK:" + modelHint, true);
                }
            } catch (Exception ex) {
                log.debug("Remote rerank fallback to local cross-rerank (model={}): {}", modelHint, ex.getMessage());
            }
        }
        List<RankedChunk> local = HybridRagScoring.rerankLocal(query, candidates, topK);
        return new RerankResult(local, "LOCAL_CROSS_RERANK", false);
    }

    private List<RankedChunk> callRemoteRerankIfConfigured(
            Long tenantId, String modelHint, String query, List<RankedChunk> candidates, int topK) throws Exception {
        AiProviderMapper providerMapper = providerMapperProvider.getIfAvailable();
        AiModelConfigMapper modelMapper = modelConfigMapperProvider.getIfAvailable();
        if (providerMapper == null) return null;

        AiProviderEntity provider = null;
        if (modelMapper != null) {
            AiModelConfigEntity cfg = modelMapper.selectOne(new LambdaQueryWrapper<AiModelConfigEntity>()
                    .eq(AiModelConfigEntity::getModelId, modelHint)
                    .eq(AiModelConfigEntity::getStatus, "ENABLED")
                    .last("LIMIT 1"));
            if (cfg != null && cfg.getProviderId() != null) {
                provider = providerMapper.selectById(cfg.getProviderId());
            }
        }
        if (provider == null) {
            List<AiProviderEntity> enabled = providerMapper.selectList(new LambdaQueryWrapper<AiProviderEntity>()
                    .eq(AiProviderEntity::getStatus, "ENABLED")
                    .orderByDesc(AiProviderEntity::getIsDefault));
            for (AiProviderEntity p : enabled) {
                String base = p.getBaseUrl() != null ? p.getBaseUrl().toLowerCase(Locale.ROOT) : "";
                if (base.contains("dashscope") || base.contains("cohere") || base.contains("jina") || base.contains("localhost")) {
                    provider = p;
                    break;
                }
            }
        }
        if (provider == null || provider.getBaseUrl() == null || provider.getBaseUrl().isBlank()) {
            return null;
        }
        CredentialResolver resolver = credentialResolverProvider.getIfAvailable();
        String rawKey = (provider.getApiKey() != null && !provider.getApiKey().isBlank() && resolver != null)
                ? resolver.resolvePlainSecret(tenantId, provider.getId(), provider.getApiKey())
                : provider.getApiKey();
        if ((rawKey == null || rawKey.isBlank()) && AiVendorPresetRegistry.requiresApiKey(provider.getProviderType())) {
            return null;
        }

        boolean allowPrivate = environment == null || !environment.matchesProfiles("prod");
        String base = provider.getBaseUrl().trim();
        while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
        boolean isDashScope = base.toLowerCase(Locale.ROOT).contains("dashscope");
        String url = isDashScope
                ? "https://dashscope.aliyuncs.com/api/v1/services/rerank/text-rerank/text-rerank"
                : (base.endsWith("/rerank") ? base : base + "/rerank");
        URI uri = SsrfProtectionValidator.validateOutboundUri(url, allowPrivate);

        List<String> docs = candidates.stream().map(rc -> rc.chunk().content()).toList();
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", modelHint);
        if (isDashScope) {
            payload.put("input", Map.of("query", query, "documents", docs));
            payload.put("parameters", Map.of("top_n", Math.min(topK, docs.size()), "return_documents", false));
        } else {
            payload.put("query", query);
            payload.put("documents", docs);
            payload.put("top_n", Math.min(topK, docs.size()));
        }

        HttpRequest.Builder req = HttpRequest.newBuilder()
                .uri(uri)
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(8))
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)));
        if (rawKey != null && !rawKey.isBlank()) {
            req.header("Authorization", "Bearer " + rawKey.trim());
        }

        HttpResponse<String> resp = httpClient.send(req.build(), HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() != 200) {
            throw new IllegalStateException("Rerank HTTP " + resp.statusCode());
        }
        JsonNode root = objectMapper.readTree(resp.body());
        JsonNode resultsNode = root.has("results") ? root.path("results") : root.path("output").path("results");
        if (!resultsNode.isArray() || resultsNode.isEmpty()) {
            return null;
        }
        List<RankedChunk> reranked = new ArrayList<>();
        for (JsonNode item : resultsNode) {
            int idx = item.path("index").asInt(-1);
            double score = item.path("relevance_score").asDouble(0.0);
            if (idx >= 0 && idx < candidates.size()) {
                RankedChunk orig = candidates.get(idx);
                reranked.add(new RankedChunk(orig.chunk(), orig.bm25Score(), orig.cosineScore(), score));
            }
        }
        reranked.sort(Comparator.comparingDouble(RankedChunk::rrfScore).reversed());
        return reranked.subList(0, Math.min(Math.max(1, topK), reranked.size()));
    }
}
