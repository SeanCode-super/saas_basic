package com.saasbasics.platform.common.auth;

/** Bind offline mutations to the originally authorised membership before replay. */
public interface OfflineWorkspaceGuard {
    void requireOffline(AuthPrincipal actor, String publicId, String version);
}
