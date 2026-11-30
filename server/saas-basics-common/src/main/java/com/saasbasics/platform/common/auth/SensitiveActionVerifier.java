package com.saasbasics.platform.common.auth;

/** Verify a fresh, one-use factor for the authenticated account without issuing or refreshing a login session. */
public interface SensitiveActionVerifier {
    void verifyTotp(String code);
}
