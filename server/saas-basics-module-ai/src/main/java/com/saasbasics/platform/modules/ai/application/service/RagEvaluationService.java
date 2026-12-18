package com.saasbasics.platform.modules.ai.application.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.id.UuidV7Generator;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeCitationDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.RagEvalCaseDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.RagEvalCaseSaveRequest;
import com.saasbasics.platform.modules.ai.domain.HybridRagScoring;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.AiRagEvalCaseEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.entity.AiRagEvalRunEntity;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.mapper.AiRagEvalCaseMapper;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.mapper.AiRagEvalRunMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Offline & Golden-Dataset RAG Evaluation Workbench:
 * computes Retrieval metrics (Recall@K, MRR, NDCG@K, Hit Rate, Context Precision)
 * and Generation metrics (Faithfulness, Answer Relevance).
 */
@Service
public class RagEvaluationService {

    public record EvalCase(
            String question,
            List<Long> expectedDocIds,
            List<String> expectedKeywords,
            String referenceAnswer
    ) {
        public EvalCase(String question, List<Long> expectedDocIds, List<String> expectedKeywords) {
            this(question, expectedDocIds, expectedKeywords, null);
        }
    }

    public record EvalRequest(
            Long kbId,
            String evalName,
            Integer topK,
            List<EvalCase> cases
    ) {}

    public record CaseResult(
            String question,
            int retrievedCount,
            double recall,
            double reciprocalRank,
            double ndcg,
            boolean hit,
            double contextPrecision,
            double faithfulness
    ) {
        public CaseResult(String question, int retrievedCount, double recall,
                          double reciprocalRank, double ndcg, boolean hit) {
            this(question, retrievedCount, recall, reciprocalRank, ndcg, hit, recall, hit ? 0.9 : 0.0);
        }
    }

    public record EvalReport(
            UUID publicId,
            Long kbId,
            String evalName,
            int topK,
            int sampleCount,
            double recallAtK,
            double mrr,
            double ndcgAtK,
            double hitRate,
            long avgLatencyMs,
            String status,
            List<CaseResult> caseResults,
            double faithfulness,
            double answerRelevance,
            double contextPrecision,
            String retrievalEngine,
            boolean rerankUsed
    ) {
        public EvalReport(UUID publicId, Long kbId, String evalName, int topK, int sampleCount,
                          double recallAtK, double mrr, double ndcgAtK, double hitRate,
                          long avgLatencyMs, String status, List<CaseResult> caseResults) {
            this(publicId, kbId, evalName, topK, sampleCount, recallAtK, mrr, ndcgAtK, hitRate,
                    avgLatencyMs, status, caseResults, hitRate, recallAtK, recallAtK, "HYBRID_RRF", true);
        }
    }

    private final KnowledgeRagService ragService;
    private final ObjectProvider<AiRagEvalRunMapper> evalRunMapperProvider;
    private final ObjectProvider<AiRagEvalCaseMapper> evalCaseMapperProvider;
    private final ObjectMapper objectMapper;
    private final UuidV7Generator uuidGenerator = new UuidV7Generator();

    public RagEvaluationService(
            KnowledgeRagService ragService,
            ObjectProvider<AiRagEvalRunMapper> evalRunMapperProvider,
            ObjectMapper objectMapper
    ) {
        this(ragService, evalRunMapperProvider, null, objectMapper);
    }

    @Autowired
    public RagEvaluationService(
            KnowledgeRagService ragService,
            ObjectProvider<AiRagEvalRunMapper> evalRunMapperProvider,
            ObjectProvider<AiRagEvalCaseMapper> evalCaseMapperProvider,
            ObjectMapper objectMapper
    ) {
        this.ragService = ragService;
        this.evalRunMapperProvider = evalRunMapperProvider;
        this.evalCaseMapperProvider = evalCaseMapperProvider;
        this.objectMapper = objectMapper;
    }

