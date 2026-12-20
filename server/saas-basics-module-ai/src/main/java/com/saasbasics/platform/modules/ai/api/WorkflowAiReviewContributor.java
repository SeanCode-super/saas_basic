package com.saasbasics.platform.modules.ai.api;

import java.util.List;
import java.util.Map;

/**
 * 业务模块向「审批流嵌入式 AI 审单风控」贡献领域合规校验项与建议评语的 SPI 接口。
 */
public interface WorkflowAiReviewContributor {

    record ReviewCheckItem(
            String code,
            String title,
            String status,
            String detail
    ) {}

    record ReviewContribution(
            List<ReviewCheckItem> checkItems,
            List<String> riskSignals,
            String domainContextSummary
    ) {}

    /**
     * 判断当前审批单是否适用本领域规则，并返回检查明细与风险信号。
     */
    ReviewContribution review(
            Long tenantId,
            Long instanceId,
            String processCode,
            String processName,
            String title,
            String initiatorName,
            Map<String, Object> formData
    );
}
