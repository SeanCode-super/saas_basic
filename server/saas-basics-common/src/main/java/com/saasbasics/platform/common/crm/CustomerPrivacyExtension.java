package com.saasbasics.platform.common.crm;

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

    /**
     * 判断当前查看者对目标 CRM 商机（映射行业购房机会）是否仅具备“仅摘要”视角。
     */
    boolean isBusinessSummaryOnlyForViewer(Long tenantId, Long businessId, Long viewerUserId);

    /**
     * 判断当前查看者对目标跟进主体（CUSTOMER/BUSINESS）是否被禁止查看私密跟进明细。
     */
    boolean hidesFollowUpsForViewer(Long tenantId, String bizType, Long bizId, Long viewerUserId);
}
