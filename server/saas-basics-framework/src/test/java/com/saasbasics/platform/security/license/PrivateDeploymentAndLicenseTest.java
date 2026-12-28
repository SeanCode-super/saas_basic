package com.saasbasics.platform.security.license;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.config.DeploymentProperties;
import com.saasbasics.platform.datasource.DynamicRoutingDataSource;
import com.saasbasics.platform.datasource.TenantDataSourceRegistry;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class PrivateDeploymentAndLicenseTest {

    private static ObjectMapper mapper() {
        return new ObjectMapper().registerModule(new JavaTimeModule());
    }

    private static KeyPair generateEd25519() throws Exception {
        return KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
    }

    private static String toPem(byte[] x509Bytes) {
        return "-----BEGIN PUBLIC KEY-----\n"
                + Base64.getEncoder().encodeToString(x509Bytes)
                + "\n-----END PUBLIC KEY-----";
    }

    @Test
    void saasModeIsDefaultAndUnrestricted() {
        DeploymentProperties props = new DeploymentProperties();
        assertThat(props.getMode()).isEqualTo(DeploymentProperties.Mode.SAAS);
        PrivateLicenseService service = new PrivateLicenseService(props, mapper());
        var result = service.verify();
        assertThat(result.valid()).isTrue();
        assertThat(result.status()).isEqualTo("UNRESTRICTED_SAAS");
        service.assertModuleAllowed("real_estate");
        service.assertSeatCapacity(10_000);
    }

    @Test
    void privateLicenseEnforcesEd25519SignatureExpiryModulesSeatsAndTenant(@TempDir Path tempDir) throws Exception {
        KeyPair kp = generateEd25519();
        String pubPem = toPem(kp.getPublic().getEncoded());

        DeploymentProperties props = new DeploymentProperties();
        props.setMode(DeploymentProperties.Mode.PRIVATE);
        props.setPrivateTenantCode("acme_estate");
        props.getLicense().setEnforced(true);
        props.getLicense().setPublicKeyPem(pubPem);

        PrivateLicenseService service = new PrivateLicenseService(props, mapper());
        Instant now = Instant.now();

        // 1. Valid signed license
        var validPayload = new PrivateLicenseService.LicensePayload(
                "LIC-2026-001", "PRIVATE_COMPANY", "示例房产集团", "acme_estate",
                50, List.of("real_estate", "ai"), now.minus(1, ChronoUnit.DAYS),
                now.plus(365, ChronoUnit.DAYS), true);
        Path licFile = tempDir.resolve("enterprise.lic");
        String signedJson = service.signEnvelopeJson(validPayload, kp.getPrivate());
        Files.writeString(licFile, signedJson);
        props.getLicense().setFilePath(licFile.toString());

        var verified = service.verify();
        assertThat(verified.valid()).isTrue();
        assertThat(verified.status()).isEqualTo("VALID");
        assertThat(verified.customerName()).isEqualTo("示例房产集团");
        assertThat(verified.maxSeats()).isEqualTo(50);
        service.assertModuleAllowed("real_estate");
        service.assertSeatCapacity(49);

        // 2. Denied module & seat limit
        assertThatThrownBy(() -> service.assertModuleAllowed("erp"))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("PRIVATE_LICENSE_MODULE_DENIED");
        assertThatThrownBy(() -> service.assertSeatCapacity(50))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("PRIVATE_LICENSE_SEAT_LIMIT");

        // 3. Tampered signature rejected
        String tampered = signedJson.replace("\"signatureBase64\":\"", "\"signatureBase64\":\"AAAA");
        Files.writeString(licFile, tampered);
        assertThat(service.verify().status()).isEqualTo("INVALID_SIGNATURE");
        assertThatThrownBy(() -> service.assertModuleAllowed("real_estate"))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("PRIVATE_LICENSE_INVALID_SIGNATURE");

        // 4. Expired license rejected
        var expiredPayload = new PrivateLicenseService.LicensePayload(
                "LIC-2025-OLD", "PRIVATE_COMPANY", "示例房产集团", "acme_estate",
                50, List.of("real_estate"), now.minus(400, ChronoUnit.DAYS),
                now.minus(1, ChronoUnit.HOURS), true);
        Files.writeString(licFile, service.signEnvelopeJson(expiredPayload, kp.getPrivate()));
        assertThat(service.verify().status()).isEqualTo("EXPIRED");
        assertThatThrownBy(() -> service.assertModuleAllowed("real_estate"))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("PRIVATE_LICENSE_EXPIRED");

        // 5. Wrong tenant rejected
        var wrongTenant = new PrivateLicenseService.LicensePayload(
                "LIC-2026-OTHER", "PRIVATE_COMPANY", "另一家企业", "other_corp",
                50, List.of("real_estate"), now.minus(1, ChronoUnit.DAYS),
                now.plus(30, ChronoUnit.DAYS), true);
        Files.writeString(licFile, service.signEnvelopeJson(wrongTenant, kp.getPrivate()));
        assertThat(service.verify().status()).isEqualTo("TENANT_MISMATCH");
    }

    @Test
    void dedicatedRoutingNeverFallsBackToSharedWhenRequiredTenantDisconnected() {
        TenantDataSourceRegistry registry = new TenantDataSourceRegistry();
        DataSource dedicatedDs = mock(DataSource.class);
        registry.registerDataSource(2001L, dedicatedDs);
        registry.markDedicatedRequired(2002L); // required but NOT registered

        class TestableRouting extends DynamicRoutingDataSource {
            TestableRouting(TenantDataSourceRegistry r) { super(r); }
            Object lookup() { return determineCurrentLookupKey(); }
        }
        TestableRouting routing = new TestableRouting(registry);

        try (var ignored = TenantAccessContextHolder.openTenant(2001L, "vip1", 1L)) {
            assertThat(routing.lookup()).isEqualTo(2001L);
        }
        try (var ignored = TenantAccessContextHolder.openTenant(2002L, "vip2", 1L)) {
            assertThatThrownBy(routing::lookup)
                    .isInstanceOf(BizException.class)
                    .extracting("code").isEqualTo("DEDICATED_DATASOURCE_UNAVAILABLE");
        }
        try (var ignored = TenantAccessContextHolder.openTenant(3001L, "shared1", 1L)) {
            assertThat(routing.lookup()).isEqualTo(DynamicRoutingDataSource.DEFAULT_DATASOURCE_KEY);
        }
    }
}
