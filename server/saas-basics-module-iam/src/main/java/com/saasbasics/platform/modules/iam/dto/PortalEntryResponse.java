package com.saasbasics.platform.modules.iam.dto;

import java.time.Instant;

public record PortalEntryResponse(
        String clientId,
        String clientName,
        String tenantCode,
        String portalTitle,
        String welcomeTitle,
        String welcomeText,
        String logoUrl,
        String themeCode,
        String backgroundImageUrl,
        String backgroundColor,
        String filingInfo,
        TerminalSnapshot terminal,
        LoginPolicySnapshot loginPolicy,
        PasswordPolicySnapshot passwordPolicy,
        CaptchaSnapshot captcha,
        DeploymentSnapshot deployment
) {

    public PortalEntryResponse(
            String clientId,
            String clientName,
            String tenantCode,
            String portalTitle,
            String welcomeTitle,
            String welcomeText,
            String logoUrl,
            String themeCode,
            String backgroundImageUrl,
            String backgroundColor,
            String filingInfo,
            TerminalSnapshot terminal,
            LoginPolicySnapshot loginPolicy,
            PasswordPolicySnapshot passwordPolicy,
            CaptchaSnapshot captcha
    ) {
        this(clientId, clientName, tenantCode, portalTitle, welcomeTitle, welcomeText, logoUrl,
                themeCode, backgroundImageUrl, backgroundColor, filingInfo, terminal, loginPolicy,
                passwordPolicy, captcha, DeploymentSnapshot.defaultSaas());
    }

    public record DeploymentSnapshot(
            String mode,
            boolean airGapped,
            boolean selfServiceActivationEnabled,
            boolean multiWorkspaceSwitchEnabled,
            String licenseStatus,
            boolean licenseValid,
            String licenseEdition,
            String licenseCustomerName,
            Instant licenseExpiresAt,
            Long licenseDaysRemaining
    ) {
        public static DeploymentSnapshot defaultSaas() {
            return new DeploymentSnapshot(
                    "SAAS", false, true, true,
                    "UNRESTRICTED_SAAS", true, "SAAS", "", null, null
            );
        }
    }

    public record TerminalSnapshot(
            String terminalCode,
            String terminalName,
            String terminalType
    ) {
    }

    public record LoginPolicySnapshot(
            Long id,
            String policyCode,
            String policyName,
            boolean allowPasswordLogin,
            boolean allowSmsLogin,
            boolean allowEmailLogin,
            boolean allowSocialLogin,
            boolean forceMfa,
            Integer sessionTimeoutMinutes,
            Integer maxFailedCount,
            Integer lockMinutes
    ) {
    }

    public record PasswordPolicySnapshot(
            Long id,
            String policyCode,
            String policyName,
            Integer minLength,
            Integer maxLength,
            boolean requireUppercase,
            boolean requireLowercase,
            boolean requireNumber,
            boolean requireSpecial,
            Integer passwordHistoryLimit,
            Integer passwordExpireDays
    ) {
    }

    public record CaptchaSnapshot(
            String mode,
            boolean sliderReserved
    ) {
    }
}