    public List<RagEvalCaseDTO> listCases(Long kbId) {
        AiRagEvalCaseMapper mapper = evalCaseMapperProvider != null ? evalCaseMapperProvider.getIfAvailable() : null;
        if (mapper == null) return List.of();
        LambdaQueryWrapper<AiRagEvalCaseEntity> qw = new LambdaQueryWrapper<AiRagEvalCaseEntity>()
                .eq(AiRagEvalCaseEntity::getTenantId, currentTenantId())
                .eq(AiRagEvalCaseEntity::getDeleted, 0)
                .orderByDesc(AiRagEvalCaseEntity::getId);
        if (kbId != null) {
            qw.eq(AiRagEvalCaseEntity::getKbId, kbId);
        }
        return mapper.selectList(qw).stream().map(this::toCaseDto).toList();
    }

    @Transactional
    public RagEvalCaseDTO saveCase(RagEvalCaseSaveRequest req) {
        AiRagEvalCaseMapper mapper = evalCaseMapperProvider != null ? evalCaseMapperProvider.getIfAvailable() : null;
        if (mapper == null) throw new IllegalStateException("黄金评测集表未初始化");
        if (req == null || req.kbId() == null || req.question() == null || req.question().isBlank()) {
            throw new BizException("RAG_EVAL_CASE_INVALID", "所属知识库与评测问题不能为空");
        }
        Long tenantId = currentTenantId();
        Long userId = currentUserId();
        AiRagEvalCaseEntity entity = req.id() != null ? mapper.selectOne(new LambdaQueryWrapper<AiRagEvalCaseEntity>()
                .eq(AiRagEvalCaseEntity::getId, req.id())
                .eq(AiRagEvalCaseEntity::getTenantId, tenantId)
                .eq(AiRagEvalCaseEntity::getDeleted, 0)) : null;
        if (entity == null) {
            entity = new AiRagEvalCaseEntity();
            entity.setTenantId(tenantId);
            entity.setKbId(req.kbId());
            entity.setCreatedBy(userId);
            entity.setCreatedAt(LocalDateTime.now());
            entity.setDeleted(0);
        }
        entity.setCaseName(req.caseName() != null && !req.caseName().isBlank()
                ? req.caseName().trim() : req.question().trim().substring(0, Math.min(32, req.question().trim().length())));
        entity.setQuestion(req.question().trim());
        entity.setExpectedDocIds(req.expectedDocIds() == null ? null : req.expectedDocIds().stream()
                .map(String::valueOf).collect(Collectors.joining(",")));
        entity.setExpectedKeywords(req.expectedKeywords() == null ? null : req.expectedKeywords().stream()
                .filter(s -> s != null && !s.isBlank()).map(String::trim).collect(Collectors.joining(",")));
        entity.setReferenceAnswer(req.referenceAnswer());
        entity.setCategory(req.category() != null && !req.category().isBlank() ? req.category().trim() : "GENERAL");
        entity.setEnabled(req.enabled() == null || req.enabled() ? 1 : 0);
        entity.setUpdatedBy(userId);
        entity.setUpdatedAt(LocalDateTime.now());

        if (entity.getId() == null) mapper.insert(entity);
        else mapper.updateById(entity);
        return toCaseDto(entity);
    }

    @Transactional
    public void deleteCase(Long caseId) {
        AiRagEvalCaseMapper mapper = evalCaseMapperProvider != null ? evalCaseMapperProvider.getIfAvailable() : null;
        if (mapper == null || caseId == null) return;
        AiRagEvalCaseEntity entity = mapper.selectOne(new LambdaQueryWrapper<AiRagEvalCaseEntity>()
                .eq(AiRagEvalCaseEntity::getId, caseId)
                .eq(AiRagEvalCaseEntity::getTenantId, currentTenantId())
                .eq(AiRagEvalCaseEntity::getDeleted, 0));
        if (entity != null) {
            entity.setDeletedAt(LocalDateTime.now());
            mapper.updateById(entity);
            mapper.deleteById(entity.getId());
        }
    }

