-- =====================================================================
-- V95__real_estate_sales_workbench.sql
-- 天枢房地产销售平台：B02–B06 公海流转、跟进邀约、日带看、工作计划、代班与 AI 口述草稿
-- =====================================================================

ALTER TABLE `biz_re_tenant_config`
    ADD COLUMN `late_grace_minutes` INT NOT NULL DEFAULT 30 AFTER `plain_phone_hourly_limit`,
    ADD COLUMN `delegate_recap_grace_hours` INT NOT NULL DEFAULT 24 AFTER `late_grace_minutes`,
    ADD COLUMN `travel_buffer_minutes` INT NOT NULL DEFAULT 30 AFTER `delegate_recap_grace_hours`,
    ADD COLUMN `audio_recording_enabled` TINYINT NOT NULL DEFAULT 0 AFTER `require_consent_before_contact`;

ALTER TABLE `biz_re_opportunity`
    ADD COLUMN `current_pool_id` BIGINT NULL AFTER `in_pool`,
    ADD COLUMN `protection_until` DATETIME NULL AFTER `current_pool_id`,
    ADD COLUMN `excluded_reclaim_user_id` BIGINT NULL AFTER `protection_until`,
    ADD COLUMN `excluded_reclaim_until` DATETIME NULL AFTER `excluded_reclaim_user_id`;

