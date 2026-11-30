-- =====================================================================
-- V98__real_estate_group_coop_and_enterprise.sql
-- 天枢房地产销售平台：E01–E08 跨店协作与经理AI洞察 + F01–F05 集团政策继承与多法人总部对账
-- =====================================================================

-- 1. 跨店协作与争议裁决表（E01/E03/E08）
CREATE TABLE IF NOT EXISTS `biz_re_cross_store_coop` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `order_id` BIGINT,
    `initiator_dept_id` BIGINT NOT NULL,
    `initiator_user_id` BIGINT NOT NULL,
    `partner_dept_id` BIGINT NOT NULL,
    `partner_user_id` BIGINT NOT NULL,
    `partner_split_pct` DECIMAL(5,2) NOT NULL DEFAULT 50.00,
    `coop_status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    `dispute_reason` VARCHAR(256),
    `adjudication_note` VARCHAR(256),
    `adjudicated_by` BIGINT,
    `expire_at` DATETIME,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_coop_opp` (`tenant_id`, `opportunity_id`, `coop_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. 门店扩展 OA 单据表（外勤出差、预算用印、发票付款、培训复盘与公告签收 E02）
CREATE TABLE IF NOT EXISTS `biz_re_store_oa_item` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `dept_id` BIGINT,
    `applicant_user_id` BIGINT NOT NULL,
    `oa_kind` VARCHAR(32) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `payload_json` TEXT,
    `amount` DECIMAL(14,2) DEFAULT 0.00,
    `status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    `reviewer_user_id` BIGINT,
    `reviewed_at` DATETIME,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_oa_kind` (`tenant_id`, `oa_kind`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. 客户家庭可撤回选房分享单（E04）
CREATE TABLE IF NOT EXISTS `biz_re_share_grant` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `creator_user_id` BIGINT NOT NULL,
    `share_token` VARCHAR(64) NOT NULL,
    `unit_ids_json` TEXT NOT NULL,
    `member_feedback_json` TEXT,
    `revoked` TINYINT NOT NULL DEFAULT 0,
    `expires_at` DATETIME NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_share_token` (`share_token`),
    KEY `idx_re_share_opp` (`tenant_id`, `opportunity_id`, `revoked`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. 集团分级政策配置与继承表（F01）
CREATE TABLE IF NOT EXISTS `biz_re_group_policy` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `scope_level` VARCHAR(24) NOT NULL,
    `org_node_id` BIGINT,
    `parent_policy_id` BIGINT,
    `policy_key` VARCHAR(64) NOT NULL,
    `policy_json` TEXT NOT NULL,
    `effective_from` DATE NOT NULL,
    `version` INT NOT NULL DEFAULT 1,
    `created_by` BIGINT NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_re_policy_scope` (`tenant_id`, `policy_key`, `scope_level`, `org_node_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. 多法人财务与薪资对接凭证批次表（F02）
CREATE TABLE IF NOT EXISTS `biz_re_legal_entity_ledger` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `batch_no` VARCHAR(64) NOT NULL,
    `legal_entity_name` VARCHAR(128) NOT NULL,
    `settlement_month` VARCHAR(16) NOT NULL,
    `total_commission_amount` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `total_receipt_amount` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `reconcile_status` VARCHAR(24) NOT NULL DEFAULT 'PENDING_PUSH',
    `voucher_payload_json` MEDIUMTEXT,
    `retry_count` INT NOT NULL DEFAULT 0,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_legal_batch` (`tenant_id`, `batch_no`, `legal_entity_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
