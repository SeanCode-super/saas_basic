-- =====================================================================
-- V97__real_estate_finance_oa_and_after_sales.sql
-- 天枢房地产销售平台：D01–D06 实收回款、分佣与冲回、门店OA报销、售后办证、历史导入与离线冲突箱
-- =====================================================================

-- 1. 实收款与外部到账凭证台账（区分自营房款实收与代理机构服务费开票实收）
CREATE TABLE IF NOT EXISTS `biz_re_receipt_record` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `order_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `schedule_id` BIGINT,
    `receipt_kind` VARCHAR(32) NOT NULL,
    `sale_mode` VARCHAR(24) NOT NULL,
    `receiving_legal_entity` VARCHAR(128),
    `settlement_channel` VARCHAR(24) NOT NULL DEFAULT 'CASH',
    `amount` DECIMAL(14,2) NOT NULL,
    `currency` VARCHAR(8) NOT NULL DEFAULT 'CNY',
    `voucher_no` VARCHAR(64) NOT NULL,
    `received_at` DATETIME NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'CONFIRMED',
    `idempotency_key` VARCHAR(128),
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    UNIQUE KEY `uk_re_receipt_idem` (`tenant_id`, `idempotency_key`),
    KEY `idx_re_receipt_order` (`tenant_id`, `order_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. 分佣规则方案表
CREATE TABLE IF NOT EXISTS `biz_re_commission_scheme` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `scheme_name` VARCHAR(128) NOT NULL,
    `commission_rate_pct` DECIMAL(6,3) NOT NULL,
    `developer_split_pct` DECIMAL(5,2) NOT NULL DEFAULT 30.00,
    `visit_split_pct` DECIMAL(5,2) NOT NULL DEFAULT 30.00,
    `closer_split_pct` DECIMAL(5,2) NOT NULL DEFAULT 40.00,
    `collection_trigger_pct` DECIMAL(5,2) NOT NULL DEFAULT 30.00,
    `penalty_split_pct` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    `barter_settle_mode` VARCHAR(32) NOT NULL DEFAULT 'CASH_ONLY',
    `active` TINYINT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_scheme_proj` (`tenant_id`, `project_id`, `active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. 分佣核算、冲回与结佣明细台账（支持跨期负差冲抵）
CREATE TABLE IF NOT EXISTS `biz_re_commission_ledger` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `order_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `beneficiary_user_id` BIGINT NOT NULL,
    `contribution_role` VARCHAR(32) NOT NULL,
    `ledger_type` VARCHAR(24) NOT NULL,
    `base_amount` DECIMAL(14,2) NOT NULL,
    `split_pct` DECIMAL(5,2) NOT NULL,
    `commission_amount` DECIMAL(14,2) NOT NULL,
    `currency` VARCHAR(8) NOT NULL DEFAULT 'CNY',
    `settlement_month` VARCHAR(16) NOT NULL,
    `settlement_status` VARCHAR(24) NOT NULL DEFAULT 'ACCRUED',
    `source_receipt_id` BIGINT,
    `note` VARCHAR(256),
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_comm_order` (`tenant_id`, `order_id`, `settlement_status`),
    KEY `idx_re_comm_user` (`tenant_id`, `beneficiary_user_id`, `settlement_month`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. 门店及项目直接经营费用 OA 报销单
CREATE TABLE IF NOT EXISTS `biz_re_direct_expense` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `dept_id` BIGINT,
    `project_id` BIGINT,
    `order_id` BIGINT,
    `applicant_user_id` BIGINT NOT NULL,
    `expense_category` VARCHAR(32) NOT NULL,
    `amount` DECIMAL(14,2) NOT NULL,
    `currency` VARCHAR(8) NOT NULL DEFAULT 'CNY',
    `description` VARCHAR(256) NOT NULL,
    `expense_date` DATE NOT NULL,
    `approval_status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    `approved_by` BIGINT,
    `approved_at` DATETIME,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_exp_proj` (`tenant_id`, `project_id`, `approval_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. 签约后服务、办证交付、承诺交接与客诉工单表
CREATE TABLE IF NOT EXISTS `biz_re_after_sales_ticket` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `order_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `ticket_type` VARCHAR(32) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `commitment_text` TEXT,
    `handler_user_id` BIGINT NOT NULL,
    `deed_stage` VARCHAR(32),
    `priority` VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
    `sla_due_at` DATETIME,
    `ticket_status` VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    `resolution_note` TEXT,
    `referral_opportunity_id` BIGINT,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_ticket_order` (`tenant_id`, `order_id`, `ticket_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. 小公司快速导入批次与地下室离线冲突草稿箱（D04 / B07）
CREATE TABLE IF NOT EXISTS `biz_re_legacy_import_batch` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `import_kind` VARCHAR(32) NOT NULL,
    `total_count` INT NOT NULL DEFAULT 0,
    `success_count` INT NOT NULL DEFAULT 0,
    `error_summary` TEXT,
    `status` VARCHAR(24) NOT NULL DEFAULT 'PREVIEWED',
    `created_by` BIGINT NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biz_re_offline_draft_conflict` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `user_id` BIGINT NOT NULL,
    `draft_type` VARCHAR(32) NOT NULL,
    `target_id` BIGINT NOT NULL,
    `client_version` INT,
    `server_version` INT,
    `local_payload_json` TEXT NOT NULL,
    `conflict_reason` VARCHAR(256),
    `resolution_status` VARCHAR(24) NOT NULL DEFAULT 'CONFLICT_PENDING',
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `resolved_at` DATETIME,
    KEY `idx_re_offline_user` (`tenant_id`, `user_id`, `resolution_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
