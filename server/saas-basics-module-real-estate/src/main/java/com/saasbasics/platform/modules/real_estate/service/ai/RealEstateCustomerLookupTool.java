package com.saasbasics.platform.modules.real_estate.service.ai;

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
 * 房产业务工具：检索购房客户与家庭机会、意向等级、预算区间、公海保护期与最近跟进。
 */
@Component
public class RealEstateCustomerLookupTool implements AiToolHandler {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public RealEstateCustomerLookupTool(JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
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
        try {
            String keyword = arguments != null && arguments.get("keyword") != null ? String.valueOf(arguments.get("keyword")).trim() : "";
            String intent = arguments != null && arguments.get("intentLevel") != null ? String.valueOf(arguments.get("intentLevel")).trim() : "";
            int limit = 10;
            if (arguments != null && arguments.get("limit") instanceof Number n) {
                limit = Math.min(Math.max(1, n.intValue()), 25);
            }

            List<Object> params = new ArrayList<>();
            StringBuilder sql = new StringBuilder("""
                    SELECT id, opportunity_code, title, owner_user_name, stage, intent_level,
                           in_pool, budget_min, budget_max, purpose, blockers_text, next_action,
                           protection_until, updated_at
                    FROM biz_re_opportunity
                    WHERE tenant_id = ? AND deleted = 0
                    """);
            params.add(tenantId);
            if (!keyword.isEmpty()) {
                sql.append(" AND (title LIKE ? OR owner_user_name LIKE ? OR opportunity_code LIKE ? OR blockers_text LIKE ?)");
                String like = "%" + keyword + "%";
                params.add(like);
                params.add(like);
                params.add(like);
                params.add(like);
            }
            if (!intent.isEmpty()) {
                String normalized = intent.toUpperCase();
                if ("HIGH".equals(normalized)) {
                    sql.append(" AND intent_level >= 4");
                } else if ("MEDIUM".equals(normalized)) {
                    sql.append(" AND intent_level = 3");
                } else if ("LOW".equals(normalized)) {
                    sql.append(" AND intent_level <= 2");
                } else {
                    try {
                        int lvl = Integer.parseInt(normalized);
                        sql.append(" AND intent_level = ?");
                        params.add(lvl);
                    } catch (NumberFormatException ignored) {
                        // ignore unrecognized intent filter
                    }
                }
            }
            sql.append(" ORDER BY intent_level DESC, updated_at DESC LIMIT ?");
            params.add(limit);

            List<Map<String, Object>> opportunities = jdbcTemplate.queryForList(sql.toString(), params.toArray());
            Long totalOpps = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id = ? AND deleted = 0", Long.class, tenantId);
            Long highIntent = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id = ? AND deleted = 0 AND in_pool = 0 AND intent_level >= 4", Long.class, tenantId);
            Long poolCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id = ? AND deleted = 0 AND in_pool = 1", Long.class, tenantId);

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("totalOpportunities", totalOpps != null ? totalOpps : 0L);
            payload.put("highIntentCount", highIntent != null ? highIntent : 0L);
            payload.put("poolCount", poolCount != null ? poolCount : 0L);
            payload.put("items", opportunities);

            String summary = String.format(
                    "检索到购房客户机会 %d 条（全库 %d 条，其中高意向 %d 条、公海待接 %d 条）",
                    opportunities.size(),
                    totalOpps != null ? totalOpps : 0L,
                    highIntent != null ? highIntent : 0L,
                    poolCount != null ? poolCount : 0L
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("检索房产购房客户失败: " + e.getMessage());
        }
    }
}
