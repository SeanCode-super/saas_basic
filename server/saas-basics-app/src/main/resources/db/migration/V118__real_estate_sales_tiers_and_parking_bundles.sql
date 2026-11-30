ALTER TABLE biz_re_commission_scheme ADD COLUMN product_type VARCHAR(24) NOT NULL DEFAULT 'ANY';
ALTER TABLE biz_re_order ADD COLUMN commission_scheme_id BIGINT NULL;
ALTER TABLE biz_re_commission_ledger ADD COLUMN commission_scheme_id BIGINT NULL, ADD COLUMN tier_rule_id BIGINT NULL,ADD COLUMN tier_base_month CHAR(7) NULL,ADD KEY idx_re_award_month(tenant_id,beneficiary_user_id,project_id,tier_base_month);
CREATE TABLE biz_re_tier_rule(
 id BIGINT PRIMARY KEY AUTO_INCREMENT,tenant_id BIGINT NOT NULL,project_id BIGINT NOT NULL,effective_month CHAR(7) NOT NULL,
 qualifying_units INT NOT NULL,bonus_pct DECIMAL(8,3) NOT NULL,award_mode VARCHAR(20) NOT NULL,created_by BIGINT NOT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uk_re_tier_rule(tenant_id,project_id,effective_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE biz_re_tier_member_month(tenant_id BIGINT NOT NULL,project_id BIGINT NOT NULL,beneficiary_id BIGINT NOT NULL,
 signed_month CHAR(7) NOT NULL,PRIMARY KEY(tenant_id,project_id,beneficiary_id,signed_month)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
ALTER TABLE biz_re_personal_deficit_ledger ADD COLUMN triggering_order_id BIGINT NULL,
 ADD KEY idx_re_deficit_trigger(tenant_id,triggering_order_id,beneficiary_user_id);
CREATE TABLE biz_re_sale_bundle(
 id BIGINT PRIMARY KEY AUTO_INCREMENT,tenant_id BIGINT NOT NULL,request_key VARCHAR(80) NOT NULL,request_hash CHAR(64) NOT NULL,opportunity_id BIGINT NOT NULL,
 main_order_id BIGINT NOT NULL,parking_order_id BIGINT NOT NULL,main_quote_id BIGINT NOT NULL,parking_quote_id BIGINT NOT NULL,
 created_by BIGINT NOT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE KEY uk_re_bundle_request(tenant_id,request_key),
 UNIQUE KEY uk_re_bundle_main(tenant_id,main_order_id), UNIQUE KEY uk_re_bundle_parking(tenant_id,parking_order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
