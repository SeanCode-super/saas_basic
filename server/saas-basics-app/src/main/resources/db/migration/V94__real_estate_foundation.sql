-- =====================================================================
-- V94__real_estate_foundation.sql
-- 天枢房地产销售平台：A02/A05/B01 租户配置、加密查重、家庭与购房机会基线表
-- =====================================================================

-- 1. 租户级房产业务策略配置
CREATE TABLE IF NOT EXISTS `biz_re_tenant_config` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `default_pool_protect_days` INT NOT NULL DEFAULT 15,
    `plain_phone_daily_limit` INT NOT NULL DEFAULT 50,
    `plain_phone_hourly_limit` INT NOT NULL DEFAULT 20,
    `summary_required_fields_json` TEXT,
    `require_consent_before_contact` TINYINT NOT NULL DEFAULT 1,
    `config_version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    UNIQUE KEY `uk_re_tenant_cfg` (`tenant_id`, `deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. 家庭档案主表（支持亲属及非亲属共同购买）
CREATE TABLE IF NOT EXISTS `biz_re_family` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `family_code` VARCHAR(64) NOT NULL,
    `family_name` VARCHAR(128) NOT NULL,
    `primary_customer_id` BIGINT,
    `notes` VARCHAR(500),
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    UNIQUE KEY `uk_re_family_code` (`tenant_id`, `family_code`),
    KEY `idx_re_family_cust` (`tenant_id`, `primary_customer_id`, `deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. 家庭成员与高敏加密联系方式表（支持无手机号仅称谓成员）
CREATE TABLE IF NOT EXISTS `biz_re_family_member` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `family_id` BIGINT NOT NULL,
    `customer_id` BIGINT,
    `salutation` VARCHAR(64) NOT NULL,
    `full_name` VARCHAR(128),
    `roles_json` VARCHAR(256) NOT NULL,
    `is_resident` TINYINT NOT NULL DEFAULT 1,
    `is_primary_contact` TINYINT NOT NULL DEFAULT 0,
    `mobile_cipher` VARCHAR(512),
    `mobile_masked` VARCHAR(32),
    `mobile_hash` VARCHAR(128),
    `preferred_channel` VARCHAR(32),
    `contact_window` VARCHAR(128),
    `dnd_enabled` TINYINT NOT NULL DEFAULT 0,
    `dnd_channels_json` VARCHAR(256),
    `dnd_scope` VARCHAR(64),
    `dnd_effective_at` DATETIME,
    `dnd_resume_at` DATETIME,
    `source_type` VARCHAR(32) NOT NULL DEFAULT 'SELF_DEVELOPED',
    `last_verified_at` DATETIME,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_member_family` (`tenant_id`, `family_id`, `deleted`),
    KEY `idx_re_member_cust` (`tenant_id`, `customer_id`, `deleted`),
    KEY `idx_re_member_mobile_hash` (`tenant_id`, `mobile_hash`, `deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. 购房机会主表（一次购买对应一个 CRM 商机，隐私开关逐机会控制）
CREATE TABLE IF NOT EXISTS `biz_re_opportunity` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_code` VARCHAR(64) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `crm_business_id` BIGINT NOT NULL,
    `primary_customer_id` BIGINT NOT NULL,
    `family_id` BIGINT,
    `owner_user_id` BIGINT NOT NULL,
    `owner_user_name` VARCHAR(64),
    `dept_id` BIGINT,
    `source_type` VARCHAR(32) NOT NULL DEFAULT 'SELF_DEVELOPED',
    `original_source` VARCHAR(64) NOT NULL DEFAULT 'SELF_DEVELOPED',
    `source_evidence_no` VARCHAR(128),
    `visibility_scope` VARCHAR(32) NOT NULL DEFAULT 'PUBLIC',
    `in_pool` TINYINT NOT NULL DEFAULT 0,
    `stage` VARCHAR(32) NOT NULL DEFAULT 'NEW',
    `intent_level` TINYINT NOT NULL DEFAULT 0,
    `intent_basis` VARCHAR(256),
    `purpose` VARCHAR(64),
    `payment_method` VARCHAR(32),
    `budget_currency` VARCHAR(8) NOT NULL DEFAULT 'CNY',
    `budget_min` DECIMAL(14,2),
    `budget_max` DECIMAL(14,2),
    `down_payment_min` DECIMAL(14,2),
    `down_payment_max` DECIMAL(14,2),
    `monthly_pay_min` DECIMAL(14,2),
    `monthly_pay_max` DECIMAL(14,2),
    `planned_move_in_date` DATE,
    `planned_decision_date` DATE,
    `old_home_sale_dependent` TINYINT NOT NULL DEFAULT 0,
    `old_home_notes` VARCHAR(500),
    `competing_projects_json` VARCHAR(500),
    `blockers_text` VARCHAR(500),
    `next_action` VARCHAR(256),
    `next_action_due_at` DATETIME,
    `defer_reason` VARCHAR(256),
    `custom_fields_json` TEXT,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    UNIQUE KEY `uk_re_opp_code` (`tenant_id`, `opportunity_code`),
    UNIQUE KEY `uk_re_opp_biz` (`tenant_id`, `crm_business_id`),
    KEY `idx_re_opp_owner` (`tenant_id`, `owner_user_id`, `stage`, `deleted`),
    KEY `idx_re_opp_cust` (`tenant_id`, `primary_customer_id`, `deleted`),
    KEY `idx_re_opp_family` (`tenant_id`, `family_id`, `deleted`),
    KEY `idx_re_opp_created` (`tenant_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. 购房机会候选在售项目关联表（一户一购买多盘比选）
CREATE TABLE IF NOT EXISTS `biz_re_opportunity_candidate_project` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `project_code` VARCHAR(64) NOT NULL,
    `project_name` VARCHAR(128) NOT NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'CONSIDERING',
    `notes` VARCHAR(256),
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_cand_opp` (`tenant_id`, `opportunity_id`, `deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. 成员兴趣与家庭共同需求表（支持冲突并列保留与提出人溯源）
CREATE TABLE IF NOT EXISTS `biz_re_preference` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `proposer_member_id` BIGINT,
    `proposer_label` VARCHAR(64),
    `is_joint_requirement` TINYINT NOT NULL DEFAULT 0,
    `category` VARCHAR(32) NOT NULL,
    `requirement_level` VARCHAR(24) NOT NULL DEFAULT 'PREFERRED',
    `source_kind` VARCHAR(24) NOT NULL DEFAULT 'DIRECT_QUOTE',
    `content` VARCHAR(500) NOT NULL,
    `confirmed_joint` TINYINT NOT NULL DEFAULT 0,
    `conflict_group_key` VARCHAR(64),
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_pref_opp` (`tenant_id`, `opportunity_id`, `deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. 个人信息采集同意与 PIPL 匿名化记录（FR-21）
CREATE TABLE IF NOT EXISTS `biz_re_consent_record` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `subject_type` VARCHAR(32) NOT NULL,
    `subject_id` BIGINT NOT NULL,
    `consent_scope` VARCHAR(64) NOT NULL,
    `consent_version` VARCHAR(32) NOT NULL,
    `consent_method` VARCHAR(32) NOT NULL,
    `consented_at` DATETIME NOT NULL,
    `withdrawn_at` DATETIME,
    `anonymized_at` DATETIME,
    `operator_user_id` BIGINT NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_consent_subject` (`tenant_id`, `subject_type`, `subject_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. 身份查重与误并拆回审计表
CREATE TABLE IF NOT EXISTS `biz_re_merge_history` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `source_customer_id` BIGINT NOT NULL,
    `target_customer_id` BIGINT NOT NULL,
    `relation_choice` VARCHAR(40) NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'MERGED',
    `snapshot_json` TEXT NOT NULL,
    `operator_user_id` BIGINT NOT NULL,
    `unmerged_by` BIGINT,
    `unmerged_at` DATETIME,
    `reason` VARCHAR(256),
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_merge_target` (`tenant_id`, `target_customer_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. 房产高危敏感动作不可篡改审计日志表
CREATE TABLE IF NOT EXISTS `biz_re_audit_log` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `actor_user_id` BIGINT NOT NULL,
    `actor_user_name` VARCHAR(64),
    `action_type` VARCHAR(64) NOT NULL,
    `target_type` VARCHAR(64) NOT NULL,
    `target_id` VARCHAR(64) NOT NULL,
    `detail_json` TEXT,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_audit_tenant_actor` (`tenant_id`, `actor_user_id`, `action_type`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. 行业写动作幂等记录表
CREATE TABLE IF NOT EXISTS `biz_re_idempotency_record` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `actor_user_id` BIGINT NOT NULL,
    `operation` VARCHAR(64) NOT NULL,
    `idempotency_key` VARCHAR(128) NOT NULL,
    `request_hash` VARCHAR(128) NOT NULL,
    `response_json` MEDIUMTEXT NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_idem` (`tenant_id`, `actor_user_id`, `operation`, `idempotency_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
