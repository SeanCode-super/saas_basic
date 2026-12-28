-- Duplicate local identifiers deliberately exercise every tenant join.
CREATE TABLE biz_re_project(id BIGINT,tenant_id BIGINT,project_code VARCHAR(20),project_name VARCHAR(50),city VARCHAR(20),
 district VARCHAR(20),address VARCHAR(40),sale_mode VARCHAR(15),sale_status VARCHAR(20),developer_name VARCHAR(20),deleted INT);
INSERT INTO biz_re_project VALUES
 (1,7,'A','晨光','北京','朝阳','东路','AGENT','ON_SALE','甲',0),
 (1,8,'B','他处','北京','朝阳','西路','AGENT','ON_SALE','乙',0),
 (2,7,'C','已删','北京','朝阳','西路','AGENT','CLOSED','丙',1);
CREATE TABLE biz_re_unit(id BIGINT,tenant_id BIGINT,project_id BIGINT,unit_status VARCHAR(20),total_price DECIMAL(19,2),deleted INT);
INSERT INTO biz_re_unit VALUES
 (1,7,1,'AVAILABLE',2000000,0),(2,7,1,'SIGNED',2400000,0),(3,8,1,'FOR_SALE',50000,0),(4,7,1,'FOR_SALE',3000000,1);

CREATE TABLE biz_re_project_floor_plan(tenant_id BIGINT,project_id BIGINT,layout_code VARCHAR(20),layout_name VARCHAR(30),
 room_structure VARCHAR(20),area_sqm INT,orientation VARCHAR(20),efficiency_rate INT,price_min INT,price_max INT,
 ai_pitch_script VARCHAR(200),sort_order INT,deleted INT);
INSERT INTO biz_re_project_floor_plan(tenant_id,project_id,layout_code,deleted) VALUES(7,1,'A',0),(8,1,'B',0);
CREATE TABLE biz_re_commission_scheme(id BIGINT,tenant_id BIGINT,project_id BIGINT,scheme_name VARCHAR(20),
 commission_rate_pct INT,developer_split_pct INT,visit_split_pct INT,closer_split_pct INT,
 collection_trigger_pct INT,barter_settle_mode VARCHAR(30),active INT);
INSERT INTO biz_re_commission_scheme(id,tenant_id,project_id,scheme_name,active) VALUES (1,7,1,'甲',1),(2,8,1,'乙',1);

CREATE TABLE biz_re_opportunity(id BIGINT, tenant_id BIGINT, owner_user_id BIGINT,dept_id BIGINT, family_id BIGINT,
 title VARCHAR(30), intent_level INT,in_pool INT,visibility_scope VARCHAR(30),created_at TIMESTAMP,
 opportunity_code VARCHAR(30),owner_user_name VARCHAR(30),stage VARCHAR(20) DEFAULT 'CONTACTED',budget_min INT,
 budget_max INT,budget_currency VARCHAR(5),purpose VARCHAR(30),blockers_text VARCHAR(60),next_action VARCHAR(60),
 protection_until TIMESTAMP,competing_projects_json VARCHAR(80),updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,deleted INT DEFAULT 0);
INSERT INTO biz_re_opportunity(id,tenant_id,owner_user_id,dept_id,family_id,title,intent_level,in_pool,visibility_scope,created_at) VALUES
 (101,7,21,4,1,'晨光问询',4,0,'NORMAL','2026-12-01'),(102,7,22,4,2,'二次带看',3,0,NULL,'2026-12-31'),
 (103,7,23,5,3,'邻店',2,1,'NORMAL','2027-01-01'),(104,7,21,4,4,'只供汇总',5,0,'SUMMARY_ONLY','2026-12-25'),
 (101,8,21,4,1,'另一空间',5,0,'NORMAL','2026-12-25');
CREATE TABLE biz_re_visit_appointment(id BIGINT,tenant_id BIGINT,opportunity_id BIGINT,status VARCHAR(24),
 actual_end_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,deleted INT DEFAULT 0);
INSERT INTO biz_re_visit_appointment(id,tenant_id,opportunity_id,status) VALUES
 (1,7,101,'COMPLETED'),(2,7,101,'LATE_COMPLETED'),(3,7,102,'SCHEDULED'),(4,8,101,'COMPLETED');
CREATE TABLE biz_re_order(id BIGINT,tenant_id BIGINT,opportunity_id BIGINT,order_status VARCHAR(20),subscribed_at TIMESTAMP,
 order_no VARCHAR(40),agreed_total_price DECIMAL(19,2),cancelled_at TIMESTAMP,deleted INT DEFAULT 0);
INSERT INTO biz_re_order(id,tenant_id,opportunity_id,order_status,subscribed_at) VALUES
 (13,7,102,'SUBSCRIBED','2020-01-01'),(14,8,101,'SIGNED','2020-01-01');
CREATE TABLE biz_re_follow_up(id BIGINT,tenant_id BIGINT,opportunity_id BIGINT,operator_user_id BIGINT,operator_user_name VARCHAR(30),
 occurred_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,effective_comm INT DEFAULT 1,deferred INT,channel VARCHAR(20),
 quote_or_summary VARCHAR(50),deleted INT DEFAULT 0);
