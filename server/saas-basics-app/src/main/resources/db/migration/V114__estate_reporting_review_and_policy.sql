ALTER TABLE biz_re_visit_appointment
  ADD COLUMN owner_dept_id BIGINT NULL,
  ADD COLUMN cancelled_at DATETIME NULL,
  ADD INDEX ix_re_visit_period(tenant_id,scheduled_start_at,chain_id),
  ADD INDEX ix_re_visit_feedback_period(tenant_id,actual_start_at,project_code);
UPDATE biz_re_visit_appointment a JOIN biz_re_opportunity o ON o.id=a.opportunity_id AND o.tenant_id=a.tenant_id
SET a.owner_dept_id=o.dept_id,a.cancelled_at=IF(a.status='CANCELLED',a.updated_at,NULL),a.updated_at=a.updated_at;
ALTER TABLE biz_re_order ADD COLUMN cancelled_at DATETIME NULL;
UPDATE biz_re_order SET cancelled_at=updated_at,updated_at=updated_at WHERE order_status='CANCELLED' AND signed_at IS NOT NULL;
CREATE TRIGGER re_visit_dept_on_create BEFORE INSERT ON biz_re_visit_appointment FOR EACH ROW
SET NEW.owner_dept_id=COALESCE(NEW.owner_dept_id,(SELECT MAX(dept_id) FROM biz_re_opportunity WHERE tenant_id=NEW.tenant_id AND id=NEW.opportunity_id));
CREATE TRIGGER re_visit_cancellation_time BEFORE UPDATE ON biz_re_visit_appointment FOR EACH ROW
SET NEW.cancelled_at=IF(NEW.status='CANCELLED' AND OLD.status<>'CANCELLED',CURRENT_TIMESTAMP,OLD.cancelled_at);
CREATE TRIGGER re_order_cancellation_time BEFORE UPDATE ON biz_re_order FOR EACH ROW
SET NEW.cancelled_at=IF(NEW.order_status='CANCELLED' AND OLD.order_status<>'CANCELLED',CURRENT_TIMESTAMP,OLD.cancelled_at);

ALTER TABLE biz_re_group_policy ADD COLUMN effective_until DATE NULL, ADD COLUMN approval_status VARCHAR(24) NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN reason VARCHAR(300), ADD COLUMN reviewed_by BIGINT, ADD COLUMN reviewed_at DATETIME,
  ADD INDEX ix_re_policy_effective(tenant_id,policy_key,approval_status,effective_from);
CREATE TABLE biz_re_policy_period_lock (
 tenant_id BIGINT NOT NULL,policy_key VARCHAR(64) NOT NULL,PRIMARY KEY(tenant_id,policy_key)
);
ALTER TABLE biz_re_legal_entity_ledger ADD COLUMN applied_policies_json JSON NULL;
CREATE TABLE biz_re_price_proposal (
 id BIGINT PRIMARY KEY AUTO_INCREMENT,tenant_id BIGINT NOT NULL,project_id BIGINT NOT NULL,unit_id BIGINT NOT NULL,
 source_version INT NOT NULL,old_total DECIMAL(14,2) NOT NULL,total_price DECIMAL(14,2) NOT NULL,unit_price DECIMAL(14,2),
 filed_price DECIMAL(14,2),max_discount_pct DECIMAL(5,2),status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
 reason VARCHAR(300) NOT NULL,created_by BIGINT NOT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewed_by BIGINT,reviewed_at DATETIME,review_note VARCHAR(300),
 KEY ix_re_price_review(tenant_id,project_id,status,id),KEY ix_re_price_unit(tenant_id,unit_id,status)
);
CREATE TABLE biz_re_visit_unit_decision (
 id BIGINT PRIMARY KEY AUTO_INCREMENT,tenant_id BIGINT NOT NULL,appointment_id BIGINT NOT NULL,unit_id BIGINT NOT NULL,
 decision VARCHAR(24) NOT NULL,reason_code VARCHAR(48),actor_id BIGINT NOT NULL,recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_re_visit_unit(tenant_id,appointment_id,unit_id),KEY ix_re_unit_decision(tenant_id,unit_id)
);
ALTER TABLE biz_re_notification_route ADD INDEX ix_re_due_reminder(critical_flag,read_flag,escalated,escalate_deadline_at,id);

ALTER TABLE biz_re_project_filing
 ADD COLUMN protection_days INT NULL,
 ADD COLUMN applied_policy_id BIGINT NULL;
