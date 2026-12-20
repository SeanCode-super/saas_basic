package com.saasbasics.platform.modules.ai.infrastructure.tools;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.api.ToolRiskLevel;
import com.saasbasics.platform.modules.ai.application.dto.AiPlatformDtos.KnowledgeCitationDTO;
import com.saasbasics.platform.modules.ai.application.service.KnowledgeRagService;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 企业 RAG 知识库混合检索工具（带原文片段与可溯源引用编号）。
 */
@Component
public class PlatformKnowledgeSearchTool implements AiToolHandler {

    private final KnowledgeRagService knowledgeRagService;
    private final ObjectMapper objectMapper;

    public PlatformKnowledgeSearchTool(KnowledgeRagService knowledgeRagService, ObjectMapper objectMapper) {
        this.knowledgeRagService = knowledgeRagService;
        this.objectMapper = objectMapper;
    }

    @Override
    public String toolCode() {
        return "platform.knowledge.search";
    }

    @Override
    public String toolName() {
        return "企业知识库 RAG 检索";
    }

    @Override
    public String description() {
        return "基于混合向量与关键词检索企业知识库中的规章制度、政策文档、业务 SOP 与话术标准，返回带溯源角标的原文片段";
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
        return "{\"type\":\"object\",\"properties\":{\"query\":{\"type\":\"string\",\"description\":\"检索问题或关键词\"},\"topK\":{\"type\":\"integer\",\"default\":4}},\"required\":[\"query\"]}";
    }

    @Override
    public AiToolExecutionResult execute(Long tenantId, Long userId, Map<String, Object> arguments) {
        try {
            String query = arguments != null && arguments.get("query") != null
                    ? String.valueOf(arguments.get("query")).trim() : "";
            int topK = 4;
            if (arguments != null && arguments.get("topK") instanceof Number n) {
                topK = Math.min(Math.max(1, n.intValue()), 8);
            }
            if (query.isEmpty()) {
                return AiToolExecutionResult.error("知识库检索关键词不能为空");
            }
            List<KnowledgeCitationDTO> citations = knowledgeRagService.hybridSearch(null, query, topK);
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("query", query);
            payload.put("hitCount", citations.size());
            payload.put("citations", citations);
            String summary = citations.isEmpty()
                    ? "未在企业知识库中命中相关政策文档"
                    : "命中企业知识库 " + citations.size() + " 条权威片段（首选：" + citations.getFirst().docName() + "）";
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("知识库检索失败: " + e.getMessage());
        }
    }
}
