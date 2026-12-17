package com.saasbasics.platform.modules.ai.infrastructure.rag;

import com.saasbasics.platform.modules.ai.domain.CredentialResolver;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.KnowledgeBaseEntity;
import com.saasbasics.platform.modules.ai.infrastructure.rag.RagVectorStore.VectorStoreHealthResult;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

/**
 * Routes each Knowledge Base to its configured pluggable vector store driver
 * (MYSQL_HYBRID default, QDRANT REST, PGVECTOR).
 */
@Service
public class RagVectorStoreRouter {

    private final Map<String, RagVectorStore> stores;
    private final MySqlHybridVectorStore defaultStore;
    private final ObjectProvider<CredentialResolver> credentialResolverProvider;

    public RagVectorStoreRouter(
            java.util.List<RagVectorStore> storeList,
            MySqlHybridVectorStore defaultStore,
            ObjectProvider<CredentialResolver> credentialResolverProvider
    ) {
        this.defaultStore = defaultStore;
        this.credentialResolverProvider = credentialResolverProvider;
        this.stores = storeList.stream().collect(Collectors.toMap(
                s -> s.driverType().toUpperCase(Locale.ROOT),
                Function.identity(),
                (a, b) -> a
        ));
    }

    public RagVectorStore resolve(KnowledgeBaseEntity kb) {
        if (kb == null || kb.getVectorStoreType() == null || kb.getVectorStoreType().isBlank()) {
            return defaultStore;
        }
        return resolve(kb.getVectorStoreType());
    }

    public RagVectorStore resolve(String driverType) {
        if (driverType == null || driverType.isBlank()) {
            return defaultStore;
        }
        return stores.getOrDefault(driverType.trim().toUpperCase(Locale.ROOT), defaultStore);
    }

    public VectorStoreHealthResult testConnection(String driverType, String endpoint, String collection, String rawApiKey) {
        String type = driverType == null || driverType.isBlank() ? "MYSQL_HYBRID" : driverType.trim().toUpperCase(Locale.ROOT);
        if ("PGVECTOR".equals(type)) {
            return probePgVectorEndpoint(endpoint, collection);
        }
        return resolve(type).testConnection(endpoint, collection, rawApiKey);
    }

    public String sealVectorApiKey(String rawKey) {
        if (rawKey == null || rawKey.isBlank()) return null;
        CredentialResolver resolver = credentialResolverProvider.getIfAvailable();
        if (resolver == null || resolver.isSealed(rawKey)) return rawKey.trim();
        return resolver.sealSecret(rawKey.trim());
    }

    public String maskVectorApiKey(String storedKey) {
        if (storedKey == null || storedKey.isBlank()) return "";
        CredentialResolver resolver = credentialResolverProvider.getIfAvailable();
        return resolver != null ? resolver.maskSecret(storedKey) : "••••••••";
    }

    private VectorStoreHealthResult probePgVectorEndpoint(String endpoint, String collection) {
        long start = System.currentTimeMillis();
        if (endpoint == null || endpoint.isBlank()) {
            return new VectorStoreHealthResult(false, "PGVECTOR", "", collection, 0,
                    "请填写 PostgreSQL / pgvector 地址（如 postgresql://127.0.0.1:5432/rag_db）");
        }
        try {
            String normalized = endpoint.startsWith("jdbc:") ? endpoint.substring(5) : endpoint;
            URI uri = URI.create(normalized);
            String host = uri.getHost() != null ? uri.getHost() : "127.0.0.1";
            int port = uri.getPort() > 0 ? uri.getPort() : 5432;
            try (Socket s = new Socket()) {
                s.connect(new InetSocketAddress(host, port), 1500);
            }
            return new VectorStoreHealthResult(true, "PGVECTOR", endpoint, collection,
                    Math.max(1L, System.currentTimeMillis() - start),
                    "PostgreSQL/pgvector 端口连通正常（" + host + ":" + port + "）。");
        } catch (Exception ex) {
            return new VectorStoreHealthResult(false, "PGVECTOR", endpoint, collection,
                    Math.max(1L, System.currentTimeMillis() - start),
                    "无法连通 pgvector 地址：" + ex.getMessage());
        }
    }
}