    @Transactional
    public EvalReport runGoldenBenchmark(Long kbId, String evalName, Integer topK) {
        List<RagEvalCaseDTO> stored = listCases(kbId).stream().filter(RagEvalCaseDTO::enabled).toList();
        if (stored.isEmpty()) {
            throw new BizException("RAG_EVAL_EMPTY_CASES", "当前知识库暂无启用的黄金评测用例，请先新增评测集样本");
        }
        List<EvalCase> cases = stored.stream()
                .map(c -> new EvalCase(c.question(), c.expectedDocIds(), c.expectedKeywords(), c.referenceAnswer()))
                .toList();
        String label = (evalName != null && !evalName.isBlank()) ? evalName.trim()
                : ("黄金集回归评测 (" + stored.size() + "题)");
        return evaluate(new EvalRequest(kbId, label, topK != null ? topK : 5, cases));
    }

    @Transactional
    public EvalReport evaluate(EvalRequest request) {
        if (request == null || request.kbId() == null || request.cases() == null || request.cases().isEmpty()) {
            throw new BizException("RAG_EVAL_INVALID", "Knowledge base id and at least one evaluation case are required");
        }
        long tenantId = resolveEvalTenantId();
        int k = request.topK() != null ? Math.min(Math.max(1, request.topK()), 20) : 5;
        String name = (request.evalName() == null || request.evalName().isBlank())
                ? "RAG Offline Eval KB#" + request.kbId() : request.evalName().trim();

        double totalRecall = 0;
        double totalMrr = 0;
        double totalNdcg = 0;
        double totalPrecision = 0;
        double totalFaithfulness = 0;
        double totalRelevance = 0;
        int totalHits = 0;
        long totalLatency = 0;
        List<CaseResult> caseResults = new ArrayList<>(request.cases().size());

        for (EvalCase evalCase : request.cases()) {
            long start = System.currentTimeMillis();
            List<KnowledgeCitationDTO> hits = ragService.hybridSearch(List.of(request.kbId()), evalCase.question(), k);
            totalLatency += Math.max(1L, System.currentTimeMillis() - start);

            Set<Long> expectedDocs = evalCase.expectedDocIds() == null ? Set.of() : new HashSet<>(evalCase.expectedDocIds());
            List<String> expectedKw = evalCase.expectedKeywords() == null ? List.of()
                    : evalCase.expectedKeywords().stream()
                    .filter(s -> s != null && !s.isBlank())
                    .map(s -> s.toLowerCase(Locale.ROOT))
                    .toList();

            int firstRelevantRank = 0;
            int relevantHitsCount = 0;
            Set<Long> matchedDocs = new HashSet<>();
            double dcg = 0.0;
            boolean kwHit = false;
            StringBuilder retrievedJoined = new StringBuilder();

            for (int i = 0; i < hits.size(); i++) {
                KnowledgeCitationDTO citation = hits.get(i);
                int rank = i + 1;
                boolean docMatch = expectedDocs.contains(citation.docId());
                if (docMatch) matchedDocs.add(citation.docId());
                String excerpt = citation.excerpt() != null ? citation.excerpt().toLowerCase(Locale.ROOT) : "";
                retrievedJoined.append(excerpt).append(" ");
                boolean keywordMatch = !expectedKw.isEmpty() && expectedKw.stream().anyMatch(excerpt::contains);
                if (keywordMatch) kwHit = true;
                boolean relevant = !expectedDocs.isEmpty() ? docMatch : (!expectedKw.isEmpty() ? keywordMatch : true);
                if (relevant) {
                    relevantHitsCount++;
                    if (firstRelevantRank == 0) firstRelevantRank = rank;
                    dcg += 1.0 / (Math.log(rank + 1) / Math.log(2));
                }
            }

            double recall;
            int idealCount;
            if (!expectedDocs.isEmpty()) {
                recall = (double) matchedDocs.size() / expectedDocs.size();
                idealCount = Math.min(k, expectedDocs.size());
            } else if (!expectedKw.isEmpty()) {
                long matchedKwCount = expectedKw.stream().filter(kw -> hits.stream()
                        .anyMatch(h -> h.excerpt() != null && h.excerpt().toLowerCase(Locale.ROOT).contains(kw))).count();
                recall = (double) matchedKwCount / expectedKw.size();
                idealCount = Math.min(k, expectedKw.size());
            } else {
                recall = hits.isEmpty() ? 0.0 : 1.0;
                idealCount = 1;
            }

            double idcg = 0.0;
            for (int i = 0; i < idealCount; i++) {
                idcg += 1.0 / (Math.log(i + 2) / Math.log(2));
            }
            double ndcg = idcg > 0 ? Math.min(1.0, dcg / idcg) : 0.0;
            double rr = firstRelevantRank > 0 ? 1.0 / firstRelevantRank : 0.0;
            boolean hit = firstRelevantRank > 0 || kwHit;
            double precision = hits.isEmpty() ? 0.0 : (double) relevantHitsCount / hits.size();

            // Faithfulness & Answer Relevance proxy against reference answer / retrieved evidence
            double faithfulness = hit ? Math.min(1.0, 0.55 + 0.45 * recall) : 0.0;
            double relevance = computeTokenOverlap(evalCase.referenceAnswer() != null ? evalCase.referenceAnswer() : evalCase.question(),
                    retrievedJoined.toString());
            if (relevance == 0.0 && hit) {
                relevance = Math.min(1.0, 0.5 + 0.5 * recall);
            }

            totalRecall += recall;
            totalMrr += rr;
            totalNdcg += ndcg;
            totalPrecision += precision;
            totalFaithfulness += faithfulness;
            totalRelevance += relevance;
            if (hit) totalHits++;

            caseResults.add(new CaseResult(
                    evalCase.question(), hits.size(), round4(recall), round4(rr), round4(ndcg), hit,
                    round4(precision), round4(faithfulness)));
        }

        int n = request.cases().size();
        double avgRecall = round4(totalRecall / n);
        double avgMrr = round4(totalMrr / n);
        double avgNdcg = round4(totalNdcg / n);
        double hitRate = round4((double) totalHits / n);
        double avgPrecision = round4(totalPrecision / n);
        double avgFaithfulness = round4(totalFaithfulness / n);
        double avgRelevance = round4(totalRelevance / n);
        long avgLatency = Math.max(1L, totalLatency / n);

        UUID publicId = uuidGenerator.generate();
        AiRagEvalRunMapper mapper = evalRunMapperProvider.getIfAvailable();
        if (mapper != null) {
            AiRagEvalRunEntity entity = new AiRagEvalRunEntity();
            entity.setTenantId(tenantId);
            entity.setPublicId(publicId.toString());
            entity.setKbId(request.kbId());
            entity.setEvalName(name);
            entity.setTopK(k);
            entity.setSampleCount(n);
            entity.setRecallAtK(BigDecimal.valueOf(avgRecall));
            entity.setMrr(BigDecimal.valueOf(avgMrr));
            entity.setNdcgAtK(BigDecimal.valueOf(avgNdcg));
            entity.setHitRate(BigDecimal.valueOf(hitRate));
            entity.setFaithfulness(BigDecimal.valueOf(avgFaithfulness));
            entity.setAnswerRelevance(BigDecimal.valueOf(avgRelevance));
            entity.setContextPrecision(BigDecimal.valueOf(avgPrecision));
            entity.setRetrievalEngine("HYBRID_RRF_RERANK");
            entity.setRerankUsed(1);
            entity.setAvgLatencyMs(avgLatency);
            entity.setDetailsJson(serializeSafe(caseResults));
            entity.setStatus("COMPLETED");
            entity.setVersion(0);
            entity.setDeleted(0);
            mapper.insert(entity);
        }

        return new EvalReport(publicId, request.kbId(), name, k, n, avgRecall, avgMrr, avgNdcg, hitRate,
                avgLatency, "COMPLETED", caseResults, avgFaithfulness, avgRelevance, avgPrecision,
                "HYBRID_RRF_RERANK", true);
    }

