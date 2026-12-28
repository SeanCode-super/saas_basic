-- Control-plane keys are opaque and stable across tenant migrations. Only mappings
-- proven by the current login or an explicit invitation are ever inserted.
CREATE TABLE plat_workspace (
    public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    local_tenant_id BIGINT UNSIGNED NOT NULL UNIQUE,
    kind VARCHAR(16) NOT NULL,
    founder CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    request_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    seats INT NOT NULL,
    monthly_gift_fen INT NOT NULL DEFAULT 0,
    revision BIGINT NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_founder_kind (founder,kind),
    UNIQUE KEY uq_founder_request (founder,request_id),
    CHECK (kind IN ('PERSONAL','TEAM','COMPANY','GROUP')),
    CHECK (seats >= 0 AND monthly_gift_fen >= 0)
) ENGINE=InnoDB;

-- The primary member is the verified sign-in identity. Derived members have
-- no standalone sign-in credential and only accept a freshly re-signed session.
CREATE TABLE plat_workspace_member (
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    account_code CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    local_tenant_id BIGINT UNSIGNED NOT NULL,
    local_user_id BIGINT UNSIGNED NOT NULL,
    role_code VARCHAR(32) NOT NULL,
    primary_login BOOLEAN NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'ACTIVE',
    revision BIGINT NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    revoked_at DATETIME(3) NULL,
    UNIQUE KEY uq_member_user (local_tenant_id,local_user_id),
    UNIQUE KEY uq_member_account (account_code,local_tenant_id),
    INDEX ix_member_active (local_tenant_id,status),
    CONSTRAINT fk_workspace_member_scope FOREIGN KEY (local_tenant_id) REFERENCES plat_workspace(local_tenant_id)
) ENGINE=InnoDB;

CREATE TABLE plat_workspace_invite (
    invite_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    local_tenant_id BIGINT UNSIGNED NOT NULL,
    actor_id BIGINT UNSIGNED NOT NULL,
    target_account CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    expires_at DATETIME(3) NOT NULL,
    accepted_request VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_workspace_invite_request (local_tenant_id,actor_id,request_id),
    INDEX ix_invite_target (target_account,status,expires_at),
    CONSTRAINT fk_workspace_invite_scope FOREIGN KEY (local_tenant_id) REFERENCES plat_workspace(local_tenant_id)
) ENGINE=InnoDB;

CREATE TABLE plat_workspace_activation (
    code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    code_enc TEXT NULL,
    kind VARCHAR(16) NOT NULL,
    issuer_id BIGINT UNSIGNED NOT NULL,
    issue_request VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    used_at DATETIME(3) NULL,
    used_request VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    local_tenant_id BIGINT UNSIGNED NULL,
    UNIQUE KEY uq_activation_request (issuer_id,issue_request)
) ENGINE=InnoDB;

CREATE TABLE plat_workspace_session (
    session_id BIGINT UNSIGNED PRIMARY KEY,
    local_tenant_id BIGINT UNSIGNED NOT NULL,
    local_user_id BIGINT UNSIGNED NOT NULL,
    auth_version CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    source_session_id BIGINT UNSIGNED NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX ix_workspace_sessions (local_tenant_id,local_user_id)
) ENGINE=InnoDB;

CREATE TABLE plat_workspace_event (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    local_tenant_id BIGINT UNSIGNED NOT NULL,
    actor_id BIGINT UNSIGNED NOT NULL,
    event_type VARCHAR(24) NOT NULL,
    reference_id VARCHAR(64) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX ix_workspace_events (local_tenant_id,created_at)
) ENGINE=InnoDB;
