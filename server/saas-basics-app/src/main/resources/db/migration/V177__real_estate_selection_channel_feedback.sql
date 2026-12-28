-- Nullable columns leave all earlier public links readable with no channel import capability.
ALTER TABLE biz_re_share_grant
    ADD COLUMN selection_channel VARCHAR(12),
    ADD COLUMN selection_revision INT,
    ADD COLUMN selection_prices_json JSON,
    ADD COLUMN channel_member_digest CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
    ADD COLUMN channel_granted_at DATETIME(6),
    ADD COLUMN channel_revoked_at DATETIME(6);

CREATE TABLE biz_re_channel_feedback (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    grant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    selection_revision INT NOT NULL,
    channel VARCHAR(12) NOT NULL,
    message_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    feedback_type VARCHAR(24) NOT NULL,
    content_cipher TEXT NOT NULL,
    advisor_id BIGINT NOT NULL,
    consent_at DATETIME(6) NOT NULL,
    reviewed_at DATETIME(6) NOT NULL,
    task_id BIGINT NOT NULL,
    UNIQUE KEY uk_channel_original(tenant_id,channel,message_id),
    UNIQUE KEY uk_channel_retry(tenant_id,request_id),
    UNIQUE KEY uk_channel_task(tenant_id,task_id),
    KEY idx_channel_history(tenant_id,grant_id,advisor_id,id)
);
