package com.saasbasics.platform.modules.ai.api;

import java.util.List;
import java.util.function.Consumer;

/**
 * 跨模块统一 AI 门面接口，供业务或代码生成等模块受控调用并统一计量审计。
 */
public interface AiGatewayFacade {

    record ChatMessage(String role, String content) {}

    record ChatCompletionCommand(
            String modelId,
            String promptCode,
            List<ChatMessage> messages,
            Double temperature,
            String requestId
    ) {
        public ChatCompletionCommand(String modelId,String promptCode,List<ChatMessage> messages,Double temperature) {
            this(modelId,promptCode,messages,temperature,null);
        }
    }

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
            String prompt,
            String usageJobId
    ) {
        public VisionExtractionCommand(byte[] imageBytes, String mimeType, String prompt) {
            this(imageBytes, mimeType, prompt, null);
        }
    }

    record VisionExtractionOutput(
            boolean success,
            String modelId,
            String content,
            String errorMessage
    ) {}

    ChatCompletionOutput complete(ChatCompletionCommand command);

    default boolean hasUsableModel() {
        return false;
    }

    default void streamComplete(
            ChatCompletionCommand command,
            Consumer<String> onDelta,
            Runnable onComplete,
            Consumer<Throwable> onError
    ) {
        try {
            ChatCompletionOutput out = complete(command);
            if (out != null && out.reply() != null && !out.reply().isEmpty() && onDelta != null) {
                onDelta.accept(out.reply());
            }
            if (onComplete != null) {
                onComplete.run();
            }
        } catch (Throwable ex) {
            if (onError != null) {
                onError.accept(ex);
            }
        }
    }

    default AudioTranscriptionOutput transcribeAudio(AudioTranscriptionCommand command) {
        return new AudioTranscriptionOutput(false, "", "", "当前网关未启用音频转写能力");
    }

    default VisionExtractionOutput extractFromImage(VisionExtractionCommand command) {
        return new VisionExtractionOutput(false, "", "", "当前网关未启用视觉识图能力");
    }
}
