CREATE INDEX idx_re_order_project_status ON biz_re_order (tenant_id, project_id, order_status, deleted);
CREATE INDEX idx_re_receipt_project_kind ON biz_re_receipt_record (tenant_id, project_id, status, receipt_kind);
CREATE INDEX idx_re_comm_project ON biz_re_commission_ledger (tenant_id, project_id, order_id);
CREATE INDEX idx_re_doc_project_kind ON biz_re_finance_document (tenant_id, project_id, document_kind, status);
