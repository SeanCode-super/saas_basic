CREATE ALIAS JSON_QUOTE FOR "com.saasbasics.platform.modules.real_estate.service.RealEstateSelectionMapperTest.jsonQuote";
CREATE ALIAS JSON_CONTAINS FOR "com.saasbasics.platform.modules.real_estate.service.RealEstateSelectionMapperTest.jsonContains";

CREATE TABLE iam_user (tenant_id BIGINT, id BIGINT, username VARCHAR(64), nickname VARCHAR(64), deleted INT, employee_id BIGINT, status VARCHAR(20));
CREATE TABLE plat_tenant (id BIGINT, deleted INT, status VARCHAR(20), expire_at DATETIME);
CREATE TABLE plat_tenant_app (tenant_id BIGINT, deleted INT, app_code VARCHAR(30), status VARCHAR(20), installed_revision INT, expired_at DATETIME);
CREATE TABLE iam_employee (tenant_id BIGINT, id BIGINT, dept_id BIGINT, deleted INT, employee_status VARCHAR(20));
CREATE TABLE iam_department (tenant_id BIGINT, id BIGINT, deleted INT, status VARCHAR(20));
CREATE TABLE iam_user_role (tenant_id BIGINT, user_id BIGINT, role_id BIGINT, deleted INT, expire_at DATETIME);
CREATE TABLE iam_role (tenant_id BIGINT, id BIGINT, deleted INT, status VARCHAR(20));
CREATE TABLE iam_role_menu (tenant_id BIGINT, role_id BIGINT, menu_id BIGINT, deleted INT);
CREATE TABLE iam_menu (tenant_id BIGINT, id BIGINT, permission_code VARCHAR(64), deleted INT, status VARCHAR(20));
CREATE TABLE iam_role_api (tenant_id BIGINT, role_id BIGINT, api_resource_id BIGINT, deleted INT);
CREATE TABLE iam_api_resource (tenant_id BIGINT, id BIGINT, resource_code VARCHAR(64), deleted INT, status VARCHAR(20));
CREATE TABLE biz_re_pool_config (tenant_id BIGINT, id BIGINT, deleted INT, scope_type VARCHAR(20), scope_ref_id BIGINT, created_by BIGINT);
CREATE TABLE biz_re_opportunity (
    tenant_id BIGINT, id BIGINT, owner_user_id BIGINT, dept_id BIGINT, title VARCHAR(64), visibility_scope VARCHAR(32),
    in_pool INT, deleted INT, family_id BIGINT, intent_level INT, stage VARCHAR(30), budget_min DECIMAL(20,2),
    current_pool_id BIGINT, excluded_reclaim_user_id BIGINT, excluded_reclaim_until DATETIME,
    budget_max DECIMAL(20,2), updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (tenant_id,id)
);
CREATE TABLE biz_re_family_member (
    tenant_id BIGINT, family_id BIGINT, is_primary_contact INT, deleted INT,
    full_name VARCHAR(64), salutation VARCHAR(64), mobile_masked VARCHAR(32)
);
CREATE TABLE biz_re_project (
    tenant_id BIGINT, id BIGINT, project_code VARCHAR(32), project_name VARCHAR(64), deleted INT,
    sale_status VARCHAR(20), inventory_freshness_hours INT, city VARCHAR(32), district VARCHAR(32), dossier_json VARCHAR(512)
);
CREATE TABLE biz_re_unit (
    tenant_id BIGINT, id BIGINT, project_id BIGINT, unit_label VARCHAR(32), layout_text VARCHAR(64), area_sqm DECIMAL(12,2),
    deleted INT, unit_status VARCHAR(20), currency CHAR(3), total_price DECIMAL(20,2), external_conflict_flag INT,
    last_verified_at DATETIME, created_at DATETIME, PRIMARY KEY (tenant_id,id)
);
CREATE TABLE biz_re_unit_change (
    tenant_id BIGINT, id BIGINT, unit_id BIGINT, previous_price DECIMAL(20,2), current_price DECIMAL(20,2),
    reopened INT, currency CHAR(3), changed_at DATETIME
);
CREATE TABLE biz_re_selection_plan (
    tenant_id BIGINT NOT NULL, opportunity_id BIGINT NOT NULL, revision INT NOT NULL, payload VARCHAR(8000) NOT NULL,
    edited_by BIGINT NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (tenant_id,opportunity_id)
);
CREATE TABLE biz_re_selection_delivery (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, tenant_id BIGINT NOT NULL, opportunity_id BIGINT NOT NULL, advisor_id BIGINT NOT NULL,
    advisor_dept_id BIGINT, project_id BIGINT NOT NULL, unit_id BIGINT NOT NULL, revision INT NOT NULL, position_no INT NOT NULL,
    layout_text VARCHAR(255), price DECIMAL(20,2) NOT NULL, delivered_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(tenant_id,opportunity_id,revision,unit_id)
);
CREATE TABLE biz_re_advisor_event (
    tenant_id BIGINT, opportunity_id BIGINT, actor_id BIGINT, kind VARCHAR(24), topic VARCHAR(40), detail VARCHAR(700),
    facts VARCHAR(5000), grant_id BIGINT, request_ref VARCHAR(36), action_key VARCHAR(36), created_at DATETIME(3),
    UNIQUE(tenant_id,actor_id,action_key)
);
CREATE TABLE biz_re_share_grant (
    tenant_id BIGINT, id BIGINT, opportunity_id BIGINT, share_token VARCHAR(64), revoked INT, expires_at DATETIME,
    member_feedback_json VARCHAR(5000), feedback_scope VARCHAR(32)
);
CREATE TABLE biz_re_match_rejection (tenant_id BIGINT, opportunity_id BIGINT, unit_id BIGINT);
CREATE TABLE biz_re_visit_appointment (
    tenant_id BIGINT, id BIGINT, opportunity_id BIGINT, deleted INT, status VARCHAR(30),
    actual_end_at DATETIME, project_code VARCHAR(30), unit_labels_json VARCHAR(500)
);
CREATE TABLE biz_re_visit_unit_decision (tenant_id BIGINT, appointment_id BIGINT, unit_id BIGINT, decision VARCHAR(16));
CREATE TABLE biz_re_work_plan (
    tenant_id BIGINT, opportunity_id BIGINT, owner_user_id BIGINT, task_type VARCHAR(32), status VARCHAR(20), deleted INT
);
CREATE TABLE biz_re_quote (
    tenant_id BIGINT, opportunity_id BIGINT, unit_id BIGINT, project_id BIGINT, approval_status VARCHAR(30), created_at DATETIME
);
CREATE TABLE biz_re_order (
    tenant_id BIGINT, id BIGINT, opportunity_id BIGINT, project_id BIGINT, unit_id BIGINT, deleted INT, currency CHAR(3),
    order_status VARCHAR(30), created_at DATETIME, signed_at DATETIME, cancelled_at DATETIME
);
CREATE TABLE biz_re_receipt_record (
    tenant_id BIGINT, id BIGINT, order_id BIGINT, status VARCHAR(30), receipt_kind VARCHAR(30),
    amount DECIMAL(20,2), currency CHAR(3), received_at DATETIME
);
CREATE TABLE biz_re_finance_document (
    tenant_id BIGINT, source_receipt_id BIGINT, document_kind VARCHAR(30), status VARCHAR(30),
    amount DECIMAL(20,2), currency CHAR(3)
);
CREATE TABLE biz_re_commission_ledger (
    tenant_id BIGINT, order_id BIGINT, beneficiary_user_id BIGINT, settlement_status VARCHAR(30),
    paid_commission_amount DECIMAL(20,2), currency CHAR(3), paid_at DATETIME
);
CREATE TABLE biz_re_ai_agent_execution (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, tenant_id BIGINT NOT NULL, user_id BIGINT NOT NULL, user_name VARCHAR(64),
    opportunity_id BIGINT, instruction VARCHAR(500) NOT NULL, plan_json VARCHAR(16000) NOT NULL, status VARCHAR(24) NOT NULL,
    ai_source VARCHAR(64) NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, executed_at DATETIME,
    execution_result_json VARCHAR(16000)
);

