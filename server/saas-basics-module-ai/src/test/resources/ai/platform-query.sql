CREATE TABLE iam_role (
    id BIGINT PRIMARY KEY, tenant_id BIGINT, role_code VARCHAR(64), status VARCHAR(32), deleted TINYINT
);
CREATE TABLE iam_user_role (
    tenant_id BIGINT, user_id BIGINT, role_id BIGINT, expire_at DATETIME, deleted TINYINT
);
INSERT INTO iam_role VALUES
    (1, 7, 're_advisor', 'ENABLED', 0), (2, 8, 'platform_super_admin', 'ENABLED', 0),
    (3, 7, 're_store_manager', 'DISABLED', 0), (4, 7, 're_app_admin', 'ENABLED', 1),
    (5, 7, 're_group_analyst', 'ENABLED', 0);
INSERT INTO iam_user_role VALUES
    (7, 21, 1, NULL, 0), (7, 21, 2, NULL, 0), (7, 21, 3, NULL, 0), (7, 21, 4, NULL, 0),
    (7, 21, 5, '2001-01-01', 0), (8, 21, 2, NULL, 0), (7, 22, 5, NULL, 0), (7, 23, 1, NULL, 1);

CREATE TABLE wf_process_instance (
    id BIGINT PRIMARY KEY, tenant_id BIGINT, instance_no VARCHAR(64), process_code VARCHAR(64),
    process_name VARCHAR(128), title VARCHAR(256), initiator_id BIGINT, initiator_name VARCHAR(128),
    initiator_dept_id BIGINT, initiator_dept_name VARCHAR(128), form_data_json LONGTEXT,
    status VARCHAR(32), created_at DATETIME, deleted TINYINT
);
INSERT INTO wf_process_instance VALUES
    (41, 7, 'WF-01', 'COST', '报销', '差旅费', 21, '顾问甲', 3, NULL, '{"amount":"50000"}', 'RUNNING', NOW(), 0),
    (42, 7, 'WF-02', 'COST', '报销', '交通费', 21, '顾问甲', 3, '一组', NULL, 'APPROVED', NOW(), 0),
    (43, 7, 'WF-03', 'COST', '报销', '住宿费', 21, '顾问甲', 3, '一组', NULL, 'APPROVED', TIMESTAMPADD(DAY, -6, NOW()), 0),
    (44, 7, 'WF-04', 'COST', '报销', '已删除', 21, '顾问甲', 3, '一组', NULL, 'RUNNING', NOW(), 1),
    (45, 8, 'WF-01', 'COST', '报销', '外租户', 21, '顾问丙', 3, NULL, NULL, 'RUNNING', NOW(), 0),
    (46, 7, 'WF-06', 'COST', '报销', '上周单据', 21, '顾问甲', 3, '一组', NULL, 'APPROVED', TIMESTAMPADD(DAY, -8, NOW()), 0),
    (47, 7, 'WF-07', 'LEAVE', '请假', '年假', 21, '顾问甲', 3, '一组', NULL, 'APPROVED', NOW(), 0),
    (48, 7, 'WF-08', 'COST', '报销', '餐费', 22, '顾问乙', 4, '二组', 'invalid', 'RUNNING', NOW(), 0);

CREATE TABLE wf_task (
    id BIGINT PRIMARY KEY, tenant_id BIGINT, instance_id BIGINT, node_name VARCHAR(128),
    assignee_id BIGINT, assignee_name VARCHAR(128), status VARCHAR(32), created_at DATETIME,
    deleted TINYINT NOT NULL DEFAULT 0
);
INSERT INTO wf_task VALUES
    (111, 7, 41, '初审', 21, '顾问甲', 'PENDING', '2026-01-02', 0),
    (112, 7, 41, '复审', NULL, NULL, 'TODO', '2026-01-03', 0),
    (113, 7, 48, '复审', 0, NULL, 'OPEN', '2026-01-04', 0),
    (114, 7, 48, '初审', 22, '顾问乙', 'PENDING', '2026-01-01', 0),
    (115, 7, 41, '已删除', 21, NULL, 'PENDING', '2026-01-01', 1),
    (116, 7, 41, '已办', 21, NULL, 'COMPLETED', '2026-01-01', 0),
    (117, 8, 45, '外租户', 21, '顾问丙', 'PENDING', '2026-01-01', 0),
    (118, 7, 45, '错配流程', 22, NULL, 'PENDING', '2026-01-01', 0),
    (119, 7, 44, '已删流程', 22, NULL, 'PENDING', '2026-01-01', 0);
