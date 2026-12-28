package com.saasbasics.platform.security.license;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.config.DeploymentProperties;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import org.springframework.stereotype.Service;

/**
 * 企业私有化离线授权（Ed25519 非对称数字签名）验签与权益管控服务。
 * - SAAS 模式下直通（UNRESTRICTED_SAAS），由云端订阅账本计费；
 * - PRIVATE 模式下按配置读取离线授权文件，使用 Ed25519 公钥本地离线验签，零外网依赖。
 */
@Service
public class PrivateLicenseService {

    public record LicensePayload(
            String licenseId,
            String edition,
            String customerName,
            String tenantCode,
            int maxSeats,
            List<String> enabledModules,
            Instant issuedAt,
            Instant expiresAt,
            boolean airGappedAllowed
    ) {
    }

    public record LicenseEnvelope(
            String payloadBase64,
            String signatureBase64,
            String algorithm
    ) {
    }

    public record LicenseVerification(
            String status,
            boolean valid,
            String edition,
            String customerName,
            String tenantCode,
            Integer maxSeats,
            List<String> enabledModules,
            Instant expiresAt,
            Long daysRemaining,
            String message
    ) {
    }

    private final DeploymentProperties deployment;
    private final ObjectMapper objectMapper;

    public PrivateLicenseService(DeploymentProperties deployment, ObjectMapper objectMapper) {
        this.deployment = deployment;
        this.objectMapper = objectMapper;
    }

    public boolean isPrivateMode() {
        return deployment.isPrivateMode();
    }

    public boolean isAirGapped() {
        return deployment.isAirGapped();
    }

    public String deploymentModeName() {
        return deployment.getMode().name();
    }

    public LicenseVerification verify() {
        if (!deployment.isPrivateMode()) {
            return new LicenseVerification(
                    "UNRESTRICTED_SAAS", true, "SAAS", "", "", null, List.of(), null, null,
                    "线上多租户 SaaS 模式，由云端订阅权益控制"
            );
        }
        var cfg = deployment.getLicense();
        if (cfg == null || (!cfg.isEnforced() && isBlank(cfg.getFilePath()))) {
            return new LicenseVerification(
                    "PRIVATE_UNLICENSED_DEV", true, "PRIVATE_ENTERPRISE", "",
                    safe(deployment.getPrivateTenantCode()), null, List.of(), null, null,
                    "私有化部署模式（未启用强制离线 License 校验）"
            );
        }
        if (isBlank(cfg.getFilePath()) || isBlank(cfg.getPublicKeyPem())) {
            return invalid("MISSING", "私有化授权文件或验签公钥未配置");
        }
        Path path = Path.of(cfg.getFilePath().trim());
        if (!Files.exists(path) || !Files.isRegularFile(path)) {
            return invalid("MISSING", "找不到私有化授权文件: " + path.getFileName());
        }
        try {
            String raw = Files.readString(path, StandardCharsets.UTF_8);
            return verifyEnvelopeJson(raw, cfg.getPublicKeyPem(), Instant.now());
        } catch (Exception ex) {
            return invalid("INVALID_SIGNATURE", "读取或校验私有化授权文件失败");
        }
    }

