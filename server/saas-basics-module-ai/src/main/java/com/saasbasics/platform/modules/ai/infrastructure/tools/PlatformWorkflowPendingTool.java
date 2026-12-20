package com.saasbasics.platform.modules.ai.infrastructure.tools;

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
 * 只读检索当前用户的待办审批与租户运行中流程实例。
 */
@Component
public class PlatformWorkflowPendingTool implements AiToolHandler {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    public PlatformWorkflowPendingTool(JdbcTemplate jdbcTemplate, ObjectMapper objectMapper) {
        this.jdbcTemplate = jdbcTemplate;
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

            List<Map<String, Object>> tasks;
            if ("all".equalsIgnoreCase(scope)) {
                tasks = jdbcTemplate.queryForList("""
                        SELECT t.id AS task_id, t.instance_id, t.node_name, t.assignee_name, t.status, t.created_at,
                               i.instance_no, i.process_code, i.process_name, i.title, i.initiator_name, i.initiator_dept_name
                        FROM wf_task t
                        JOIN wf_process_instance i ON i.id = t.instance_id AND i.deleted = 0
                        WHERE t.tenant_id = ? AND t.deleted = 0 AND t.status IN ('PENDING', 'TODO', 'OPEN')
                        ORDER BY t.created_at ASC
                        LIMIT ?
                        """, tenantId, limit);
            } else {
                tasks = jdbcTemplate.queryForList("""
                        SELECT t.id AS task_id, t.instance_id, t.node_name, t.assignee_name, t.status, t.created_at,
                               i.instance_no, i.process_code, i.process_name, i.title, i.initiator_name, i.initiator_dept_name
                        FROM wf_task t
                        JOIN wf_process_instance i ON i.id = t.instance_id AND i.deleted = 0
                        WHERE t.tenant_id = ? AND t.deleted = 0 AND t.status IN ('PENDING', 'TODO', 'OPEN')
                          AND (t.assignee_id = ? OR t.assignee_id IS NULL OR t.assignee_id = 0)
                        ORDER BY t.created_at ASC
                        LIMIT ?
                        """, tenantId, userId, limit);
            }

            Long totalPending = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM wf_task WHERE tenant_id = ? AND deleted = 0 AND status IN ('PENDING', 'TODO', 'OPEN')",
                    Long.class, tenantId);
            Long runningInstances = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM wf_process_instance WHERE tenant_id = ? AND deleted = 0 AND status = 'RUNNING'",
                    Long.class, tenantId);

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
            return AiToolExecutionResult.error("查询待办审批失败: " + e.getMessage());
        }
    }
}
