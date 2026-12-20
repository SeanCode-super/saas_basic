package com.saasbasics.platform.modules.ai.web;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.modules.ai.application.service.AiMultimodalService;
import com.saasbasics.platform.modules.ai.application.service.AiMultimodalService.AudioTranscribeRequest;
import com.saasbasics.platform.modules.ai.application.service.AiMultimodalService.AudioTranscribeResponse;
import com.saasbasics.platform.modules.ai.application.service.AiMultimodalService.VisionExtractRequest;
import com.saasbasics.platform.modules.ai.application.service.AiMultimodalService.VisionExtractResponse;
import com.saasbasics.platform.modules.ai.application.service.AiProactiveService;
import com.saasbasics.platform.modules.ai.application.service.AiProactiveService.DailyAiBriefingResponse;
import com.saasbasics.platform.modules.ai.application.service.AiProactiveService.WorkflowAiReviewResponse;
import com.saasbasics.platform.ratelimit.RateLimit;
import com.saasbasics.platform.ratelimit.RateLimitType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 主动嵌入式 AI 与多模态能力统一入口：
 * - GET  /api/ai/briefing/today               千人千面今日 AI 行动简报
 * - POST /api/ai/workflow-review/{instanceId} 审批流嵌入式 AI 审单风控
 * - POST /api/ai/multimodal/vision-extract    视觉识图结构化提取
 * - POST /api/ai/multimodal/transcribe        语音音频转写
 */
@RestController
@RequestMapping("/api/ai")
public class AiProactiveController {

    private final AiProactiveService proactiveService;
    private final AiMultimodalService multimodalService;

    public AiProactiveController(
            AiProactiveService proactiveService,
            AiMultimodalService multimodalService
    ) {
        this.proactiveService = proactiveService;
        this.multimodalService = multimodalService;
    }

    @GetMapping("/briefing/today")
    public ApiResponse<DailyAiBriefingResponse> todayBriefing() {
        return ApiResponse.success(proactiveService.buildTodayBriefing());
    }

    @PostMapping("/workflow-review/{instanceId}")
    @RequirePermission("workflow:definition:query")
    @RateLimit(type = RateLimitType.TENANT, permits = 60, windowSeconds = 60,
            message = "AI 审单风控调用频次过高，请稍后再试")
    public ApiResponse<WorkflowAiReviewResponse> reviewWorkflow(@PathVariable Long instanceId) {
        return ApiResponse.success(proactiveService.reviewWorkflowInstance(instanceId));
    }

    @PostMapping("/multimodal/vision-extract")
    @RateLimit(type = RateLimitType.TENANT, permits = 40, windowSeconds = 60,
            message = "多模态识图调用频次过高，请稍后再试")
    public ApiResponse<VisionExtractResponse> extractVision(@RequestBody VisionExtractRequest request) {
        return ApiResponse.success(multimodalService.extractFromImage(request));
    }

    @PostMapping("/multimodal/transcribe")
    @RateLimit(type = RateLimitType.TENANT, permits = 40, windowSeconds = 60,
            message = "语音转写调用频次过高，请稍后再试")
    public ApiResponse<AudioTranscribeResponse> transcribeAudio(@RequestBody AudioTranscribeRequest request) {
        return ApiResponse.success(multimodalService.transcribeAudio(request));
    }
}
