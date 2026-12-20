package com.saasbasics.platform.modules.ai.infrastructure.tools;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.api.ToolRiskLevel;
import com.saasbasics.platform.modules.ai.application.dto.AiCommandDtos.Nl2SqlQueryRequest;
import com.saasbasics.platform.modules.ai.application.dto.AiCommandDtos.Nl2SqlQueryResponse;
import com.saasbasics.platform.modules.ai.application.service.Nl2SqlService;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 统一自然语言取数 (NL2SQL / ChatBI) 工具，返回结构化明细、洞察结论与 ECharts 图表建议。
 */
@Component
public class PlatformNl2SqlTool implements AiToolHandler {

    private final Nl2SqlService nl2SqlService;
    private final ObjectMapper objectMapper;

    public PlatformNl2SqlTool(Nl2SqlService nl2SqlService, ObjectMapper objectMapper) {
        this.nl2SqlService = nl2SqlService;
        this.objectMapper = objectMapper;
    }

    @Override
    public String toolCode() {
        return "platform.data.nl2sql";
    }

    @Override
    public String toolName() {
        return "ChatBI 自然语言问数分析";
    }

    @Override
    public String description() {
        return "将自然语言经营问题转为安全只读 SQL 执行，自动叠加租户与行级数据权限隔离，返回明细数据、统计洞察与可视化图表配置";
    }

    @Override
    public String permissionCode() {
        return "system:config:query";
    }

    @Override
    public ToolRiskLevel riskLevel() {
        return ToolRiskLevel.READ_ONLY;
    }

    @Override
    public String inputSchemaJson() {
        return "{\"type\":\"object\",\"properties\":{\"question\":{\"type\":\"string\",\"description\":\"自然语言统计分析问题\"},\"maxRows\":{\"type\":\"integer\",\"default\":30}},\"required\":[\"question\"]}";
    }

    @Override
    public AiToolExecutionResult execute(Long tenantId, Long userId, Map<String, Object> arguments) {
        try {
            String question = arguments != null && arguments.get("question") != null
                    ? String.valueOf(arguments.get("question")).trim() : "";
            int maxRows = 30;
            if (arguments != null && arguments.get("maxRows") instanceof Number n) {
                maxRows = Math.min(Math.max(1, n.intValue()), 100);
            }
            if (question.isEmpty()) {
                return AiToolExecutionResult.error("问数问题不能为空");
            }
            Nl2SqlQueryResponse resp = nl2SqlService.executeNaturalQuery(new Nl2SqlQueryRequest(question, null, maxRows));
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("question", resp.question());
            payload.put("sql", resp.sql());
            payload.put("rowCount", resp.rowCount());
            payload.put("columns", resp.columns());
            payload.put("columnLabels", resp.columnLabels());
            payload.put("rows", resp.rows());
            payload.put("recommendedChartType", resp.recommendedChartType());
            payload.put("chartTitle", resp.chartTitle());
            payload.put("chartXAxis", resp.chartXAxis());
            payload.put("chartSeriesField", resp.chartSeriesField());
            payload.put("insights", resp.insights());
            payload.put("followUps", resp.followUpSuggestions());
            String summary = String.format(
                    "ChatBI 执行完成：命中 %d 行数据，推荐 %s 图表（%s）",
                    resp.rowCount(),
                    resp.recommendedChartType(),
                    resp.chartTitle() != null ? resp.chartTitle() : "数据统计"
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("ChatBI 问数执行失败: " + e.getMessage());
        }
    }
}
