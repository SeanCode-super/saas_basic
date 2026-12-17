package com.saasbasics.platform.modules.ai.infrastructure.rag;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.security.SsrfProtectionValidator;
import com.saasbasics.platform.modules.ai.domain.CredentialResolver;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

/**
 * Enterprise Embedding Gateway supporting OpenAI-compatible (/embeddings) and Ollama (/api/embeddings)
 * endpoints with SHA-256 caching, batching, SSRF validation, and deterministic local fallback.
 */
@Service
public class RagEmbeddingGateway {

    private static final Logger log = LoggerFactory.getLogger(RagEmbeddingGateway.class);
    private static final int MAX_CACHE_ENTRIES = 4096;
    private static final int BATCH_SIZE = 24;

    public record EmbeddingResult(
            List<double[]> vectors,
            String engine,
            String modelUsed,
            int dimensions,
            boolean remoteUsed
    ) {}

    private record ResolvedEndpoint(
            Long providerId,
            String providerType,
            String baseUrl,
            String rawApiKey,
            String modelId
    ) {}

    private final ObjectProvider<AiProviderMapper> providerMapperProvider;
    private final ObjectProvider<AiModelConfigMapper> modelConfigMapperProvider;
    private final ObjectProvider<CredentialResolver> credentialResolverProvider;
    private final ObjectMapper objectMapper;
    private final Environment environment;
    private final HttpClient httpClient;
    private final Map<String, double[]> embeddingCache = new ConcurrentHashMap<>();

