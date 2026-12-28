package com.saasbasics.platform.security;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.common.tenant.TenantAppAccess;
import com.saasbasics.platform.security.license.PrivateLicenseService;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * 租户应用套餐权限守卫拦截器 (Tier-1 Tenant Feature Entitlement Guard)
 */
@Component
public class TenantFeatureGuardInterceptor implements HandlerInterceptor {

    private static final String ATTR_VERIFIED = TenantFeatureGuardInterceptor.class.getName() + ".VERIFIED";

    private final ObjectProvider<TenantFeatureProvider> tenantFeatureProvider;

    private final ObjectProvider<TenantAppAccess> installations;

    private final ObjectProvider<PrivateLicenseService> licenseServiceProvider;

    public TenantFeatureGuardInterceptor(ObjectProvider<TenantFeatureProvider> tenantFeatureProvider,
                                         ObjectProvider<TenantAppAccess> installations) {
        this(tenantFeatureProvider, installations, null);
    }

    @Autowired
    public TenantFeatureGuardInterceptor(ObjectProvider<TenantFeatureProvider> tenantFeatureProvider,
                                         ObjectProvider<TenantAppAccess> installations,
                                         ObjectProvider<PrivateLicenseService> licenseServiceProvider) {
        this.installations = installations;
        this.tenantFeatureProvider = tenantFeatureProvider;
        this.licenseServiceProvider = licenseServiceProvider;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (request.getDispatcherType() == DispatcherType.ASYNC
                && Boolean.TRUE.equals(request.getAttribute(ATTR_VERIFIED))) {
            return true;
        }
        if (!(handler instanceof HandlerMethod handlerMethod)) {
            return true;
        }

        RequireTenantFeature annotation = AnnotatedElementUtils.findMergedAnnotation(
                handlerMethod.getMethod(),
                RequireTenantFeature.class
        );
        if (annotation == null) {
            annotation = AnnotatedElementUtils.findMergedAnnotation(
                    handlerMethod.getBeanType(),
                    RequireTenantFeature.class
            );
        }
        if (annotation == null) {
            return true;
        }

        PrivateLicenseService licenseService = licenseServiceProvider != null ? licenseServiceProvider.getIfAvailable() : null;
        if (licenseService != null) {
            licenseService.assertModuleAllowed(annotation.value());
        }

        AuthPrincipal principal = AuthContext.get();
        if (annotation.installedRevision() > 0) {
            TenantAppAccess access = installations.getIfAvailable();
            if (principal == null || principal.tenantId() == null || access == null) {
                throw new BizException("TENANT_FEATURE_NOT_SUBSCRIBED", annotation.message());
            }
            var status = access.availability(principal.tenantId(), annotation.value(), annotation.installedRevision());
            if (status == TenantAppAccess.Availability.SERVER_REVISION_BEHIND) {
                throw new BizException("TENANT_APP_VERSION_UNAVAILABLE", "此应用已开通，当前服务版本过低。请联系平台管理员更新服务后重试。");
            }
            if (status != TenantAppAccess.Availability.AVAILABLE) {
                throw new BizException("TENANT_FEATURE_NOT_SUBSCRIBED", annotation.message());
            }
            request.setAttribute(ATTR_VERIFIED, Boolean.TRUE);
            return true;
        }
        if (principal == null || principal.tenantId() == null || principal.tenantId() <= 0) {
            throw new BizException("AUTH_FORBIDDEN", "缺少有效租户身份");
        }
        TenantFeatureProvider provider = tenantFeatureProvider.getIfAvailable();
        if (provider == null || !provider.hasFeature(principal.tenantId(), annotation.value())) {
            throw new BizException("TENANT_FEATURE_NOT_SUBSCRIBED", annotation.message());
        }
        request.setAttribute(ATTR_VERIFIED, Boolean.TRUE);
        return true;
    }
}
