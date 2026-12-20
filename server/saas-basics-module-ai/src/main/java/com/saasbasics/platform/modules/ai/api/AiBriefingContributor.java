package com.saasbasics.platform.modules.ai.api;

import java.util.List;
import java.util.Map;

/**
 * 业务模块向「千人千面主动 AI 行动简报」贡献角色专属指标、风险预警与一键可执行行动卡的 SPI 接口。
 */
public interface AiBriefingContributor {

    record BriefingMetric(
            String key,
            String label,
            String value,
            String subText,
            String tone
    ) {}

    record BriefingActionCard(
            String id,
            String priority,
            String category,
            String title,
            String reason,
            String primaryActionLabel,
            String routePath,
            String mobileRoutePath,
            String aiPrompt,
            Map<String, Object> metadata
    ) {}

    record BriefingContribution(
            String domainCode,
            String domainTitle,
            String headline,
            List<BriefingMetric> metrics,
            List<BriefingActionCard> actionCards
    ) {}

    /**
     * 按租户、用户及角色集合生成该业务域的主动简报贡献。
     */
    BriefingContribution contribute(Long tenantId, Long userId, String username, List<String> roleCodes, List<String> permissions);
}
