-- V147: Real-estate channel project filing (一键楼盘报备与保护期倒计时)

CREATE TABLE IF NOT EXISTS `biz_re_project_filing` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `project_name` VARCHAR(128) NOT NULL,
    `filing_contact_name` VARCHAR(64) DEFAULT '',
    `filing_contact_phone` VARCHAR(64) DEFAULT '',
    `customer_name` VARCHAR(64) DEFAULT '',
    `customer_phone_masked` VARCHAR(32) DEFAULT '',
    `advisor_user_id` BIGINT NOT NULL,
    `advisor_name` VARCHAR(64) DEFAULT '',
    `advisor_phone` VARCHAR(64) DEFAULT '',
    `expected_visit_at` DATETIME NULL,
    `protection_days` INT NOT NULL DEFAULT 15,
    `expires_at` DATETIME NOT NULL,
    `filing_status` VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    `filing_text` TEXT,
    `remark` VARCHAR(256) DEFAULT '',
    `created_by` BIGINT NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_filing_opp` (`tenant_id`, `opportunity_id`, `deleted`),
    KEY `idx_re_filing_proj` (`tenant_id`, `project_id`, `expires_at`),
    KEY `idx_re_filing_advisor` (`tenant_id`, `advisor_user_id`, `filing_status`, `expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
