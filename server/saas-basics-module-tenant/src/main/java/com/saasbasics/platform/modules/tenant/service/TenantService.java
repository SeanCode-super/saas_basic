package com.saasbasics.platform.modules.tenant.service;

import org.springframework.transaction.annotation.Isolation;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.saasbasics.platform.common.api.PageResponse;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.datasource.TenantDataSourceRegistry;
import com.saasbasics.platform.modules.audit.service.AuditTrailService;
import com.saasbasics.platform.modules.tenant.dto.TenantAppSubscribeRequest;
import com.saasbasics.platform.modules.tenant.dto.TenantIsolationUpdateRequest;
import com.saasbasics.platform.modules.tenant.dto.TenantPlanUpdateRequest;
import com.saasbasics.platform.modules.tenant.dto.TenantQuotaOverviewResponse;
import com.saasbasics.platform.modules.tenant.dto.TenantResponse;
import com.saasbasics.platform.modules.tenant.dto.TenantCreateResponse;
import com.saasbasics.platform.modules.tenant.dto.TenantSaveRequest;
import com.saasbasics.platform.modules.tenant.dto.TenantStatusUpdateRequest;
import com.saasbasics.platform.modules.tenant.entity.TenantEntity;
import com.saasbasics.platform.modules.tenant.mapper.TenantMapper;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TenantService {

    private final ObjectProvider<TenantMapper> tenantMapperProvider;
    private final TenantBootstrapService tenantBootstrapService;
    private final TenantQuotaService tenantQuotaService;
    private final TenantFeatureService tenantFeatureService;
    private final AuditTrailService auditTrailService;
    private final ObjectProvider<TenantDataSourceRegistry> dataSourceRegistryProvider;
    @Autowired(required = false)
    private ObjectProvider<TenantAppService> tenantAppServiceProvider;

    public TenantService(ObjectProvider<TenantMapper> tenantMapperProvider,
                          TenantBootstrapService tenantBootstrapService,
                          TenantQuotaService tenantQuotaService,
                          TenantFeatureService tenantFeatureService,
                          AuditTrailService auditTrailService) {
        this(tenantMapperProvider, tenantBootstrapService, tenantQuotaService,
                tenantFeatureService, auditTrailService, null);
    }

    @Autowired
    public TenantService(ObjectProvider<TenantMapper> tenantMapperProvider,
                          TenantBootstrapService tenantBootstrapService,
                          TenantQuotaService tenantQuotaService,
                          TenantFeatureService tenantFeatureService,
                          AuditTrailService auditTrailService,
                          ObjectProvider<TenantDataSourceRegistry> dataSourceRegistryProvider) {
        this.tenantMapperProvider = tenantMapperProvider;
        this.tenantBootstrapService = tenantBootstrapService;
        this.tenantQuotaService = tenantQuotaService;
        this.tenantFeatureService = tenantFeatureService;
        this.auditTrailService = auditTrailService;
        this.dataSourceRegistryProvider = dataSourceRegistryProvider;
    }

    public PageResponse<TenantResponse> pageTenants() {
        return PageResponse.of(requiredMapper().selectTenantPage());
    }

    public TenantResponse getTenant(Long id) {
        TenantMapper tenantMapper = requiredMapper();
        TenantResponse tenant = tenantMapper.selectTenantById(id);
        if (tenant == null) {
            throw new BizException("TENANT_NOT_FOUND", "Tenant not found");
        }
        return tenant;
    }

    public TenantQuotaOverviewResponse getQuotaOverview(Long id) {
        return tenantQuotaService.getTenantQuotaOverview(id);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public TenantCreateResponse createTenant(TenantSaveRequest request) {
        TenantMapper tenantMapper = requiredMapper();
        TenantEntity exists = tenantMapper.selectOne(new LambdaQueryWrapper<TenantEntity>()
                .eq(TenantEntity::getTenantCode, request.tenantCode())
                .eq(TenantEntity::getDeleted, 0)
                .last("LIMIT 1"));
        if (exists != null) {
            throw new BizException("TENANT_CODE_DUPLICATE", "租户编码已存在");
        }
        TenantEntity entity = new TenantEntity();
        apply(entity, request);
        tenantMapper.insert(entity);

        // Initialize tenant quotas and baseline
        tenantQuotaService.initTenantQuotas(entity.getId(), entity.getPackageId());

        String initialPassword;
        try (TenantAccessContextHolder.Scope ignored = TenantAccessContextHolder.openPlatformBypass(
                "tenant:write",
                TenantAccessContext.BypassOperation.TENANT_BOOTSTRAP,
                "Initialize required records for tenant " + entity.getTenantCode())) {
            initialPassword = tenantBootstrapService.initializeTenant(
                    entity.getId(),
                    entity.getTenantCode(),
                    entity.getTenantName(),
                    entity.getPackageId()
            );
            if (Boolean.TRUE.equals(request.enableRealEstate()) && tenantAppServiceProvider != null) {
                TenantAppService appService = tenantAppServiceProvider.getIfAvailable();
                if (appService != null) {
                    appService.subscribeApp(
                            entity.getId(),
                            new TenantAppSubscribeRequest("real_estate", null, "企业开通自动装配房产平台")
                    );
                }
            }
        }
        TenantResponse response = getTenant(entity.getId());
        auditTrailService.record("tenant", "tenant", String.valueOf(response.id()), "CREATE", request.tenantCode(), response.tenantCode(), true);
        return new TenantCreateResponse(response, new TenantCreateResponse.InitialAdmin("admin", initialPassword));
    }

    @Transactional
    public TenantResponse updateTenant(Long id, TenantSaveRequest request) {
        TenantMapper tenantMapper = requiredMapper();
        TenantEntity entity = tenantMapper.lockTenant(id);
        if (entity == null || (entity.getDeleted() != null && entity.getDeleted() == 1)) {
            throw new BizException("TENANT_NOT_FOUND", "Tenant not found");
        }
        // Basic profile edits never change an entitlement. A stale edit form may predate
        // payment or suspension. Only the dedicated plan and status actions can alter those.
        entity.setTenantName(request.tenantName());
        entity.setContactName(request.contactName());
        entity.setContactMobile(request.contactMobile());
        entity.setContactEmail(request.contactEmail());
        entity.setRemark(request.remark());
        validateIsolationMode(entity, request.isolationMode());
        updateLocked(tenantMapper, entity);
        tenantFeatureService.invalidateCache(id);

        TenantResponse response = getTenant(id);
        auditTrailService.record("tenant", "tenant", String.valueOf(response.id()), "UPDATE", request.tenantCode(), response.tenantCode(), true);
        return response;
    }

    @Transactional
    public TenantResponse updateStatus(Long id, TenantStatusUpdateRequest request) {
        TenantMapper tenantMapper = requiredMapper();
        TenantEntity entity = tenantMapper.lockTenant(id);
        if (entity == null || (entity.getDeleted() != null && entity.getDeleted() == 1)) {
            throw new BizException("TENANT_NOT_FOUND", "Tenant not found");
        }
        if (!java.util.Set.of("ACTIVE","ENABLED","DISABLED","SUSPENDED").contains(request.status())) {
            throw new BizException("TENANT_STATUS_INVALID", "请选择启用、停用或冻结");
        }
        if ((Long.valueOf(1L).equals(id) || "platform".equalsIgnoreCase(entity.getTenantCode()))
                && !java.util.Set.of("ACTIVE","ENABLED").contains(request.status())) {
            throw new BizException("TENANT_ROOT_PROTECTED", "平台根租户不可停用或冻结");
        }
        entity.setStatus(request.status());
        updateLocked(tenantMapper, entity);
        tenantFeatureService.invalidateCache(id);
        TenantResponse response = getTenant(id);
        auditTrailService.record("tenant", "tenant", String.valueOf(response.id()), "STATUS", request.status(), response.status(), true);
        return response;
    }

    @Transactional
    public TenantResponse updateTenantPlan(Long id, TenantPlanUpdateRequest request) {
        TenantMapper tenantMapper = requiredMapper();
        TenantEntity entity = tenantMapper.lockTenant(id);
        if (entity == null || (entity.getDeleted() != null && entity.getDeleted() == 1)) {
            throw new BizException("TENANT_NOT_FOUND", "Tenant not found");
        }

        var current = getTenant(id);
        boolean managed = current.workspaceKind() != null;
        if (managed && !java.util.Objects.equals(request.packageId(), entity.getPackageId())) {
            throw new BizException("WORKSPACE_PLAN_REQUIRED", "个人或团队空间请按原席位续期，不能直接套用企业套餐");
        }
        if (!managed) entity.setPackageId(request.packageId());
        if (request.expireAt() != null && !request.expireAt().isBlank()) {
            entity.setExpireAt(parseDateTime(request.expireAt()));
        }
        if (request.remark() != null) {
            entity.setRemark(request.remark());
        }
        updateLocked(tenantMapper, entity);

        // Update quota thresholds to match new package
        if (!managed) tenantQuotaService.initTenantQuotas(id, request.packageId());
        tenantFeatureService.invalidateCache(id);

        TenantResponse response = getTenant(id);
        auditTrailService.record("tenant", "tenant_plan", String.valueOf(id), "UPGRADE_PLAN",
                String.valueOf(request.packageId()), response.packageName(), true);
        return response;
    }

    @Transactional
    public TenantResponse updateIsolationMode(Long id, TenantIsolationUpdateRequest request) {
        TenantMapper tenantMapper = requiredMapper();
        TenantEntity entity = tenantMapper.lockTenant(id);
        if (entity == null || (entity.getDeleted() != null && entity.getDeleted() == 1)) {
            throw new BizException("TENANT_NOT_FOUND", "Tenant not found");
        }
        String previous = entity.getIsolationMode();
        validateIsolationMode(entity, request.isolationMode());
        if (!request.isolationMode().equals(previous)) {
            entity.setIsolationMode(request.isolationMode());
            updateLocked(tenantMapper, entity);
            auditTrailService.record("tenant", "tenant", String.valueOf(id), "UPDATE_ISOLATION_MODE",
                    previous, request.isolationMode(), true);
        }
        return getTenant(id);
    }

    private static void updateLocked(TenantMapper mapper, TenantEntity tenant) {
        if (mapper.updateById(tenant) != 1) {
            throw new BizException("TENANT_CHANGED", "租户资料已变化，请刷新后重试");
        }
    }

    private void validateIsolationMode(TenantEntity entity, String requested) {
        String current = entity.getIsolationMode();
        if (requested == null || requested.isBlank() || requested.equals(current)) return;
        if ("SHARED_SCHEMA".equals(requested)) return;
        TenantDataSourceRegistry registry = dataSourceRegistryProvider != null
                ? dataSourceRegistryProvider.getIfAvailable()
                : null;
        if (entity.getId() != null && registry != null && registry.hasDedicatedDataSource(entity.getId())) {
            return;
        }
        throw new BizException("TENANT_ISOLATION_MIGRATION_UNAVAILABLE", "当前部署未注册该租户的物理独立数据源，租户隔离模式未变更");
    }

    private void apply(TenantEntity entity, TenantSaveRequest request) {
        entity.setTenantCode(request.tenantCode());
        entity.setTenantName(request.tenantName());
        if (request.packageId() != null && request.packageId() > 0) {
            entity.setPackageId(request.packageId());
        } else if (entity.getId() == null) {
            entity.setPackageId(4L); // 默认平台旗舰版 (全模块开放)
        }
        entity.setStatus(request.status());
        validateIsolationMode(entity, request.isolationMode());
        if (entity.getId() == null) entity.setIsolationMode("SHARED_SCHEMA");
        if (request.expireAt() != null && !request.expireAt().isBlank()) {
            entity.setExpireAt(parseDateTime(request.expireAt()));
        } else if (entity.getId() == null) {
            // Default 365 days for new tenant
            entity.setExpireAt(LocalDateTime.now().plusDays(365));
        }
        entity.setContactName(request.contactName());
        entity.setContactMobile(request.contactMobile());
        entity.setContactEmail(request.contactEmail());
        entity.setRemark(request.remark());
    }

    private LocalDateTime parseDateTime(String text) {
        try {
            if (text.length() == 10) {
                return LocalDateTime.parse(text + "T23:59:59");
            }
            if (text.contains(" ")) {
                return LocalDateTime.parse(text.replace(" ", "T"));
            }
            return LocalDateTime.parse(text);
        } catch (java.time.DateTimeException e) {
            throw new BizException("TENANT_EXPIRY_INVALID", "到期时间无效，请重新选择");
        }
    }

    private TenantMapper requiredMapper() {
        TenantMapper tenantMapper = tenantMapperProvider.getIfAvailable();
        if (tenantMapper == null) {
            throw new BizException("DB_PROFILE_REQUIRED", "Write operations require the db profile and MySQL connection");
        }
        return tenantMapper;
    }
}
