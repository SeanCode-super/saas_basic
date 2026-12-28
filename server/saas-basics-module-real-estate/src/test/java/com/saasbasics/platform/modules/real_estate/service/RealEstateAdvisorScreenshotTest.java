package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorAgentMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorAiMapper;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.web.multipart.MultipartFile;

class RealEstateAdvisorScreenshotTest {
    private static final String QUERY = "biz_real_estate:query";
    private static final String AI = "biz_real_estate:ai";
    private static final List<ReAdvisorAgentMapper.Grant> GRANTS = List.of(
            new ReAdvisorAgentMapper.Grant(null, QUERY), new ReAdvisorAgentMapper.Grant(null, AI));
    private final ReAdvisorAiMapper customers = mock(ReAdvisorAiMapper.class);
    private final ReAdvisorAgentMapper grants = mock(ReAdvisorAgentMapper.class);
    private final AiGatewayFacade gateway = mock(AiGatewayFacade.class);
    private final MultipartFile image = mock(MultipartFile.class);
    private final RealEstateAdvisorAiService assistant;

    RealEstateAdvisorScreenshotTest() {
        var factory = new DefaultListableBeanFactory();
        factory.registerSingleton("gateway",gateway);
        assistant = new RealEstateAdvisorAiService(customers,null,null,null,null,null,null,
                factory.getBeanProvider(AiGatewayFacade.class),new ObjectMapper(),grants);
    }

    private TenantAccessContextHolder.Scope login(String... permissions) {
        var actor = new AuthPrincipal(1L,7L,"t",21L,"advisor","顾问","TENANT","ENABLED",
                LocalDateTime.now().plusHours(1),List.of(permissions),List.of(),List.of(),List.of());
        AuthContext.set(actor);
        return TenantAccessContextHolder.openAuthenticated(actor);
    }

    @AfterEach void clear() { AuthContext.clear(); }

    private void denied(Long opportunity) {
        assertThatThrownBy(() -> assistant.replyCopilotFromScreenshot(image,opportunity,"WECHAT"))
                .isInstanceOf(BizException.class).hasMessageContaining("权");
        verifyNoInteractions(gateway);
    }

    @Test void queryPermissionAloneCannotSendAnImage() throws Exception {
        try (var ignored = login(QUERY)) {
            denied(null);
            verify(image,never()).getBytes();
        }
    }

    @Test void anotherAdvisorsOpportunityIsRejectedBeforeReadingTheFile() throws Exception {
        try (var ignored = login(QUERY,AI)) {
            when(grants.currentGrants(7,21)).thenReturn(GRANTS);
            when(customers.findOpportunityDetail(7L,41L)).thenReturn(Map.of("owner_user_id",22L));
            denied(41L);
            verify(image,never()).getBytes();
        }
    }

    @Test void reassignmentDuringUploadCannotReachTheGateway() throws Exception {
        try (var ignored = login(QUERY,AI)) {
            when(grants.currentGrants(7,21)).thenReturn(GRANTS);
            when(customers.findOpportunityDetail(7L,41L)).thenReturn(Map.of("owner_user_id",21L));
            when(image.getBytes()).thenAnswer(invocation -> {
                when(customers.findOpportunityDetail(7L,41L)).thenReturn(Map.of("owner_user_id",22L));
                return new byte[]{1};
            });
            denied(41L);
            verify(image).getBytes();
        }
    }

    @Test void liveAuthorizationsPermitOneAttemptAndEmptyRecognitionCannotWrite() throws Exception {
        try (var ignored = login(QUERY,AI)) {
            when(grants.currentGrants(7,21)).thenReturn(GRANTS);
            when(image.getBytes()).thenReturn(new byte[]{1});
            assertThatThrownBy(() -> assistant.replyCopilotFromScreenshot(image,null,"WECHAT"))
                    .isInstanceOf(BizException.class).hasMessageContaining("未能从截图");
            verify(gateway).extractFromImage(any());
            verifyNoMoreInteractions(gateway);
            verifyNoInteractions(customers);
        }
    }
}
