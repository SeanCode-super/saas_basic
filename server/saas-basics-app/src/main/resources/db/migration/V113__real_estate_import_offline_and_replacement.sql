ALTER TABLE biz_re_home_plan
    ADD COLUMN old_home_funds_date DATE NULL,
    ADD COLUMN hold_request_id BIGINT NULL,
    ADD COLUMN deadline_snapshot DATE NULL,
    ADD COLUMN timeline_evidence VARCHAR(450) NULL;

ALTER TABLE biz_re_offline_draft_conflict
    ADD COLUMN client_draft_key VARCHAR(80) NULL,
    ADD COLUMN opportunity_id BIGINT NULL,
    ADD COLUMN assigned_new_owner_id BIGINT NULL,
    ADD COLUMN applied_record_id BIGINT NULL,
    ADD UNIQUE KEY uk_re_actor_draft (tenant_id,user_id,client_draft_key),
    ADD KEY ix_re_handover (tenant_id,assigned_new_owner_id,resolution_status);

CREATE TABLE biz_re_import_mapping (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL, import_kind VARCHAR(32) NOT NULL, source_ref VARCHAR(120) NOT NULL,
    input_hash CHAR(64) NOT NULL, target_id BIGINT NULL, amount DECIMAL(18,2) NOT NULL DEFAULT 0,
    completed_at DATETIME NULL,
    UNIQUE KEY uk_re_import_source (tenant_id,import_kind,source_ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE biz_re_legacy_import_batch
    ADD COLUMN skipped_count INT NOT NULL DEFAULT 0,
    ADD COLUMN reconciled_amount DECIMAL(18,2) NOT NULL DEFAULT 0;
