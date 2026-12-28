package com.saasbasics.platform.modules.ai.infrastructure.tools;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiToolExecutionResult;
import com.saasbasics.platform.modules.ai.api.AiToolHandler;
import com.saasbasics.platform.modules.ai.api.ToolRiskLevel;
import com.saasbasics.platform.modules.ai.infrastructure.persistence.mapper.AiPlatformQueryMapper;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 只读检索当前用户的待办审批与租户运行中流程实例。
 */
@Component
public class PlatformWorkflowPendingTool implements AiToolHandler {

    private final AiPlatformQueryMapper queries;
    private final ObjectMapper objectMapper;

    public PlatformWorkflowPendingTool(AiPlatformQueryMapper queries, ObjectMapper objectMapper) {
        this.queries = queries;
        this.objectMapper = objectMapper;
    }

    @Override
    public String toolCode() {
        return "platform.workflow.pending";
    }

    @Override
    public String toolName() {
        return "审批待办与流程状态查询";
    }

    @Override
    public String description() {
        return "查询当前用户待处理的审批任务及本租户运行中的审批单据，包含流程类型、发起人、当前节点与等待时长";
    }

    @Override
    public String permissionCode() {
        return "workflow:definition:query";
    }

    @Override
    public ToolRiskLevel riskLevel() {
        return ToolRiskLevel.READ_ONLY;
    }

    @Override
    public String inputSchemaJson() {
        return "{\"type\":\"object\",\"properties\":{\"scope\":{\"type\":\"string\",\"description\":\"mine 或 all\"},\"limit\":{\"type\":\"integer\",\"default\":10}}}";
    }

    @Override
    public AiToolExecutionResult execute(Long tenantId, Long userId, Map<String, Object> arguments) {
        try {
            int limit = 10;
            if (arguments != null && arguments.get("limit") instanceof Number n) {
                limit = Math.min(Math.max(1, n.intValue()), 30);
            }
            String scope = arguments != null && arguments.get("scope") != null
                    ? String.valueOf(arguments.get("scope")) : "mine";

            var tasks = queries.findPendingTasks(tenantId, userId, "all".equalsIgnoreCase(scope), limit);
            Long totalPending = queries.countPendingTasks(tenantId);
            Long runningInstances = queries.countRunningInstances(tenantId);

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("tenantId", tenantId);
            payload.put("scope", scope);
            payload.put("totalPendingTasks", totalPending != null ? totalPending : 0L);
            payload.put("runningInstances", runningInstances != null ? runningInstances : 0L);
            payload.put("items", tasks);

            String summary = String.format(
                    "检索到当前待办审批 %d 条（租户总待办 %d 条，运行中流程 %d 个）",
                    tasks.size(),
                    totalPending != null ? totalPending : 0L,
                    runningInstances != null ? runningInstances : 0L
            );
            return AiToolExecutionResult.ok(summary, objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            return AiToolExecutionResult.error("查询待办审批失败，请稍后重试");
        }
    }
}
