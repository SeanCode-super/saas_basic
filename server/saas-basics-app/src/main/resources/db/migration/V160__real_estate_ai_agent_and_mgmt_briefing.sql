-- ==============================================================================
-- V160: Real Estate AI Action Agent Execution Audit & Management AI Briefings
-- ==============================================================================

CREATE TABLE IF NOT EXISTS `biz_re_ai_agent_execution` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `user_id` BIGINT NOT NULL,
    `user_name` VARCHAR(64) NULL,
    `opportunity_id` BIGINT NULL,
    `instruction` TEXT NOT NULL,
    `plan_json` LONGTEXT NOT NULL,
    `execution_result_json` LONGTEXT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'PLANNED',
    `ai_source` VARCHAR(64) NOT NULL DEFAULT 'RULE_AGENT',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `executed_at` DATETIME NULL,
    KEY `idx_re_ai_agent_tenant_user` (`tenant_id`, `user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='房产顾问 AI 指令代办执行审计表';

CREATE TABLE IF NOT EXISTS `biz_re_mgmt_ai_briefing` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `dept_id` BIGINT NULL,
    `dept_name` VARCHAR(128) NULL,
    `briefing_type` VARCHAR(24) NOT NULL DEFAULT 'MORNING',
    `period_label` VARCHAR(32) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `content_markdown` LONGTEXT NOT NULL,
    `metrics_snapshot_json` LONGTEXT NULL,
    `ai_source` VARCHAR(64) NOT NULL DEFAULT 'RULE_ENGINE',
    `created_by` BIGINT NOT NULL,
    `created_by_name` VARCHAR(64) NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_mgmt_briefing_tenant_dept` (`tenant_id`, `dept_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='房产管理侧 AI 经营参谋早晚会简报表';
