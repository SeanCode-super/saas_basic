package com.saasbasics.platform.modules.ai.infrastructure.tools;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.crm.CustomerPrivacyExtension;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.api.ToolRiskLevel;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * 只读检索 CRM 客户、线索与商机概览（租户隔离且脱敏手机号）。
 */
@Component
public class PlatformCrmCustomerSearchTool implements AiToolHandler {

    private final ObjectProvider<CustomerPrivacyExtension> customerPrivacy;
    private final ObjectMapper objectMapper;

    public PlatformCrmCustomerSearchTool(ObjectProvider<CustomerPrivacyExtension> customerPrivacy, ObjectMapper objectMapper) {
        this.customerPrivacy = customerPrivacy;
        this.objectMapper = objectMapper;
    }

    @Override
    public String toolCode() {
        return "platform.crm.customer.search";
    }

    @Override
    public String toolName() {
        return "CRM 客户与商机检索";
    }

    @Override
    public String description() {
        return "按关键词检索可见的 CRM 客户，返回脱敏号码与等级分布，不含仅共享摘要的客户";
    }

    @Override
    public String permissionCode() {
        return "crm:customer:query";
    }

    @Override
    public ToolRiskLevel riskLevel() {
        return ToolRiskLevel.READ_ONLY;
    }

    @Override
    public String inputSchemaJson() {
        return "{\"type\":\"object\",\"properties\":{\"keyword\":{\"type\":\"string\",\"description\":\"客户姓名/行业/负责人关键词\"},\"limit\":{\"type\":\"integer\",\"default\":10}}}";
    }

    @Override
    public AiToolExecutionResult execute(Long tenantId, Long userId, Map<String, Object> arguments) {
        try {
            String keyword = arguments != null && arguments.get("keyword") != null
                    ? String.valueOf(arguments.get("keyword")).trim() : "";
            int limit = 10;
            if (arguments != null && arguments.get("limit") instanceof Number n) {
                limit = Math.min(Math.max(1, n.intValue()), 25);
            }

            var protection = customerPrivacy.getIfAvailable();
            if (protection == null) {
                return AiToolExecutionResult.error("无法核实客户隐私范围，已停止检索");
            }
            var directory = protection.searchVisibleCustomers(tenantId, userId, keyword, limit);

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("keyword", directory.customers().isEmpty() ? "" : keyword);
            payload.put("totalCustomers", directory.totalCustomers());
            payload.put("poolCustomers", directory.poolCustomers());
            payload.put("levelDistribution", directory.levelDistribution());
            payload.put("customers", directory.customers());

            String summary = String.format(
                    "检索到 CRM 客户 %d 条（当前可见 %d 位客户，其中公海池 %d 位）",
                    directory.customers().size(), directory.totalCustomers(), directory.poolCustomers()
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("检索 CRM 客户失败，请稍后重试");
        }
    }
}
