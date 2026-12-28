-- Quotes stay private and separate from saleable inventory until a human publishes.
-- A committed receipt and the corresponding units share one transaction.
CREATE TABLE biz_re_inventory_intake (
    tenant_id BIGINT NOT NULL,
    owner_id BIGINT NOT NULL,
    ref VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    source_kind VARCHAR(12) NOT NULL,
    source_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    state VARCHAR(16) NOT NULL,
    revision INT NOT NULL DEFAULT 1,
    content JSON,
    operation_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
    project_id BIGINT,
    approved_at DATETIME(6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (tenant_id,owner_id,ref),
    KEY idx_re_intake_history (tenant_id,owner_id,state,updated_at),
    KEY idx_re_intake_project (tenant_id,project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