-- 1. 公海分池配置表
CREATE TABLE IF NOT EXISTS `biz_re_pool_config` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `pool_code` VARCHAR(64) NOT NULL,
    `pool_name` VARCHAR(128) NOT NULL,
    `scope_type` VARCHAR(24) NOT NULL DEFAULT 'STORE',
    `scope_ref_id` BIGINT,
    `protect_days` INT NOT NULL DEFAULT 15,
    `claim_limit_per_user` INT NOT NULL DEFAULT 30,
    `require_effective_renewal` TINYINT NOT NULL DEFAULT 1,
    `excluded_prev_owner_days` INT NOT NULL DEFAULT 7,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    UNIQUE KEY `uk_re_pool_code` (`tenant_id`, `pool_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. 派单、指定转交与公海认领流转记录表
CREATE TABLE IF NOT EXISTS `biz_re_opportunity_assignment` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `action_type` VARCHAR(32) NOT NULL,
    `pool_id` BIGINT,
    `from_user_id` BIGINT,
    `to_user_id` BIGINT,
    `status` VARCHAR(32) NOT NULL,
    `accept_deadline` DATETIME,
    `protection_until` DATETIME,
    `exclude_prev_owner` TINYINT NOT NULL DEFAULT 0,
    `reason` VARCHAR(256),
    `unresolved_commitments_json` TEXT,
    `visible_fields_notice` VARCHAR(500),
    `responded_at` DATETIME,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    KEY `idx_re_assign_opp` (`tenant_id`, `opportunity_id`, `status`),
    KEY `idx_re_assign_to` (`tenant_id`, `to_user_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. 历史贡献事件表（支持按发生当时组织溯源）
CREATE TABLE IF NOT EXISTS `biz_re_contribution_event` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `contributor_user_id` BIGINT NOT NULL,
    `contributor_user_name` VARCHAR(64),
    `dept_id` BIGINT,
    `role_type` VARCHAR(32) NOT NULL,
    `event_source` VARCHAR(64) NOT NULL,
    `evidence_ref` VARCHAR(128),
    `occurred_at` DATETIME NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_contrib_opp` (`tenant_id`, `opportunity_id`, `contributor_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. 房产扩展跟进记录表
CREATE TABLE IF NOT EXISTS `biz_re_follow_up` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `crm_follow_up_id` BIGINT,
    `occurred_at` DATETIME NOT NULL,
    `recorded_at` DATETIME NOT NULL,
    `operator_user_id` BIGINT NOT NULL,
    `operator_user_name` VARCHAR(64),
    `communicated_member_ids_json` VARCHAR(256),
    `channel` VARCHAR(32) NOT NULL,
    `project_code` VARCHAR(64),
    `unit_label` VARCHAR(64),
    `effective_comm` TINYINT NOT NULL DEFAULT 1,
    `quote_or_summary` TEXT NOT NULL,
    `interests_and_objections` TEXT,
    `stage_before` VARCHAR(32),
    `stage_after` VARCHAR(32),
    `intent_level` TINYINT,
    `intent_basis` VARCHAR(256),
    `next_action` VARCHAR(256),
    `next_owner_user_id` BIGINT,
    `next_due_at` DATETIME,
    `deferred` TINYINT NOT NULL DEFAULT 0,
    `defer_reason` VARCHAR(256),
    `is_backfill` TINYINT NOT NULL DEFAULT 0,
    `renews_protection` TINYINT NOT NULL DEFAULT 0,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_fu_opp` (`tenant_id`, `opportunity_id`, `occurred_at`),
    KEY `idx_re_fu_created` (`tenant_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. 预约链与邀约/日带看表
CREATE TABLE IF NOT EXISTS `biz_re_appointment_chain` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `chain_code` VARCHAR(64) NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `project_code` VARCHAR(64),
    `status` VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    `active_appointment_id` BIGINT,
    `overdue_corrected_by` BIGINT,
    `overdue_correction_reason` VARCHAR(256),
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_chain_code` (`tenant_id`, `chain_code`),
    KEY `idx_re_chain_opp` (`tenant_id`, `opportunity_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_re_invitation` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `visit_kind` VARCHAR(32) NOT NULL,
    `participant_member_ids_json` VARCHAR(256),
    `channel` VARCHAR(32) NOT NULL,
    `purpose` VARCHAR(256),
    `candidate_time` DATETIME NOT NULL,
    `location` VARCHAR(256),
    `host_user_id` BIGINT NOT NULL,
    `project_code` VARCHAR(64),
    `exclusive_venue_code` VARCHAR(64),
    `status` VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    `decision_reason` VARCHAR(256),
    `next_contact_at` DATETIME,
    `next_owner_user_id` BIGINT,
    `appointment_chain_id` BIGINT,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_inv_opp` (`tenant_id`, `opportunity_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_re_visit_appointment` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `chain_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `invitation_id` BIGINT,
    `owner_user_id` BIGINT NOT NULL,
    `owner_user_name` VARCHAR(64),
    `host_user_id` BIGINT NOT NULL,
    `delegate_user_id` BIGINT,
    `delegate_end_at` DATETIME,
    `recap_grace_until` DATETIME,
    `project_code` VARCHAR(64),
    `exclusive_venue_code` VARCHAR(64),
    `scheduled_start_at` DATETIME NOT NULL,
    `scheduled_end_at` DATETIME NOT NULL,
    `visit_mode` VARCHAR(24) NOT NULL DEFAULT 'ONSITE',
    `participant_member_ids_json` VARCHAR(256),
    `unit_labels_json` VARCHAR(500),
    `status` VARCHAR(32) NOT NULL DEFAULT 'SCHEDULED',
    `rescheduled_from_id` BIGINT,
    `reschedule_reason` VARCHAR(256),
    `actual_start_at` DATETIME,
    `actual_end_at` DATETIME,
    `actual_attendee_count` INT NOT NULL DEFAULT 0,
    `feedback_items_json` MEDIUMTEXT,
    `pending_questions_json` TEXT,
    `next_promise` VARCHAR(256),
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_visit_owner_time` (`tenant_id`, `owner_user_id`, `scheduled_start_at`, `status`),
    KEY `idx_re_visit_delegate_time` (`tenant_id`, `delegate_user_id`, `scheduled_start_at`, `status`),
    KEY `idx_re_visit_venue_time` (`tenant_id`, `exclusive_venue_code`, `scheduled_start_at`, `status`),
    KEY `idx_re_visit_chain` (`tenant_id`, `chain_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. 个人日/周工作计划表
CREATE TABLE IF NOT EXISTS `biz_re_work_plan` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `owner_user_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT,
    `related_appointment_id` BIGINT,
    `task_type` VARCHAR(32) NOT NULL,
    `title` VARCHAR(256) NOT NULL,
    `plan_date` DATE NOT NULL,
    `scheduled_start_at` DATETIME,
    `scheduled_end_at` DATETIME,
    `all_day` TINYINT NOT NULL DEFAULT 0,
    `priority` VARCHAR(16) NOT NULL DEFAULT 'NORMAL',
    `remind_at` DATETIME,
    `reminder_active` TINYINT NOT NULL DEFAULT 1,
    `status` VARCHAR(32) NOT NULL DEFAULT 'TODO',
    `delegated_to_user_id` BIGINT,
    `result_note` VARCHAR(500),
    `carry_over_from_id` BIGINT,
    `carry_over_reason` VARCHAR(256),
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_plan_owner_date` (`tenant_id`, `owner_user_id`, `plan_date`, `status`),
    KEY `idx_re_plan_appt` (`tenant_id`, `related_appointment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. 请假与代班授权表
CREATE TABLE IF NOT EXISTS `biz_re_leave_delegation` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `applicant_user_id` BIGINT NOT NULL,
    `start_at` DATETIME NOT NULL,
    `end_at` DATETIME NOT NULL,
    `reason` VARCHAR(256) NOT NULL,
    `delegate_user_id` BIGINT,
    `recap_grace_hours` INT NOT NULL DEFAULT 24,
    `affected_appointment_ids_json` TEXT,
    `affected_plan_ids_json` TEXT,
    `status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    `approved_by` BIGINT,
    `approved_at` DATETIME,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_leave_tenant` (`tenant_id`, `applicant_user_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. AI 口述复盘与跟进草稿表
CREATE TABLE IF NOT EXISTS `biz_re_ai_recap_draft` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `visit_appointment_id` BIGINT,
    `author_user_id` BIGINT NOT NULL,
    `input_mode` VARCHAR(24) NOT NULL DEFAULT 'TEXT',
    `recording_consent_verified` TINYINT NOT NULL DEFAULT 0,
    `raw_transcript` TEXT NOT NULL,
    `extracted_json` MEDIUMTEXT NOT NULL,
    `edited_json` MEDIUMTEXT,
    `model_id` VARCHAR(64),
    `prompt_version` VARCHAR(32),
    `run_no` VARCHAR(64),
    `status` VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
    `confirmed_at` DATETIME,
    `confirmed_follow_up_id` BIGINT,
    `idempotency_key` VARCHAR(128),
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_ai_draft_opp` (`tenant_id`, `opportunity_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
