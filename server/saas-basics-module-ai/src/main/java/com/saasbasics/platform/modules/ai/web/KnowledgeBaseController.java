package com.saasbasics.platform.modules.ai.web;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.DocumentReviewRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.DocumentReviewResponse;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeAskResponse;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeBaseDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeBaseSaveRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeChunkDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeCitationDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeDocAclUpdateRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeDocDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeQueryRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeTextIngestRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.RagEvalCaseDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.RagEvalCaseSaveRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.RagQueryTraceDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.RagReindexResultDTO;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.RagTraceFeedbackRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.VectorStoreTestRequest;
import com.saasbasics.platform.modules.ai.application.service.KnowledgeRagService;
import com.saasbasics.platform.modules.ai.application.service.RagEvaluationService;
import com.saasbasics.platform.modules.ai.application.service.RagEvaluationService.EvalReport;
import com.saasbasics.platform.modules.ai.application.service.RagEvaluationService.EvalRequest;
import com.saasbasics.platform.modules.ai.infrastructure.rag.RagVectorStore.VectorStoreHealthResult;
import java.io.IOException;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/ai/knowledge")
@RequirePermission("system:config:query")
public class KnowledgeBaseController {

    private final KnowledgeRagService knowledgeRagService;
    private final RagEvaluationService ragEvaluationService;

    public KnowledgeBaseController(KnowledgeRagService knowledgeRagService,
                                   RagEvaluationService ragEvaluationService) {
        this.knowledgeRagService = knowledgeRagService;
        this.ragEvaluationService = ragEvaluationService;
    }

    @GetMapping("/bases")
    public ApiResponse<List<KnowledgeBaseDTO>> listBases() {
        return ApiResponse.success(knowledgeRagService.listKnowledgeBases());
    }

    @PostMapping("/bases")
    @RequirePermission("system:config:write")
    public ApiResponse<KnowledgeBaseDTO> saveBase(@RequestBody KnowledgeBaseSaveRequest request) {
        return ApiResponse.success(knowledgeRagService.saveKnowledgeBase(request));
    }

    @PostMapping("/bases/{kbId}/reindex")
    @RequirePermission("system:config:write")
    public ApiResponse<RagReindexResultDTO> reindexBase(@PathVariable("kbId") Long kbId) {
        return ApiResponse.success(knowledgeRagService.reindexKnowledgeBase(kbId));
    }

    @PostMapping("/vector-store/test")
    @RequirePermission("system:config:write")
    public ApiResponse<VectorStoreHealthResult> testVectorStore(@RequestBody VectorStoreTestRequest request) {
        return ApiResponse.success(knowledgeRagService.testVectorStore(request));
    }

    @GetMapping("/docs")
    public ApiResponse<List<KnowledgeDocDTO>> listDocs(@RequestParam(name = "kbId", required = false) Long kbId) {
        return ApiResponse.success(knowledgeRagService.listDocs(kbId));
    }

    @GetMapping("/docs/{docId}/chunks")
    public ApiResponse<List<KnowledgeChunkDTO>> listChunks(@PathVariable("docId") Long docId) {
        return ApiResponse.success(knowledgeRagService.listChunks(docId));
    }

