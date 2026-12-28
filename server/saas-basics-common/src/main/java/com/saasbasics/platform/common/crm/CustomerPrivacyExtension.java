package com.saasbasics.platform.common.crm;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 通用 CRM 与行业扩展之间的隐私及机会流转协作 SPI。
 * 保持核心集成模块不反向依赖具体行业模块。
 */
public interface CustomerPrivacyExtension {

    /**
     * 判断客户是否存在活跃的行业机会，从而阻止旧 CRM 客户级整户退回公海操作。
     */
    boolean blocksWholeCustomerReturnToPool(Long tenantId, Long customerId);

    default boolean crmWorkspaceEnabled() { return false; }

    default Long linkedOpportunityId(Long tenantId, Long businessId) { return null; }

    record Activity(Long id, Long businessId, String source, String content, String actor,
                    java.time.LocalDateTime occurredAt) {}

    default java.util.List<Activity> customerActivities(long tenantId, java.util.List<Long> visibleBusinesses, long limit) {
        return java.util.List.of();
    }

    /**
     * 判断当前查看者对目标客户是否仅具备“仅摘要”私密视角（需裁剪敏感字段并在敏感检索中排除）。
     */
    boolean isSummaryOnlyForViewer(Long tenantId, Long customerId, Long viewerUserId);

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    record CustomerSummary(Long id, String customerCode, String name, String industry, String level, String source,
                           String mobileMasked, Integer dealStatus, Integer isPool, String ownerUserName,
                           LocalDateTime createdAt) {}

    record CustomerLevel(String level, long cnt) {}

    record CustomerDirectory(List<CustomerSummary> customers, List<CustomerLevel> levelDistribution,
                             long totalCustomers, long poolCustomers) {}

    /**
     * 助手只读取可见且非仅摘要的客户。检索、分页与聚合前必须执行同一隐私判断。
     * 未支持集合查询的扩展拒绝调用，不允许回退至未保护的 CRM 查询。
     */
    default CustomerDirectory searchVisibleCustomers(Long tenantId, Long viewerUserId, String keyword, int limit) {
        throw new UnsupportedOperationException("客户隐私检索不可用");
    }

    default long countVisiblePoolCustomers(Long tenantId, Long viewerUserId) {
        throw new UnsupportedOperationException("客户隐私统计不可用");
    }

    /**
     * 判断当前查看者对目标 CRM 商机（映射行业购房机会）是否仅具备“仅摘要”视角。
     */
    boolean isBusinessSummaryOnlyForViewer(Long tenantId, Long businessId, Long viewerUserId);

    /**
     * 判断当前查看者对目标跟进主体（CUSTOMER/BUSINESS）是否被禁止查看私密跟进明细。
     */
    boolean hidesFollowUpsForViewer(Long tenantId, String bizType, Long bizId, Long viewerUserId);
}
