-- =====================================================================
-- V100__real_estate_v13_gaps_completion.sql
-- 天枢房地产销售平台 v1.3 全缺口补齐：
-- FR-15 带看分段录音与购房情况、FR-16 建档即推荐与动态重算、FR-05 免登录外客选房、
-- FR-09 无主成交认领、FR-12 佣金异议与阶梯退佣欠款台账、FR-19 通知去重与超时升级
-- =====================================================================

ALTER TABLE `biz_re_share_grant`
    ADD COLUMN `recipient_phone_last4` VARCHAR(8) NULL COMMENT '受邀人手机尾号4位轻核验' AFTER `share_token`,
    ADD COLUMN `feedback_scope` VARCHAR(24) NOT NULL DEFAULT 'ADVISOR_ONLY' COMMENT 'SELF_ONLY/ADVISOR_ONLY/GROUP' AFTER `member_feedback_json`,
    ADD COLUMN `disclaimer_text` VARCHAR(512) NULL COMMENT '强制展示的法定免责声明' AFTER `feedback_scope`;

-- 1. FR-15 带看现场分段录音与受控转写表
CREATE TABLE IF NOT EXISTS `biz_re_visit_recording` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `visit_appointment_id` BIGINT NOT NULL,
    `recorder_user_id` BIGINT NOT NULL,
    `audio_file_ref` VARCHAR(256),
    `duration_seconds` INT NOT NULL DEFAULT 0,
    `consent_confirmed` TINYINT NOT NULL DEFAULT 0,
    `consent_withdrawn` TINYINT NOT NULL DEFAULT 0,
    `transcript_segments_json` MEDIUMTEXT,
    `transcription_status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_rec_opp` (`tenant_id`, `opportunity_id`, `visit_appointment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. FR-16 建档即触发“AI 好房推荐（Top-3）”与版本追踪表
CREATE TABLE IF NOT EXISTS `biz_re_ai_recommendation` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `need_version` INT NOT NULL DEFAULT 1,
    `inventory_version` INT NOT NULL DEFAULT 1,
    `trigger_source` VARCHAR(32) NOT NULL DEFAULT 'ON_CREATE',
    `status` VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    `recommendations_json` MEDIUMTEXT,
    `follow_up_questions_json` TEXT,
    `invalid_reason` VARCHAR(256),
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_airec_opp` (`tenant_id`, `opportunity_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. FR-09 代理项目外部无主成交暂存池与认领表
CREATE TABLE IF NOT EXISTS `biz_re_orphan_deal` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `external_deal_ref` VARCHAR(128) NOT NULL,
    `buyer_masked_name` VARCHAR(64),
    `unit_label` VARCHAR(128) NOT NULL,
    `deal_amount` DECIMAL(14,2) NOT NULL,
    `claim_user_id` BIGINT,
    `claim_opportunity_id` BIGINT,
    `claim_evidence` VARCHAR(256),
    `claim_status` VARCHAR(24) NOT NULL DEFAULT 'UNCLAIMED',
    `approved_by` BIGINT,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_orphan_ref` (`tenant_id`, `project_id`, `external_deal_ref`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. FR-12 员工佣金异议与财务答复闭环表
CREATE TABLE IF NOT EXISTS `biz_re_commission_dispute` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `ledger_id` BIGINT NOT NULL,
    `order_id` BIGINT NOT NULL,
    `appellant_user_id` BIGINT NOT NULL,
    `reason_code` VARCHAR(32) NOT NULL,
    `detail_text` VARCHAR(512) NOT NULL,
    `dispute_status` VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    `sla_due_at` DATETIME NOT NULL,
    `finance_reply` VARCHAR(512),
    `adjustment_ledger_id` BIGINT,
    `resolved_by` BIGINT,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_dispute_user` (`tenant_id`, `appellant_user_id`, `dispute_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. FR-12 / U22 阶梯跳档与先发后退个人待抵扣负向欠款台账
CREATE TABLE IF NOT EXISTS `biz_re_personal_deficit_ledger` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `order_id` BIGINT NOT NULL,
    `beneficiary_user_id` BIGINT NOT NULL,
    `source_ledger_id` BIGINT,
    `trigger_reason` VARCHAR(256) NOT NULL,
    `deficit_amount` DECIMAL(14,2) NOT NULL,
    `remaining_deficit_amount` DECIMAL(14,2) NOT NULL,
    `settlement_month` VARCHAR(16) NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'PENDING_OFFSET',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_deficit_user` (`tenant_id`, `beneficiary_user_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. FR-19 统一通知路由（按事件与版本聚合去重、私密脱敏与未读超时升级经理）
CREATE TABLE IF NOT EXISTS `biz_re_notification_route` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `event_type` VARCHAR(48) NOT NULL,
    `target_user_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL DEFAULT 0,
    `biz_version` INT NOT NULL DEFAULT 1,
    `title` VARCHAR(160) NOT NULL,
    `sanitized_body` VARCHAR(512) NOT NULL,
    `critical_flag` TINYINT NOT NULL DEFAULT 0,
    `read_flag` TINYINT NOT NULL DEFAULT 0,
    `escalated` TINYINT NOT NULL DEFAULT 0,
    `escalated_to_user_id` BIGINT,
    `escalate_deadline_at` DATETIME,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `read_at` DATETIME,
    UNIQUE KEY `uk_re_notif_dedup` (`tenant_id`, `event_type`, `target_user_id`, `opportunity_id`, `biz_version`),
    KEY `idx_re_notif_user` (`tenant_id`, `target_user_id`, `read_flag`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_re_notification_pref` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `user_id` BIGINT NOT NULL,
    `muted_categories_json` VARCHAR(512),
    `dnd_quiet_hours` VARCHAR(32),
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_notif_pref` (`tenant_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
