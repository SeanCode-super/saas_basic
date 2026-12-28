CREATE TABLE crm_customer (
    id BIGINT PRIMARY KEY, tenant_id BIGINT, customer_code VARCHAR(64), name VARCHAR(128),
    industry VARCHAR(64), level VARCHAR(32), source VARCHAR(64), mobile VARCHAR(32),
    deal_status TINYINT, is_pool TINYINT, owner_user_id BIGINT, owner_user_name VARCHAR(64),
    dept_id BIGINT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, deleted TINYINT DEFAULT 0
);
INSERT INTO crm_customer (id, tenant_id, customer_code, name, industry, level, mobile, is_pool,
                          owner_user_id, owner_user_name, dept_id, deleted) VALUES
    (11, 7, 'C-01', '同名客户', '物流', 'A', '10000001111', 0, 21, '顾问甲', 3, 0),
    (12, 7, 'C-02', '客户乙', '能源', '', NULL, 1, NULL, NULL, NULL, 0),
    (13, 7, 'C-03', '客户丙', NULL, NULL, '1234', 0, 22, '顾问乙', 4, 0),
    (14, 7, 'C-04', '已删除', NULL, 'A', NULL, 1, 21, '顾问甲', 3, 1),
    (15, 8, 'C-01', '同名客户', '外租户', 'S', '10000002222', 1, 21, '顾问丙', 3, 0),
    (16, 7, 'C-16', '私密客户丁', '隐私行业', '保密等级', '70000001234', 0, 21, '隐私顾问', 3, 0),
    (17, 7, 'C-17', '私密客户戊', '隐私行业', '保密等级', '70000004321', 1, NULL, NULL, NULL, 0);

CREATE TABLE biz_re_opportunity (
    tenant_id BIGINT, primary_customer_id BIGINT, owner_user_id BIGINT, visibility_scope VARCHAR(32), deleted TINYINT
);
INSERT INTO biz_re_opportunity VALUES
    (7, 16, 22, 'SUMMARY_ONLY', 0), (7, 16, 23, 'PUBLIC', 0),
    (8, 16, 21, 'PUBLIC', 0), (7, 16, 21, 'PUBLIC', 1),
    (7, 17, NULL, 'summary_only', 0), (7, 11, 22, 'SUMMARY_ONLY', 1),
    (8, 11, 22, 'SUMMARY_ONLY', 0), (7, 13, 22, 'PUBLIC', 0);