    @PostMapping(value = "/docs/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @RequirePermission("system:config:write")
    public ApiResponse<KnowledgeDocDTO> uploadDoc(
            @RequestParam("kbId") Long kbId,
            @RequestParam("file") MultipartFile file,
            @RequestParam(name = "visibilityScope", required = false) String visibilityScope,
            @RequestParam(name = "securityLevel", required = false) String securityLevel,
            @RequestParam(name = "allowedDeptIds", required = false) String allowedDeptIds,
            @RequestParam(name = "allowedRoleCodes", required = false) String allowedRoleCodes) throws IOException {
        return ApiResponse.success(knowledgeRagService.uploadDocument(
                kbId, file, visibilityScope, securityLevel, allowedDeptIds, allowedRoleCodes));
    }

    @PostMapping("/docs/text")
    @RequirePermission("system:config:write")
    public ApiResponse<KnowledgeDocDTO> ingestText(@RequestBody KnowledgeTextIngestRequest request) {
        return ApiResponse.success(knowledgeRagService.ingestText(request));
    }

    @PutMapping("/docs/{docId}/acl")
    @RequirePermission("system:config:write")
    public ApiResponse<KnowledgeDocDTO> updateDocAcl(
            @PathVariable("docId") Long docId,
            @RequestBody KnowledgeDocAclUpdateRequest request) {
        return ApiResponse.success(knowledgeRagService.updateDocAcl(docId, request));
    }

    @DeleteMapping("/docs/{docId}")
    @RequirePermission("system:config:write")
    public ApiResponse<Void> deleteDoc(@PathVariable("docId") Long docId) {
        knowledgeRagService.deleteDoc(docId);
        return ApiResponse.success(null);
    }

    @PostMapping("/search")
    public ApiResponse<List<KnowledgeCitationDTO>> hybridSearch(@RequestBody KnowledgeQueryRequest request) {
        List<Long> kbIds = request.kbId() != null ? List.of(request.kbId()) : List.of();
        int topK = request.topK() != null ? request.topK() : 5;
        return ApiResponse.success(knowledgeRagService.hybridSearch(kbIds, request.question(), topK));
    }

    @PostMapping("/ask")
    public ApiResponse<KnowledgeAskResponse> ask(@RequestBody KnowledgeQueryRequest request) {
        return ApiResponse.success(knowledgeRagService.askKnowledgeBase(request));
    }

    @GetMapping("/traces")
    public ApiResponse<List<RagQueryTraceDTO>> listTraces(
            @RequestParam(name = "kbId", required = false) Long kbId,
            @RequestParam(name = "limit", defaultValue = "30") int limit) {
        return ApiResponse.success(knowledgeRagService.listQueryTraces(kbId, limit));
    }

    @PostMapping("/traces/{traceId}/feedback")
    public ApiResponse<RagQueryTraceDTO> submitFeedback(
            @PathVariable("traceId") Long traceId,
            @RequestBody RagTraceFeedbackRequest request) {
        return ApiResponse.success(knowledgeRagService.submitTraceFeedback(
                traceId, request != null ? request.rating() : 0, request != null ? request.note() : null));
    }

    @PostMapping("/review-document")
    public ApiResponse<DocumentReviewResponse> reviewDocument(@RequestBody DocumentReviewRequest request) {
        return ApiResponse.success(knowledgeRagService.reviewDocument(request));
    }

    @PostMapping("/eval")
    public ApiResponse<EvalReport> evaluateRag(@RequestBody EvalRequest request) {
        return ApiResponse.success(ragEvaluationService.evaluate(request));
    }

    @GetMapping("/eval/runs")
    public ApiResponse<List<EvalReport>> listEvalRuns(@RequestParam(name = "kbId", required = false) Long kbId) {
        return ApiResponse.success(ragEvaluationService.listRuns(kbId));
    }

    @GetMapping("/eval/cases")
    public ApiResponse<List<RagEvalCaseDTO>> listEvalCases(@RequestParam(name = "kbId", required = false) Long kbId) {
        return ApiResponse.success(ragEvaluationService.listCases(kbId));
    }

    @PostMapping("/eval/cases")
    @RequirePermission("system:config:write")
    public ApiResponse<RagEvalCaseDTO> saveEvalCase(@RequestBody RagEvalCaseSaveRequest request) {
        return ApiResponse.success(ragEvaluationService.saveCase(request));
    }

    @DeleteMapping("/eval/cases/{caseId}")
    @RequirePermission("system:config:write")
    public ApiResponse<Void> deleteEvalCase(@PathVariable("caseId") Long caseId) {
        ragEvaluationService.deleteCase(caseId);
        return ApiResponse.success(null);
    }

    @PostMapping("/eval/run-golden")
    public ApiResponse<EvalReport> runGoldenBenchmark(
            @RequestParam("kbId") Long kbId,
            @RequestParam(name = "evalName", required = false) String evalName,
            @RequestParam(name = "topK", required = false) Integer topK) {
        return ApiResponse.success(ragEvaluationService.runGoldenBenchmark(kbId, evalName, topK));
    }
}
