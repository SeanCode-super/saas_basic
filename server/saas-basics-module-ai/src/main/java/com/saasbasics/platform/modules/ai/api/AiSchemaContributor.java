package com.saasbasics.platform.modules.ai.api;

import com.saasbasics.platform.modules.ai.application.dto.AiCommandDtos.Nl2SqlSchemaTableDTO;
import java.util.List;
import java.util.Optional;

/**
 * 业务扩展模块向平台 ChatBI (NL2SQL) 引擎动态注册受控数据表、启发式语义路由与推荐问数的 SPI 接口。
 */
public interface AiSchemaContributor {

    record HeuristicSqlPlan(
            String sql,
            String chartType,
            String chartTitle,
            String xAxisField,
            String seriesField,
            List<String> insights,
            List<String> followUps
    ) {}

    /**
     * 返回当前租户下允许 NL2SQL 引擎查询的扩展表结构清单。
     */
    List<Nl2SqlSchemaTableDTO> contributeSchemas(Long tenantId);

    /**
     * 返回面向当前业务域的推荐自然语言问数示例。
     */
    default List<String> contributeQuickPrompts(Long tenantId) {
        return List.of();
    }

    /**
     * 当大模型未连通或降级为语义引擎时，匹配当前业务域的精准 SQL 分析方案。
     */
    default Optional<HeuristicSqlPlan> matchHeuristicPlan(String question, Long tenantId, int maxRows) {
        return Optional.empty();
    }
}
