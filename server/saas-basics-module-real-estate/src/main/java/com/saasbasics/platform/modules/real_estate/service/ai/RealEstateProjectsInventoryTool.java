package com.saasbasics.platform.modules.real_estate.service.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.api.ToolRiskLevel;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 房产业务工具：查询在售楼盘、城市分布、可售房源余量与货值总览。
 */
@Component
public class RealEstateProjectsInventoryTool implements AiToolHandler {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public RealEstateProjectsInventoryTool(JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
    }

    @Override
    public String toolCode() {
        return "real_estate.projects.inventory";
    }

    @Override
    public String toolName() {
        return "房产在售楼盘与房源库存查询";
    }

    @Override
    public String description() {
        return "按城市或关键词检索房产在售项目、房源总套数、可售余量、均价与货值规模，用于客户推荐、库存预警与经营诊断";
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
        return "{\"type\":\"object\",\"properties\":{\"city\":{\"type\":\"string\",\"description\":\"城市过滤，如 北京市/秦皇岛市\"},\"keyword\":{\"type\":\"string\",\"description\":\"楼盘名称或板块关键词\"},\"maxBudgetWan\":{\"type\":\"number\",\"description\":\"客户最高预算（万元）\"}}}";
    }

    @Override
    public AiToolExecutionResult execute(Long tenantId, Long userId, Map<String, Object> arguments) {
        try {
            String city = arguments != null && arguments.get("city") != null ? String.valueOf(arguments.get("city")).trim() : "";
            String keyword = arguments != null && arguments.get("keyword") != null ? String.valueOf(arguments.get("keyword")).trim() : "";
            BigDecimal maxBudgetWan = null;
            if (arguments != null && arguments.get("maxBudgetWan") instanceof Number n) {
                maxBudgetWan = BigDecimal.valueOf(n.doubleValue());
            }

            List<Object> params = new ArrayList<>();
            StringBuilder sql = new StringBuilder("""
                    SELECT p.id, p.project_code, p.project_name, p.city, p.district, p.sale_mode, p.sale_status,
                           COUNT(u.id) AS total_units,
                           SUM(CASE WHEN u.unit_status IN ('AVAILABLE', 'FOR_SALE') THEN 1 ELSE 0 END) AS for_sale_units,
                           SUM(CASE WHEN u.unit_status IN ('SUBSCRIBED', 'SIGNED') THEN 1 ELSE 0 END) AS sold_units,
                           ROUND(MIN(u.total_price) / 10000, 2) AS min_price_wan,
                           ROUND(MAX(u.total_price) / 10000, 2) AS max_price_wan,
                           ROUND(COALESCE(SUM(u.total_price), 0) / 10000, 2) AS total_value_wan
                    FROM biz_re_project p
                    LEFT JOIN biz_re_unit u ON u.project_id = p.id AND u.deleted = 0
                    WHERE p.tenant_id = ? AND p.deleted = 0
                    """);
            params.add(tenantId);
            if (!city.isEmpty()) {
                sql.append(" AND p.city LIKE ?");
                params.add("%" + city + "%");
            }
            if (!keyword.isEmpty()) {
                sql.append(" AND (p.project_name LIKE ? OR p.district LIKE ? OR p.address LIKE ?)");
                String like = "%" + keyword + "%";
                params.add(like);
                params.add(like);
                params.add(like);
            }
            sql.append(" GROUP BY p.id, p.project_code, p.project_name, p.city, p.district, p.sale_mode, p.sale_status");
            if (maxBudgetWan != null && maxBudgetWan.compareTo(BigDecimal.ZERO) > 0) {
                sql.append(" HAVING MIN(u.total_price) <= ?");
                params.add(maxBudgetWan.multiply(BigDecimal.valueOf(10000)));
            }
            sql.append(" ORDER BY total_value_wan DESC LIMIT 20");

            List<Map<String, Object>> projects = jdbcTemplate.queryForList(sql.toString(), params.toArray());
            long totalUnits = 0;
            long forSaleUnits = 0;
            BigDecimal totalValueWan = BigDecimal.ZERO;
            for (Map<String, Object> row : projects) {
                totalUnits += row.get("total_units") instanceof Number n ? n.longValue() : 0L;
                forSaleUnits += row.get("for_sale_units") instanceof Number n ? n.longValue() : 0L;
                if (row.get("total_value_wan") instanceof Number n) {
                    totalValueWan = totalValueWan.add(BigDecimal.valueOf(n.doubleValue()));
                }
            }

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("projectCount", projects.size());
            payload.put("totalUnits", totalUnits);
            payload.put("forSaleUnits", forSaleUnits);
            payload.put("totalValueWan", totalValueWan.setScale(2, RoundingMode.HALF_UP));
            payload.put("projects", projects);

            String summary = String.format(
                    "命中 %d 个在售楼盘，总房源 %d 套（可售 %d 套），合计货值 %.2f 万元",
                    projects.size(), totalUnits, forSaleUnits, totalValueWan.doubleValue()
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("查询房产在售项目库存失败: " + e.getMessage());
        }
    }
}
