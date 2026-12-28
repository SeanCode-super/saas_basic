package com.saasbasics.platform.security;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequirePlatformTenant;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.security.SecurityBlacklistChecker;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

@Component
public class PermissionGuardInterceptor implements HandlerInterceptor {

    private static final String ATTR_VERIFIED = PermissionGuardInterceptor.class.getName() + ".VERIFIED";

    private SecurityBlacklistChecker securityBlacklistChecker;

    @Autowired(required = false)
    public void setSecurityBlacklistChecker(SecurityBlacklistChecker securityBlacklistChecker) {
        this.securityBlacklistChecker = securityBlacklistChecker;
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

        AuthPrincipal currentPrincipal = AuthContext.get();
        if (securityBlacklistChecker != null && currentPrincipal != null && !currentPrincipal.isSuperAdmin()) {
            securityBlacklistChecker.assertAllowed(
                    currentPrincipal.tenantId(),
                    currentPrincipal.username(),
                    resolveClientIp(request)
            );
        }

        RequirePlatformTenant requirePlatformTenant = AnnotatedElementUtils.findMergedAnnotation(
                handlerMethod.getMethod(),
                RequirePlatformTenant.class
        );
        if (requirePlatformTenant == null) {
            requirePlatformTenant = AnnotatedElementUtils.findMergedAnnotation(
                    handlerMethod.getBeanType(),
                    RequirePlatformTenant.class
            );
        }
        if (requirePlatformTenant != null) {
            if (currentPrincipal == null) {
                throw new BizException("AUTH_UNAUTHORIZED", "Authentication is required");
            }
            if (!currentPrincipal.isPlatformTenant()) {
                throw new BizException(
                        "PLATFORM_TENANT_REQUIRED",
                        "仅平台运营总控空间有权访问该宿主机级基础设施接口"
                );
            }
        }

        RequirePermission requirePermission = AnnotatedElementUtils.findMergedAnnotation(
                handlerMethod.getMethod(),
                RequirePermission.class
        );
        if (requirePermission == null) {
            requirePermission = AnnotatedElementUtils.findMergedAnnotation(
                    handlerMethod.getBeanType(),
                    RequirePermission.class
            );
        }
        if (requirePermission == null) {
            request.setAttribute(ATTR_VERIFIED, Boolean.TRUE);
            return true;
        }

        AuthPrincipal principal = AuthContext.get();
        if (principal == null) {
            throw new BizException("AUTH_UNAUTHORIZED", "Authentication is required");
        }

        if (principal.isSuperAdmin()) {
            request.setAttribute(ATTR_VERIFIED, Boolean.TRUE);
            return true;
        }

        List<String> permissions = principal.permissions();
        if (permissions == null || (!permissions.contains("*") && !permissions.contains("*:*:*") && !permissions.contains(requirePermission.value()))) {
            throw new BizException("AUTH_FORBIDDEN", "Permission denied: " + requirePermission.value());
        }
        request.setAttribute(ATTR_VERIFIED, Boolean.TRUE);
        return true;
    }

    private String resolveClientIp(HttpServletRequest request) {
        if (request == null) {
            return "";
        }
        String remote = request.getRemoteAddr() != null ? request.getRemoteAddr().trim() : "";
        if (isTrustedProxy(remote)) {
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                int comma = forwarded.indexOf(',');
                return (comma > 0 ? forwarded.substring(0, comma) : forwarded).trim();
            }
            String realIp = request.getHeader("X-Real-IP");
            if (realIp != null && !realIp.isBlank()) {
                return realIp.trim();
            }
        }
        return remote;
    }

    private boolean isTrustedProxy(String ip) {
        if (ip == null || ip.isBlank()) {
            return false;
        }
        if ("127.0.0.1".equals(ip) || "::1".equals(ip) || "0:0:0:0:0:0:0:1".equals(ip)) {
            return true;
        }
        if (ip.startsWith("10.") || ip.startsWith("192.168.")) {
            return true;
        }
        if (ip.startsWith("172.")) {
            int dot = ip.indexOf('.', 4);
            if (dot > 4) {
                try {
                    int second = Integer.parseInt(ip.substring(4, dot));
                    return second >= 16 && second <= 31;
                } catch (NumberFormatException ignored) {
                    return false;
                }
            }
        }
        return false;
    }
}
