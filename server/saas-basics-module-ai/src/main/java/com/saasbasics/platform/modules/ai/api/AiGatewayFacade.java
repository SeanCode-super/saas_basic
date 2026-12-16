package com.saasbasics.platform.modules.ai.api;

import java.util.List;

/**
 * 跨模块统一 AI 门面接口，供业务或代码生成等模块受控调用并统一计量审计。
 */
public interface AiGatewayFacade {

    record ChatMessage(String role, String content) {}

    record ChatCompletionCommand(
            String modelId,
            String promptCode,
            List<ChatMessage> messages,
            Double temperature
    ) {}

    record ChatCompletionOutput(
            String runNo,
            String modelId,
            String reply,
            int promptTokens,
            int completionTokens,
            long latencyMs
    ) {}

    record AudioTranscriptionCommand(
            byte[] audioBytes,
            String format,
            String sceneHint
    ) {}

    record AudioTranscriptionOutput(
            boolean success,
            String modelId,
            String transcript,
            String errorMessage
    ) {}

    record VisionExtractionCommand(
            byte[] imageBytes,
            String mimeType,
            String prompt
    ) {}

    record VisionExtractionOutput(
            boolean success,
            String modelId,
            String content,
            String errorMessage
    ) {}

    ChatCompletionOutput complete(ChatCompletionCommand command);

    default AudioTranscriptionOutput transcribeAudio(AudioTranscriptionCommand command) {
        return new AudioTranscriptionOutput(false, "", "", "当前网关未启用音频转写能力");
    }

    default VisionExtractionOutput extractFromImage(VisionExtractionCommand command) {
        return new VisionExtractionOutput(false, "", "", "当前网关未启用视觉识图能力");
    }
}
