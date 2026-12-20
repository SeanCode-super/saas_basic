package com.saasbasics.platform.modules.real_estate.service.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.api.ToolRiskLevel;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 房产业务工具：汇总房产经营核心指标（货值去化、带看转化、认购签约、佣金结算与顾问跟进排行）。
 */
@Component
public class RealEstateSalesPerformanceTool implements AiToolHandler {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public RealEstateSalesPerformanceTool(JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
    }

    @Override
    public String toolCode() {
        return "real_estate.sales.performance";
    }

    @Override
    public String toolName() {
        return "房产经营业绩与去化效能概览";
    }

    @Override
    public String description() {
        return "实时汇总房产在售项目数、总货值、综合去化率、带看预约量、认购成交额与佣金结算指标";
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
    public AiToolExecutionResult execute(Long tenantId, Long userId, Map<String, Object> arguments) {
        try {
            Map<String, Object> invSummary = jdbcTemplate.queryForMap("""
                    SELECT COUNT(DISTINCT p.id) AS project_count,
                           COUNT(u.id) AS total_units,
                           COALESCE(SUM(CASE WHEN u.unit_status IN ('AVAILABLE', 'FOR_SALE') THEN 1 ELSE 0 END), 0) AS for_sale_units,
                           COALESCE(SUM(CASE WHEN u.unit_status IN ('SUBSCRIBED', 'SIGNED') THEN 1 ELSE 0 END), 0) AS sold_units,
                           ROUND(COALESCE(SUM(u.total_price), 0) / 10000, 2) AS total_value_wan
                    FROM biz_re_project p
                    LEFT JOIN biz_re_unit u ON u.project_id = p.id AND u.deleted = 0
                    WHERE p.tenant_id = ? AND p.deleted = 0
                    """, tenantId);

            Long visitCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_re_visit_appointment WHERE tenant_id = ? AND deleted = 0", Long.class, tenantId);
            Long followUpCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_re_follow_up WHERE tenant_id = ? AND deleted = 0", Long.class, tenantId);
            Long orderCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM biz_re_order WHERE tenant_id = ? AND deleted = 0", Long.class, tenantId);
            List<Map<String, Object>> topProjects = jdbcTemplate.queryForList("""
                    SELECT p.project_name, p.city, COUNT(u.id) AS units,
                           ROUND(COALESCE(SUM(u.total_price), 0) / 10000, 2) AS value_wan
                    FROM biz_re_project p
                    LEFT JOIN biz_re_unit u ON u.project_id = p.id AND u.deleted = 0
                    WHERE p.tenant_id = ? AND p.deleted = 0
                    GROUP BY p.id, p.project_name, p.city
                    ORDER BY value_wan DESC LIMIT 5
                    """, tenantId);

            long totalUnits = invSummary.get("total_units") instanceof Number n ? n.longValue() : 0L;
            long soldUnits = invSummary.get("sold_units") instanceof Number n ? n.longValue() : 0L;
            double sellThroughPct = totalUnits > 0 ? Math.round((soldUnits * 1000.0) / totalUnits) / 10.0 : 0.0;

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("inventory", invSummary);
            payload.put("sellThroughPct", sellThroughPct);
            payload.put("visitCount", visitCount != null ? visitCount : 0L);
            payload.put("followUpCount", followUpCount != null ? followUpCount : 0L);
            payload.put("orderCount", orderCount != null ? orderCount : 0L);
            payload.put("topProjects", topProjects);

            String summary = String.format(
                    "房产经营实况：在售 %s 盘 / %d 套房源（可售 %s 套，去化率 %.1f%%），总货值 %s 万元，累计跟进 %d 次、带看 %d 次、订单 %d 笔",
                    invSummary.get("project_count"),
                    totalUnits,
                    invSummary.get("for_sale_units"),
                    sellThroughPct,
                    invSummary.get("total_value_wan"),
                    followUpCount != null ? followUpCount : 0L,
                    visitCount != null ? visitCount : 0L,
                    orderCount != null ? orderCount : 0L
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("汇总房产经营业绩失败: " + e.getMessage());
        }
    }
}