INSERT INTO biz_re_follow_up(id,tenant_id,opportunity_id,operator_user_id) VALUES(1,7,101,21),(2,7,101,21),(3,7,101,21),(4,8,101,21);
CREATE TABLE biz_re_family_member(tenant_id BIGINT,family_id BIGINT,mobile_hash VARCHAR(30),mobile_masked VARCHAR(30),deleted INT);
INSERT INTO biz_re_family_member VALUES(7,1,'same','***01',0),(7,2,'same','***01',0);
CREATE TABLE biz_re_payment_schedule(id BIGINT,tenant_id BIGINT,order_id BIGINT,phase_kind VARCHAR(20),
 due_date DATE,due_amount INT,paid_amount INT,status VARCHAR(20));
INSERT INTO biz_re_payment_schedule VALUES (1,7,13,'DOWN_PAYMENT','2020-02-01',30,10,'PARTIAL');
CREATE TABLE biz_re_share_visit_log(tenant_id BIGINT,opportunity_id BIGINT,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
INSERT INTO biz_re_share_visit_log(tenant_id,opportunity_id) VALUES (7,101),(7,102),(8,101);
CREATE TABLE biz_re_mgmt_ai_briefing(id BIGINT AUTO_INCREMENT PRIMARY KEY,tenant_id BIGINT,dept_id BIGINT,dept_name VARCHAR(80),
 briefing_type VARCHAR(40),period_label VARCHAR(20),title VARCHAR(80),content_markdown VARCHAR(200),metrics_snapshot_json VARCHAR(200),
 ai_source VARCHAR(30),created_by BIGINT,created_by_name VARCHAR(40),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE iam_department(id BIGINT,tenant_id BIGINT,parent_id BIGINT,dept_name VARCHAR(40),deleted INT,status VARCHAR(20) DEFAULT 'ENABLED');
INSERT INTO iam_department(id,tenant_id,parent_id,dept_name,deleted) VALUES (4,7,NULL,'北店',0),(4,8,NULL,'另一家',0);
CREATE TABLE iam_user(id BIGINT,tenant_id BIGINT,user_type VARCHAR(20),username VARCHAR(40),status VARCHAR(20),deleted INT);
CREATE TABLE iam_role(id BIGINT,tenant_id BIGINT,role_code VARCHAR(30),status VARCHAR(20),deleted INT);
CREATE TABLE iam_user_role(tenant_id BIGINT,user_id BIGINT,role_id BIGINT,expire_at TIMESTAMP,deleted INT);
INSERT INTO iam_user VALUES (1,7,'TENANT','admin','ENABLED',0),(2,7,'TENANT','store','ENABLED',0),
 (3,7,'TENANT','expired','ENABLED',0),(4,7,'TENANT','disabled','DISABLED',0),(1,8,'PLATFORM','admin','ENABLED',0);
INSERT INTO iam_role VALUES (4,7,'re_store_manager','ENABLED',0),(5,8,'re_store_manager','ENABLED',0);
INSERT INTO iam_user_role VALUES (7,1,5,NULL,0),(7,2,4,NULL,0),(7,3,4,'2020-01-01',0),(7,4,4,NULL,0);
INSERT INTO iam_user VALUES (5,7,'TENANT','otherstore','ENABLED',0),(6,7,'TENANT','nobody','ENABLED',0);
INSERT INTO iam_user_role VALUES (7,5,4,NULL,0),(7,6,6,NULL,0);
INSERT INTO iam_role VALUES (6,7,'office_admin','ENABLED',0);
ALTER TABLE iam_user ADD employee_id BIGINT DEFAULT 9;
UPDATE iam_user SET employee_id=10 WHERE id=5;
ALTER TABLE iam_role ADD data_scope_type VARCHAR(30) DEFAULT 'DEPT_AND_CHILDREN';
CREATE TABLE iam_employee(id BIGINT, tenant_id BIGINT, dept_id BIGINT, employee_status VARCHAR(30), deleted INT);
INSERT INTO iam_employee VALUES (9,7,4,'ACTIVE',0),(10,7,5,'ACTIVE',0);
CREATE TABLE iam_role_api(tenant_id BIGINT, role_id BIGINT, api_resource_id BIGINT, deleted INT);
INSERT INTO iam_role_api VALUES (7,4,1,0),(7,6,1,0);
CREATE TABLE iam_api_resource(id BIGINT, tenant_id BIGINT, resource_code VARCHAR(80), status VARCHAR(20), deleted INT);
INSERT INTO iam_api_resource VALUES (1,7,'biz_real_estate:query','ENABLED',0),(1,8,'biz_real_estate:query','ENABLED',0);
CREATE TABLE biz_re_notification_route(id BIGINT,tenant_id BIGINT,opportunity_id BIGINT,target_user_id BIGINT,title VARCHAR(50),
 sanitized_body VARCHAR(80),created_at TIMESTAMP,event_type VARCHAR(30),read_flag INT);
INSERT INTO biz_re_notification_route VALUES (1,7,101,2,'已核验','说明','2026-12-01 10:29:00','BYPASS_RISK_ALERT',0),
 (2,8,101,2,'其他空间','说明','2026-12-01 10:29:00','BYPASS_RISK_ALERT',0);

CREATE TABLE plat_tenant(id BIGINT,deleted INT,status VARCHAR(30),expire_at DATETIME);
CREATE TABLE plat_tenant_app(tenant_id BIGINT,deleted INT,app_code VARCHAR(30),status VARCHAR(20),installed_revision INT,expired_at DATETIME);
INSERT INTO plat_tenant VALUES (7,0,'ENABLED',NULL),(8,0,'ENABLED',NULL);
INSERT INTO plat_tenant_app VALUES (7,0,'real_estate','ENABLED',1,NULL),(8,0,'real_estate','ENABLED',1,NULL);
