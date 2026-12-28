package com.saasbasics.platform.modules.real_estate.service.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.api.ToolRiskLevel;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import com.saasbasics.platform.modules.real_estate.mapper.ReAiReportMapper;
import org.springframework.stereotype.Component;

/**
 * 房产业务工具：检索购房客户与家庭机会、意向等级、预算区间、公海保护期与最近跟进。
 */
@Component
public class RealEstateCustomerLookupTool implements AiToolHandler {

    private final ReAiReportMapper reports;
    private final ObjectMapper objectMapper;

    public RealEstateCustomerLookupTool(ReAiReportMapper reports, ObjectMapper objectMapper) {
        this.reports = reports;
        this.objectMapper = objectMapper;
    }

    @Override
    public String toolCode() {
        return "real_estate.customer.lookup";
    }

    @Override
    public String toolName() {
        return "房产购房客户与机会检索";
    }

    @Override
    public String description() {
        return "检索房产购房客户机会的预算区间、意向等级、购房阻力、跟进顾问与公海状态，辅助战前准备与跟进决策";
    }

    @Override
    public String permissionCode() {
        return "biz_real_estate:query";
    }

    @Override
    public ToolRiskLevel riskLevel() {
        return ToolRiskLevel.READ_ONLY;
    }

    @Override
    public String inputSchemaJson() {
        return "{\"type\":\"object\",\"properties\":{\"keyword\":{\"type\":\"string\",\"description\":\"客户称呼、需求标题或顾问姓名\"},\"intentLevel\":{\"type\":\"string\",\"description\":\"HIGH / MEDIUM / LOW\"},\"limit\":{\"type\":\"integer\",\"default\":10}}}";
    }

    @Override
    public AiToolExecutionResult execute(Long tenantId, Long userId, Map<String, Object> arguments) {
        if (tenantId == null || tenantId <= 0 || userId == null || userId <= 0) {
            return AiToolExecutionResult.error("请先确认当前空间和账号");
        }
        try {
            String keyword = arguments != null && arguments.get("keyword") != null ? String.valueOf(arguments.get("keyword")).trim() : "";
            String intent = arguments != null && arguments.get("intentLevel") != null ? String.valueOf(arguments.get("intentLevel")).trim() : "";
            int limit = 10;
            if (arguments != null && arguments.get("limit") instanceof Number n) {
                limit = Math.min(Math.max(1, n.intValue()), 25);
            }

            Integer minimum = null;
            Integer maximum = null;
            switch (intent.toUpperCase(java.util.Locale.ROOT)) {
                case "HIGH" -> minimum = 4;
                case "MEDIUM" -> minimum = maximum = 3;
                case "LOW" -> maximum = 2;
                case "" -> { }
                default -> {
                    try {
                        minimum = maximum = Integer.valueOf(intent);
                    } catch (NumberFormatException ignored) {
                        // Unsupported intent labels leave the search unrestricted by intent.
                    }
                }
            }
            var query = new ReAiReportMapper.CustomerQuery(tenantId,
                    keyword.isBlank() ? null : "%" + keyword + "%", minimum, maximum, limit);
            List<Map<String, Object>> opportunities = reports.customers(query);
            var counts = reports.customerCounts(tenantId);

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("totalOpportunities", counts.total());
            payload.put("highIntentCount", counts.highIntent());
            payload.put("poolCount", counts.inPool());
            payload.put("items", opportunities);

            String summary = String.format(
                    "检索到购房客户机会 %d 条（有权查看 %d 条，其中高意向 %d 条、公海待接 %d 条）",
                    opportunities.size(),
                    counts.total(),
                    counts.highIntent(),
                    counts.inPool()
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("检索房产购房客户失败，请稍后重试");
        }
    }
}
