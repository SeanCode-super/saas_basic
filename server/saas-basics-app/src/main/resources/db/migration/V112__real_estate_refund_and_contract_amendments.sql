ALTER TABLE biz_re_commission_ledger
 ADD COLUMN source_ledger_id BIGINT NULL,
 ADD COLUMN refund_document_id BIGINT NULL,
 ADD COLUMN paid_commission_amount DECIMAL(14,2) NULL,
 ADD UNIQUE KEY uk_re_refund_source (tenant_id,refund_document_id,source_ledger_id),
 ADD KEY idx_re_reversal_source (tenant_id,source_ledger_id,ledger_type);
CREATE INDEX idx_re_receipt_voucher_order ON biz_re_receipt_record(tenant_id,order_id,voucher_no);
ALTER TABLE biz_re_order ADD COLUMN pending_amendment_id BIGINT NULL;
CREATE TABLE biz_re_contract_amendment (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, tenant_id BIGINT NOT NULL, order_id BIGINT NOT NULL,
 order_version INT NOT NULL, status VARCHAR(16) NOT NULL, requested_by BIGINT NOT NULL, requested_at DATETIME NOT NULL,
 reason VARCHAR(300) NOT NULL, proposal_json JSON NOT NULL, previous_json JSON NOT NULL,
 reviewed_by BIGINT NULL, reviewed_at DATETIME NULL, review_evidence VARCHAR(300) NULL,
 KEY idx_re_amendment_order (tenant_id,order_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
