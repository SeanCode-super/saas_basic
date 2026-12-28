package com.saasbasics.platform.modules.ai.api;

import com.saasbasics.platform.modules.ai.api.AiGatewayFacade.*;

/** A controlled workspace must never spill into the platform's default credentials. */
public interface WorkspaceAiRoute {
    boolean applies();
    boolean ready();
    ChatCompletionOutput text(ChatCompletionCommand request);
    VisionExtractionOutput vision(VisionExtractionCommand request);
}
