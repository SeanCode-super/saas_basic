ALTER TABLE biz_re_work_plan ADD COLUMN source_record_id BIGINT NULL,
  ADD UNIQUE KEY uk_re_plan_source_recipient(tenant_id,task_type,source_record_id,owner_user_id);
CREATE INDEX idx_re_chip_call_due ON biz_re_lottery_chip(selection_status,call_expires_at,tenant_id,project_id);
CREATE INDEX idx_re_schedule_due ON biz_re_payment_schedule(status,due_date,tenant_id,order_id);
CREATE INDEX idx_re_order_deadline ON biz_re_order(order_status,sign_deadline,tenant_id);
CREATE INDEX idx_re_ticket_due ON biz_re_after_sales_ticket(ticket_status,sla_due_at,tenant_id);
