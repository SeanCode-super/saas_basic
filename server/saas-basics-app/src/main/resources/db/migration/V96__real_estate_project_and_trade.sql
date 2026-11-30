-- =====================================================================
-- V96__real_estate_project_and_trade.sql
-- 天枢房地产销售平台：C01–C08 在售项目、3D 绑定、房源销控、报备锁房、认筹开盘与成交单
-- =====================================================================

-- 1. 在售项目主档（含 FAQ 与不利因素白名单）
CREATE TABLE IF NOT EXISTS `biz_re_project` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `project_code` VARCHAR(64) NOT NULL,
    `project_name` VARCHAR(128) NOT NULL,
    `registered_name` VARCHAR(128),
    `city` VARCHAR(64) NOT NULL,
    `district` VARCHAR(64),
    `address` VARCHAR(256),
    `sales_office_address` VARCHAR(256),
    `business_hours` VARCHAR(128),
    `developer_name` VARCHAR(128),
    `agency_name` VARCHAR(128),
    `property_company` VARCHAR(128),
    `sale_mode` VARCHAR(24) NOT NULL DEFAULT 'SELF_MANAGED',
    `sale_status` VARCHAR(24) NOT NULL DEFAULT 'ON_SALE',
    `inventory_freshness_hours` INT NOT NULL DEFAULT 24,
    `last_inventory_verified_at` DATETIME,
    `contacts_json` TEXT,
    `faq_whitelist_json` MEDIUMTEXT,
    `receiving_legal_entity` VARCHAR(128),
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    UNIQUE KEY `uk_re_project_code` (`tenant_id`, `project_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. 项目分层资料（交付/装修/产权与证照，按房号>楼栋>分期>项目取值）
CREATE TABLE IF NOT EXISTS `biz_re_project_info_layer` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `scope_level` VARCHAR(24) NOT NULL,
    `scope_ref_code` VARCHAR(64),
    `info_category` VARCHAR(24) NOT NULL,
    `delivery_status` VARCHAR(24),
    `expected_delivery_date` DATE,
    `contract_delivery_date` DATE,
    `actual_delivery_date` DATE,
    `decoration_type` VARCHAR(24),
    `decoration_checklist_json` TEXT,
    `land_usage` VARCHAR(64),
    `right_nature` VARCHAR(64),
    `term_start_date` DATE,
    `term_end_date` DATE,
    `cert_no` VARCHAR(128),
    `verify_status` VARCHAR(24) NOT NULL DEFAULT 'VERIFIED',
    `verified_by` BIGINT,
    `verified_at` DATETIME,
    `source_ref` VARCHAR(128),
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_info_proj` (`tenant_id`, `project_id`, `info_category`, `scope_level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. 3D 沙盘模型与楼栋节点绑定表
CREATE TABLE IF NOT EXISTS `biz_re_model_binding` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `asset_version` VARCHAR(32) NOT NULL,
    `model_url` VARCHAR(256),
    `building_code` VARCHAR(64) NOT NULL,
    `node_id` VARCHAR(64) NOT NULL,
    `verify_status` VARCHAR(24) NOT NULL DEFAULT 'PENDING_VERIFY',
    `verified_by` BIGINT,
    `published` TINYINT NOT NULL DEFAULT 0,
    `precision_note` VARCHAR(256),
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_model_node` (`tenant_id`, `project_id`, `asset_version`, `node_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. 房源销控与一房一价台账表
CREATE TABLE IF NOT EXISTS `biz_re_unit` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `phase_code` VARCHAR(64),
    `building_code` VARCHAR(64) NOT NULL,
    `unit_no` VARCHAR(32) NOT NULL DEFAULT '1',
    `floor_no` INT,
    `room_no` VARCHAR(32) NOT NULL,
    `unit_label` VARCHAR(128) NOT NULL,
    `product_type` VARCHAR(24) NOT NULL DEFAULT 'RESIDENTIAL',
    `layout_text` VARCHAR(64),
    `orientation` VARCHAR(32),
    `area_sqm` DECIMAL(10,2),
    `area_basis` VARCHAR(32) DEFAULT 'GROSS',
    `currency` VARCHAR(8) NOT NULL DEFAULT 'CNY',
    `unit_price` DECIMAL(14,2),
    `total_price` DECIMAL(14,2),
    `filed_price` DECIMAL(14,2),
    `max_discount_pct` DECIMAL(5,2),
    `price_version` INT NOT NULL DEFAULT 1,
    `batch_code` VARCHAR(64),
    `unit_status` VARCHAR(24) NOT NULL DEFAULT 'AVAILABLE',
    `external_conflict_flag` TINYINT NOT NULL DEFAULT 0,
    `conflict_note` VARCHAR(256),
    `source_type` VARCHAR(32) NOT NULL DEFAULT 'MANUAL',
    `last_verified_at` DATETIME,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    UNIQUE KEY `uk_re_unit_biz` (`tenant_id`, `project_id`, `building_code`, `unit_no`, `room_no`),
    KEY `idx_re_unit_status` (`tenant_id`, `project_id`, `unit_status`, `deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. 锁房申请与有效锁表（区分自营直接锁与代理待回执）
CREATE TABLE IF NOT EXISTS `biz_re_unit_hold_request` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `unit_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `quote_version_id` BIGINT,
    `applicant_user_id` BIGINT NOT NULL,
    `request_mode` VARCHAR(24) NOT NULL,
    `request_status` VARCHAR(32) NOT NULL,
    `requested_until` DATETIME NOT NULL,
    `confirmed_until` DATETIME,
    `confirm_evidence` VARCHAR(256),
    `confirmed_by` BIGINT,
    `inventory_version_at_req` INT NOT NULL,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_hold_unit` (`tenant_id`, `unit_id`, `request_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. 项目报备、现场核销与撞单裁决表
CREATE TABLE IF NOT EXISTS `biz_re_project_filing` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `submitter_user_id` BIGINT NOT NULL,
    `masked_mobile` VARCHAR(32) NOT NULL,
    `expected_visit_at` DATETIME NOT NULL,
    `verification_code` VARCHAR(32) NOT NULL,
    `protection_rule_template` VARCHAR(32) NOT NULL DEFAULT 'FIRST_FILING_FIRST_VISIT',
    `protect_until` DATETIME,
    `filing_status` VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    `evidence_ref` VARCHAR(256),
    `adjudication_basis` VARCHAR(256),
    `adjudicated_by` BIGINT,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_filing_proj` (`tenant_id`, `project_id`, `masked_mobile`, `filing_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. 认筹排号与集中开盘选房表（FR-20）
CREATE TABLE IF NOT EXISTS `biz_re_lottery_chip` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `batch_code` VARCHAR(64) NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `chip_no` VARCHAR(64) NOT NULL,
    `intent_layout` VARCHAR(64),
    `earnest_amount` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `earnest_status` VARCHAR(24) NOT NULL DEFAULT 'NONE',
    `lottery_rank` INT,
    `lottery_snapshot_hash` VARCHAR(128),
    `selection_status` VARCHAR(24) NOT NULL DEFAULT 'REGISTERED',
    `selected_unit_id` BIGINT,
    `call_expires_at` DATETIME,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_chip_no` (`tenant_id`, `project_id`, `batch_code`, `chip_no`),
    KEY `idx_re_chip_rank` (`tenant_id`, `project_id`, `batch_code`, `lottery_rank`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. 报价与优惠成本审批表
CREATE TABLE IF NOT EXISTS `biz_re_quote` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `unit_id` BIGINT NOT NULL,
    `currency` VARCHAR(8) NOT NULL DEFAULT 'CNY',
    `list_total_price` DECIMAL(14,2) NOT NULL,
    `discount_amount` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `payable_total_price` DECIMAL(14,2) NOT NULL,
    `benefits_json` TEXT,
    `store_subsidy_cost` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `cost_bearer` VARCHAR(32) NOT NULL DEFAULT 'DEVELOPER',
    `approval_status` VARCHAR(24) NOT NULL DEFAULT 'APPROVED',
    `workflow_instance_id` VARCHAR(64),
    `valid_until` DATETIME NOT NULL,
    `price_version_at_quote` INT NOT NULL,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_quote_opp` (`tenant_id`, `opportunity_id`, `approval_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. 成交单主表（认购、签约、二阶段换房、更名改付款、按揭与违约）
CREATE TABLE IF NOT EXISTS `biz_re_order` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `order_no` VARCHAR(64) NOT NULL,
    `opportunity_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `unit_id` BIGINT NOT NULL,
    `quote_id` BIGINT NOT NULL,
    `owner_user_id` BIGINT NOT NULL,
    `sale_mode` VARCHAR(24) NOT NULL,
    `receiving_legal_entity` VARCHAR(128),
    `buyer_info_json` TEXT NOT NULL,
    `compliance_materials_json` TEXT,
    `compliance_missing_json` TEXT,
    `payment_method` VARCHAR(32) NOT NULL,
    `agreed_total_price` DECIMAL(14,2) NOT NULL,
    `currency` VARCHAR(8) NOT NULL DEFAULT 'CNY',
    `order_status` VARCHAR(32) NOT NULL DEFAULT 'SUBSCRIBED',
    `sign_deadline` DATE,
    `mortgage_stage` VARCHAR(24),
    `swap_target_unit_id` BIGINT,
    `swap_target_hold_id` BIGINT,
    `crm_contract_id` BIGINT,
    `subscribed_at` DATETIME,
    `signed_at` DATETIME,
    `custom_fields_json` TEXT,
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_by` BIGINT,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `updated_by` BIGINT,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    UNIQUE KEY `uk_re_order_no` (`tenant_id`, `order_no`),
    KEY `idx_re_order_opp` (`tenant_id`, `opportunity_id`, `order_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. 分期应收付款计划表（诚意金/定金/首付/按揭/尾款）
CREATE TABLE IF NOT EXISTS `biz_re_payment_schedule` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `order_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `phase_no` INT NOT NULL,
    `phase_kind` VARCHAR(24) NOT NULL,
    `due_amount` DECIMAL(14,2) NOT NULL,
    `paid_amount` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `external_reported_amount` DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    `currency` VARCHAR(8) NOT NULL DEFAULT 'CNY',
    `due_date` DATE NOT NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    `version` INT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY `idx_re_pay_order` (`tenant_id`, `order_id`, `phase_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
