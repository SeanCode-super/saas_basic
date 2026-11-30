ALTER TABLE biz_re_finance_document
    ADD COLUMN payment_voucher VARCHAR(128) NULL,
    ADD COLUMN paid_by BIGINT NULL,
    ADD COLUMN paid_at DATETIME NULL,
    ADD UNIQUE KEY uk_re_doc_payment (tenant_id,legal_entity,document_kind,payment_voucher);
