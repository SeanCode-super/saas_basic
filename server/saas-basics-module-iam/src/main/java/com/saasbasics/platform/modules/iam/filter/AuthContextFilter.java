package com.saasbasics.platform.modules.iam.filter;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.iam.service.AuthService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class AuthContextFilter extends OncePerRequestFilter {

    private static final Set<String> PUBLIC_PREFIXES = Set.of(
            "/api/auth/login",
            "/api/auth/captcha",
            "/api/auth/refresh-token",
            "/api/auth/sso",
            "/api/auth/passkey/",
            "/api/auth/password-reset/",
            "/api/auth/invites/",
            "/api/portal/entry",
            "/api/public/real-estate/",
            "/api/pay/notify",
            "/api/security/transport/policy",
            "/api/health/ready",
            "/api/ws",
            "/open/api/",
            "/scim/v2/",
            "/actuator/health",
            "/actuator/info",
            "/error"
    );

    private static final Set<String> NON_PROD_DOC_PREFIXES = Set.of(
            "/api-docs",
            "/swagger-ui",
            "/swagger-ui.html",
            "/doc.html",
            "/webjars"
    );

    // Only side-effect-free business reads. A GET may itself trigger outbound work, so
    // future endpoints do not inherit access. Renewal and revocation recheck ownership.
    private static final Set<String> READ_ONLY_GET = Set.of(
            "/api/auth/me", "/api/auth/workspaces", "/api/auth/context-options", "/api/auth/workspace-roles",
            "/api/iam/menus/current", "/api/workspaces/team", "/api/pay/subscription-quote",
            "/api/real-estate/access", "/api/real-estate/opportunities", "/api/real-estate/opportunities/paged",
            "/api/real-estate/projects");

    private static boolean allowedBeforePasswordReset(HttpServletRequest request) {
        String path = request.getRequestURI();
        return switch (request.getMethod()) {
            case "GET" -> path.equals("/api/auth/me")
                    || path.equals("/api/auth/workspaces")
                    || path.equals("/api/iam/menus/current")
                    || path.equals("/api/iam/profile");
            case "PUT" -> path.equals("/api/iam/profile/password");
            case "POST" -> path.equals("/api/auth/logout");
            default -> false;
        };
    }

    private static boolean allowedAfterExpiry(HttpServletRequest request) {
        String path = request.getRequestURI();
        return switch (request.getMethod()) {
            case "GET" -> READ_ONLY_GET.contains(path)
                    || path.matches("/api/real-estate/(opportunities|projects)/[0-9]+")
                    || path.matches("/api/pay/order-status/[a-zA-Z0-9_-]{1,60}");
            case "POST" -> path.equals("/api/auth/logout") || path.equals("/api/auth/workspaces/switch")
                    || path.equals("/api/pay/create-order")
                    || path.matches("/api/workspaces/(members/[a-fA-F0-9-]{36}/revoke|invites/[a-fA-F0-9-]{36}/cancel)");
            default -> false;
        };
    }

    private final AuthService authService;
    private final Environment environment;

    public AuthContextFilter(AuthService authService) {
        this(authService, null);
    }

    @Autowired
    public AuthContextFilter(AuthService authService, Environment environment) {
        this.authService = authService;
        this.environment = environment;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        try {
            if (isPublicRequest(request)) {
                filterChain.doFilter(request, response);
                return;
            }

            AuthPrincipal principal = authService.resolvePrincipal(extractAccessToken(request));
            if (principal == null) {
                writeUnauthorized(response);
                return;
            }
            if (principal.featureFlags() != null
                    && principal.featureFlags().contains(AuthService.PASSWORD_RESET_REQUIRED)
                    && !allowedBeforePasswordReset(request)) {
                response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("{\"success\":false,\"code\":\"PASSWORD_RESET_REQUIRED\",\"message\":\"首次登录请先修改初始临时密码\"}");
                return;
            }
            if (principal.featureFlags()!=null && principal.featureFlags().contains(AuthService.WORKSPACE_READ_ONLY)
                    && !allowedAfterExpiry(request)) {
                response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("""
                        {"success":false,"code":"WORKSPACE_READ_ONLY","message":"空间已到期，当前仅可查看资料。请在我的空间查看续费信息。","data":null}
                        """);
                return;
            }
            AuthContext.set(principal);
            request.setAttribute("saas.telemetry.tenantId", principal.tenantId());
            request.setAttribute("saas.telemetry.userId", principal.userId());
            org.slf4j.MDC.put("tenantId", String.valueOf(principal.tenantId()));
            org.slf4j.MDC.put("userId", String.valueOf(principal.userId()));
            try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openAuthenticated(principal)) {
                filterChain.doFilter(request, response);
            }
        } finally {
            AuthContext.clear();
            TenantAccessContextHolder.clear();
        }
    }

    private boolean isPublicRequest(HttpServletRequest request) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        String path = request.getRequestURI();
        if ("POST".equals(request.getMethod()) && "/api/public/workspaces/activate".equals(path)) return true;
        for (String prefix : PUBLIC_PREFIXES) {
            if (path.startsWith(prefix)) {
                return true;
            }
        }
        boolean isProd = environment != null && environment.matchesProfiles("prod");
        if (!isProd) {
            for (String prefix : NON_PROD_DOC_PREFIXES) {
                if (path.startsWith(prefix)) {
                    return true;
                }
            }
        }
        return false;
    }

    private String extractAccessToken(HttpServletRequest request) {
        String authorization = request.getHeader("Authorization");
        if (authorization != null && !authorization.isBlank()) {
            if (authorization.startsWith("Bearer ")) {
                return authorization.substring(7);
            }
            return authorization;
        }
        // Support token in query parameter for EventSource (SSE) & WebSocket
        String paramToken = request.getParameter("token");
        if (paramToken == null || paramToken.isBlank()) {
            paramToken = request.getParameter("accessToken");
        }
        if (paramToken != null && !paramToken.isBlank()) {
            return paramToken.trim();
        }
        return null;
    }

    private void writeUnauthorized(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType("application/json;charset=UTF-8");
        ApiResponse<Void> payload = ApiResponse.failure("AUTH_UNAUTHORIZED", "Authentication is required");
        response.getWriter().write(
                """
                {"success":false,"code":"%s","message":"%s","data":null}
                """.formatted(payload.code(), payload.message()).trim()
        );
    }
}