INSERT INTO plat_tenant VALUES (7,0,'ENABLED',NULL),(8,0,'ENABLED',NULL);
INSERT INTO plat_tenant_app VALUES (7,0,'real_estate','ENABLED',3,NULL),(8,0,'real_estate','ENABLED',3,NULL);
INSERT INTO iam_user VALUES
    (7,20,'former','已离任',1,120,'ENABLED'),(7,21,'first','甲',0,121,'ENABLED'),
    (7,22,'second','',0,122,'ENABLED'),(7,23,'third','丙',0,123,'ENABLED'),(8,21,'elsewhere','甲乙',0,121,'ENABLED');
INSERT INTO iam_employee VALUES
    (7,120,4,0,'INACTIVE'),(7,121,4,0,'ACTIVE'),(7,122,4,0,'ACTIVE'),(7,123,9,0,'ACTIVE'),(8,121,4,0,'ACTIVE');
INSERT INTO iam_department VALUES (7,4,0,'ENABLED'),(7,9,0,'ENABLED'),(8,4,0,'ENABLED');
INSERT INTO iam_role VALUES (7,10,0,'ENABLED'),(7,11,0,'ENABLED'),(8,10,0,'ENABLED');
INSERT INTO iam_user_role VALUES (7,21,10,0,NULL),(7,22,11,0,NULL),(7,23,10,0,NULL),(8,21,10,0,NULL);
INSERT INTO iam_menu VALUES
    (7,1,'biz_real_estate:query',0,'ENABLED'),(7,2,'biz_real_estate:pool',0,'ENABLED'),
    (7,3,'biz_real_estate:followup',0,'ENABLED'),(7,4,'biz_real_estate:visit',0,'ENABLED'),
    (7,5,'biz_real_estate:unit',0,'ENABLED');
