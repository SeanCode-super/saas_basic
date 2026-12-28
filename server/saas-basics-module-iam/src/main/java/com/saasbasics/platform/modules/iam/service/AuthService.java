package com.saasbasics.platform.modules.iam.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.OrganizationAccessContext;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.id.UuidV7Generator;
import com.saasbasics.platform.common.security.SecurityBlacklistChecker;
import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.config.SecurityProperties;
import com.saasbasics.platform.modules.audit.entity.LoginLogEntity;
import com.saasbasics.platform.modules.audit.mapper.LoginLogMapper;
import com.saasbasics.platform.modules.iam.dto.AuthCurrentUserResponse;
import com.saasbasics.platform.modules.iam.dto.WorkspaceRoleView;
import com.saasbasics.platform.modules.iam.dto.AuthContextSelectionRequest;
import com.saasbasics.platform.modules.iam.dto.AuthLoginRequest;
import com.saasbasics.platform.modules.iam.dto.AuthLoginResponse;
import com.saasbasics.platform.modules.iam.dto.AuthRefreshTokenRequest;
import com.saasbasics.platform.modules.iam.dto.OnlineSessionResponse;
import com.saasbasics.platform.modules.iam.dto.SsoCallbackRequest;
import com.saasbasics.platform.modules.iam.entity.AuthSessionEntity;
import com.saasbasics.platform.modules.iam.entity.IamSsoConfigEntity;
import com.saasbasics.platform.modules.iam.entity.LoginFailStatEntity;
import com.saasbasics.platform.modules.iam.entity.LoginPolicyEntity;
import com.saasbasics.platform.modules.iam.entity.PasswordHistoryEntity;
import com.saasbasics.platform.modules.iam.entity.PasswordPolicyEntity;
import com.saasbasics.platform.modules.iam.entity.PortalClientEntity;
import com.saasbasics.platform.modules.iam.entity.PortalTerminalEntity;
import com.saasbasics.platform.modules.iam.entity.UserEntity;
import com.saasbasics.platform.modules.iam.entity.UserPersonBindingEntity;
import com.saasbasics.platform.modules.iam.mapper.AuthSessionMapper;
import com.saasbasics.platform.modules.iam.mapper.IamSsoConfigMapper;
import com.saasbasics.platform.modules.iam.mapper.LoginFailStatMapper;
import com.saasbasics.platform.modules.iam.mapper.LoginPolicyMapper;
import com.saasbasics.platform.modules.iam.mapper.PasswordHistoryMapper;
import com.saasbasics.platform.modules.iam.mapper.PasswordPolicyMapper;
import com.saasbasics.platform.modules.iam.mapper.RoleApiMapper;
import com.saasbasics.platform.modules.iam.mapper.UserMapper;
import com.saasbasics.platform.modules.iam.mapper.UserPersonBindingMapper;
import com.saasbasics.platform.modules.iam.mapper.UserRoleMapper;
import com.saasbasics.platform.modules.organization.api.OrganizationDirectory;
import com.saasbasics.platform.modules.tenant.entity.TenantEntity;
import com.saasbasics.platform.modules.tenant.mapper.TenantMapper;
import com.saasbasics.platform.security.vault.CredentialVaultService;
import com.saasbasics.platform.common.security.SsrfProtectionValidator;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final Set<String> INVALID_ASSIGNMENT_CONTEXT_CODES = Set.of(
            "ORG_ASSIGNMENT_NOT_FOUND",
            "ORG_ASSIGNMENT_PERSON_MISMATCH",
            "ORG_ASSIGNMENT_NOT_EFFECTIVE",
            "ORG_ASSIGNMENT_CONTEXT_INCONSISTENT",
            "ORG_ENGAGEMENT_NOT_FOUND",
            "ORG_UNIT_NOT_FOUND",
            "ORG_POSITION_NOT_FOUND",
            "ORG_ORGANIZATION_NOT_FOUND"
    );

    private static final Set<String> INVALID_BOUND_PERSON_CODES = Set.of(
            "ORG_PERSON_NOT_FOUND",
            "ORG_PERSON_NOT_EFFECTIVE"
    );

    @Autowired(required = false)
    private WorkspaceAccess workspaceAccess;

    private static final Set<String> SESSION_INVALIDATION_CODES = Set.of(
            "WORKSPACE_REVOKED",
            "AUTH_SESSION_PUBLIC_ID_INVALID",
            "AUTH_USER_PUBLIC_ID_INVALID",
            "AUTH_SUBJECT_BINDING_CHANGED",
            "AUTH_SUBJECT_BINDING_INVALID"
    );

    private final SecurityProperties securityProperties;
    private final PasswordSecurityService passwordSecurityService;
    private final ObjectProvider<UserMapper> userMapperProvider;
    private final ObjectProvider<TenantMapper> tenantMapperProvider;
    private final ObjectProvider<AuthSessionMapper> authSessionMapperProvider;
    private final ObjectProvider<LoginPolicyMapper> loginPolicyMapperProvider;
    private final ObjectProvider<PasswordPolicyMapper> passwordPolicyMapperProvider;
    private final ObjectProvider<LoginFailStatMapper> loginFailStatMapperProvider;
    private final ObjectProvider<PasswordHistoryMapper> passwordHistoryMapperProvider;
    private final ObjectProvider<LoginLogMapper> loginLogMapperProvider;
    private final ObjectProvider<UserRoleMapper> userRoleMapperProvider;
    private final ObjectProvider<RoleApiMapper> roleApiMapperProvider;
    private final ObjectProvider<UserPersonBindingMapper> userPersonBindingMapperProvider;
    private final PortalEntryService portalEntryService;
    private final MenuPermissionService menuPermissionService;
    private final OrganizationDirectory organizationDirectory;
    private final ObjectProvider<TenantFeatureProvider> tenantFeatureProvider;
    private final ObjectProvider<CaptchaService> captchaServiceProvider;
    private final ObjectProvider<TotpMfaService> totpMfaServiceProvider;
    private final ObjectProvider<CredentialVaultService> credentialVaultProvider;
    private final ObjectProvider<IamSsoConfigMapper> ssoConfigMapperProvider;
    private final ObjectProvider<StringRedisTemplate> redisTemplateProvider;
    private final ObjectProvider<ObjectMapper> objectMapperProvider;
    private final Environment environment;
    private SecurityBlacklistChecker securityBlacklistChecker;
    private final UuidV7Generator uuidGenerator = new UuidV7Generator();

    @Autowired(required = false)
    public void setSecurityBlacklistChecker(SecurityBlacklistChecker securityBlacklistChecker) {
        this.securityBlacklistChecker = securityBlacklistChecker;
    }
    private final ConcurrentHashMap<String, String> localSsoStateStore = new ConcurrentHashMap<>();

    public AuthService(SecurityProperties securityProperties,
                       PasswordSecurityService passwordSecurityService,
                       ObjectProvider<UserMapper> userMapperProvider,
                       ObjectProvider<TenantMapper> tenantMapperProvider,
                       ObjectProvider<AuthSessionMapper> authSessionMapperProvider,
                       ObjectProvider<LoginPolicyMapper> loginPolicyMapperProvider,
                       ObjectProvider<PasswordPolicyMapper> passwordPolicyMapperProvider,
                       ObjectProvider<LoginFailStatMapper> loginFailStatMapperProvider,
                       ObjectProvider<PasswordHistoryMapper> passwordHistoryMapperProvider,
                       ObjectProvider<LoginLogMapper> loginLogMapperProvider,
                       ObjectProvider<UserRoleMapper> userRoleMapperProvider,
                       ObjectProvider<RoleApiMapper> roleApiMapperProvider,
                       ObjectProvider<UserPersonBindingMapper> userPersonBindingMapperProvider,
                       PortalEntryService portalEntryService,
                       MenuPermissionService menuPermissionService,
                       OrganizationDirectory organizationDirectory,
                       ObjectProvider<TenantFeatureProvider> tenantFeatureProvider) {
        this(securityProperties, passwordSecurityService, userMapperProvider, tenantMapperProvider,
                authSessionMapperProvider, loginPolicyMapperProvider, passwordPolicyMapperProvider,
                loginFailStatMapperProvider, passwordHistoryMapperProvider, loginLogMapperProvider,
                userRoleMapperProvider, roleApiMapperProvider, userPersonBindingMapperProvider,
                portalEntryService, menuPermissionService, organizationDirectory, tenantFeatureProvider,
                null, null, null, null, null, null, null);
    }

    @Autowired
    public AuthService(SecurityProperties securityProperties,
                       PasswordSecurityService passwordSecurityService,
                       ObjectProvider<UserMapper> userMapperProvider,
                       ObjectProvider<TenantMapper> tenantMapperProvider,
                       ObjectProvider<AuthSessionMapper> authSessionMapperProvider,
                       ObjectProvider<LoginPolicyMapper> loginPolicyMapperProvider,
                       ObjectProvider<PasswordPolicyMapper> passwordPolicyMapperProvider,
                       ObjectProvider<LoginFailStatMapper> loginFailStatMapperProvider,
                       ObjectProvider<PasswordHistoryMapper> passwordHistoryMapperProvider,
                       ObjectProvider<LoginLogMapper> loginLogMapperProvider,
                       ObjectProvider<UserRoleMapper> userRoleMapperProvider,
                       ObjectProvider<RoleApiMapper> roleApiMapperProvider,
                       ObjectProvider<UserPersonBindingMapper> userPersonBindingMapperProvider,
                       PortalEntryService portalEntryService,
                       MenuPermissionService menuPermissionService,
                       OrganizationDirectory organizationDirectory,
                       ObjectProvider<TenantFeatureProvider> tenantFeatureProvider,
                       ObjectProvider<CaptchaService> captchaServiceProvider,
                       ObjectProvider<TotpMfaService> totpMfaServiceProvider,
                       ObjectProvider<CredentialVaultService> credentialVaultProvider,
                       ObjectProvider<IamSsoConfigMapper> ssoConfigMapperProvider,
                       ObjectProvider<StringRedisTemplate> redisTemplateProvider,
                       ObjectProvider<ObjectMapper> objectMapperProvider,
                       Environment environment) {
        this.securityProperties = securityProperties;
        this.passwordSecurityService = passwordSecurityService;
        this.userMapperProvider = userMapperProvider;
        this.tenantMapperProvider = tenantMapperProvider;
        this.authSessionMapperProvider = authSessionMapperProvider;
        this.loginPolicyMapperProvider = loginPolicyMapperProvider;
        this.passwordPolicyMapperProvider = passwordPolicyMapperProvider;
        this.loginFailStatMapperProvider = loginFailStatMapperProvider;
        this.passwordHistoryMapperProvider = passwordHistoryMapperProvider;
        this.loginLogMapperProvider = loginLogMapperProvider;
        this.userRoleMapperProvider = userRoleMapperProvider;
        this.roleApiMapperProvider = roleApiMapperProvider;
        this.userPersonBindingMapperProvider = userPersonBindingMapperProvider;
        this.portalEntryService = portalEntryService;
        this.menuPermissionService = menuPermissionService;
        this.organizationDirectory = organizationDirectory;
        this.tenantFeatureProvider = tenantFeatureProvider;
        this.captchaServiceProvider = captchaServiceProvider;
        this.totpMfaServiceProvider = totpMfaServiceProvider;
        this.credentialVaultProvider = credentialVaultProvider;
        this.ssoConfigMapperProvider = ssoConfigMapperProvider;
        this.redisTemplateProvider = redisTemplateProvider;
        this.objectMapperProvider = objectMapperProvider;
        this.environment = environment;
    }

    public AuthService(SecurityProperties securityProperties,
                       PasswordSecurityService passwordSecurityService,
                       ObjectProvider<UserMapper> userMapperProvider,
                       ObjectProvider<TenantMapper> tenantMapperProvider,
                       ObjectProvider<AuthSessionMapper> authSessionMapperProvider,
                       ObjectProvider<LoginPolicyMapper> loginPolicyMapperProvider,
                       ObjectProvider<PasswordPolicyMapper> passwordPolicyMapperProvider,
                       ObjectProvider<LoginFailStatMapper> loginFailStatMapperProvider,
                       ObjectProvider<PasswordHistoryMapper> passwordHistoryMapperProvider,
                       ObjectProvider<LoginLogMapper> loginLogMapperProvider,
                       ObjectProvider<UserRoleMapper> userRoleMapperProvider,
                       ObjectProvider<RoleApiMapper> roleApiMapperProvider,
                       ObjectProvider<UserPersonBindingMapper> userPersonBindingMapperProvider,
                       PortalEntryService portalEntryService,
                       MenuPermissionService menuPermissionService,
                       OrganizationDirectory organizationDirectory) {
        this(securityProperties, passwordSecurityService, userMapperProvider, tenantMapperProvider,
             authSessionMapperProvider, loginPolicyMapperProvider, passwordPolicyMapperProvider,
             loginFailStatMapperProvider, passwordHistoryMapperProvider, loginLogMapperProvider,
             userRoleMapperProvider, roleApiMapperProvider, userPersonBindingMapperProvider,
             portalEntryService, menuPermissionService, organizationDirectory, null);
    }

    public AuthLoginResponse login(AuthLoginRequest request, String loginIp, String userAgent) {
        TenantMapper tenantMapper = requiredTenantMapper();
        String tenantCode = request.tenantCode() != null ? request.tenantCode().trim() : "";
        if (tenantCode.isEmpty()) {
            // 智能账号跨租户定位：在系统绕过模式下根据用户名 / 手机号 / 邮箱全局检索所属空间
            try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                    TenantAccessContext.BypassOperation.AUTHENTICATION_TOKEN_RESOLUTION, "Resolve tenant by account for password login")) {

                PortalClientEntity portalClient = null;
                if (request.clientId() != null && !request.clientId().isBlank()) {
                    portalClient = portalEntryService.findActiveClient(request.clientId().trim());
                }

                UserMapper userMapper = requiredUserMapper();
                String identifier = request.username() != null ? request.username().trim() : "";
                List<UserEntity> candidateUsers = identifier.isEmpty()
                        ? List.of()
                        : userMapper.selectList(new LambdaQueryWrapper<UserEntity>()
                                .and(w -> w.eq(UserEntity::getUsername, identifier)
                                        .or().eq(UserEntity::getMobile, identifier)
                                        .or().eq(UserEntity::getEmail, identifier))
                                .eq(UserEntity::getStatus, "ENABLED")
                                .eq(UserEntity::getDeleted, 0)
                                .orderByAsc(UserEntity::getId));

                if (!candidateUsers.isEmpty()) {
                    Long targetTenantId = candidateUsers.get(0).getTenantId();
                    if (candidateUsers.size() > 1 && request.password() != null && !request.password().isEmpty()) {
                        for (UserEntity u : candidateUsers) {
                            if (passwordSecurityService.matches(request.password(), u.getPasswordHash())) {
                                targetTenantId = u.getTenantId();
                                break;
                            }
                        }
                    } else if (portalClient != null) {
                        for (UserEntity u : candidateUsers) {
                            if (portalClient.getTenantId().equals(u.getTenantId())) {
                                targetTenantId = u.getTenantId();
                                break;
                            }
                        }
                    }
                    TenantEntity resolvedTenant = tenantMapper.selectById(targetTenantId);
                    if (resolvedTenant != null && Integer.valueOf(0).equals(resolvedTenant.getDeleted())) {
                        tenantCode = resolvedTenant.getTenantCode();
                    }
                } else if (portalClient != null) {
                    tenantCode = portalClient.getTenantCode();
                }
            }
            if (tenantCode.isEmpty()) {
                tenantCode = "platform";
            }
        }

        final String finalTenantCode = tenantCode;
        TenantEntity tenant = tenantMapper.selectOne(new LambdaQueryWrapper<TenantEntity>()
                .eq(TenantEntity::getTenantCode, finalTenantCode)
                .eq(TenantEntity::getDeleted, 0)
                .last("LIMIT 1"));
        if (tenant == null) {
            throw new BizException("TENANT_NOT_FOUND", "租户不存在");
        }
        if ("DISABLED".equalsIgnoreCase(tenant.getStatus()) || "SUSPENDED".equalsIgnoreCase(tenant.getStatus())) {
            throw new BizException("TENANT_DISABLED", "租户已停用或已冻结");
        }

        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                tenant.getId(), tenant.getTenantCode(), null)) {
            return loginWithinTenant(request, loginIp, userAgent, tenant);
        }
    }

    private AuthLoginResponse loginWithinTenant(AuthLoginRequest request,
                                                String loginIp,
                                                String userAgent,
                                                TenantEntity tenant) {
        if (securityBlacklistChecker != null) {
            securityBlacklistChecker.assertAllowed(tenant.getId(), request.username(), loginIp);
        }
        UserMapper userMapper = requiredUserMapper();

        PortalLoginContext portalLoginContext = resolvePortalLoginContext(request, tenant);
        LoginPolicyEntity loginPolicy = currentLoginPolicy(tenant.getId(), portalLoginContext.loginPolicyId());
        if (!Boolean.TRUE.equals(loginPolicy.getAllowPasswordLogin())) {
            throw new BizException("LOGIN_POLICY_BLOCKED", "当前租户已关闭密码登录");
        }

        CaptchaService captchaService = captchaServiceProvider != null ? captchaServiceProvider.getIfAvailable() : null;
        if (captchaService != null) {
            boolean hasCaptchaId = request.captchaId() != null && !request.captchaId().isBlank();
            boolean strictCaptcha = securityProperties.getAuth() != null
                    && securityProperties.getAuth().isStrictServerCaptcha();
            if (hasCaptchaId || strictCaptcha) {
                captchaService.verifyAndConsume(request.captchaId(), request.captchaCode());
            }
        }

        UserEntity user = userMapper.selectByTenantAndUsername(tenant.getId(), request.username());
        if (user == null) {
            if (captchaService != null) {
                captchaService.recordAuthFailure(loginIp);
            }
            recordLoginFailure(tenant.getId(), request.username(), 0L, request.password(), loginIp, userAgent, "用户名或密码错误", loginPolicy);
            throw new BizException("AUTH_INVALID_CREDENTIALS", "账号或密码错误");
        }
        if (!"ENABLED".equalsIgnoreCase(user.getStatus())) {
            throw new BizException("AUTH_USER_DISABLED", "用户已停用");
        }

        LoginFailStatEntity failStat = currentFailStat(tenant.getId(), user.getId());
        ensureNotLocked(failStat);

        PasswordPolicyEntity passwordPolicy = currentPasswordPolicy(tenant.getId(), portalLoginContext.passwordPolicyId());
        if (!passwordSecurityService.matches(request.password(), user.getPasswordHash())) {
            if (captchaService != null) {
                captchaService.recordAuthFailure(loginIp);
            }
            recordLoginFailure(tenant.getId(), user.getUsername(), user.getId(), request.password(), loginIp, userAgent, "用户名或密码错误", loginPolicy);
            throw new BizException("AUTH_INVALID_CREDENTIALS", "账号或密码错误");
        }
        verifyUserMfaIfEnabled(user, request.totpCode());
        validatePasswordExpiry(passwordPolicy, user);
        if (passwordSecurityService.needsRehash(user.getPasswordHash())) {
            user.setPasswordHash(passwordSecurityService.hash(request.password()));
        }

        java.time.Instant authenticatedAt = java.time.Instant.now();
        LocalDateTime authenticatedAtLocal = LocalDateTime.ofInstant(authenticatedAt, java.time.ZoneOffset.UTC);
        UserPersonBindingEntity subjectBinding = effectiveBinding(user.getTenantId(), user.getId(), authenticatedAtLocal);
        if (subjectBinding != null) {
            requireEffectiveBoundPerson(
                    requiredUuid(
                            subjectBinding.getPersonPublicId(),
                            "AUTH_SUBJECT_BINDING_INVALID",
                            "The bound person identifier is invalid"
                    ),
                    authenticatedAt
            );
        }

        clearFailStat(failStat);
        if (captchaService != null) {
            captchaService.clearAuthRisk(loginIp);
        }
        user.setLastLoginAt(LocalDateTime.ofInstant(authenticatedAt, java.time.ZoneId.systemDefault()));
        user.setLastLoginIp(loginIp);
        userMapper.updateById(user);
        persistPasswordHistoryIfNeeded(user, passwordPolicy);

        String accessToken = generateAccessToken();
        String tokenHash = tokenHash(accessToken);
        LocalDateTime expireAt = LocalDateTime.now().plusMinutes(resolveSessionTtl(loginPolicy));

        String refreshToken = "RT-" + generateAccessToken();
        String refreshTokenHash = tokenHash(refreshToken);
        LocalDateTime refreshExpireAt = LocalDateTime.now().plusDays(7);

        AuthSessionEntity session = new AuthSessionEntity();
        session.setPublicId(uuidGenerator.generate().toString());
        session.setTenantId(tenant.getId());
        session.setTenantCode(tenant.getTenantCode());
        session.setSessionNo("SESS-" + UUID.randomUUID().toString().replace("-", "").substring(0, 20).toUpperCase());
        session.setUserId(user.getId());
        session.setSubjectBindingPublicId(subjectBinding == null ? null : subjectBinding.getPublicId());
        session.setUsername(user.getUsername());
        session.setNickname(user.getNickname());
        session.setUserType(user.getUserType());
        session.setLoginType("PASSWORD");
        session.setAccessTokenHash(tokenHash);
        session.setRefreshTokenHash(refreshTokenHash);
        session.setLoginIp(loginIp);
        session.setUserAgent(userAgent);
        session.setExpireAt(expireAt);
        session.setRefreshExpireAt(refreshExpireAt);
        session.setLastAccessAt(LocalDateTime.now());
        session.setStatus("ONLINE");
        AuthSessionMapper sessionMapper = requiredSessionMapper();
        sessionMapper.insert(session);

        AuthPrincipal principal;
        try {
            if (workspaceAccess != null) workspaceAccess.issued(session,null);
            principal = toPrincipal(session);
        } catch (RuntimeException exception) {
            invalidateSession(session, sessionMapper);
            throw exception;
        }
        logLogin(tenant.getId(), user.getId(), user.getUsername(), loginIp, userAgent, true, null);
        return new AuthLoginResponse(accessToken, refreshToken, "Bearer", expireAt, toCurrentUserResponse(principal));
    }

    @Transactional
    public AuthLoginResponse refreshToken(AuthRefreshTokenRequest request, String loginIp, String userAgent) {
        String refreshHash = tokenHash(request.refreshToken());
        AuthSessionMapper sessionMapper = requiredSessionMapper();
        AuthSessionEntity session;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.AUTHENTICATION_TOKEN_RESOLUTION,
                "Resolve session by refresh token")) {
            session = sessionMapper.selectOne(new LambdaQueryWrapper<AuthSessionEntity>()
                    .eq(AuthSessionEntity::getRefreshTokenHash, refreshHash)
                    .eq(AuthSessionEntity::getStatus, "ONLINE")
                    .gt(AuthSessionEntity::getRefreshExpireAt, LocalDateTime.now())
                    .eq(AuthSessionEntity::getDeleted, 0)
                    .last("LIMIT 1"));
        }
        if (session == null) {
            throw new BizException("AUTH_REFRESH_TOKEN_INVALID", "刷新令牌无效或已过期，请重新登录");
        }

        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                session.getTenantId(), session.getTenantCode(), session.getUserId())) {
            TenantEntity tenant = requiredTenantMapper().selectById(session.getTenantId());
            if (tenant == null || "DISABLED".equalsIgnoreCase(tenant.getStatus()) || "SUSPENDED".equalsIgnoreCase(tenant.getStatus())) {
                invalidateSession(session, sessionMapper);
                throw new BizException("AUTH_TENANT_DISABLED", "租户已停用");
            }
            UserEntity user = requiredUserMapper().selectById(session.getUserId());
            if (user == null || !"ENABLED".equalsIgnoreCase(user.getStatus())) {
                invalidateSession(session, sessionMapper);
                throw new BizException("AUTH_USER_DISABLED", "用户已停用");
            }

            String newAccessToken = generateAccessToken();
            String newTokenHash = tokenHash(newAccessToken);
            LocalDateTime newExpireAt = LocalDateTime.now().plusHours(2);

            session.setAccessTokenHash(newTokenHash);
            session.setExpireAt(newExpireAt);
            session.setLastAccessAt(LocalDateTime.now());
            if (loginIp != null && !loginIp.isBlank()) {
                session.setLoginIp(loginIp);
            }
            if (userAgent != null && !userAgent.isBlank()) {
                session.setUserAgent(userAgent);
            }
            sessionMapper.updateById(session);

            AuthPrincipal principal = toPrincipal(session, user);
            return new AuthLoginResponse(newAccessToken, request.refreshToken(), "Bearer", newExpireAt, toCurrentUserResponse(principal));
        }
    }

    public List<OnlineSessionResponse> listOnlineSessions() {
        AuthPrincipal principal = requiredPrincipal();
        AuthSessionMapper sessionMapper = requiredSessionMapper();
        List<AuthSessionEntity> sessions = sessionMapper.selectList(new LambdaQueryWrapper<AuthSessionEntity>()
                .eq(AuthSessionEntity::getTenantId, principal.tenantId())
                .eq(AuthSessionEntity::getStatus, "ONLINE")
                .gt(AuthSessionEntity::getExpireAt, LocalDateTime.now())
                .eq(AuthSessionEntity::getDeleted, 0)
                .orderByDesc(AuthSessionEntity::getLastAccessAt));

        Long currentSessionId = principal.sessionId();
        return sessions.stream()
                .map(s -> new OnlineSessionResponse(
                        s.getSessionNo(),
                        s.getUserId(),
                        s.getUsername(),
                        s.getNickname(),
                        s.getUserType(),
                        s.getLoginIp(),
                        s.getUserAgent(),
                        s.getCreatedAt(),
                        s.getLastAccessAt(),
                        s.getExpireAt(),
                        s.getStatus(),
                        Objects.equals(s.getId(), currentSessionId)
                ))
                .toList();
    }

    @Transactional
    public void kickoutSession(String sessionNo) {
        AuthPrincipal principal = requiredPrincipal();
        AuthSessionMapper sessionMapper = requiredSessionMapper();
        AuthSessionEntity session = sessionMapper.selectOne(new LambdaQueryWrapper<AuthSessionEntity>()
                .eq(AuthSessionEntity::getSessionNo, sessionNo)
                .eq(AuthSessionEntity::getTenantId, principal.tenantId())
                .eq(AuthSessionEntity::getDeleted, 0)
                .last("LIMIT 1"));
        if (session == null) {
            throw new BizException("SESSION_NOT_FOUND", "会话不存在或已失效");
        }
        session.setStatus("KICKED");
        session.setLogoutAt(LocalDateTime.now());
        sessionMapper.updateById(session);
    }

    public java.util.Map<String, String> getSsoAuthorizeUrl(String channel, String redirectUri) {
        return getSsoAuthorizeUrl(channel, redirectUri, null, null);
    }

    public java.util.Map<String, String> getSsoAuthorizeUrl(
            String channel,
            String redirectUri,
            String codeChallenge,
            String codeChallengeMethod) {
        return getSsoAuthorizeUrl(channel, redirectUri, codeChallenge, codeChallengeMethod, null);
    }

    public java.util.Map<String, String> getSsoAuthorizeUrl(
            String channel,
            String redirectUri,
            String codeChallenge,
            String codeChallengeMethod,
            String tenantCode) {
        String ch = (channel != null && !channel.isBlank()) ? channel.toUpperCase() : "WECOM";
        String callback = (redirectUri != null && !redirectUri.isBlank())
                ? redirectUri
                : "http://localhost:9527/login?ssoCallback=true";
        String normalizedChallenge = (codeChallenge != null && !codeChallenge.isBlank()) ? codeChallenge.trim() : null;
        String normalizedMethod = (codeChallengeMethod != null && !codeChallengeMethod.isBlank())
                ? codeChallengeMethod.trim().toUpperCase()
                : "S256";
        if (normalizedChallenge != null && !"S256".equals(normalizedMethod)) {
            throw new BizException("SSO_PKCE_UNSUPPORTED_METHOD", "仅支持 PKCE S256 挑战算法");
        }
        String state = UUID.randomUUID().toString().replace("-", "");
        String stateMeta = normalizedChallenge != null
                ? ch + "|" + callback + "|pkce:" + normalizedChallenge
                : ch + "|" + callback;
        storeSsoState(state, stateMeta);

        Long ssoTenantId = TenantAccessContextHolder.current() != null && TenantAccessContextHolder.current().tenantId() != null
                ? TenantAccessContextHolder.current().tenantId()
                : 1L;
        String ssoTenantCode = tenantCode != null && !tenantCode.isBlank() ? tenantCode.trim() : "platform";
        if (tenantCode != null && !tenantCode.isBlank()) {
            try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                    TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION,
                    "Resolve tenant for SSO authorize URL")) {
                TenantEntity resolvedTenant = requiredTenantMapper().selectOne(new LambdaQueryWrapper<TenantEntity>()
                        .eq(TenantEntity::getTenantCode, ssoTenantCode)
                        .eq(TenantEntity::getDeleted, 0)
                        .last("LIMIT 1"));
                if (resolvedTenant != null) {
                    ssoTenantId = resolvedTenant.getId();
                    ssoTenantCode = resolvedTenant.getTenantCode();
                }
            }
        }
        IamSsoConfigEntity tenantSso;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(ssoTenantId, ssoTenantCode, null)) {
            tenantSso = findEnabledSsoConfig(ssoTenantId, ch);
        }
        if (tenantSso != null && tenantSso.getRedirectUri() != null && !tenantSso.getRedirectUri().isBlank() && redirectUri == null) {
            callback = tenantSso.getRedirectUri();
        }
        String appId = (tenantSso != null && tenantSso.getAppId() != null && !tenantSso.getAppId().isBlank())
                ? tenantSso.getAppId()
                : null;
        if (appId == null) {
            throw new BizException("SSO_NOT_CONFIGURED", "尚未配置该企业单点登录（" + ch + "）参数，请联系管理员在租户安全设置中配置真实 IdP");
        }
        String pkceQuery = normalizedChallenge != null
                ? "&code_challenge=" + URLEncoder.encode(normalizedChallenge, StandardCharsets.UTF_8)
                        + "&code_challenge_method=S256"
                : "";

        String authorizeUrl;
        if ("WECOM".equals(ch)) {
            authorizeUrl = "https://open.work.weixin.qq.com/wwopen/sso/qrConnect?appid="
                    + URLEncoder.encode(appId, StandardCharsets.UTF_8)
                    + "&agentid=1000002&redirect_uri=" + URLEncoder.encode(callback, StandardCharsets.UTF_8)
                    + "&state=" + state + pkceQuery;
        } else if ("DINGTALK".equals(ch)) {
            authorizeUrl = "https://login.dingtalk.com/oauth2/auth?client_id="
                    + URLEncoder.encode(appId, StandardCharsets.UTF_8)
                    + "&response_type=code&scope=openid&prompt=consent&redirect_uri=" + URLEncoder.encode(callback, StandardCharsets.UTF_8)
                    + "&state=" + state + pkceQuery;
        } else if ("FEISHU".equals(ch)) {
            authorizeUrl = "https://passport.feishu.cn/suite/pas/oauth/authorize?app_id="
                    + URLEncoder.encode(appId, StandardCharsets.UTF_8)
                    + "&redirect_uri=" + URLEncoder.encode(callback, StandardCharsets.UTF_8)
                    + "&state=" + state + pkceQuery;
        } else {
            String customAuthorizeEndpoint = resolveOidcAuthorizeEndpoint(tenantSso);
            if (customAuthorizeEndpoint == null) {
                throw new BizException("SSO_NOT_CONFIGURED", "尚未配置外部 OIDC 授权端点，请联系管理员完善 SSO 配置");
            }
            authorizeUrl = customAuthorizeEndpoint
                    + (customAuthorizeEndpoint.contains("?") ? "&" : "?")
                    + "client_id=" + URLEncoder.encode(appId, StandardCharsets.UTF_8)
                    + "&response_type=code&scope=openid%20profile%20email"
                    + "&redirect_uri=" + URLEncoder.encode(callback, StandardCharsets.UTF_8)
                    + "&state=" + state + pkceQuery;
        }

        return java.util.Map.of("channel", ch, "authorizeUrl", authorizeUrl, "state", state);
    }

    @Transactional
    public AuthLoginResponse loginBySso(SsoCallbackRequest request, String loginIp, String userAgent) {
        String ch = (request.idpType() != null && !request.idpType().isBlank())
                ? request.idpType().trim().toUpperCase()
                : "OIDC";
        if (request.code() == null || request.code().isBlank()
                || request.code().startsWith("mock_code_")
                || request.code().contains("_mock_")) {
            throw new BizException("SSO_SANDBOX_DISABLED", "已禁用模拟 SSO 授权码直登，请接入真实企业身份提供商");
        }
        String stateMeta = consumeSsoState(request.state());
        if (stateMeta == null) {
            throw new BizException("SSO_STATE_INVALID", "SSO 会话 state 校验失败或已过期，请重新发起单点登录");
        }
        verifyPkceIfBound(stateMeta, request.codeVerifier());

        String tenantCode = (request.tenantCode() != null && !request.tenantCode().isBlank())
                ? request.tenantCode()
                : "platform";

        TenantMapper tenantMapper = requiredTenantMapper();
        TenantEntity tenant = tenantMapper.selectOne(new LambdaQueryWrapper<TenantEntity>()
                .eq(TenantEntity::getTenantCode, tenantCode)
                .eq(TenantEntity::getDeleted, 0)
                .last("LIMIT 1"));
        if (tenant == null) {
            throw new BizException("TENANT_NOT_FOUND", "租户不存在: " + tenantCode);
        }
        if ("DISABLED".equalsIgnoreCase(tenant.getStatus()) || "SUSPENDED".equalsIgnoreCase(tenant.getStatus())) {
            throw new BizException("TENANT_DISABLED", "该租户空间已被停用或冻结，无法登录");
        }

        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                tenant.getId(), tenant.getTenantCode(), null)) {
            UserMapper userMapper = requiredUserMapper();
            UserEntity user = resolveUserFromExternalIdp(tenant, ch, request.code(), request.codeVerifier(), userMapper);
            if (user == null) {
                throw new BizException("SSO_USER_UNMAPPED", "未能匹配对应外部企业身份用户，请确认已配置真实 IdP 端点与账号映射");
            }
            if ((user.getDeleted() != null && user.getDeleted() == 1) || !"ENABLED".equalsIgnoreCase(user.getStatus())) {
                throw new BizException("AUTH_USER_DISABLED", "该账号已停用，无法通过单点登录进入");
            }
            if (securityBlacklistChecker != null) {
                securityBlacklistChecker.assertAllowed(tenant.getId(), user.getUsername(), loginIp);
            }

            String accessToken = generateAccessToken();
            String tokenHash = tokenHash(accessToken);
            LocalDateTime expireAt = LocalDateTime.now().plusHours(2);

            String refreshToken = "RT-" + generateAccessToken();
            String refreshTokenHash = tokenHash(refreshToken);
            LocalDateTime refreshExpireAt = LocalDateTime.now().plusDays(7);

            AuthSessionEntity session = new AuthSessionEntity();
            session.setPublicId(uuidGenerator.generate().toString());
            session.setTenantId(tenant.getId());
            session.setTenantCode(tenant.getTenantCode());
            session.setSessionNo("SESS-" + UUID.randomUUID().toString().replace("-", "").substring(0, 20).toUpperCase());
            session.setUserId(user.getId());
            var binding = effectiveBinding(tenant.getId(), user.getId(), LocalDateTime.now(java.time.ZoneOffset.UTC));
            session.setSubjectBindingPublicId(binding == null ? null : binding.getPublicId());
            session.setUsername(user.getUsername());
            session.setNickname(user.getNickname());
            session.setUserType(user.getUserType());
            session.setLoginType("SSO_" + ch);
            session.setAccessTokenHash(tokenHash);
            session.setRefreshTokenHash(refreshTokenHash);
            session.setLoginIp(loginIp);
            session.setUserAgent(userAgent);
            session.setExpireAt(expireAt);
            session.setRefreshExpireAt(refreshExpireAt);
            session.setLastAccessAt(LocalDateTime.now());
            session.setStatus("ONLINE");
            AuthSessionMapper sessionMapper = requiredSessionMapper();
            sessionMapper.insert(session);
            if (workspaceAccess != null) workspaceAccess.issued(session,null);

            AuthPrincipal principal = toPrincipal(session, user);
            logLogin(tenant.getId(), user.getId(), user.getUsername(), loginIp, userAgent, true, null);
            return new AuthLoginResponse(accessToken, refreshToken, "Bearer", expireAt, toCurrentUserResponse(principal));
        }
    }

    @Transactional
    public AuthLoginResponse issueSessionForVerifiedUser(Long tenantId,
                                                         Long userId,
                                                         String loginType,
                                                         String loginIp,
                                                         String userAgent) {
        return issueVerified(tenantId,userId,loginType,loginIp,userAgent,null,null);
    }

    AuthLoginResponse issueWorkspaceSession(Long tenantId, Long userId, String totp, String ip,
                                            String agent, Long sourceSession) {
        return issueVerified(tenantId,userId,"WORKSPACE",ip,agent,totp,Objects.requireNonNull(sourceSession));
    }

    private AuthLoginResponse issueVerified(Long tenantId, Long userId, String loginType,
                                           String loginIp, String userAgent, String totp, Long sourceSession) {
        if (tenantId == null || userId == null) {
            throw new BizException("AUTH_SUBJECT_NOT_FOUND", "Invalid tenant or user identity");
        }
        TenantEntity tenant = requiredTenantMapper().selectOne(new LambdaQueryWrapper<TenantEntity>()
                .eq(TenantEntity::getId, tenantId)
                .eq(TenantEntity::getDeleted, 0)
                .last("LIMIT 1"));
        if (tenant == null) {
            throw new BizException("TENANT_NOT_FOUND", "Tenant not found: " + tenantId);
        }
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                tenant.getId(), tenant.getTenantCode(), userId)) {
            UserEntity user = requiredUserMapper().selectById(userId);
            if (user == null || !tenantId.equals(user.getTenantId()) || !"ENABLED".equalsIgnoreCase(user.getStatus())) {
                throw new BizException("USER_NOT_FOUND", "Passkey user is unavailable or disabled");
            }
            long ttl = 120;
            if (sourceSession != null) {
                if (workspaceAccess == null) throw new BizException("WORKSPACE_REVOKED","空间认证未就绪");
                if (securityBlacklistChecker != null) securityBlacklistChecker.assertAllowed(tenantId,user.getUsername(),loginIp);
                var policy = currentLoginPolicy(tenantId,null);
                ensureNotLocked(currentFailStat(tenantId,userId));
                if (Boolean.TRUE.equals(policy.getForceMfa()) && !Boolean.TRUE.equals(user.getMfaEnabled()))
                    throw new BizException("WORKSPACE_MFA","请先从原入口完成动态验证绑定");
                String allowed = policy.getIpAllowlistJson();
                if (allowed != null && !allowed.isBlank() && !"[]".equals(allowed.trim())) {
                    try {
                        var addresses = new ObjectMapper().readValue(allowed, new TypeReference<List<String>>() {});
                        if (!addresses.isEmpty() && !addresses.contains(loginIp))
                            throw new BizException("WORKSPACE_NETWORK","请从目标空间允许的网络访问");
                    } catch (java.io.IOException error) {
                        throw new BizException("WORKSPACE_NETWORK","请核实目标网络策略");
                    }
                }
                verifyUserMfaIfEnabled(user,totp);
                ttl = resolveSessionTtl(policy);
            }
            String accessToken = generateAccessToken();
            String tokenHash = tokenHash(accessToken);
            LocalDateTime expireAt = LocalDateTime.now().plusMinutes(ttl);
            String refreshToken = "RT-" + generateAccessToken();
            String refreshTokenHash = tokenHash(refreshToken);
            LocalDateTime refreshExpireAt = LocalDateTime.now().plusDays(7);

            AuthSessionEntity session = new AuthSessionEntity();
            session.setPublicId(uuidGenerator.generate().toString());
            session.setTenantId(tenant.getId());
            session.setTenantCode(tenant.getTenantCode());
            session.setSessionNo("SESS-" + UUID.randomUUID().toString().replace("-", "").substring(0, 20).toUpperCase());
            session.setUserId(user.getId());
            if (sourceSession != null) {
                var binding = effectiveBinding(tenantId,userId,LocalDateTime.now(java.time.ZoneOffset.UTC));
                session.setSubjectBindingPublicId(binding==null ? null : binding.getPublicId());
            }
            session.setUsername(user.getUsername());
            session.setNickname(user.getNickname());
            session.setUserType(user.getUserType());
            session.setLoginType(loginType == null || loginType.isBlank() ? "PASSKEY" : loginType);
            session.setAccessTokenHash(tokenHash);
            session.setRefreshTokenHash(refreshTokenHash);
            session.setLoginIp(loginIp);
            session.setUserAgent(userAgent);
            session.setExpireAt(expireAt);
            session.setRefreshExpireAt(refreshExpireAt);
            session.setLastAccessAt(LocalDateTime.now());
            session.setStatus("ONLINE");
            requiredSessionMapper().insert(session);
            if (workspaceAccess != null) workspaceAccess.issued(session,sourceSession);

            AuthPrincipal principal = toPrincipal(session, user);
            logLogin(tenant.getId(), user.getId(), user.getUsername(), loginIp, userAgent, true, null);
            return new AuthLoginResponse(accessToken, refreshToken, "Bearer", expireAt, toCurrentUserResponse(principal));
        }
    }

    private void verifyUserMfaIfEnabled(UserEntity user, String totpCode) {
        if (user == null || !Boolean.TRUE.equals(user.getMfaEnabled())) {
            return;
        }
        if (totpCode == null || totpCode.isBlank()) {
            throw new BizException("AUTH_MFA_REQUIRED", "账号已启用多因子认证 (MFA)，请输入 6 位动态验证码或恢复码");
        }
        CredentialVaultService vault = credentialVaultProvider != null ? credentialVaultProvider.getIfAvailable() : null;
        TotpMfaService totp = totpMfaServiceProvider != null ? totpMfaServiceProvider.getIfAvailable() : null;
        if (totp == null || user.getMfaSecretEnc() == null || user.getMfaSecretEnc().isBlank()) {
            throw new BizException("AUTH_MFA_CONFIG_ERROR", "MFA 凭据不完整，请联系管理员重置");
        }
        String secret = vault != null ? vault.decrypt(user.getMfaSecretEnc()) : user.getMfaSecretEnc();
        if (totp.verifyCode(secret, totpCode, user.getId())) {
            return;
        }
        // 支持一次性恢复码核销
        if (user.getMfaRecoveryCodesEnc() != null && !user.getMfaRecoveryCodesEnc().isBlank()) {
            ObjectMapper om = objectMapperProvider != null ? objectMapperProvider.getIfAvailable() : null;
            if (om != null) {
                try {
                    String plainJson = vault != null ? vault.decrypt(user.getMfaRecoveryCodesEnc()) : user.getMfaRecoveryCodesEnc();
                    List<String> codes = new ArrayList<>(om.readValue(plainJson, new TypeReference<List<String>>() {}));
                    String candidate = totpCode.trim().toUpperCase();
                    if (codes.remove(candidate)) {
                        String updatedJson = om.writeValueAsString(codes);
                        user.setMfaRecoveryCodesEnc(vault != null ? vault.encrypt(updatedJson) : updatedJson);
                        return;
                    }
                } catch (Exception ignored) {
                    // Fallback to failure
                }
            }
        }
        throw new BizException("AUTH_MFA_INVALID", "动态验证码错误或已过期");
    }

    boolean workspaceLoginVerified(AuthPrincipal actor) {
        if (actor.sessionId()==null) return false;
        var current=requiredSessionMapper().selectById(actor.sessionId());
        WorkspaceAccess.require(current!=null && actor.tenantId().equals(current.getTenantId())
                && actor.userId().equals(current.getUserId()) && "ONLINE".equals(current.getStatus())
                && current.getExpireAt()!=null && current.getExpireAt().isAfter(LocalDateTime.now()));
        String type=current.getLoginType();
        return type!=null && (Set.of("PASSWORD","WORKSPACE","PASSKEY").contains(type)
                || (type.startsWith("SSO_") && isStrictSsoMode()));
    }

    void requireWorkspaceLogin(AuthPrincipal actor) {
        if (!workspaceLoginVerified(actor)) throw new BizException("WORKSPACE_LOGIN","切换空间需要先通过正式身份验证");
    }

    private boolean isStrictSsoMode() {
        boolean cfg = securityProperties.getAuth() != null && securityProperties.getAuth().isStrictSsoValidation();
        boolean prod = environment != null && environment.acceptsProfiles(Profiles.of("prod"));
        return cfg || prod;
    }

    private void storeSsoState(String state, String meta) {
        StringRedisTemplate redis = redisTemplateProvider != null ? redisTemplateProvider.getIfAvailable() : null;
        if (redis != null) {
            try {
                redis.opsForValue().set("saas:auth:sso:state:" + state, meta, Duration.ofMinutes(5));
                return;
            } catch (Exception ignored) {
                // Fallback
            }
        }
        long nowMs = System.currentTimeMillis();
        if (localSsoStateStore.size() >= 2048) {
            localSsoStateStore.entrySet().removeIf(entry -> {
                String v = entry.getValue();
                int bar = v != null ? v.lastIndexOf('|') : -1;
                long exp = bar > 0 ? Long.parseLong(v.substring(bar + 1)) : 0L;
                return exp < nowMs;
            });
            if (localSsoStateStore.size() >= 2048) {
                var oldestKey = localSsoStateStore.keySet().iterator();
                if (oldestKey.hasNext()) {
                    localSsoStateStore.remove(oldestKey.next());
                }
            }
        }
        localSsoStateStore.put(state, meta + "|" + (nowMs + 300_000L));
    }

    private String consumeSsoState(String state) {
        if (state == null || state.isBlank()) {
            return null;
        }
        StringRedisTemplate redis = redisTemplateProvider != null ? redisTemplateProvider.getIfAvailable() : null;
        if (redis != null) {
            try {
                String val = redis.opsForValue().getAndDelete("saas:auth:sso:state:" + state.trim());
                if (val != null) {
                    return val;
                }
            } catch (Exception ignored) {
                // Fallback
            }
        }
        String local = localSsoStateStore.remove(state.trim());
        if (local == null) {
            return null;
        }
        int lastBar = local.lastIndexOf('|');
        long exp = lastBar > 0 ? Long.parseLong(local.substring(lastBar + 1)) : 0L;
        if (exp < System.currentTimeMillis()) {
            return null;
        }
        return lastBar > 0 ? local.substring(0, lastBar) : local;
    }

    static void verifyPkceIfBound(String stateMeta, String codeVerifier) {
        if (stateMeta == null) {
            return;
        }
        int idx = stateMeta.indexOf("|pkce:");
        if (idx < 0) {
            return;
        }
        String expectedChallenge = stateMeta.substring(idx + 6).trim();
        if (expectedChallenge.isEmpty()) {
            return;
        }
        if (codeVerifier == null || codeVerifier.isBlank()) {
            throw new BizException("SSO_PKCE_INVALID", "OIDC PKCE code_verifier 不能为空");
        }
        try {
            byte[] sha = MessageDigest.getInstance("SHA-256")
                    .digest(codeVerifier.trim().getBytes(StandardCharsets.US_ASCII));
            String actualChallenge = Base64.getUrlEncoder().withoutPadding().encodeToString(sha);
            if (!MessageDigest.isEqual(
                    expectedChallenge.getBytes(StandardCharsets.US_ASCII),
                    actualChallenge.getBytes(StandardCharsets.US_ASCII))) {
                throw new BizException("SSO_PKCE_INVALID", "OIDC PKCE code_verifier 校验不匹配");
            }
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private String resolveOidcAuthorizeEndpoint(IamSsoConfigEntity tenantSso) {
        if (tenantSso == null || tenantSso.getConfigJson() == null || tenantSso.getConfigJson().isBlank()) {
            return null;
        }
        ObjectMapper om = objectMapperProvider != null ? objectMapperProvider.getIfAvailable() : null;
        if (om == null) {
            return null;
        }
        try {
            JsonNode root = om.readTree(tenantSso.getConfigJson());
            String endpoint = root.path("authorizationEndpoint").asText("");
            return endpoint.isBlank() ? null : endpoint.trim();
        } catch (Exception ex) {
            return null;
        }
    }

    private IamSsoConfigEntity findEnabledSsoConfig(Long tenantId, String idpType) {
        IamSsoConfigMapper mapper = ssoConfigMapperProvider != null ? ssoConfigMapperProvider.getIfAvailable() : null;
        if (mapper == null) {
            return null;
        }
        return mapper.selectOne(new LambdaQueryWrapper<IamSsoConfigEntity>()
                .eq(IamSsoConfigEntity::getTenantId, tenantId)
                .eq(IamSsoConfigEntity::getIdpType, idpType)
                .eq(IamSsoConfigEntity::getStatus, "ENABLED")
                .eq(IamSsoConfigEntity::getDeleted, 0)
                .last("LIMIT 1"));
    }

    private UserEntity resolveUserFromExternalIdp(
            TenantEntity tenant,
            String ch,
            String code,
            String codeVerifier,
            UserMapper userMapper) {
        IamSsoConfigEntity cfg = findEnabledSsoConfig(tenant.getId(), ch);
        ObjectMapper om = objectMapperProvider != null ? objectMapperProvider.getIfAvailable() : null;
        if (cfg == null || om == null || cfg.getConfigJson() == null || code == null || code.startsWith("mock_code_")) {
            return null;
        }
        try {
            JsonNode root = om.readTree(cfg.getConfigJson());
            String tokenEndpoint = root.path("tokenEndpoint").asText("");
            String userInfoEndpoint = root.path("userInfoEndpoint").asText("");
            if (tokenEndpoint.isBlank()) {
                return null;
            }
            CredentialVaultService vault = credentialVaultProvider != null ? credentialVaultProvider.getIfAvailable() : null;
            String secret = (vault != null && cfg.getAppSecret() != null) ? vault.decrypt(cfg.getAppSecret()) : cfg.getAppSecret();
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
            StringBuilder formBody = new StringBuilder("grant_type=authorization_code")
                    .append("&code=").append(URLEncoder.encode(code, StandardCharsets.UTF_8))
                    .append("&client_id=").append(URLEncoder.encode(cfg.getAppId() != null ? cfg.getAppId() : "", StandardCharsets.UTF_8))
                    .append("&client_secret=").append(URLEncoder.encode(secret != null ? secret : "", StandardCharsets.UTF_8))
                    .append("&redirect_uri=").append(URLEncoder.encode(cfg.getRedirectUri() != null ? cfg.getRedirectUri() : "", StandardCharsets.UTF_8));
            if (codeVerifier != null && !codeVerifier.isBlank()) {
                formBody.append("&code_verifier=").append(URLEncoder.encode(codeVerifier.trim(), StandardCharsets.UTF_8));
            }

            boolean allowPrivate = environment == null || !environment.acceptsProfiles(Profiles.of("prod"));
            URI validatedTokenUri = SsrfProtectionValidator.validateOutboundUri(tokenEndpoint, allowPrivate);

            HttpRequest tokenReq = HttpRequest.newBuilder()
                    .uri(validatedTokenUri)
                    .timeout(Duration.ofSeconds(5))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(formBody.toString()))
                    .build();
            HttpResponse<String> tokenResp = client.send(tokenReq, HttpResponse.BodyHandlers.ofString());
            if (tokenResp.statusCode() < 200 || tokenResp.statusCode() >= 300) {
                throw new BizException("SSO_TOKEN_EXCHANGE_FAILED", "第三方 SSO Token 交换失败: HTTP " + tokenResp.statusCode());
            }
            JsonNode tokenJson = om.readTree(tokenResp.body());
            String accessToken = tokenJson.path("access_token").asText("");
            String idToken = tokenJson.path("id_token").asText("");
            if (accessToken.isBlank() && idToken.isBlank()) {
                throw new BizException("SSO_TOKEN_INVALID", "第三方 SSO 未返回有效 access_token 或 id_token");
            }

            JsonNode userNode = null;
            if (!userInfoEndpoint.isBlank() && !accessToken.isBlank()) {
                URI validatedUserInfoUri = SsrfProtectionValidator.validateOutboundUri(userInfoEndpoint, allowPrivate);
                HttpRequest userReq = HttpRequest.newBuilder()
                        .uri(validatedUserInfoUri)
                        .timeout(Duration.ofSeconds(5))
                        .header("Authorization", "Bearer " + accessToken)
                        .GET()
                        .build();
                HttpResponse<String> userResp = client.send(userReq, HttpResponse.BodyHandlers.ofString());
                if (userResp.statusCode() < 200 || userResp.statusCode() >= 300) {
                    throw new BizException("SSO_USERINFO_FAILED", "拉取第三方用户信息失败: HTTP " + userResp.statusCode());
                }
                userNode = om.readTree(userResp.body());
            } else if (!idToken.isBlank()) {
                throw new BizException("SSO_USERINFO_REQUIRED", "安全策略要求配置外部 IdP 的 userInfoEndpoint 校验身份，禁止直接信任未验签的 id_token");
            }

            if (userNode == null) {
                return null;
            }
            String username = firstNonBlankNode(userNode, "preferred_username", "username", "sub", "email");
            if (username == null) {
                return null;
            }
            UserEntity matched = userMapper.selectByTenantAndUsername(tenant.getId(), username);
            if (matched != null) {
                return matched;
            }
            String email = userNode.path("email").asText("");
            if (!email.isBlank()) {
                return userMapper.selectOne(new LambdaQueryWrapper<UserEntity>()
                        .eq(UserEntity::getTenantId, tenant.getId())
                        .eq(UserEntity::getEmail, email)
                        .eq(UserEntity::getDeleted, 0)
                        .last("LIMIT 1"));
            }
            return null;
        } catch (BizException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new BizException("SSO_EXCHANGE_ERROR", "外部单点登录认证交互异常: " + ex.getMessage());
        }
    }

    private String firstNonBlankNode(JsonNode node, String... keys) {
        for (String key : keys) {
            String val = node.path(key).asText("");
            if (!val.isBlank()) {
                return val.trim();
            }
        }
        return null;
    }

    public AuthCurrentUserResponse currentUser() {
        AuthPrincipal principal = requiredPrincipal();
        return toCurrentUserResponse(principal);
    }

    public List<WorkspaceRoleView> workspaceRoles(String appCode) {
        var principal = requiredPrincipal();
        var mapper = userRoleMapperProvider.getObject();
        var pages = mapper.selectWorkspaceRolePages(principal.tenantId(), principal.userId(), appCode, LocalDateTime.now());
        var roles = new java.util.LinkedHashMap<Long, WorkspaceRoleView>();
        for (var page : pages) {
            var role = roles.computeIfAbsent(page.roleId(), id -> new WorkspaceRoleView(
                    id, page.roleCode(), page.roleName(), page.department(), new ArrayList<>()));
            role.menus().add(page.menuCode());
        }
        return List.copyOf(roles.values());
    }

    public List<OrganizationDirectory.AssignmentSummary> contextOptions() {
        AuthPrincipal principal = requiredPrincipal();
        if (principal.personPublicId() == null || principal.subjectBindingPublicId() == null) {
            return List.of();
        }
        java.time.Instant now = java.time.Instant.now();
        organizationDirectory.requireEffectivePerson(principal.personPublicId(), now);
        return organizationDirectory.findEffectiveAssignments(principal.personPublicId(), now);
    }

    @Transactional
    public AuthCurrentUserResponse selectContext(AuthContextSelectionRequest request) {
        AuthPrincipal principal = requiredPrincipal();
        if (principal.personPublicId() == null || principal.subjectBindingPublicId() == null) {
            throw new BizException("AUTH_PERSON_BINDING_REQUIRED", "A current person binding is required");
        }
        organizationDirectory.requireEffectiveAssignmentForPerson(
                principal.personPublicId(), request.assignmentPublicId(), java.time.Instant.now());
        AuthSessionEntity session = requireCurrentSession(principal);
        session.setSelectedAssignmentPublicId(request.assignmentPublicId().toString());
        if (requiredSessionMapper().updateById(session) != 1) {
            throw new BizException("AUTH_SESSION_CHANGED", "The active session changed after it was read");
        }
        return toCurrentUserResponse(toPrincipal(session));
    }

    @Transactional
    public AuthCurrentUserResponse clearContext() {
        AuthPrincipal principal = requiredPrincipal();
        AuthSessionEntity session = requireCurrentSession(principal);
        int updated = requiredSessionMapper().update(null, new UpdateWrapper<AuthSessionEntity>()
                .set("selected_assignment_public_id", null)
                .eq("id", session.getId())
                .eq("tenant_id", session.getTenantId())
                .eq("status", "ONLINE")
                .eq("version", session.getVersion())
                .eq("deleted", 0)
                .setSql("version = version + 1"));
        if (updated != 1) {
            throw new BizException("AUTH_SESSION_CHANGED", "The active session changed after it was read");
        }
        session.setSelectedAssignmentPublicId(null);
        return toCurrentUserResponse(toPrincipal(session));
    }

    public void logout(String accessToken) {
        if (accessToken == null || accessToken.isBlank()) {
            throw new BizException("AUTH_TOKEN_MISSING", "Access token is required");
        }

        AuthSessionMapper sessionMapper = requiredSessionMapper();

        AuthSessionEntity session = sessionMapper.selectOnlineByTokenHash(tokenHash(accessToken), LocalDateTime.now());
        if (session == null) {
            return;
        }
        session.setStatus("OFFLINE");
        session.setLogoutAt(LocalDateTime.now());
        session.setLastAccessAt(LocalDateTime.now());
        sessionMapper.updateById(session);
    }

    public AuthPrincipal resolvePrincipal(String accessToken) {
        if (accessToken == null || accessToken.isBlank()) {
            return null;
        }

        AuthSessionMapper sessionMapper = requiredSessionMapper();
        AuthSessionEntity session;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.AUTHENTICATION_TOKEN_RESOLUTION,
                "Resolve the tenant that owns an opaque access token")) {
            session = sessionMapper.selectOnlineByTokenHash(tokenHash(accessToken), LocalDateTime.now());
        }
        if (session == null) {
            return null;
        }

        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openTenant(
                session.getTenantId(), session.getTenantCode(), session.getUserId())) {
            TenantEntity tenant = requiredTenantMapper().selectById(session.getTenantId());
            if (tenant == null || (tenant.getDeleted() != null && tenant.getDeleted() == 1)
                    || "DISABLED".equalsIgnoreCase(tenant.getStatus())
                    || "SUSPENDED".equalsIgnoreCase(tenant.getStatus())) {
                invalidateSession(session, sessionMapper);
                return null;
            }

            UserEntity user = requiredUserMapper().selectById(session.getUserId());
            if (user == null || user.getDeleted() != null && user.getDeleted() == 1
                    || !"ENABLED".equalsIgnoreCase(user.getStatus())) {
                invalidateSession(session, sessionMapper);
                return null;
            }

            try {
                AuthPrincipal principal = toPrincipal(session, user);
                LocalDateTime now = LocalDateTime.now();
                if (session.getLastAccessAt() == null || session.getLastAccessAt().isBefore(now.minusMinutes(5))) {
                    session.setLastAccessAt(now);
                    sessionMapper.updateById(session);
                }
                return principal;
            } catch (BizException exception) {
                if (SESSION_INVALIDATION_CODES.contains(exception.getCode())) {
                    invalidateSession(session, sessionMapper);
                    return null;
                }
                throw exception;
            }
        }
    }

    private void invalidateSession(AuthSessionEntity session, AuthSessionMapper sessionMapper) {
        LocalDateTime now = LocalDateTime.now();
        session.setStatus("OFFLINE");
        session.setLogoutAt(now);
        session.setLastAccessAt(now);
        sessionMapper.updateById(session);
    }

    private LoginPolicyEntity currentLoginPolicy(Long tenantId, Long policyId) {
        LoginPolicyMapper mapper = requiredLoginPolicyMapper();
        if (policyId != null && policyId > 0) {
            LoginPolicyEntity policy = mapper.selectById(policyId);
            if (policy != null && (policy.getDeleted() == null || policy.getDeleted() == 0) && "ENABLED".equalsIgnoreCase(policy.getStatus())) {
                return policy;
            }
        }
        LoginPolicyEntity policy = mapper.selectActivePolicy(tenantId);
        if (policy == null) {
            throw new BizException("LOGIN_POLICY_NOT_FOUND", "当前租户未配置可用的登录策略");
        }
        return policy;
    }

    private PasswordPolicyEntity currentPasswordPolicy(Long tenantId, Long policyId) {
        PasswordPolicyMapper mapper = requiredPasswordPolicyMapper();
        if (policyId != null && policyId > 0) {
            PasswordPolicyEntity policy = mapper.selectById(policyId);
            if (policy != null && (policy.getDeleted() == null || policy.getDeleted() == 0) && "ENABLED".equalsIgnoreCase(policy.getStatus())) {
                return policy;
            }
        }
        PasswordPolicyEntity policy = mapper.selectActivePolicy(tenantId);
        if (policy == null) {
            throw new BizException("PASSWORD_POLICY_NOT_FOUND", "当前租户未配置可用的密码策略");
        }
        return policy;
    }

    private void validatePasswordExpiry(PasswordPolicyEntity policy, UserEntity user) {
        if (policy == null || policy.getPasswordExpireDays() == null || policy.getPasswordExpireDays() <= 0) {
            return;
        }
        if (user.getPasswordChangedAt() == null) {
            return;
        }
        if (user.getPasswordChangedAt().plusDays(policy.getPasswordExpireDays()).isBefore(LocalDateTime.now())) {
            throw new BizException("PASSWORD_EXPIRED", "密码已过期，请联系管理员重置");
        }
    }

    private PortalLoginContext resolvePortalLoginContext(AuthLoginRequest request, TenantEntity tenant) {
        if (request.clientId() == null || request.clientId().isBlank()) {
            return new PortalLoginContext(null, null);
        }

        PortalClientEntity client = portalEntryService.requireActiveClient(request.clientId());
        if (!tenant.getId().equals(client.getTenantId()) || !tenant.getTenantCode().equals(client.getTenantCode())) {
            // 如果用户账号归属于其他租户，但在默认通用平台门户登录，允许登录并进入该账号自身租户上下文
            if (Boolean.TRUE.equals(client.getIsDefault()) || "platform".equalsIgnoreCase(client.getTenantCode())) {
                // 通用门户允许漫游登录
            } else {
                throw new BizException("PORTAL_TENANT_MISMATCH", "当前入口不属于该租户");
            }
        }

        PortalTerminalEntity terminal = portalEntryService.requireActiveTerminal(client.getId(), request.terminalCode());
        return new PortalLoginContext(
                terminal.getLoginPolicyId() != null ? terminal.getLoginPolicyId() : client.getLoginPolicyId(),
                terminal.getPasswordPolicyId() != null ? terminal.getPasswordPolicyId() : client.getPasswordPolicyId()
        );
    }

    private record PortalLoginContext(Long loginPolicyId, Long passwordPolicyId) {
    }

    private LoginFailStatEntity currentFailStat(Long tenantId, Long userId) {
        LoginFailStatMapper mapper = loginFailStatMapperProvider.getIfAvailable();
        if (mapper == null) {
            return null;
        }
        return mapper.selectOne(new LambdaQueryWrapper<LoginFailStatEntity>()
                .eq(LoginFailStatEntity::getTenantId, tenantId)
                .eq(LoginFailStatEntity::getUserId, userId)
                .eq(LoginFailStatEntity::getDeleted, 0)
                .last("LIMIT 1"));
    }

    private void ensureNotLocked(LoginFailStatEntity failStat) {
        if (failStat == null || failStat.getLockedUntil() == null) {
            return;
        }
        if (failStat.getLockedUntil().isAfter(LocalDateTime.now())) {
            throw new BizException("AUTH_ACCOUNT_LOCKED", "Account is temporarily locked");
        }
    }

    private void recordLoginFailure(Long tenantId, String username, Long userId, String rawPassword, String loginIp,
                                    String userAgent, String reason, LoginPolicyEntity loginPolicy) {
        logLogin(tenantId, userId, username, loginIp, userAgent, false, reason);
        LoginFailStatMapper mapper = loginFailStatMapperProvider.getIfAvailable();
        if (mapper == null || userId == null || userId <= 0) {
            return;
        }
        LoginFailStatEntity stat = mapper.selectOne(new LambdaQueryWrapper<LoginFailStatEntity>()
                .eq(LoginFailStatEntity::getTenantId, tenantId)
                .eq(LoginFailStatEntity::getUserId, userId)
                .eq(LoginFailStatEntity::getDeleted, 0)
                .last("LIMIT 1"));
        LocalDateTime now = LocalDateTime.now();
        if (stat == null) {
            stat = new LoginFailStatEntity();
            stat.setTenantId(tenantId);
            stat.setUserId(userId);
            stat.setUsername(username);
            stat.setFailedCount(1);
            stat.setFirstFailedAt(now);
            stat.setLastFailedAt(now);
            stat.setLastLoginIp(loginIp);
            if (loginPolicy.getMaxFailedCount() != null && loginPolicy.getLockMinutes() != null
                    && loginPolicy.getMaxFailedCount() <= 1) {
                stat.setLockedUntil(now.plusMinutes(loginPolicy.getLockMinutes()));
            }
            mapper.insert(stat);
            return;
        }
        int failedCount = stat.getFailedCount() == null ? 0 : stat.getFailedCount();
        stat.setFailedCount(failedCount + 1);
        stat.setLastFailedAt(now);
        stat.setLastLoginIp(loginIp);
        if (loginPolicy.getMaxFailedCount() != null
                && loginPolicy.getLockMinutes() != null
                && stat.getFailedCount() >= loginPolicy.getMaxFailedCount()) {
            stat.setLockedUntil(now.plusMinutes(loginPolicy.getLockMinutes()));
        }
        mapper.updateById(stat);
    }

    private void clearFailStat(LoginFailStatEntity failStat) {
        LoginFailStatMapper mapper = loginFailStatMapperProvider.getIfAvailable();
        if (mapper == null || failStat == null) {
            return;
        }
        failStat.setFailedCount(0);
        failStat.setFirstFailedAt(null);
        failStat.setLastFailedAt(null);
        failStat.setLockedUntil(null);
        mapper.updateById(failStat);
    }

    private void persistPasswordHistoryIfNeeded(UserEntity user, PasswordPolicyEntity passwordPolicy) {
        PasswordHistoryMapper mapper = passwordHistoryMapperProvider.getIfAvailable();
        if (mapper == null || user.getPasswordHash() == null || user.getPasswordHash().isBlank()) {
            return;
        }
        long count = mapper.selectCount(new LambdaQueryWrapper<PasswordHistoryEntity>()
                .eq(PasswordHistoryEntity::getTenantId, user.getTenantId())
                .eq(PasswordHistoryEntity::getUserId, user.getId())
                .eq(PasswordHistoryEntity::getPasswordHash, user.getPasswordHash())
                .eq(PasswordHistoryEntity::getDeleted, 0));
        if (count > 0) {
            return;
        }
        PasswordHistoryEntity history = new PasswordHistoryEntity();
        history.setTenantId(user.getTenantId());
        history.setUserId(user.getId());
        history.setPasswordHash(user.getPasswordHash());
        history.setChangedAt(user.getPasswordChangedAt() == null ? LocalDateTime.now() : user.getPasswordChangedAt());
        history.setChangeReason("LOGIN_BASELINE");
        mapper.insert(history);

        Integer historyLimit = passwordPolicy == null ? null : passwordPolicy.getPasswordHistoryLimit();
        if (historyLimit == null || historyLimit <= 0) {
            return;
        }
        Long removableId = mapper.selectList(new LambdaQueryWrapper<PasswordHistoryEntity>()
                        .eq(PasswordHistoryEntity::getTenantId, user.getTenantId())
                        .eq(PasswordHistoryEntity::getUserId, user.getId())
                        .eq(PasswordHistoryEntity::getDeleted, 0)
                        .orderByDesc(PasswordHistoryEntity::getChangedAt))
                .stream()
                .skip(historyLimit)
                .map(PasswordHistoryEntity::getId)
                .findFirst()
                .orElse(null);
        if (removableId != null) {
            mapper.deleteById(removableId);
        }
    }

    private void logLogin(Long tenantId, Long userId, String username, String loginIp, String userAgent,
                          boolean success, String failReason) {
        LoginLogMapper mapper = loginLogMapperProvider.getIfAvailable();
        if (mapper == null) {
            return;
        }
        LoginLogEntity entity = new LoginLogEntity();
        entity.setTenantId(tenantId);
        entity.setUserId(userId == null ? 0L : userId);
        entity.setUsername(username);
        entity.setIdentityType("USERNAME");
        entity.setLoginType("PASSWORD");
        entity.setLoginIp(loginIp);
        entity.setDeviceInfo(userAgent);
        entity.setSuccess(success);
        entity.setFailReason(failReason);
        entity.setOccurredAt(LocalDateTime.now());
        mapper.insert(entity);
    }

    private long resolveSessionTtl(LoginPolicyEntity policy) {
        if (policy == null || policy.getSessionTimeoutMinutes() == null || policy.getSessionTimeoutMinutes() <= 0) {
            return securityProperties.getAuth().getSessionTtlMinutes();
        }
        return policy.getSessionTimeoutMinutes();
    }

    private AuthSessionMapper requiredSessionMapper() {
        AuthSessionMapper mapper = authSessionMapperProvider.getIfAvailable();
        if (mapper == null) {
            throw new BizException("DB_PROFILE_REQUIRED", "Session persistence requires the db profile and MySQL connection");
        }
        return mapper;
    }

    private AuthPrincipal toPrincipal(AuthSessionEntity session) {
        UserEntity user = requiredUserMapper().selectById(session.getUserId());
        return toPrincipal(session, user);
    }

    public static final String WORKSPACE_READ_ONLY = "real_estate.workspace.read_only";
    public static final String PASSWORD_RESET_REQUIRED = "auth.password_reset_required";

    private AuthPrincipal toPrincipal(AuthSessionEntity session, UserEntity user) {
        boolean readOnly = workspaceAccess != null && workspaceAccess.validate(session);
        SubjectContext subject = resolveSubjectContext(session, user);
        List<Long> roleIds = loadRoleIds(session.getTenantId(), session.getUserId());
        List<String> rawPermissions = loadPermissions(session.getTenantId(), session.getUserId());
        List<String> permissions = rawPermissions == null ? new java.util.ArrayList<>() : new java.util.ArrayList<>(rawPermissions);
        boolean isSuperAdmin = AuthPrincipal.hasPlatformAdminRole(session.getTenantId(), roleIds);
        if (isSuperAdmin && !permissions.contains("*")) {
            permissions.add(0, "*");
        }
        List<String> featureFlags = List.of();
        if (tenantFeatureProvider != null) {
            TenantFeatureProvider provider = tenantFeatureProvider.getIfAvailable();
            if (provider != null && session.getTenantId() != null) {
                Set<String> effective = provider.getEffectiveFeatures(session.getTenantId());
                if (effective != null) {
                    featureFlags = new java.util.ArrayList<>(effective);
                }
            }
        }
        // This marker is derived only from the verified workspace, never from a package or client flag.
        featureFlags = new java.util.ArrayList<>(featureFlags);
        featureFlags.removeIf(flag -> WORKSPACE_READ_ONLY.equals(flag) || PASSWORD_RESET_REQUIRED.equals(flag));
        if (Boolean.TRUE.equals(user != null ? user.getNeedResetPassword() : null)) {
            featureFlags.add(PASSWORD_RESET_REQUIRED);
        }
        if (readOnly) {
            featureFlags.add(WORKSPACE_READ_ONLY);
            permissions.removeIf(code -> !"biz_real_estate:query".equals(code));
        }
        AuthPrincipal basePrincipal = new AuthPrincipal(
                session.getId(),
                session.getTenantId(),
                session.getTenantCode(),
                session.getUserId(),
                session.getUsername(),
                session.getNickname(),
                session.getUserType(),
                session.getStatus(),
                session.getExpireAt(),
                permissions,
                featureFlags,
                roleIds,
                List.of(),
                requiredUuid(session.getPublicId(), "AUTH_SESSION_PUBLIC_ID_INVALID", "The session public identifier is invalid"),
                requiredUuid(user.getPublicId(), "AUTH_USER_PUBLIC_ID_INVALID", "The account public identifier is invalid"),
                subject.bindingPublicId(),
                subject.personPublicId(),
                subject.organizationContext()
        );
        return new AuthPrincipal(
                basePrincipal.sessionId(),
                basePrincipal.tenantId(),
                basePrincipal.tenantCode(),
                basePrincipal.userId(),
                basePrincipal.username(),
                basePrincipal.nickname(),
                basePrincipal.userType(),
                basePrincipal.sessionStatus(),
                basePrincipal.expireAt(),
                basePrincipal.permissions(),
                basePrincipal.featureFlags(),
                basePrincipal.roleIds(),
                readOnly ? List.of() : menuPermissionService.resolveButtonPermissions(basePrincipal),
                basePrincipal.sessionPublicId(),
                basePrincipal.userPublicId(),
                basePrincipal.subjectBindingPublicId(),
                basePrincipal.personPublicId(),
                basePrincipal.organizationContext()
        );
    }

    private AuthCurrentUserResponse toCurrentUserResponse(AuthPrincipal principal) {
        UserMapper uMapper = userMapperProvider != null ? userMapperProvider.getIfAvailable() : null;
        UserEntity user = (uMapper != null && principal.userId() != null) ? uMapper.selectById(principal.userId()) : null;
        ObjectMapper om = objectMapperProvider != null ? objectMapperProvider.getIfAvailable() : null;
        com.saasbasics.platform.modules.iam.dto.UserPreferencesData prefs =
                UserPreferencesHelper.parseSavedOrNull(om != null ? om : new ObjectMapper(), user);
        String resolvedLocale = user != null && user.getLocale() != null && !user.getLocale().isBlank()
                ? UserPreferencesHelper.normalizeLocale(user.getLocale()) : null;
        String resolvedTimezone = user != null && user.getTimezone() != null && !user.getTimezone().isBlank()
                ? UserPreferencesHelper.normalizeTimezone(user.getTimezone()) : null;
        String tenantName = null;
        try {
            TenantMapper tMapper = tenantMapperProvider != null ? tenantMapperProvider.getIfAvailable() : null;
            if (tMapper != null && principal.tenantId() != null) {
                TenantEntity tenant = tMapper.selectById(principal.tenantId());
                if (tenant != null && tenant.getTenantName() != null && !tenant.getTenantName().isBlank()) {
                    tenantName = tenant.getTenantName();
                }
            }
        } catch (Exception ignored) {
        }
        if (tenantName == null || tenantName.isBlank()) {
            tenantName = "platform".equalsIgnoreCase(principal.tenantCode()) ? "平台空间" : principal.tenantCode();
        }
        return new AuthCurrentUserResponse(
                principal.sessionId(),
                principal.tenantId(),
                principal.tenantCode(),
                tenantName,
                principal.userId(),
                principal.username(),
                principal.nickname(),
                principal.userType(),
                principal.sessionStatus(),
                principal.expireAt(),
                principal.permissions(),
                principal.featureFlags(),
                principal.roleIds(),
                principal.buttonPermissions(),
                principal.sessionPublicId(),
                principal.userPublicId(),
                principal.subjectBindingPublicId(),
                principal.personPublicId(),
                principal.organizationContext(),
                user != null ? user.getAvatarUrl() : null,
                resolvedLocale,
                resolvedTimezone,
                prefs,
                Boolean.TRUE.equals(user != null ? user.getNeedResetPassword() : null)
        );
    }

    private SubjectContext resolveSubjectContext(AuthSessionEntity session, UserEntity user) {
        java.time.Instant effectiveAt = java.time.Instant.now();
        UserPersonBindingEntity effective = effectiveBinding(
                session.getTenantId(),
                user.getId(),
                LocalDateTime.ofInstant(effectiveAt, java.time.ZoneOffset.UTC));
        String snapshot = session.getSubjectBindingPublicId();
        if (snapshot == null) {
            if (effective != null) {
                throw new BizException("AUTH_SUBJECT_BINDING_CHANGED", "The account binding changed after login");
            }
            return new SubjectContext(null, null, null);
        }
        if (effective == null || !snapshot.equals(effective.getPublicId())) {
            throw new BizException("AUTH_SUBJECT_BINDING_INVALID", "The session person binding is no longer active");
        }
        UUID bindingPublicId = requiredUuid(
                effective.getPublicId(),
                "AUTH_SUBJECT_BINDING_INVALID",
                "The session person binding identifier is invalid");
        UUID personPublicId = requiredUuid(
                effective.getPersonPublicId(),
                "AUTH_SUBJECT_BINDING_INVALID",
                "The bound person identifier is invalid");
        requireEffectiveBoundPerson(personPublicId, effectiveAt);
        if (session.getSelectedAssignmentPublicId() == null) {
            return new SubjectContext(bindingPublicId, personPublicId, null);
        }
        try {
            OrganizationDirectory.AssignmentContext assignment = organizationDirectory.requireEffectiveAssignmentForPerson(
                    personPublicId, UUID.fromString(session.getSelectedAssignmentPublicId()), effectiveAt);
            return new SubjectContext(bindingPublicId, personPublicId, new OrganizationAccessContext(
                    assignment.organizationPublicId(), assignment.engagementPublicId(), assignment.orgUnitPublicId(),
                    assignment.positionPublicId(), assignment.assignmentPublicId()));
        } catch (BizException exception) {
            if (INVALID_BOUND_PERSON_CODES.contains(exception.getCode())) {
                throw invalidBoundPersonException();
            }
            if (!INVALID_ASSIGNMENT_CONTEXT_CODES.contains(exception.getCode())) {
                throw exception;
            }
            clearInvalidAssignmentContext(session);
            return new SubjectContext(bindingPublicId, personPublicId, null);
        } catch (IllegalArgumentException exception) {
            clearInvalidAssignmentContext(session);
            return new SubjectContext(bindingPublicId, personPublicId, null);
        }
    }

    private void requireEffectiveBoundPerson(UUID personPublicId, java.time.Instant effectiveAt) {
        try {
            organizationDirectory.requireEffectivePerson(personPublicId, effectiveAt);
        } catch (BizException exception) {
            if (!INVALID_BOUND_PERSON_CODES.contains(exception.getCode())) {
                throw exception;
            }
            throw invalidBoundPersonException();
        }
    }

    private BizException invalidBoundPersonException() {
        return new BizException(
                "AUTH_SUBJECT_BINDING_INVALID",
                "The person referenced by the session binding is no longer effective"
        );
    }

    private void clearInvalidAssignmentContext(AuthSessionEntity session) {
        String invalidAssignmentPublicId = session.getSelectedAssignmentPublicId();
        int updated = requiredSessionMapper().update(null, new UpdateWrapper<AuthSessionEntity>()
                .set("selected_assignment_public_id", null)
                .set("last_access_at", LocalDateTime.now())
                .setSql("version = version + 1")
                .eq("id", session.getId())
                .eq("tenant_id", session.getTenantId())
                .eq("status", "ONLINE")
                .eq("selected_assignment_public_id", invalidAssignmentPublicId)
                .eq("version", session.getVersion())
                .eq("deleted", 0));
        session.setSelectedAssignmentPublicId(null);
        if (updated == 1 && session.getVersion() != null) {
            session.setVersion(session.getVersion() + 1);
        }
    }

    private UUID requiredUuid(String value, String code, String message) {
        try {
            return UUID.fromString(value);
        } catch (IllegalArgumentException | NullPointerException exception) {
            throw new BizException(code, message);
        }
    }

    private AuthSessionEntity requireCurrentSession(AuthPrincipal principal) {
        AuthSessionEntity session = requiredSessionMapper().selectById(principal.sessionId());
        if (session == null || !principal.tenantId().equals(session.getTenantId())
                || !"ONLINE".equals(session.getStatus())) {
            throw new BizException("AUTH_SESSION_NOT_ACTIVE", "The current session is not active");
        }
        return session;
    }

    private UserPersonBindingEntity effectiveBinding(Long tenantId, Long userId, LocalDateTime at) {
        UserPersonBindingMapper mapper = userPersonBindingMapperProvider.getIfAvailable();
        if (mapper == null) {
            throw new BizException("DB_PROFILE_REQUIRED", "Subject binding resolution requires a database");
        }
        return mapper.selectEffectiveByUser(tenantId, userId, at);
    }

    private record SubjectContext(UUID bindingPublicId,
                                  UUID personPublicId,
                                  OrganizationAccessContext organizationContext) {
    }

    private AuthPrincipal requiredPrincipal() {
        AuthPrincipal principal = AuthContext.get();
        if (principal == null) {
            throw new BizException("AUTH_UNAUTHORIZED", "Authentication is required");
        }
        return principal;
    }

    private String generateAccessToken() {
        byte[] raw = UUID.randomUUID().toString().concat(UUID.randomUUID().toString()).getBytes(StandardCharsets.UTF_8);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    }

    private String tokenHash(String accessToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(accessToken.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 not available", exception);
        }
    }

    private List<String> loadPermissions(Long tenantId, Long userId) {
        UserRoleMapper userRoleMapper = userRoleMapperProvider.getIfAvailable();
        RoleApiMapper roleApiMapper = roleApiMapperProvider.getIfAvailable();
        if (userRoleMapper == null || roleApiMapper == null) {
            throw new BizException("DB_PROFILE_REQUIRED", "Permission resolution requires the db profile and MySQL connection");
        }
        if (tenantId == null || userId == null) {
            return List.of();
        }
        List<String> permissions = roleApiMapper.selectPermissionCodesByUserId(tenantId, userId, LocalDateTime.now());
        return permissions == null ? List.of() : permissions;
    }

    private List<Long> loadRoleIds(Long tenantId, Long userId) {
        UserRoleMapper userRoleMapper = userRoleMapperProvider.getIfAvailable();
        if (userRoleMapper == null || tenantId == null || userId == null) {
            return List.of();
        }
        List<Long> roleIds = userRoleMapper.selectRoleIdsByUserId(tenantId, userId, LocalDateTime.now());
        return roleIds == null ? List.of() : roleIds;
    }

    private UserMapper requiredUserMapper() {
        UserMapper mapper = userMapperProvider.getIfAvailable();
        if (mapper == null) {
            throw new BizException("DB_PROFILE_REQUIRED", "User authentication requires the db profile and MySQL connection");
        }
        return mapper;
    }

    private TenantMapper requiredTenantMapper() {
        TenantMapper mapper = tenantMapperProvider.getIfAvailable();
        if (mapper == null) {
            throw new BizException("DB_PROFILE_REQUIRED", "Tenant resolution requires the db profile and MySQL connection");
        }
        return mapper;
    }

    private LoginPolicyMapper requiredLoginPolicyMapper() {
        LoginPolicyMapper mapper = loginPolicyMapperProvider.getIfAvailable();
        if (mapper == null) {
            throw new BizException("DB_PROFILE_REQUIRED", "Login policy resolution requires the db profile and MySQL connection");
        }
        return mapper;
    }

    private PasswordPolicyMapper requiredPasswordPolicyMapper() {
        PasswordPolicyMapper mapper = passwordPolicyMapperProvider.getIfAvailable();
        if (mapper == null) {
            throw new BizException("DB_PROFILE_REQUIRED", "Password policy resolution requires the db profile and MySQL connection");
        }
        return mapper;
    }
}
