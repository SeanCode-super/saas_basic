package com.saasbasics.platform.modules.real_estate.service.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.api.ToolRiskLevel;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.AgentPlanRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.AgentPlanResponse;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorAgentService;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 将置业顾问「一句话 Agent 意图规划」桥接进平台统一 AiToolHandler 生态，
 * 允许全局 Copilot、移动端语音助手与智能体编排生成可确认落库的建客/跟进/约带看草案。
 */
@Component
public class RealEstateAdvisorAgentTool implements AiToolHandler {

    private final RealEstateAdvisorAgentService advisorAgentService;
    private final ObjectMapper objectMapper;

    public RealEstateAdvisorAgentTool(
            RealEstateAdvisorAgentService advisorAgentService,
            ObjectMapper objectMapper
    ) {
        this.advisorAgentService = advisorAgentService;
        this.objectMapper = objectMapper;
    }

    @Override
    public String toolCode() {
        return "real_estate.advisor.plan";
    }

    @Override
    public String toolName() {
        return "房产顾问一句话建客/跟进/约带看规划";
    }

    @Override
    public String description() {
        return "解析自然语言或语音指令（如：帮李先生预算调到650万并约周六下午两点看中海寰宇未来），生成带确认按钮的多步执行草案（不直接写库，确认后事务落库）";
    }

    @Override
    public String permissionCode() {
        return "biz_real_estate:followup";
    }

    @Override
    public ToolRiskLevel riskLevel() {
        return ToolRiskLevel.LOW;
    }

    @Override
    public String inputSchemaJson() {
        return "{\"type\":\"object\",\"properties\":{\"instruction\":{\"type\":\"string\",\"description\":\"自然语言业务指令\"},\"opportunityId\":{\"type\":\"integer\",\"description\":\"可选：关联的购房机会ID\"}},\"required\":[\"instruction\"]}";
    }

    @Override
    public AiToolExecutionResult execute(Long tenantId, Long userId, Map<String, Object> arguments) {
        try {
            String instruction = arguments != null && arguments.get("instruction") != null
                    ? String.valueOf(arguments.get("instruction")).trim() : "";
            Long opportunityId = null;
            if (arguments != null && arguments.get("opportunityId") instanceof Number n) {
                opportunityId = n.longValue();
            }
            if (instruction.isEmpty()) {
                return AiToolExecutionResult.error("业务指令不能为空");
            }
            AgentPlanResponse plan = advisorAgentService.plan(new AgentPlanRequest(instruction, opportunityId));
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("planId", plan.planId());
            payload.put("intentSummary", plan.intentSummary());
            payload.put("aiSource", plan.aiSource());
            payload.put("resolvedOpportunityId", plan.resolvedOpportunityId());
            payload.put("resolvedCustomerName", plan.resolvedCustomerName());
            payload.put("actions", plan.actions());
            payload.put("matchedUnits", plan.matchedUnits());
            payload.put("draftWechatReply", plan.draftWechatReply());
            payload.put("ragCitations", plan.ragCitations());

            String summary = String.format(
                    "已规划 %d 步房产业务动作（planId=%d）：%s",
                    plan.actions() != null ? plan.actions().size() : 0,
                    plan.planId(),
                    plan.intentSummary()
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("规划房产顾问动作失败: " + e.getMessage());
        }
    }
}
