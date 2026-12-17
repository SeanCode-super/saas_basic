package com.saasbasics.platform.modules.ai.api;

import java.util.List;

/**
 * 跨模块统一企业知识库（BM25 + 语义向量 RRF + Rerank + 文档级 ACL 预过滤）门面接口。
 * 供房产等垂直业务模块安全检索租户自有政策、竞品对比与销冠话术库，并支持 SHA-256 增量同步。
 */
public interface AiKnowledgeFacade {

    record KnowledgeHit(
            int citationNo,
            Long chunkId,
            Long docId,
            String docName,
            String kbName,
            String category,
            int pageNo,
            String sectionTitle,
            String excerpt,
            double score
    ) {}

    record KnowledgeSeedDoc(
            String docName,
            String fileType,
            String content,
            String sourceRef,
            String visibilityScope,
            String securityLevel
    ) {
        public KnowledgeSeedDoc(String docName, String fileType, String content) {
            this(docName, fileType, content, null, "ALL", "INTERNAL");
        }
    }

    record KnowledgeBaseStatus(
            Long kbId,
            String kbCode,
            String kbName,
            int docCount,
            int chunkCount
    ) {}

    record KnowledgeSyncSummary(
            Long kbId,
            String kbCode,
            int createdCount,
            int updatedCount,
            int skippedUnchangedCount,
            int totalDocs,
            int totalChunks
    ) {}

    /**
     * 按租户执行混合 RAG 检索（自动应用当前登录主体的文档级 ACL 与密级预过滤）。
     */
    List<KnowledgeHit> search(Long tenantId, String query, List<String> categoriesOrKbCodes, int topK);

    /**
     * 幂等确保指定租户存在目标业务知识库并已完成默认核心文档切分与向量索引。
     */
    KnowledgeBaseStatus ensureKnowledgeBaseWithDocs(
            Long tenantId,
            Long operatorUserId,
            String kbCode,
            String kbName,
            String category,
            String remark,
            List<KnowledgeSeedDoc> seedDocs
    );

    /**
     * 基于 SHA-256 内容哈希执行增量差异同步：无变更跳过、变更则升级版本并重建切片与向量。
     */
    default KnowledgeSyncSummary syncBusinessDocsIncremental(
            Long tenantId,
            Long operatorUserId,
            String kbCode,
            String kbName,
            String category,
            String remark,
            List<KnowledgeSeedDoc> docs
    ) {
        KnowledgeBaseStatus st = ensureKnowledgeBaseWithDocs(tenantId, operatorUserId, kbCode, kbName, category, remark, docs);
        return new KnowledgeSyncSummary(st.kbId(), st.kbCode(), 0, 0, 0, st.docCount(), st.chunkCount());
    }
}
