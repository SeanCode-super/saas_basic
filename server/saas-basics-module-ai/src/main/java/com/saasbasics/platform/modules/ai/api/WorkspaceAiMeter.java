package com.saasbasics.platform.modules.ai.api;

import com.saasbasics.platform.common.auth.AuthPrincipal;

/** Internal metering contract. Never trust a scene or accounting ID from a chat request. */
public interface WorkspaceAiMeter {
    record Ticket(long tenant, long user, String jobId, String attemptId) {}
    boolean managed(long tenant);
    Ticket begin(AuthPrincipal actor, String scene, String requestId, int units, String digest);
    void verifyDispatch(AuthPrincipal actor, String jobId, String scene);
    void tokens(Ticket ticket, String model, String run, Integer prompt, Integer completion);
    void success(Ticket ticket, String model);
    void failure(Ticket ticket);
    void unknown(Ticket ticket);
}
