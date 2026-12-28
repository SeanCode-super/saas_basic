package com.saasbasics.platform.common.auth;

/** Public documents must not outlive their publisher's active employment. */
@FunctionalInterface
public interface WorkspacePublisherGuard {
    boolean activePublisher(long tenant, long user, boolean requireShare);
    default boolean activePublisher(long tenant, long user) {
        return activePublisher(tenant, user, false);
    }
}
