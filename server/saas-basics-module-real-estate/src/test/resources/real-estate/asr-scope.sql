-- Synthetic fixture. The two workspaces intentionally reuse the same local ids and project codes.
CREATE TABLE plat_tenant (id bigint, deleted int, status varchar, expire_at timestamp);
CREATE TABLE iam_user (tenant_id bigint, id bigint, deleted int, status varchar, employee_id bigint);
CREATE TABLE iam_employee (tenant_id bigint, id bigint, deleted int, employee_status varchar);
CREATE TABLE iam_user_role (tenant_id bigint, user_id bigint, role_id bigint, expire_at timestamp, deleted int);
CREATE TABLE iam_role (tenant_id bigint, id bigint, deleted int, status varchar);
CREATE TABLE iam_role_menu (tenant_id bigint, role_id bigint, menu_id bigint, deleted int);
CREATE TABLE iam_menu (tenant_id bigint, id bigint, deleted int, status varchar, permission_code varchar);
CREATE TABLE iam_role_api (tenant_id bigint, role_id bigint, api_resource_id bigint, deleted int);
CREATE TABLE iam_api_resource (tenant_id bigint, id bigint, deleted int, status varchar, resource_code varchar);
CREATE TABLE biz_re_opportunity (tenant_id bigint, id bigint, deleted int, in_pool int, owner_user_id bigint,
  dept_id bigint, visibility_scope varchar);
CREATE TABLE biz_re_visit_appointment (tenant_id bigint, id bigint, opportunity_id bigint, deleted int,
  status varchar, project_code varchar);
CREATE TABLE biz_re_visit_recording (tenant_id bigint, id bigint, opportunity_id bigint, visit_appointment_id bigint,
  recorder_user_id bigint, attempt_token varchar, transcription_status varchar, consent_confirmed int,
  consent_withdrawn int, audio_digest varchar, consent_participants_json varchar);
CREATE TABLE biz_re_project (tenant_id bigint, id bigint, project_code varchar, project_name varchar,
  district varchar, sale_status varchar, deleted int, filing_contact_phone varchar);
CREATE TABLE biz_re_opportunity_candidate_project (tenant_id bigint, opportunity_id bigint, project_code varchar,
  deleted int, status varchar, project_name varchar, notes varchar);

INSERT INTO plat_tenant VALUES (7,0,'ENABLED',NULL),(8,0,'ENABLED',NULL);
INSERT INTO iam_user VALUES (7,27,0,'ENABLED',37),(8,27,0,'ENABLED',NULL);
INSERT INTO iam_employee VALUES (7,37,0,'ACTIVE');
INSERT INTO iam_user_role VALUES (7,27,47,NULL,0),(8,27,47,NULL,0);
INSERT INTO iam_role VALUES (7,47,0,'ENABLED'),(8,47,0,'ENABLED');
INSERT INTO iam_role_menu VALUES (7,47,67,0),(8,47,67,0);
INSERT INTO iam_menu VALUES (7,67,0,'ENABLED','biz_real_estate:query'),(8,67,0,'ENABLED','*');
INSERT INTO iam_role_api VALUES (7,47,77,0),(8,47,77,0);
INSERT INTO iam_api_resource VALUES (7,77,0,'ENABLED','biz_real_estate:visit'),(8,77,0,'ENABLED','*');
INSERT INTO biz_re_opportunity VALUES (7,87,0,0,27,2,'SUMMARY_ONLY'),(8,87,0,0,27,2,'SHARED');
INSERT INTO biz_re_visit_appointment VALUES (7,97,87,0,'COMPLETED','P1'),(8,97,87,0,'COMPLETED','P1');
INSERT INTO biz_re_visit_recording VALUES
  (7,107,87,97,27,'pending','TRANSCRIBING',1,0,'digest','客户私密称呼'),
  (8,107,87,97,27,'pending','TRANSCRIBING',1,0,'digest','外部称呼');
INSERT INTO biz_re_project VALUES
  (7,1,'P1','望京·雅苑','朝阳区','ON_SALE',0,'13700001111'),
  (7,2,'P2','湖光里','朝阳区','ON_SALE',0,'13700002222'),
  (7,3,'P3','已停售','旧区','SOLD_OUT',0,NULL),
  (7,4,'P4','已删除','旧区','ON_SALE',1,NULL),
  (7,5,'P5','无关楼盘','无关片区','ON_SALE',0,NULL),
  (7,6,'P6','已取消候选','旧区','ON_SALE',0,NULL),
  (7,7,'P7','另一机会','隐私片区','ON_SALE',0,NULL),
  (8,1,'P1','其他空间楼盘','其他片区','ON_SALE',0,NULL);
INSERT INTO biz_re_opportunity_candidate_project VALUES
  (7,87,'P2',0,'CONSIDERING','私下别称','客户想法和联系电话'),
  (7,87,'P3',0,'CONSIDERING',NULL,NULL),
  (7,87,'P4',0,'CONSIDERING',NULL,NULL),
  (7,87,'P6',0,'REJECTED',NULL,NULL),
  (7,88,'P7',0,'CONSIDERING',NULL,NULL),
  (8,87,'P5',0,'CONSIDERING',NULL,NULL);
