-- Private, advisor-authored dictation. Audio is transient and is never copied to object storage.
CREATE TABLE biz_re_advisor_memo (
    id BIGINT NOT NULL AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    advisor_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    request_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    source_kind VARCHAR(16) NOT NULL,
    audio_seconds INT NOT NULL DEFAULT 0,
    author_consent_at DATETIME(3),
    status VARCHAR(24) NOT NULL,
    content_cipher MEDIUMTEXT,
    review_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
    confirmed_follow_up_id BIGINT,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_memo_request (tenant_id, advisor_id, request_id),
    UNIQUE KEY uk_memo_follow_up (tenant_id, confirmed_follow_up_id),
    KEY ix_memo_opportunity (tenant_id, advisor_id, opportunity_id, id),
    KEY ix_memo_expiry (tenant_id, status, created_at)
);
