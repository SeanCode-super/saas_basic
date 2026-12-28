package com.saasbasics.platform.modules.real_estate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.config.SecurityProperties;
import com.saasbasics.platform.modules.integration.message.AliyunSmsClient;
import com.saasbasics.platform.modules.integration.message.BotSendRequest;
import com.saasbasics.platform.modules.integration.message.EnterpriseBotClient;
import com.saasbasics.platform.modules.integration.message.SmsSendRequest;
import com.saasbasics.platform.modules.integration.message.TencentSmsClient;
import com.saasbasics.platform.modules.real_estate.controller.RealEstateAiStandardController;
import com.saasbasics.platform.modules.real_estate.controller.RealEstateFeedAiController;
import com.saasbasics.platform.modules.real_estate.controller.RealEstateLeadDispatchController;
import com.saasbasics.platform.modules.real_estate.controller.RealEstateProjectAndTradeController;
import com.saasbasics.platform.modules.real_estate.controller.RealEstateWorkphoneController;
import com.saasbasics.platform.modules.real_estate.controller.RealEstateWorkphonePublicController;
import com.saasbasics.platform.modules.real_estate.mapper.ReFollowUpMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReNotificationRouteMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReWorkphoneMapper;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSecurityService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateWorkphoneService;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

class RealEstateSecurityRemediationTest {

    @AfterEach
    void clearAuth() {
        AuthContext.clear();
    }

    @Test
    void allProtectedRealEstateControllersRequireTenantFeatureAndPermissions() throws Exception {
        for (Class<?> controller : List.of(
                RealEstateAiStandardController.class,
                RealEstateFeedAiController.class,
                RealEstateLeadDispatchController.class,
                RealEstateWorkphoneController.class)) {
            RequireTenantFeature feature = controller.getAnnotation(RequireTenantFeature.class);
            assertThat(feature).as("Controller %s must require tenant feature", controller.getSimpleName()).isNotNull();
            assertThat(feature.value()).isEqualTo("real_estate");
        }
        Method saleBundle = RealEstateProjectAndTradeController.class.getMethod("saleBundle", Long.class);
        assertThat(saleBundle.getAnnotation(RequirePermission.class)).isNotNull();

        List<String> publicMethods = List.of(RealEstateWorkphonePublicController.class.getDeclaredMethods())
                .stream().map(Method::getName).toList();
        assertThat(publicMethods).doesNotContain("streamCallAudio");
    }

    @Test
    @SuppressWarnings("unchecked")
    void workphoneAudioRequiresAuthenticationTenantScopeAndNeverSynthesizesFakeWav() {
        ReWorkphoneMapper mapper = mock(ReWorkphoneMapper.class);
        RealEstateWorkphoneService service = new RealEstateWorkphoneService(
                mapper,
                mock(ReFollowUpMapper.class),
                mock(ReNotificationRouteMapper.class),
                mock(RealEstateSecurityService.class),
                new ObjectMapper(),
                mock(ObjectProvider.class),
                mock(ObjectProvider.class),
                mock(RealEstateOperationsService.class),
                "/tmp/re-test-storage"
        );

        assertThatThrownBy(() -> service.loadAudioForCall(1L))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("UNAUTHORIZED");

        AuthPrincipal advisor = new AuthPrincipal(
                1L, 10L, "t10", 200L, "adv1", "顾问1", "USER", "ONLINE",
                java.time.LocalDateTime.now().plusHours(1),
                List.of("biz_real_estate:query"), List.of("real_estate"), List.of(2L), List.of());
        AuthContext.set(advisor);

        when(mapper.findCallByIdAndTenant(10L, 99L)).thenReturn(null);
        assertThatThrownBy(() -> service.loadAudioForCall(99L))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("AUDIO_NOT_FOUND");

        when(mapper.findCallByIdAndTenant(10L, 100L)).thenReturn(Map.of(
                "id", 100L,
                "advisor_user_id", 201L,
                "audio_file_path", "/tmp/re-test-storage/workphone-audio/10/call-100.wav"
        ));
        assertThatThrownBy(() -> service.loadAudioForCall(100L))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("FORBIDDEN");

        java.util.Map<String, Object> unowned = new java.util.HashMap<>();
        unowned.put("id", 102L);
        unowned.put("advisor_user_id", null);
        unowned.put("audio_file_path", "/tmp/re-test-storage/workphone-audio/10/call-102.wav");
        when(mapper.findCallByIdAndTenant(10L, 102L)).thenReturn(unowned);
        assertThatThrownBy(() -> service.loadAudioForCall(102L))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("FORBIDDEN");

        when(mapper.findCallByIdAndTenant(10L, 101L)).thenReturn(Map.of(
                "id", 101L,
                "advisor_user_id", 200L,
                "audio_file_path", "/etc/passwd"
        ));
        assertThatThrownBy(() -> service.loadAudioForCall(101L))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("AUDIO_NOT_FOUND");
    }

    @Test
    void ssoDefaultsToStrictValidation() {
        assertThat(new SecurityProperties().getAuth().isStrictSsoValidation()).isTrue();
    }

    @Test
    void enterpriseBotRejectsSsrfAndNeverFakesSuccess() {
        EnterpriseBotClient client = new EnterpriseBotClient();
        var loopback = client.send(new BotSendRequest("WECOM", "http://127.0.0.1:8080/hook", null, "t", "c", "markdown"));
        assertThat(loopback.success()).isFalse();
        var mockUrl = client.send(new BotSendRequest("WECOM", "https://mock.invalid/hook", null, "t", "c", "markdown"));
        assertThat(mockUrl.success()).isFalse();
    }

    @Test
    void smsClientsFailClosedWhenConfiguredWithoutRealSdk() throws Exception {
        AliyunSmsClient aliyun = new AliyunSmsClient();
        setField(aliyun, "accessKeyId", "ak-test");
        setField(aliyun, "accessKeySecret", "sk-test");
        assertThatThrownBy(() -> aliyun.sendSms(new SmsSendRequest("13800138000", "ALIYUN", "tpl", "sign", Map.of())))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("SMS_PROVIDER_NOT_IMPLEMENTED");

        TencentSmsClient tencent = new TencentSmsClient();
        setField(tencent, "secretId", "sid-test");
        setField(tencent, "secretKey", "skey-test");
        assertThatThrownBy(() -> tencent.sendSms(new SmsSendRequest("13800138000", "TENCENT", "tpl", "sign", Map.of())))
                .isInstanceOf(BizException.class)
                .extracting("code").isEqualTo("SMS_PROVIDER_NOT_IMPLEMENTED");
    }

    private static void setField(Object target, String name, String value) throws Exception {
        Field f = target.getClass().getDeclaredField(name);
        f.setAccessible(true);
        f.set(target, value);
    }
}
