-- Authoritative unit counters. One yuan = 600 ticks. This retains a full
-- second at 0.10 yuan/minute without rounding every audio fragment.
CREATE TABLE plat_estate_usage_job (
 job_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
 workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 tenant_id BIGINT UNSIGNED NOT NULL, actor_id BIGINT UNSIGNED NOT NULL,
 request_digest CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 input_digest CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 period_code CHAR(7) NOT NULL, scene VARCHAR(10) NOT NULL, units INT NOT NULL,
 gift_ticks BIGINT NOT NULL, state VARCHAR(12) NOT NULL, rate_version VARCHAR(24) NOT NULL,
 attempt_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 started_at DATETIME(3) NOT NULL, expires_at DATETIME(3) NOT NULL, changed_at DATETIME(3) NOT NULL,
 UNIQUE KEY uq_estate_usage_request(workspace_id,request_digest),
 KEY ix_estate_period(tenant_id,workspace_id,period_code,state,scene),
 KEY ix_estate_history(tenant_id,workspace_id,actor_id,started_at),
 KEY ix_estate_expiry(state,expires_at),
 CHECK (units>0 AND gift_ticks>=0),
 CHECK (scene IN ('TEXT','OCR','MEMO','LONG','DEEP')),
 CHECK (state IN ('RESERVED','SENT','SETTLED','FAILED','UNKNOWN','EXPIRED','REVERSED'))
) ENGINE=InnoDB;

-- Provider costs belong to an attempt, even when a business task failed.
CREATE TABLE plat_estate_usage_attempt (
 attempt_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
 tenant_id BIGINT UNSIGNED NOT NULL, job_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 state VARCHAR(12) NOT NULL, model_code VARCHAR(128) NULL,
 prompt_tokens INT UNSIGNED NULL, completion_tokens INT UNSIGNED NULL,
 provider_ref VARCHAR(96) CHARACTER SET ascii COLLATE ascii_bin NULL,
 cost_cny DECIMAL(18,8) NULL, cost_receipt CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
 created_at DATETIME(3) NOT NULL, changed_at DATETIME(3) NOT NULL,
 KEY ix_usage_attempt(tenant_id,job_id),
 UNIQUE KEY uq_estate_provider_bill(cost_receipt),
 CHECK(cost_cny IS NULL OR cost_cny>=0)
) ENGINE=InnoDB;

CREATE TABLE plat_estate_usage_event (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, tenant_id BIGINT UNSIGNED NOT NULL,
 job_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 attempt_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 state VARCHAR(16) NOT NULL, operator_id BIGINT UNSIGNED NOT NULL, evidence CHAR(64) NULL,
 created_at DATETIME(3) NOT NULL,
 KEY ix_estate_usage_audit(tenant_id,job_id,id),
 UNIQUE KEY uq_estate_usage_transition(attempt_id,state)
) ENGINE=InnoDB;

-- Archive the last effective allowance used for admission each business month.
CREATE TABLE plat_estate_usage_allowance (
 tenant_id BIGINT UNSIGNED NOT NULL,
 workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 period_code CHAR(7) NOT NULL, kind VARCHAR(12) NOT NULL, seats INT NOT NULL, base_gift_fen BIGINT NOT NULL,
 PRIMARY KEY(tenant_id, workspace_id, period_code),
 CHECK (seats>0 AND base_gift_fen>=0)
) ENGINE=InnoDB;