INSERT INTO iam_role_menu VALUES (7,10,1,0),(7,10,3,0),(7,10,4,0),(7,10,5,0),(7,11,1,0),(7,11,2,0);
INSERT INTO iam_api_resource VALUES
    (7,1,'biz_real_estate:pool',0,'ENABLED'),(7,2,'biz_real_estate:ai',0,'ENABLED'),
    (7,3,'biz_real_estate:create',0,'ENABLED'),(7,4,'biz_real_estate:update',0,'ENABLED'),
    (8,1,'*',0,'ENABLED');
INSERT INTO iam_role_api VALUES (7,10,1,0),(7,10,2,0),(7,10,3,0),(7,10,4,0),(8,10,1,0);
INSERT INTO biz_re_pool_config VALUES
    (7,1,1,'TENANT',NULL,21),(7,3,0,'STORE',4,21),(7,2,0,'TENANT',NULL,21),(8,1,0,'TENANT',NULL,21);
INSERT INTO biz_re_opportunity (tenant_id,id,owner_user_id,dept_id,title,visibility_scope,in_pool,deleted,family_id,intent_level,stage) VALUES
    (7,101,21,4,'本人客户','FULL',0,0,11,5,'ACTIVE'),(7,102,22,4,'同店客户','FULL',0,0,12,4,'ACTIVE'),
    (7,103,23,9,'异店客户','FULL',0,0,13,3,'ACTIVE'),(7,104,22,4,'仅摘要','SUMMARY_ONLY',0,0,14,2,'ACTIVE'),
    (7,105,21,4,'在公海','FULL',1,0,15,1,'ACTIVE'),(7,106,21,4,'已删除','FULL',0,1,16,1,'ACTIVE'),
    (8,101,21,4,'同号客户','FULL',0,0,11,5,'ACTIVE');
UPDATE biz_re_opportunity SET current_pool_id=2 WHERE tenant_id=7 AND id=105;
INSERT INTO biz_re_family_member VALUES (7,11,1,0,'测试甲','','***1234'),(8,11,1,0,'另一租户','','***1234');
INSERT INTO biz_re_project(tenant_id,id,project_code,project_name,deleted,sale_status,inventory_freshness_hours) VALUES
    (7,5,'A','测试南苑',0,'ON_SALE',24),(7,6,'B','测试北苑',0,'ON_SALE',24),
    (7,7,'C','已归档',1,'ON_SALE',24),(8,5,'A','同号异租户',0,'ON_SALE',24);