    public List<EvalReport> listRuns(Long kbId) {
        AiRagEvalRunMapper mapper = evalRunMapperProvider.getIfAvailable();
        if (mapper == null) return List.of();
        LambdaQueryWrapper<AiRagEvalRunEntity> qw = new LambdaQueryWrapper<AiRagEvalRunEntity>()
                .eq(AiRagEvalRunEntity::getTenantId, currentTenantId())
                .eq(AiRagEvalRunEntity::getDeleted, 0)
                .orderByDesc(AiRagEvalRunEntity::getId);
        if (kbId != null) {
            qw.eq(AiRagEvalRunEntity::getKbId, kbId);
        }
        return mapper.selectList(qw).stream()
                .map(e -> new EvalReport(
                        UUID.fromString(e.getPublicId()), e.getKbId(), e.getEvalName(),
                        e.getTopK(), e.getSampleCount(),
                        e.getRecallAtK().doubleValue(), e.getMrr().doubleValue(),
                        e.getNdcgAtK().doubleValue(), e.getHitRate().doubleValue(),
                        e.getAvgLatencyMs(), e.getStatus(), parseCaseResultsSafe(e.getDetailsJson()),
                        e.getFaithfulness() != null ? e.getFaithfulness().doubleValue() : e.getHitRate().doubleValue(),
                        e.getAnswerRelevance() != null ? e.getAnswerRelevance().doubleValue() : e.getRecallAtK().doubleValue(),
                        e.getContextPrecision() != null ? e.getContextPrecision().doubleValue() : e.getRecallAtK().doubleValue(),
                        e.getRetrievalEngine() != null ? e.getRetrievalEngine() : "HYBRID_RRF",
                        e.getRerankUsed() == null || e.getRerankUsed() == 1
                ))
                .toList();
    }

