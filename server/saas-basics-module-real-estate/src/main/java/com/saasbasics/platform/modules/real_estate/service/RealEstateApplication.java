package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantApplication;
import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.modules.real_estate.entity.ReTenantConfigEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReTenantConfigMapper;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * 天枢房地产销售平台一等原生应用注册器（A02）。
 */
@Component
public class RealEstateApplication implements TenantApplication {

    public static final String APP_CODE = "real_estate";

    private final ObjectProvider<ReTenantConfigMapper> tenantConfigMapperProvider;
    private final ObjectProvider<TenantFeatureProvider> tenantFeatureProvider;

    public RealEstateApplication(ObjectProvider<ReTenantConfigMapper> tenantConfigMapperProvider,
                                 ObjectProvider<TenantFeatureProvider> tenantFeatureProvider) {
        this.tenantConfigMapperProvider = tenantConfigMapperProvider;
        this.tenantFeatureProvider = tenantFeatureProvider;
    }

    @Override
    public String code() {
        return APP_CODE;
    }

    @Override
    public String name() {
        return "房地产销售平台";
    }

    @Override
    public String description() {
        return "新房自销、代理案场与门店联卖全链路平台（家庭与购房机会、加密查重、隐私裁剪与双端工作台）";
    }

    @Override
    public String componentPath() {
        return "@/views/real_estate/RealEstateView.vue";
    }

    @Override
    public int latestRevision() {
        return 3;
    }

    @Override
    public List<MenuItem> subMenus() {
        return RealEstateNavigation.ROOT.items();
    }

    @Override
    public MenuRoot menuRoot() {
        return RealEstateNavigation.ROOT;
    }

    @Override
    public List<Endpoint> endpoints() {
        return RealEstateNavigation.ENDPOINTS;
    }

    @Override
    public List<WorkspaceField> workspaceFields(int revision) {
        return List.of(
                new WorkspaceField("opportunityCode", "机会编号", "text", true),
                new WorkspaceField("title", "购房机会", "text", true),
                new WorkspaceField("stage", "阶段", "text", true),
                new WorkspaceField("budgetMax", "预算上限", "number", false)
        );
    }

    @Override
    public void migrate(long tenantId, int revision) {
        TenantFeatureProvider featureProvider = tenantFeatureProvider.getIfAvailable();
        if (featureProvider != null && !featureProvider.hasFeature(tenantId, "crm")) {
            throw new BizException("CRM_FEATURE_REQUIRED", "开通房地产销售平台前须先具备 CRM 基础许可");
        }
        ReTenantConfigMapper mapper = tenantConfigMapperProvider.getIfAvailable();
        if (mapper == null) {
            return;
        }
        ReTenantConfigEntity existing = mapper.selectOne(new LambdaQueryWrapper<ReTenantConfigEntity>()
                .eq(ReTenantConfigEntity::getTenantId, tenantId)
                .eq(ReTenantConfigEntity::getDeleted, 0)
                .last("LIMIT 1"));
        if (existing == null) {
            AuthPrincipal principal = AuthContext.get();
            Long actorId = principal != null && principal.userId() != null ? principal.userId() : 1L;
            ReTenantConfigEntity cfg = new ReTenantConfigEntity();
            cfg.setTenantId(tenantId);
            cfg.setDefaultPoolProtectDays(15);
            cfg.setPlainPhoneDailyLimit(50);
            cfg.setPlainPhoneHourlyLimit(20);
            cfg.setSummaryRequiredFieldsJson("[\"stage\",\"nextActionDueAt\",\"ownerUserName\"]");
            cfg.setRequireConsentBeforeContact(1);
            cfg.setConfigVersion(1);
            cfg.setCreatedAt(LocalDateTime.now());
            cfg.setCreatedBy(actorId);
            cfg.setUpdatedAt(LocalDateTime.now());
            cfg.setUpdatedBy(actorId);
            cfg.setDeleted(0);
            mapper.insert(cfg);
        }
    }
}