    public RagEmbeddingGateway(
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

    public EmbeddingResult embedBatch(Long tenantId, String requestedModel, List<String> texts) {
        if (texts == null || texts.isEmpty()) {
            return new EmbeddingResult(List.of(), "LOCAL_PROJECTION_128D", "local-projection",
                    HybridRagScoring.DEFAULT_VECTOR_DIMS, false);
        }

        ResolvedEndpoint endpoint = resolveEmbeddingEndpoint(tenantId, requestedModel);
        if (endpoint != null) {
            try {
                List<double[]> vectors = fetchRemoteEmbeddings(endpoint, texts);
                if (vectors.size() == texts.size() && !vectors.isEmpty() && vectors.get(0).length > 0) {
                    int dims = vectors.get(0).length;
                    return new EmbeddingResult(vectors, "REMOTE_EMBEDDING:" + endpoint.modelId(),
                            endpoint.modelId(), dims, true);
                }
            } catch (Exception ex) {
                log.debug("Remote embedding fallback to local projection (model={}): {}",
                        endpoint.modelId(), ex.getMessage());
            }
        }

        List<double[]> local = new ArrayList<>(texts.size());
        for (String t : texts) {
            local.add(HybridRagScoring.computeDenseVector(t, HybridRagScoring.DEFAULT_VECTOR_DIMS));
        }
        return new EmbeddingResult(local, "LOCAL_PROJECTION_128D",
                requestedModel != null && !requestedModel.isBlank() ? requestedModel : "hybrid-bm25-local",
                HybridRagScoring.DEFAULT_VECTOR_DIMS, false);
    }

    public EmbeddingResult embedSingle(Long tenantId, String requestedModel, String text) {
        return embedBatch(tenantId, requestedModel, List.of(text == null ? "" : text));
    }

    private ResolvedEndpoint resolveEmbeddingEndpoint(Long tenantId, String requestedModel) {
        String modelHint = requestedModel == null ? "" : requestedModel.trim();
        if (modelHint.isEmpty() || "hybrid-bm25-bge".equalsIgnoreCase(modelHint)
                || "hybrid-bm25-local".equalsIgnoreCase(modelHint) || "local".equalsIgnoreCase(modelHint)) {
            // Only call remote if user explicitly configured an EMBEDDING category model in ai_model_config
            AiModelConfigEntity explicit = findConfiguredEmbeddingModel(null);
            if (explicit == null) {
                return null;
            }
            return buildEndpointForModel(tenantId, explicit);
        }

        AiModelConfigEntity matched = findConfiguredEmbeddingModel(modelHint);
        if (matched != null) {
            return buildEndpointForModel(tenantId, matched);
        }

        // If user entered a known embedding model name (e.g. text-embedding-v3 / text-embedding-3-small),
        // pair it with the default active OpenAI-compatible provider that has an API key.
        AiProviderMapper providerMapper = providerMapperProvider.getIfAvailable();
        if (providerMapper == null) return null;
        List<AiProviderEntity> providers = providerMapper.selectList(new LambdaQueryWrapper<AiProviderEntity>()
                .eq(AiProviderEntity::getStatus, "ENABLED")
                .orderByDesc(AiProviderEntity::getIsDefault)
                .orderByAsc(AiProviderEntity::getSortNo));
        for (AiProviderEntity p : providers) {
            if (!supportsEmbedding(p.getProviderType())) continue;
            String key = resolveSecret(tenantId, p);
            boolean keyOk = (key != null && !key.isBlank()) || !AiVendorPresetRegistry.requiresApiKey(p.getProviderType());
            if (keyOk && p.getBaseUrl() != null && !p.getBaseUrl().isBlank()) {
                return new ResolvedEndpoint(p.getId(), p.getProviderType(), p.getBaseUrl(), key, modelHint);
            }
        }
        return null;
    }

    private AiModelConfigEntity findConfiguredEmbeddingModel(String modelHint) {
        AiModelConfigMapper modelMapper = modelConfigMapperProvider.getIfAvailable();
        if (modelMapper == null) return null;
        List<AiModelConfigEntity> models = modelMapper.selectList(new LambdaQueryWrapper<AiModelConfigEntity>()
                .eq(AiModelConfigEntity::getStatus, "ENABLED")
                .orderByDesc(AiModelConfigEntity::getIsDefault)
                .orderByAsc(AiModelConfigEntity::getSortNo));
        for (AiModelConfigEntity m : models) {
            if (modelHint != null && !modelHint.isBlank() && modelHint.equalsIgnoreCase(m.getModelId())) {
                return m;
            }
        }
        for (AiModelConfigEntity m : models) {
            String cat = m.getCategory() != null ? m.getCategory().toUpperCase(Locale.ROOT) : "";
            String idLow = m.getModelId() != null ? m.getModelId().toLowerCase(Locale.ROOT) : "";
            if ("EMBEDDING".equals(cat) || idLow.contains("embed") || idLow.contains("bge-m3")) {
                return m;
            }
        }
        return null;
    }

    private ResolvedEndpoint buildEndpointForModel(Long tenantId, AiModelConfigEntity model) {
        AiProviderMapper providerMapper = providerMapperProvider.getIfAvailable();
        if (providerMapper == null || model.getProviderId() == null) return null;
        AiProviderEntity p = providerMapper.selectById(model.getProviderId());
        if (p == null || !"ENABLED".equalsIgnoreCase(p.getStatus()) || !supportsEmbedding(p.getProviderType())) {
            return null;
        }
        String key = resolveSecret(tenantId, p);
        if ((key == null || key.isBlank()) && AiVendorPresetRegistry.requiresApiKey(p.getProviderType())) {
            return null;
        }
        return new ResolvedEndpoint(p.getId(), p.getProviderType(), p.getBaseUrl(), key, model.getModelId());
    }

    private List<double[]> fetchRemoteEmbeddings(ResolvedEndpoint ep, List<String> texts) throws Exception {
        List<double[]> results = new ArrayList<>(texts.size());
        List<Integer> missingIndices = new ArrayList<>();
        List<String> missingTexts = new ArrayList<>();

        for (int i = 0; i < texts.size(); i++) {
            String text = texts.get(i) == null ? "" : texts.get(i);
            String cacheKey = ep.modelId() + ":" + HybridRagScoring.sha256Hex(text);
            double[] cached = embeddingCache.get(cacheKey);
            if (cached != null) {
                results.add(cached);
            } else {
                results.add(null);
                missingIndices.add(i);
                missingTexts.add(text);
            }
        }

        if (missingTexts.isEmpty()) {
            return results;
        }

        boolean allowPrivate = environment == null || !environment.matchesProfiles("prod");
        boolean isOllama = ep.providerType() != null && ep.providerType().toUpperCase(Locale.ROOT).startsWith("OLLAMA");
        String url = buildEmbeddingUrl(ep.baseUrl(), isOllama);
        URI uri = SsrfProtectionValidator.validateOutboundUri(url, allowPrivate);

        for (int offset = 0; offset < missingTexts.size(); offset += BATCH_SIZE) {
            int end = Math.min(missingTexts.size(), offset + BATCH_SIZE);
            List<String> batch = missingTexts.subList(offset, end);

            List<double[]> batchVectors;
            if (isOllama) {
                batchVectors = callOllamaEmbeddings(uri, ep.modelId(), batch);
            } else {
                batchVectors = callOpenAiCompatibleEmbeddings(uri, ep.rawApiKey(), ep.modelId(), batch);
            }

            for (int j = 0; j < batchVectors.size(); j++) {
                int targetIdx = missingIndices.get(offset + j);
                double[] vec = HybridRagScoring.l2Normalize(batchVectors.get(j));
                results.set(targetIdx, vec);
                if (embeddingCache.size() >= MAX_CACHE_ENTRIES) {
                    embeddingCache.clear();
                }
                embeddingCache.put(ep.modelId() + ":" + HybridRagScoring.sha256Hex(batch.get(j)), vec);
            }
        }
        return results;
    }

    private List<double[]> callOpenAiCompatibleEmbeddings(
            URI uri, String rawApiKey, String modelId, List<String> batch) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", modelId);
        body.put("input", batch);
        String json = objectMapper.writeValueAsString(body);

        HttpRequest.Builder req = HttpRequest.newBuilder()
                .uri(uri)
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(8))
                .POST(HttpRequest.BodyPublishers.ofString(json));
        if (rawApiKey != null && !rawApiKey.isBlank()) {
            req.header("Authorization", "Bearer " + rawApiKey.trim());
        }

