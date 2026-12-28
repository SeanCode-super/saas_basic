CREATE INDEX idx_re_plan_opportunity_status
    ON biz_re_work_plan (tenant_id, opportunity_id, deleted, status, task_type, scheduled_start_at);