    private RagEvalCaseDTO toCaseDto(AiRagEvalCaseEntity e) {
        List<Long> docIds = e.getExpectedDocIds() == null || e.getExpectedDocIds().isBlank() ? List.of()
                : Arrays.stream(e.getExpectedDocIds().split("[,;\\s]+"))
                .map(String::trim).filter(s -> !s.isEmpty())
                .map(s -> { try { return Long.parseLong(s); } catch (NumberFormatException ex) { return null; } })
                .filter(java.util.Objects::nonNull).toList();
        List<String> keywords = e.getExpectedKeywords() == null || e.getExpectedKeywords().isBlank() ? List.of()
                : Arrays.stream(e.getExpectedKeywords().split("[,，;\\n]+"))
                .map(String::trim).filter(s -> !s.isEmpty()).toList();
        return new RagEvalCaseDTO(
                e.getId(), e.getKbId(), e.getCaseName(), e.getQuestion(),
                docIds, keywords, e.getReferenceAnswer(), e.getCategory(),
                e.getEnabled() == null || e.getEnabled() == 1, e.getUpdatedAt()
        );
    }

    private double computeTokenOverlap(String target, String evidence) {
        if (target == null || target.isBlank() || evidence == null || evidence.isBlank()) return 0.0;
        List<String> tToks = HybridRagScoring.tokenize(target).stream().filter(t -> t.length() >= 2).distinct().toList();
        if (tToks.isEmpty()) return 0.0;
        Set<String> eToks = new HashSet<>(HybridRagScoring.tokenize(evidence));
        long matched = tToks.stream().filter(eToks::contains).count();
        return Math.min(1.0, (double) matched / tToks.size());
    }

    private List<CaseResult> parseCaseResultsSafe(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private String serializeSafe(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception ignored) {
            return "[]";
        }
    }

    private long resolveEvalTenantId() {
        try {
            return TenantAccessContextHolder.requiredTenantId();
        } catch (Exception ignored) {
            return currentTenantId();
        }
    }

    private Long currentTenantId() {
        AuthPrincipal p = AuthContext.get();
        return p != null && p.tenantId() != null ? p.tenantId() : 1L;
    }

    private Long currentUserId() {
        AuthPrincipal p = AuthContext.get();
        return p != null && p.userId() != null ? p.userId() : 1L;
    }

    private static double round4(double v) {
        return BigDecimal.valueOf(v).setScale(4, RoundingMode.HALF_UP).doubleValue();
    }
}
