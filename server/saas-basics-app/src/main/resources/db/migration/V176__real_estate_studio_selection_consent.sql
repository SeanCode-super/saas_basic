-- The public request key is never sufficient to authorize a new selection.
-- Existing V170 receipts can only be bound after confirming the original phone.
ALTER TABLE biz_re_studio_request
  ADD COLUMN receipt_digest CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL;

-- This plan is deliberately separate from the unrestricted CRM selection and advisor event tables.
-- One immutable opt-in per inquiry. A withdrawal erases the draft but retains its consent audit trail.
CREATE TABLE biz_re_studio_selection (
  tenant_id BIGINT NOT NULL,
  request_id BIGINT NOT NULL,
  publication_id BIGINT NOT NULL,
  publisher_id BIGINT NOT NULL,
  selection_ref CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  consent_version VARCHAR(40) NOT NULL,
  granted_at DATETIME(6) NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  revoked_at DATETIME(6),
  revision INT NOT NULL DEFAULT 0,
  payload JSON,
  saved_at DATETIME(6),
  PRIMARY KEY(tenant_id,request_id),
  UNIQUE KEY uk_studio_selection_ref(selection_ref),
  KEY idx_studio_selection_publisher(tenant_id,publisher_id,expires_at)
);
