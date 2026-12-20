package com.saasbasics.platform.modules.ai.infrastructure.tools;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.api.ToolRiskLevel;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 只读检索 CRM 客户、线索与商机概览（租户隔离且脱敏手机号）。
 */
@Component
public class PlatformCrmCustomerSearchTool implements AiToolHandler {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public PlatformCrmCustomerSearchTool(JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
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
        return "按关键词、等级或状态检索租户内 CRM 客户档案与商机漏斗统计（自动脱敏手机号）";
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

            List<Object> params = new ArrayList<>();
            StringBuilder sql = new StringBuilder("""
                    SELECT id, customer_code, name, industry, level, source,
                           CASE WHEN mobile IS NOT NULL AND CHAR_LENGTH(mobile) >= 7
                                THEN CONCAT(LEFT(mobile, 3), '****', RIGHT(mobile, 4))
                                ELSE mobile END AS mobile_masked,
                           deal_status, is_pool, owner_user_name, created_at
                    FROM crm_customer
                    WHERE tenant_id = ? AND deleted = 0
                    """);
            params.add(tenantId);
            if (!keyword.isEmpty()) {
                sql.append(" AND (name LIKE ? OR industry LIKE ? OR owner_user_name LIKE ? OR customer_code LIKE ?)");
                String like = "%" + keyword + "%";
                params.add(like);
                params.add(like);
                params.add(like);
                params.add(like);
            }
            sql.append(" ORDER BY id DESC LIMIT ?");
            params.add(limit);

            List<Map<String, Object>> customers = jdbcTemplate.queryForList(sql.toString(), params.toArray());
            List<Map<String, Object>> levelStats = jdbcTemplate.queryForList("""
                    SELECT COALESCE(NULLIF(level, ''), '未分级') AS level, COUNT(*) AS cnt
                    FROM crm_customer WHERE tenant_id = ? AND deleted = 0
                    GROUP BY COALESCE(NULLIF(level, ''), '未分级') ORDER BY cnt DESC
                    """, tenantId);
            Long totalCustomers = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM crm_customer WHERE tenant_id = ? AND deleted = 0", Long.class, tenantId);
            Long poolCustomers = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM crm_customer WHERE tenant_id = ? AND deleted = 0 AND is_pool = 1", Long.class, tenantId);

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("keyword", keyword);
            payload.put("totalCustomers", totalCustomers != null ? totalCustomers : 0L);
            payload.put("poolCustomers", poolCustomers != null ? poolCustomers : 0L);
            payload.put("levelDistribution", levelStats);
            payload.put("customers", customers);

            String summary = String.format(
                    "检索到 CRM 客户 %d 条（租户累计 %d 位客户，其中公海池 %d 位）",
                    customers.size(),
                    totalCustomers != null ? totalCustomers : 0L,
                    poolCustomers != null ? poolCustomers : 0L
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("检索 CRM 客户失败: " + e.getMessage());
        }
    }
}
