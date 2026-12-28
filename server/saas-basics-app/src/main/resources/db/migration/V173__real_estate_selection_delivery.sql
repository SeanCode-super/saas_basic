-- Explicitly confirmed presentations only. Saving a plan or generating a link never counts.
CREATE TABLE biz_re_selection_delivery (
  id BIGINT NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT NOT NULL,
  opportunity_id BIGINT NOT NULL,
  advisor_id BIGINT NOT NULL,
  advisor_dept_id BIGINT,
  project_id BIGINT NOT NULL,
  unit_id BIGINT NOT NULL,
  revision INT NOT NULL,
  position_no TINYINT NOT NULL,
  layout_text VARCHAR(255),
  price DECIMAL(20,2) NOT NULL,
  delivered_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_re_selection_confirmation (tenant_id,opportunity_id,revision,unit_id),
  KEY ix_re_selection_first (tenant_id,opportunity_id,unit_id,id),
  KEY ix_re_selection_advisor (tenant_id,advisor_id,delivered_at)
);