UPDATE biz_re_project SET city='测试城',district='东区',dossier_json='{}' WHERE tenant_id=7 AND id=5;
INSERT INTO biz_re_unit VALUES
    (7,51,5,'101','两室',80,0,'AVAILABLE','CNY',6300000,0,TIMESTAMPADD(HOUR,-1,NOW()),TIMESTAMPADD(DAY,-30,NOW())),
    (7,52,5,'102',NULL,NULL,0,'AVAILABLE','CNY',6400000,0,TIMESTAMPADD(HOUR,-1,NOW()),TIMESTAMPADD(DAY,-30,NOW())),
    (7,53,5,'103','三室',90,0,'AVAILABLE','CNY',6100000,0,TIMESTAMPADD(DAY,-3,NOW()),NOW()),
    (7,54,5,'104','三室',90,0,'AVAILABLE','CNY',6200000,1,TIMESTAMPADD(HOUR,-1,NOW()),NOW()),
    (7,55,5,'102','三室',90,0,'RESERVED','CNY',6200000,0,TIMESTAMPADD(HOUR,-1,NOW()),NOW()),
    (7,56,5,'105','三室',90,1,'AVAILABLE','CNY',6200000,0,TIMESTAMPADD(HOUR,-1,NOW()),NOW()),
    (7,57,5,'106','三室',90,0,'AVAILABLE','CNY',0,0,TIMESTAMPADD(HOUR,-1,NOW()),NOW()),
    (7,58,7,'101','三室',90,0,'AVAILABLE','CNY',6000000,0,TIMESTAMPADD(HOUR,-1,NOW()),NOW()),
    (7,59,6,'201','三室',90,0,'AVAILABLE','CNY',6150000,0,TIMESTAMPADD(HOUR,-1,NOW()),NOW()),
    (8,51,5,'101','同号异租户',90,0,'AVAILABLE','CNY',6000000,0,TIMESTAMPADD(HOUR,-1,NOW()),NOW());
INSERT INTO biz_re_unit_change VALUES
    (7,1,51,6600000,6500000,1,'CNY',TIMESTAMPADD(DAY,-2,NOW())),(7,2,51,6500000,6300000,0,'CNY',TIMESTAMPADD(DAY,-1,NOW())),
    (7,3,52,6600000,6400000,0,'CNY',TIMESTAMPADD(DAY,-9,NOW())),(8,4,52,6050000,6000000,0,'CNY',NOW());
INSERT INTO biz_re_selection_delivery
    (tenant_id,opportunity_id,advisor_id,advisor_dept_id,project_id,unit_id,revision,position_no,layout_text,price,delivered_at) VALUES
    (8,101,21,4,5,51,1,1,'同号异租户',6000000,TIMESTAMPADD(DAY,-20,NOW())),
    (7,101,21,4,5,51,1,1,'两室',6300000,TIMESTAMPADD(DAY,-14,NOW())),
    (7,101,21,4,5,51,2,1,'两室',6300000,TIMESTAMPADD(DAY,-9,NOW())),
    (7,101,21,4,5,52,2,2,'',6400000,TIMESTAMPADD(DAY,-8,NOW())),
    (7,102,22,4,5,52,1,1,NULL,6400000,TIMESTAMPADD(DAY,-9,NOW())),
    (7,103,23,9,6,59,1,1,'三室',6150000,TIMESTAMPADD(DAY,-8,NOW()));
