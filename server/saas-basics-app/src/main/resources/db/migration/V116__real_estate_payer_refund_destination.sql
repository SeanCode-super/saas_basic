ALTER TABLE biz_re_receipt_record ADD COLUMN payer_name VARCHAR(120) NULL, ADD COLUMN payer_account_ref VARCHAR(128) NULL;
ALTER TABLE biz_re_finance_document ADD COLUMN refund_route VARCHAR(32) NULL, ADD COLUMN refund_account_ref VARCHAR(128) NULL, ADD COLUMN refund_authorization_ref VARCHAR(200) NULL;
