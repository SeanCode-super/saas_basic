package com.saasbasics.platform.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 双发行版部署模式配置：
 * - SAAS：线上多租户云平台版本（支持试点码自助开户、多空间切换、在线订阅与平台运营台账）
 * - PRIVATE：企业私有化部署版本（单企业/集团独立机房交付，支持离线 Ed25519 License、断网运行、自动隐藏 SaaS 多租户运营入口）
 */
@ConfigurationProperties(prefix = "saas-basics.deployment")
public class DeploymentProperties {

    public enum Mode {
        SAAS,
        PRIVATE
    }

    private Mode mode = Mode.SAAS;
    private String privateTenantCode = "";
    private boolean airGapped = false;
    private LicenseProperties license = new LicenseProperties();

    public Mode getMode() {
        return mode == null ? Mode.SAAS : mode;
    }

    public void setMode(Mode mode) {
        this.mode = mode == null ? Mode.SAAS : mode;
    }

    public boolean isPrivateMode() {
        return getMode() == Mode.PRIVATE;
    }

    public boolean isSaasMode() {
        return getMode() == Mode.SAAS;
    }

    public String getPrivateTenantCode() {
        return privateTenantCode;
    }

    public void setPrivateTenantCode(String privateTenantCode) {
        this.privateTenantCode = privateTenantCode;
    }

    public boolean isAirGapped() {
        return airGapped;
    }

    public void setAirGapped(boolean airGapped) {
        this.airGapped = airGapped;
    }

    public LicenseProperties getLicense() {
        return license;
    }

    public void setLicense(LicenseProperties license) {
        this.license = license == null ? new LicenseProperties() : license;
    }

    public static class LicenseProperties {

        /** 私有化模式下是否强制校验签名授权文件 */
        private boolean enforced = false;
        /** 授权文件路径（JSON 签名信封） */
        private String filePath = "";
        /** Ed25519 X.509 公钥（Base64 或 PEM 格式） */
        private String publicKeyPem = "";

        public boolean isEnforced() {
            return enforced;
        }

        public void setEnforced(boolean enforced) {
            this.enforced = enforced;
        }

        public String getFilePath() {
            return filePath;
        }

        public void setFilePath(String filePath) {
            this.filePath = filePath;
        }

        public String getPublicKeyPem() {
            return publicKeyPem;
        }

        public void setPublicKeyPem(String publicKeyPem) {
            this.publicKeyPem = publicKeyPem;
        }
    }
}
