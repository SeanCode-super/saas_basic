package com.saasbasics.platform.modules.ai.api;

import java.util.List;

/**
 * 跨模块统一企业知识库（BM25 + 向量 RRF 混合检索 RAG）门面接口。
 * 供房产等垂直业务模块安全检索租户自有政策、竞品对比与销冠话术库，并自动带出处引用。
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
            String content
    ) {}

    record KnowledgeBaseStatus(
            Long kbId,
            String kbCode,
            String kbName,
            int docCount,
            int chunkCount
    ) {}

    /**
     * 按租户执行混合 RAG 检索；若指定 categories/kbCodes，优先检索命中类别的知识库。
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
}
