CREATE TABLE biz_re_legal_period (
  tenant_id BIGINT NOT NULL,legal_entity VARCHAR(128) NOT NULL,period_month CHAR(7) NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'OPEN',closed_by BIGINT NULL,closed_at DATETIME NULL,close_evidence VARCHAR(256) NULL,
  PRIMARY KEY(tenant_id,legal_entity,period_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE biz_re_receipt_record ADD COLUMN accounting_month CHAR(7) NULL, ADD KEY idx_re_cash_period(tenant_id,accounting_month,order_id);
ALTER TABLE biz_re_finance_document ADD COLUMN accounting_month CHAR(7) NULL;
ALTER TABLE biz_re_legal_entity_ledger ADD COLUMN voucher_key CHAR(36) NULL, ADD COLUMN external_posting_ref VARCHAR(128) NULL,
 ADD UNIQUE KEY uk_re_legal_voucher_key(tenant_id,voucher_key), ADD UNIQUE KEY uk_re_legal_journal(tenant_id,legal_entity_name,external_posting_ref);
CREATE TABLE biz_re_voucher_line (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,tenant_id BIGINT NOT NULL,batch_id BIGINT NOT NULL,legal_entity VARCHAR(128) NOT NULL,
  accounting_month CHAR(7) NOT NULL,source_kind VARCHAR(24) NOT NULL,source_id BIGINT NOT NULL,source_reference VARCHAR(128) NULL,
  entry_amount DECIMAL(18,2) NOT NULL,currency VARCHAR(8) NOT NULL,
  UNIQUE KEY uk_re_voucher_source(tenant_id,legal_entity,source_kind,source_id),KEY idx_re_voucher_batch(tenant_id,batch_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE biz_re_voucher_delivery (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,tenant_id BIGINT NOT NULL,batch_id BIGINT NOT NULL,attempt_key VARCHAR(80) NOT NULL,
  attempt_no INT NOT NULL,status VARCHAR(20) NOT NULL,requested_by BIGINT NOT NULL,requested_at DATETIME NOT NULL,
  responded_at DATETIME NULL,response_ref VARCHAR(128) NULL,response_note VARCHAR(256) NULL,
  UNIQUE KEY uk_re_delivery_request(tenant_id,batch_id,attempt_key),UNIQUE KEY uk_re_delivery_attempt(tenant_id,batch_id,attempt_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE biz_re_legal_entity_ledger ADD COLUMN totals_by_currency_json TEXT NULL,
 MODIFY total_commission_amount DECIMAL(14,2) NULL DEFAULT 0, MODIFY total_receipt_amount DECIMAL(14,2) NULL DEFAULT 0;
