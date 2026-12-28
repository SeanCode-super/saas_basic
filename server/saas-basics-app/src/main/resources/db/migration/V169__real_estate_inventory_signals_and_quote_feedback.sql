-- Capture committed inventory transitions from every entry point, including hold releases and imports.
-- No snapshots for new rooms, proposed prices or unchanged inventory refreshes.
CREATE TABLE biz_re_unit_change (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    project_id BIGINT NOT NULL,
    unit_id BIGINT NOT NULL,
    previous_price DECIMAL(22,4),
    current_price DECIMAL(22,4),
    currency VARCHAR(16),
    reopened TINYINT NOT NULL,
    changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    KEY idx_re_change_project (tenant_id,project_id,changed_at),
    KEY idx_re_change_unit (tenant_id,unit_id,id),
    KEY idx_re_change_time (tenant_id,changed_at)
) ENGINE=InnoDB;

CREATE TABLE biz_re_unit_change_review (
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    change_id BIGINT NOT NULL,
    reviewed_by BIGINT NOT NULL,
    reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id,opportunity_id,change_id)
) ENGINE=InnoDB;

CREATE TABLE biz_re_quote_feedback (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    quote_id BIGINT NOT NULL,
    price_version INT NOT NULL,
    previous_id BIGINT NOT NULL,
    response_code VARCHAR(24) NOT NULL,
    note VARCHAR(360) NOT NULL,
    next_at DATETIME,
    created_by BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE KEY uk_re_feedback_revision (tenant_id,quote_id,previous_id),
    KEY idx_re_feedback_opp (tenant_id,opportunity_id,quote_id,id)
) ENGINE=InnoDB;

CREATE TRIGGER re_record_unit_change AFTER UPDATE ON biz_re_unit FOR EACH ROW
INSERT INTO biz_re_unit_change(tenant_id,project_id,unit_id,previous_price,current_price,currency,reopened)
SELECT NEW.tenant_id,NEW.project_id,NEW.id,
       IF(OLD.currency=NEW.currency AND OLD.deleted=0,OLD.total_price,NULL),
       NEW.total_price,NEW.currency,
       IF(OLD.deleted=0 AND (OLD.unit_status<>'AVAILABLE' OR OLD.external_conflict_flag=1)
          AND NEW.unit_status='AVAILABLE' AND NEW.external_conflict_flag=0,1,0)
WHERE NEW.tenant_id=OLD.tenant_id AND NEW.project_id=OLD.project_id
  AND (NOT (OLD.total_price <=> NEW.total_price) OR NOT (OLD.currency <=> NEW.currency)
       OR NOT (OLD.unit_status <=> NEW.unit_status) OR NOT (OLD.external_conflict_flag <=> NEW.external_conflict_flag)
       OR NOT (OLD.deleted <=> NEW.deleted));
