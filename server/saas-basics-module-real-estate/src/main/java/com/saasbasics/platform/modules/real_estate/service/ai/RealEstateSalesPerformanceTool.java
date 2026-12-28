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
 * 房产业务工具：汇总房产经营核心指标（货值去化、带看转化、认购签约、佣金结算与顾问跟进排行）。
 */
@Component
public class RealEstateSalesPerformanceTool implements AiToolHandler {

    private final ReAiReportMapper reports;
    private final ObjectMapper objectMapper;

    public RealEstateSalesPerformanceTool(ReAiReportMapper reports, ObjectMapper objectMapper) {
        this.reports = reports;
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
        if (tenantId == null || tenantId <= 0 || userId == null || userId <= 0) {
            return AiToolExecutionResult.error("请先确认当前空间和账号");
        }
        try {
            Map<String, Object> invSummary = reports.inventory(tenantId);
            long visitCount = reports.visits(tenantId, false);
            long followUpCount = reports.followUps(tenantId);
            long orderCount = reports.orders(tenantId);
            List<Map<String, Object>> topProjects = reports.topProjects(tenantId);

            long totalUnits = invSummary.get("total_units") instanceof Number n ? n.longValue() : 0L;
            long soldUnits = invSummary.get("sold_units") instanceof Number n ? n.longValue() : 0L;
            double sellThroughPct = totalUnits > 0 ? Math.round((soldUnits * 1000.0) / totalUnits) / 10.0 : 0.0;

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("inventory", invSummary);
            payload.put("sellThroughPct", sellThroughPct);
            payload.put("visitCount", visitCount);
            payload.put("followUpCount", followUpCount);
            payload.put("orderCount", orderCount);
            payload.put("topProjects", topProjects);

            String summary = String.format(
                    "房产经营实况：在售 %s 盘 / %d 套房源（可售 %s 套，去化率 %.1f%%），总货值 %s 万元，累计跟进 %d 次、带看 %d 次、订单 %d 笔",
                    invSummary.get("project_count"),
                    totalUnits,
                    invSummary.get("for_sale_units"),
                    sellThroughPct,
                    invSummary.get("total_value_wan"),
                    followUpCount,
                    visitCount,
                    orderCount
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("汇总房产经营业绩失败，请稍后重试");
        }
    }
}
