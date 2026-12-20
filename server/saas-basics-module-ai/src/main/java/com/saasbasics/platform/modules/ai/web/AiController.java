package com.saasbasics.platform.modules.ai.web;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.modules.ai.application.dto.AiChatRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiChatResponse;
import com.saasbasics.platform.modules.ai.application.service.AiChatGatewayService;
import com.saasbasics.platform.modules.ai.application.service.AiCopilotOrchestratorService;
import com.saasbasics.platform.modules.ai.application.service.AiCopilotOrchestratorService.CopilotAskResponse;
import com.saasbasics.platform.ratelimit.RateLimit;
import com.saasbasics.platform.ratelimit.RateLimitType;
import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/ai")
public class AiController {

    private final AiChatGatewayService aiGatewayService;
    private final AiCopilotOrchestratorService copilotOrchestratorService;

    public AiController(
            AiChatGatewayService aiGatewayService,
            AiCopilotOrchestratorService copilotOrchestratorService
    ) {
        this.aiGatewayService = aiGatewayService;
        this.copilotOrchestratorService = copilotOrchestratorService;
    }

    @GetMapping("/models")
    public ApiResponse<List<Map<String, Object>>> getModels() {
        return ApiResponse.success(aiGatewayService.getModels());
    }

    @GetMapping("/engine/status")
    public ApiResponse<Map<String, Object>> engineStatus() {
        return ApiResponse.success(copilotOrchestratorService.getEngineStatus());
    }

    @PostMapping("/chat")
    @RateLimit(type = RateLimitType.TENANT, permits = 60, windowSeconds = 60,
            message = "AI 对话调用频次超出租户每分钟保护上限，请稍后再试")
    public ApiResponse<AiChatResponse> chat(@RequestBody AiChatRequest request) {
        return ApiResponse.success(aiGatewayService.chat(request));
    }

    @PostMapping("/copilot/ask")
    @RateLimit(type = RateLimitType.TENANT, permits = 60, windowSeconds = 60,
            message = "AI 经营助手调用频次超出租户每分钟保护上限，请稍后再试")
    public ApiResponse<CopilotAskResponse> copilotAsk(@RequestBody AiChatRequest request) {
        return ApiResponse.success(copilotOrchestratorService.askSync(request));
    }

    @PostMapping(value = "/chat/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @RateLimit(type = RateLimitType.TENANT, permits = 60, windowSeconds = 60,
            message = "AI 流式输出频次超出租户每分钟保护上限，请稍后再试")
    public SseEmitter chatStream(@RequestBody AiChatRequest request) {
        return copilotOrchestratorService.streamCopilot(request);
    }
}
