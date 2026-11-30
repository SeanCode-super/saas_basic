ALTER TABLE biz_re_order ADD COLUMN owner_dept_id BIGINT NULL AFTER owner_user_id,
 ADD INDEX idx_re_order_store_status(tenant_id,order_status,owner_dept_id,deleted);
-- Backfill only when the source opportunity still represents its state at subscription.
UPDATE biz_re_order o JOIN biz_re_opportunity p ON p.tenant_id=o.tenant_id AND p.id=o.opportunity_id
 SET o.owner_dept_id=p.dept_id
 WHERE o.owner_dept_id IS NULL AND p.dept_id>0 AND o.owner_user_id=p.owner_user_id
 AND p.updated_at<=o.subscribed_at;
UPDATE biz_re_cross_store_coop SET coop_status='PENDING' WHERE coop_status='PROPOSED';
CREATE INDEX idx_re_coop_order_status ON biz_re_cross_store_coop(tenant_id,order_id,coop_status);
ALTER TABLE biz_re_store_oa_item ADD COLUMN workflow_instance_id BIGINT NULL,
 ADD COLUMN project_id BIGINT NULL, ADD COLUMN expense_id BIGINT NULL,
 ADD UNIQUE KEY uk_re_oa_instance(tenant_id,workflow_instance_id);
CREATE TABLE biz_re_team_target (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, tenant_id BIGINT NOT NULL, owner_user_id BIGINT NOT NULL,
 dept_id BIGINT NOT NULL, period_month CHAR(7) NOT NULL, signed_amount DECIMAL(18,2) NOT NULL,
 signed_units INT NOT NULL, created_by BIGINT NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uk_re_member_target(tenant_id, owner_user_id, period_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE biz_re_finance_document (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, tenant_id BIGINT NOT NULL, order_id BIGINT NOT NULL, project_id BIGINT NOT NULL,
 legal_entity VARCHAR(128) NOT NULL, document_kind VARCHAR(28) NOT NULL, document_no VARCHAR(100) NOT NULL,
 counterparty VARCHAR(128) NOT NULL, amount DECIMAL(18,2) NOT NULL, currency CHAR(3) NOT NULL,
 due_date DATE NOT NULL, source_receipt_id BIGINT NULL, status VARCHAR(24) NOT NULL,
 evidence VARCHAR(450) NOT NULL, created_by BIGINT NOT NULL, reviewed_by BIGINT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uk_re_fin_doc(tenant_id,legal_entity,document_kind,document_no),
 KEY idx_re_fin_document(tenant_id,document_kind,status,due_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE biz_re_home_plan (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, tenant_id BIGINT NOT NULL, opportunity_id BIGINT NOT NULL,
 owner_user_id BIGINT NOT NULL, plan_kind VARCHAR(20) NOT NULL, title VARCHAR(180) NOT NULL,
 due_date DATE NOT NULL, status VARCHAR(20) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY idx_re_home_plan(tenant_id,owner_user_id,opportunity_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
ALTER TABLE biz_re_commission_ledger ADD COLUMN paid_by BIGINT NULL, ADD COLUMN paid_at DATETIME NULL, ADD COLUMN payment_voucher VARCHAR(128) NULL;
ALTER TABLE biz_re_offline_draft_conflict ADD COLUMN resolved_by BIGINT NULL;
CREATE TABLE biz_re_staff_notice (
 id BIGINT PRIMARY KEY AUTO_INCREMENT,tenant_id BIGINT NOT NULL,dept_id BIGINT NOT NULL,
 kind VARCHAR(20) NOT NULL,title VARCHAR(160) NOT NULL,body TEXT NOT NULL,due_date DATE NOT NULL,
 publisher_user_id BIGINT NOT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY idx_re_notice_dept(tenant_id,dept_id,kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE biz_re_staff_notice_receipt (
 id BIGINT PRIMARY KEY AUTO_INCREMENT,tenant_id BIGINT NOT NULL,notice_id BIGINT NOT NULL,
 user_id BIGINT NOT NULL,read_at DATETIME NULL,
 UNIQUE KEY uk_re_notice_recipient(tenant_id,notice_id,user_id),KEY idx_re_notice_user(tenant_id,user_id,read_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
