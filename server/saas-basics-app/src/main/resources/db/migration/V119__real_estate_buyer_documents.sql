CREATE TABLE IF NOT EXISTS biz_re_buyer_document (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    order_id BIGINT NOT NULL,
    buyer_ref VARCHAR(64) NOT NULL,
    document_kind VARCHAR(32) NOT NULL,
    media_type VARCHAR(64) NOT NULL,
    file_bytes INT NOT NULL,
    object_key VARCHAR(768) NOT NULL,
    sealed_key VARCHAR(512) NOT NULL,
    file_digest CHAR(64) NOT NULL,
    consent_basis TEXT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    request_id VARCHAR(64) NOT NULL,
    created_by BIGINT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_by BIGINT DEFAULT NULL,
    revoked_at DATETIME DEFAULT NULL,
    UNIQUE KEY uk_re_buyer_doc_request(tenant_id,order_id,request_id),
    KEY ix_re_buyer_doc_order(tenant_id,order_id,buyer_ref,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS biz_re_buyer_document_grant (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    document_id BIGINT NOT NULL,
    grantee_user_id BIGINT NOT NULL,
    purpose VARCHAR(16) NOT NULL,
    granted_by BIGINT NOT NULL,
    allowed_until DATETIME NOT NULL,
    revoked_at DATETIME DEFAULT NULL,
    UNIQUE KEY uk_re_buyer_doc_grant(tenant_id,document_id,grantee_user_id,purpose),
    KEY ix_re_buyer_grantee(tenant_id,grantee_user_id,purpose,allowed_until)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS biz_re_buyer_review (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    order_id BIGINT NOT NULL,
    buyer_ref VARCHAR(64) NOT NULL,
    qualification VARCHAR(24) NOT NULL,
    mortgage_review VARCHAR(24) NOT NULL,
    missing_cipher TEXT,
    updated_by BIGINT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_re_buyers_review(tenant_id,order_id,buyer_ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