        HttpResponse<String> resp = httpClient.send(req.build(), HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() != 200) {
            throw new IllegalStateException("Embedding HTTP " + resp.statusCode());
        }
        JsonNode data = objectMapper.readTree(resp.body()).path("data");
        if (!data.isArray() || data.size() != batch.size()) {
            throw new IllegalStateException("Unexpected embedding array size");
        }
        List<double[]> out = new ArrayList<>(batch.size());
        for (JsonNode item : data) {
            JsonNode emb = item.path("embedding");
            double[] vec = new double[emb.size()];
            for (int i = 0; i < emb.size(); i++) {
                vec[i] = emb.get(i).asDouble();
            }
            out.add(vec);
        }
        return out;
    }

    private List<double[]> callOllamaEmbeddings(URI uri, String modelId, List<String> batch) throws Exception {
        List<double[]> out = new ArrayList<>(batch.size());
        for (String text : batch) {
            Map<String, Object> body = Map.of("model", modelId, "prompt", text);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(uri)
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(8))
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) {
                throw new IllegalStateException("Ollama embedding HTTP " + resp.statusCode());
            }
            JsonNode emb = objectMapper.readTree(resp.body()).path("embedding");
            double[] vec = new double[emb.size()];
            for (int i = 0; i < emb.size(); i++) {
                vec[i] = emb.get(i).asDouble();
            }
            out.add(vec);
        }
        return out;
    }

    private static String buildEmbeddingUrl(String baseUrl, boolean ollama) {
        String clean = baseUrl.trim();
        while (clean.endsWith("/")) clean = clean.substring(0, clean.length() - 1);
        if (ollama) {
            return clean.endsWith("/api/embeddings") ? clean : clean + "/api/embeddings";
        }
        if (clean.endsWith("/embeddings")) return clean;
        return clean + "/embeddings";
    }

    private static boolean supportsEmbedding(String providerType) {
        if (providerType == null) return true;
        return switch (providerType.trim().toUpperCase(Locale.ROOT)) {
            case "OPENAI_COMPATIBLE", "OPENAI", "QWEN", "ZHIPU", "MOONSHOT", "VOLCENGINE",
                 "OPENROUTER", "OLLAMA", "OLLAMA_NATIVE", "VLLM", "LOCAL", "CUSTOM" -> true;
            default -> false;
        };
    }

    private String resolveSecret(Long tenantId, AiProviderEntity p) {
        if (p.getApiKey() == null || p.getApiKey().isBlank()) return "";
        CredentialResolver resolver = credentialResolverProvider.getIfAvailable();
        return resolver != null ? resolver.resolvePlainSecret(tenantId, p.getId(), p.getApiKey()) : p.getApiKey();
    }
}
