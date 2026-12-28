-- Store and publication tokens are independent, opaque and revocable.
CREATE TABLE biz_re_studio (
  tenant_id BIGINT NOT NULL, advisor_id BIGINT NOT NULL,
  token CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  display_name VARCHAR(32) NOT NULL, introduction VARCHAR(240) NOT NULL,
  active TINYINT NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY(tenant_id,advisor_id), UNIQUE KEY uk_studio_token(token)
);

CREATE TABLE biz_re_publication (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, tenant_id BIGINT NOT NULL, advisor_id BIGINT NOT NULL,
  token CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  channel VARCHAR(20) NOT NULL, topic VARCHAR(32) NOT NULL, title VARCHAR(80) NOT NULL, body VARCHAR(1800) NOT NULL,
  rooms_json JSON NOT NULL, published_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  withdrawn_at DATETIME, UNIQUE KEY uk_publication_token(token),
  KEY idx_publication_advisor(tenant_id,advisor_id,withdrawn_at,id)
);

CREATE TABLE biz_re_publication_day (
  tenant_id BIGINT NOT NULL, publication_id BIGINT NOT NULL, visit_day DATE NOT NULL,
  opens INT NOT NULL DEFAULT 0, comparisons INT NOT NULL DEFAULT 0,
  PRIMARY KEY(tenant_id,publication_id,visit_day)
);

-- A request is not permission to read a phone number. Only CRM handles contact disclosure.
CREATE TABLE biz_re_studio_request (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, tenant_id BIGINT NOT NULL, advisor_id BIGINT NOT NULL,
  publication_id BIGINT NOT NULL, request_key CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  mobile_hash VARCHAR(160) NOT NULL, mobile_cipher TEXT, salutation VARCHAR(24) NOT NULL,
  purpose VARCHAR(16) NOT NULL, contact_slot VARCHAR(16) NOT NULL, selection VARCHAR(400) NOT NULL,
  budget_max DECIMAL(16,2), question VARCHAR(240) NOT NULL,
  consent_version VARCHAR(32) NOT NULL, requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  state VARCHAR(16) NOT NULL DEFAULT 'PENDING', opportunity_id BIGINT, handled_at DATETIME,
  new_customer TINYINT NOT NULL DEFAULT 0,
  UNIQUE KEY uk_studio_submission(tenant_id,request_key),
  KEY idx_studio_phone(tenant_id,mobile_hash,id),
  KEY idx_studio_inbox(tenant_id,advisor_id,state,id),
  KEY idx_studio_source(tenant_id,publication_id,new_customer),
  KEY idx_studio_group(tenant_id,advisor_id,state,mobile_hash,id)
);

CREATE TABLE biz_re_studio_poll (
  tenant_id BIGINT NOT NULL, publication_id BIGINT NOT NULL,
  token CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  choices VARCHAR(8) NOT NULL, expires_at DATETIME NOT NULL,
  KEY idx_studio_poll(tenant_id,publication_id,expires_at)
);
CREATE TABLE biz_re_studio_vote (
  tenant_id BIGINT NOT NULL, poll_token CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ballot CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, choice CHAR(1) NOT NULL,
  PRIMARY KEY(tenant_id,poll_token,ballot)
);

-- Serialize competing submissions and claims on one tenant-scoped blind index.
CREATE TABLE biz_re_studio_phone_gate (
  tenant_id BIGINT NOT NULL, mobile_hash VARCHAR(160) NOT NULL,
  PRIMARY KEY(tenant_id,mobile_hash)
);