INSERT INTO biz_re_share_grant VALUES
    (7,81,101,'PUB-live',0,TIMESTAMPADD(DAY,1,NOW()),'{}','GROUP'),
    (7,82,101,'PUB-revoked',1,TIMESTAMPADD(DAY,1,NOW()),'{}','GROUP'),
    (7,83,101,'PUB-expired',0,TIMESTAMPADD(DAY,-1,NOW()),'{}','GROUP'),
    (7,84,102,'PUB-other',0,TIMESTAMPADD(DAY,1,NOW()),'{}','GROUP'),
    (7,85,104,'PUB-private',0,TIMESTAMPADD(DAY,1,NOW()),'{}','GROUP'),
    (7,86,105,'PUB-pool',0,TIMESTAMPADD(DAY,1,NOW()),'{}','GROUP'),
    (8,81,101,'PUB-another',0,TIMESTAMPADD(DAY,1,NOW()),'{}','GROUP');
INSERT INTO biz_re_advisor_event(tenant_id,opportunity_id,actor_id,kind,grant_id,request_ref) VALUES
    (7,101,21,'ANSWER',81,'valid'),(7,101,21,'BOOK',82,'revoked'),(7,101,21,'BOOK',83,'expired'),(8,101,21,'BOOK',81,'foreign');
INSERT INTO biz_re_match_rejection VALUES (7,101,55),(8,101,51);
INSERT INTO biz_re_visit_appointment VALUES
    (7,71,101,0,'COMPLETED',TIMESTAMPADD(DAY,-5,NOW()),'A','["101","102"]'),
    (7,72,101,0,'COMPLETED',TIMESTAMPADD(DAY,-4,NOW()),'A','["101"]'),
    (7,73,102,0,'LATE_COMPLETED',TIMESTAMPADD(DAY,-4,NOW()),'A','[]'),
    (7,74,103,0,'CANCELLED',TIMESTAMPADD(DAY,-4,NOW()),'B','["201"]');
INSERT INTO biz_re_visit_unit_decision VALUES (7,73,52,'PASS'),(7,74,59,'PASS'),(8,71,52,'PASS');
INSERT INTO biz_re_work_plan VALUES
    (7,101,21,'SELECTION_FOLLOW','TODO',0),(7,102,21,'SELECTION_FOLLOW','DONE',0),
    (7,103,22,'SELECTION_FOLLOW','IN_PROGRESS',0),(8,102,21,'SELECTION_FOLLOW','TODO',0);
INSERT INTO biz_re_quote VALUES
    (7,101,51,5,'APPROVED',TIMESTAMPADD(DAY,-6,NOW())),(7,103,59,6,'REJECTED',TIMESTAMPADD(DAY,-6,NOW()));
INSERT INTO biz_re_order VALUES
    (7,91,101,5,51,0,'CNY','SIGNED',TIMESTAMPADD(DAY,-13,NOW()),TIMESTAMPADD(DAY,-11,NOW()),NULL),
    (7,92,101,5,52,0,'CNY','SIGNED',TIMESTAMPADD(DAY,-6,NOW()),TIMESTAMPADD(DAY,-5,NOW()),NOW());
INSERT INTO biz_re_receipt_record VALUES
    (7,1,91,'CONFIRMED','NORMAL',100.50,'CNY',TIMESTAMPADD(DAY,-1,NOW())),(7,2,91,'CONFIRMED','NORMAL',50,'CNY',TIMESTAMPADD(DAY,-1,NOW())),
    (7,3,91,'CONFIRMED','DEVELOPER_ESCROW',500,'CNY',TIMESTAMPADD(DAY,-1,NOW())),(8,1,91,'CONFIRMED','NORMAL',900,'CNY',TIMESTAMPADD(DAY,-1,NOW()));
INSERT INTO biz_re_finance_document VALUES
    (7,1,'REFUND','SETTLED',30,'CNY'),(7,1,'REFUND','PENDING',80,'CNY'),(8,1,'REFUND','SETTLED',40,'CNY');
INSERT INTO biz_re_commission_ledger VALUES
    (7,91,21,'PAID',5,'CNY',TIMESTAMPADD(DAY,-1,NOW())),(7,91,21,'PAID',7.25,'CNY',TIMESTAMPADD(DAY,-1,NOW())),
    (7,91,22,'PAID',20,'CNY',TIMESTAMPADD(DAY,-1,NOW())),(8,91,21,'PAID',80,'CNY',TIMESTAMPADD(DAY,-1,NOW()));
