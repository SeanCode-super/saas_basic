CREATE TABLE biz_re_advisor_event (
    id BIGINT AUTO_INCREMENT PRIMARY KEY, tenant_id BIGINT NOT NULL, opportunity_id BIGINT NOT NULL,
    actor_id BIGINT NOT NULL, kind VARCHAR(24) NOT NULL, topic VARCHAR(40) NOT NULL, detail VARCHAR(700) NOT NULL,
    facts VARCHAR(5000), unit_id BIGINT, parent_id BIGINT, deadline DATETIME(6), grant_id BIGINT,
    member_ref CHAR(36), request_ref CHAR(36), appointment_id BIGINT, action_key CHAR(36) NOT NULL,
    created_at DATETIME(3) NOT NULL, UNIQUE(tenant_id,actor_id,action_key), UNIQUE(tenant_id,grant_id,request_ref,kind)
);
CREATE TABLE biz_re_opportunity (
    id BIGINT, tenant_id BIGINT, owner_user_id BIGINT, dept_id BIGINT, title VARCHAR(50), owner_user_name VARCHAR(50),
    created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6), old_home_sale_dependent INT DEFAULT 0, budget_max DECIMAL(16,2),
    budget_currency CHAR(3), stage VARCHAR(32), deleted INT DEFAULT 0, visibility_scope VARCHAR(32), in_pool INT DEFAULT 0,
    planned_decision_date DATE, next_action VARCHAR(100), next_action_due_at DATETIME(6)
);
CREATE TABLE biz_re_follow_up (
    id BIGINT, tenant_id BIGINT, opportunity_id BIGINT, deleted INT DEFAULT 0, effective_comm INT, deferred INT,
    channel VARCHAR(20), occurred_at DATETIME(6), stage_before VARCHAR(30), stage_after VARCHAR(30), intent_level VARCHAR(30),
    quote_or_summary VARCHAR(100), interests_and_objections VARCHAR(100), next_action VARCHAR(100)
);
CREATE TABLE biz_re_visit_appointment (
    id BIGINT, tenant_id BIGINT, opportunity_id BIGINT, deleted INT DEFAULT 0, status VARCHAR(30), actual_end_at DATETIME(6),
    scheduled_start_at DATETIME(6), project_code VARCHAR(30), chain_id BIGINT
);
CREATE TABLE biz_re_appointment_chain (id BIGINT, tenant_id BIGINT, active_appointment_id BIGINT);
CREATE TABLE biz_re_quote (
    id BIGINT, tenant_id BIGINT, opportunity_id BIGINT, unit_id BIGINT, approval_status VARCHAR(30),
    price_version_at_quote INT, payable_total_price DECIMAL(14,2), valid_until DATETIME(6), currency CHAR(3), created_at DATETIME(6)
);
CREATE TABLE biz_re_order (
    tenant_id BIGINT, opportunity_id BIGINT, deleted INT DEFAULT 0, order_status VARCHAR(30), cancelled_at DATETIME(6), signed_at DATETIME(6)
);
CREATE TABLE biz_re_project (
    id BIGINT, tenant_id BIGINT, project_code VARCHAR(30), project_name VARCHAR(30), deleted INT, sale_status VARCHAR(30),
    sales_office_address VARCHAR(80), address VARCHAR(80), inventory_freshness_hours INT
);
CREATE TABLE biz_re_unit (
    id BIGINT, tenant_id BIGINT, project_id BIGINT, unit_label VARCHAR(30), deleted INT, unit_status VARCHAR(30),
    price_version INT, external_conflict_flag INT, last_verified_at DATETIME(6), total_price DECIMAL(14,2), currency CHAR(3)
);
CREATE TABLE biz_re_work_plan (
    tenant_id BIGINT, opportunity_id BIGINT, deleted INT, owner_user_id BIGINT, title VARCHAR(30),
    scheduled_start_at DATETIME(6), task_type VARCHAR(30), status VARCHAR(20)
);

INSERT INTO biz_re_opportunity (id,tenant_id,owner_user_id,dept_id,title,owner_user_name,stage,visibility_scope,in_pool,deleted,planned_decision_date) VALUES
    (101,7,21,4,'本人','顾问甲','LOST','FULL',0,0,NULL),
    (102,7,22,4,'管理范围内','顾问乙','NEW',NULL,0,0,CURRENT_DATE),
    (103,7,23,9,'其他部门','顾问丙','NEW','FULL',0,0,CURRENT_DATE),
    (104,7,21,4,'摘要','顾问甲','NEW','SUMMARY_ONLY',0,0,CURRENT_DATE),
    (105,7,21,4,'公海','顾问甲','NEW','FULL',1,0,CURRENT_DATE),
    (106,7,21,4,'已删除','顾问甲','NEW','FULL',0,1,CURRENT_DATE),
    (101,8,21,4,'跨租户','顾问甲','NEW','FULL',0,0,CURRENT_DATE);
UPDATE biz_re_opportunity SET created_at=TIMESTAMPADD(HOUR,-2,NOW()) WHERE tenant_id IN (7,8);
INSERT INTO biz_re_advisor_event (tenant_id,opportunity_id,actor_id,kind,topic,detail,facts,action_key,created_at) VALUES
    (7,101,21,'REVIEW','价格','常规复盘','{"step":"二次沟通","destination":"待定"}','first',NOW()),
    (7,101,21,'REVIEW','跟进','内部复盘','{"step":"经理陪谈","destination":"内部去向"}','second',NOW()),
    (8,101,21,'HELP','陪访','其他租户',NULL,'other',NOW());
INSERT INTO biz_re_follow_up (id,tenant_id,opportunity_id,effective_comm,channel,occurred_at) VALUES
    (11,7,101,1,'CALL',NOW()),(12,7,101,1,'AI_SYNC',NOW()),(13,7,101,0,'CALL',NOW()),(14,8,101,1,'CALL',NOW());
INSERT INTO biz_re_work_plan VALUES
    (7,101,0,21,'承诺复看',NOW(),'PROMISE_VISIT','TODO'),(7,101,0,22,'其他人',NOW(),'PROMISE_CALL','TODO');
INSERT INTO biz_re_project VALUES (1,7,'P1','测试项目',0,'ON_SALE','','接待处',24);
INSERT INTO biz_re_unit VALUES
    (51,7,1,'201',0,'AVAILABLE',3,0,NOW(),1200000,'CNY'),
    (52,7,1,'202',0,'AVAILABLE',3,0,TIMESTAMPADD(DAY,-2,NOW()),1250000,'CNY');
INSERT INTO biz_re_quote VALUES
    (1,7,101,51,'APPROVED',3,1200000,TIMESTAMPADD(DAY,1,NOW()),'CNY',NOW()),
    (2,7,101,52,'APPROVED',2,1220000,TIMESTAMPADD(DAY,1,NOW()),'CNY',NOW());
INSERT INTO biz_re_appointment_chain VALUES (61,7,72);
INSERT INTO biz_re_visit_appointment VALUES
    (71,7,101,0,'CANCELLED',NULL,'2027-02-12 10:00:00','P1',61),
    (72,7,101,0,'SCHEDULED',NULL,'2027-02-13 10:00:00','P1',61);

CREATE ALIAS JSON_EXTRACT FOR "com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorMapperTest.extractJson";
CREATE ALIAS JSON_UNQUOTE FOR "com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorMapperTest.unquoteJson";