    public LicenseVerification verifyEnvelopeJson(String envelopeJson, String publicKeyPem, Instant now) {
        try {
            LicenseEnvelope env = objectMapper.readValue(envelopeJson, LicenseEnvelope.class);
            if (env == null || isBlank(env.payloadBase64()) || isBlank(env.signatureBase64())) {
                return invalid("INVALID_SIGNATURE", "授权文件信封结构缺失");
            }
            if (!"Ed25519".equalsIgnoreCase(safe(env.algorithm()))) {
                return invalid("INVALID_SIGNATURE", "不支持的授权签名算法，仅接受 Ed25519");
            }
            byte[] payloadBytes = Base64.getDecoder().decode(env.payloadBase64().trim());
            byte[] sigBytes = Base64.getDecoder().decode(env.signatureBase64().trim());

            PublicKey publicKey = parseEd25519PublicKey(publicKeyPem);
            Signature verifier = Signature.getInstance("Ed25519");
            verifier.initVerify(publicKey);
            verifier.update(payloadBytes);
            if (!verifier.verify(sigBytes)) {
                return invalid("INVALID_SIGNATURE", "私有化授权数字签名校验失败，文件可能已被篡改");
            }

            LicensePayload payload = objectMapper.readValue(payloadBytes, LicensePayload.class);
            if (payload == null || isBlank(payload.licenseId()) || payload.expiresAt() == null) {
                return invalid("INVALID_SIGNATURE", "授权载荷缺少必要字段");
            }
            if (!isBlank(deployment.getPrivateTenantCode())
                    && !isBlank(payload.tenantCode())
                    && !deployment.getPrivateTenantCode().trim().equalsIgnoreCase(payload.tenantCode().trim())) {
                return invalid("TENANT_MISMATCH", "授权文件绑定的企业空间与当前私有化实例不匹配");
            }
            if (payload.issuedAt() != null && payload.issuedAt().isAfter(now.plus(5, ChronoUnit.MINUTES))) {
                return invalid("NOT_YET_VALID", "授权文件尚未生效或服务器时钟异常");
            }
            if (!payload.expiresAt().isAfter(now)) {
                return new LicenseVerification(
                        "EXPIRED", false, safe(payload.edition()), safe(payload.customerName()),
                        safe(payload.tenantCode()), payload.maxSeats(),
                        payload.enabledModules() == null ? List.of() : List.copyOf(payload.enabledModules()),
                        payload.expiresAt(), 0L,
                        "私有化商业授权已到期，请联系天枢交付团队续签授权文件"
                );
            }
            long days = Math.max(0L, ChronoUnit.DAYS.between(now, payload.expiresAt()));
            return new LicenseVerification(
                    "VALID", true, safe(payload.edition()), safe(payload.customerName()),
                    safe(payload.tenantCode()), payload.maxSeats(),
                    payload.enabledModules() == null ? List.of() : List.copyOf(payload.enabledModules()),
                    payload.expiresAt(), days,
                    "授权有效"
            );
        } catch (Exception ex) {
            return invalid("INVALID_SIGNATURE", "私有化授权校验失败: " + ex.getClass().getSimpleName());
        }
    }

    public void assertModuleAllowed(String moduleCode) {
        if (!deployment.isPrivateMode() || deployment.getLicense() == null || !deployment.getLicense().isEnforced()) {
            return;
        }
        LicenseVerification state = verify();
        if (!state.valid()) {
            throw new BizException("PRIVATE_LICENSE_" + state.status(), state.message());
        }
        if (moduleCode != null && !moduleCode.isBlank() && state.enabledModules() != null && !state.enabledModules().isEmpty()) {
            String target = moduleCode.trim().toLowerCase(Locale.ROOT);
            boolean granted = state.enabledModules().stream()
                    .filter(Objects::nonNull)
                    .map(m -> m.trim().toLowerCase(Locale.ROOT))
                    .anyMatch(m -> "*".equals(m) || m.equals(target));
            if (!granted) {
                throw new BizException("PRIVATE_LICENSE_MODULE_DENIED",
                        "当前私有化授权未包含模块: " + moduleCode);
            }
        }
    }

    public void assertSeatCapacity(long currentActiveUsers) {
        if (!deployment.isPrivateMode() || deployment.getLicense() == null || !deployment.getLicense().isEnforced()) {
            return;
        }
        LicenseVerification state = verify();
        if (!state.valid()) {
            throw new BizException("PRIVATE_LICENSE_" + state.status(), state.message());
        }
        if (state.maxSeats() != null && state.maxSeats() > 0 && currentActiveUsers >= state.maxSeats()) {
            throw new BizException("PRIVATE_LICENSE_SEAT_LIMIT",
                    "当前在职账号数已达私有化授权席位上限 (" + state.maxSeats() + ")，请联系交付团队增购席位");
        }
    }

    /** 签发工具方法（仅用于发行脚本与单元测试，严禁在生产运行时嵌入私钥）。 */
    public String signEnvelopeJson(LicensePayload payload, PrivateKey privateKey) throws Exception {
        byte[] payloadBytes = objectMapper.writeValueAsBytes(payload);
        Signature signer = Signature.getInstance("Ed25519");
        signer.initSign(privateKey);
        signer.update(payloadBytes);
        byte[] sig = signer.sign();
        LicenseEnvelope env = new LicenseEnvelope(
                Base64.getEncoder().encodeToString(payloadBytes),
                Base64.getEncoder().encodeToString(sig),
                "Ed25519"
        );
        return objectMapper.writeValueAsString(env);
    }

    public static PublicKey parseEd25519PublicKey(String pemOrBase64) throws Exception {
        String cleaned = pemOrBase64
                .replace("-----BEGIN PUBLIC KEY-----", "")
                .replace("-----END PUBLIC KEY-----", "")
                .replaceAll("\\s+", "");
        byte[] encoded = Base64.getDecoder().decode(cleaned);
        return KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(encoded));
    }

    private static LicenseVerification invalid(String status, String msg) {
        return new LicenseVerification(status, false, "", "", "", null, List.of(), null, null, msg);
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String safe(String s) {
        return s == null ? "" : s.trim();
    }
}
