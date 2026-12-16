-- V141__real_estate_role_hierarchy_permissions_and_users.sql
-- 1. 按组织层级重构各角色数据范围（data_scope_type）与数据权限规则，修复 18200001111 无部门绑定导致看不到下级的问题
-- 2. 按级别重新维护所有房产角色的菜单权限（iam_role_menu + iam_menu_permission 同步）
-- 3. 在 5 个组织/职能层级各新增 2 名标准中文测试用户（共 10 人），密码与 admin 一致

-- ==================== 第一部分：修复角色数据范围与 18200001111 组织归属 ====================
UPDATE iam_role SET data_scope_type = 'ALL'
WHERE deleted = 0 AND role_code IN ('platform_super_admin', 'platform_auditor', 'platform_ops', 're_app_admin', 're_group_analyst');

UPDATE iam_role SET data_scope_type = 'DEPT_AND_CHILDREN'
WHERE deleted = 0 AND role_code IN ('re_store_manager', 're_finance_reviewer', 're_commission_finance');

UPDATE iam_role SET data_scope_type = 'DEPT_ONLY'
WHERE deleted = 0 AND role_code IN ('re_site_agent', 're_cashier', 're_after_service');

UPDATE iam_role SET data_scope_type = 'SELF'
WHERE deleted = 0 AND role_code IN ('re_advisor', 'normal_staff');

-- 同步修正数据权限规则表中 re_app_admin / re_group_analyst 的范围为 TENANT（全企业穿透）
UPDATE iam_data_permission_rule dpr
JOIN iam_role r ON dpr.subject_type = 'ROLE' AND dpr.subject_value = CAST(r.id AS CHAR)
SET dpr.scope_type = 'TENANT'
WHERE dpr.deleted = 0 AND r.deleted = 0 AND r.role_code IN ('re_app_admin', 're_group_analyst');

-- 为 18200001111 补建员工档案并归属到顶级组织「万达集团」(dept_id = 1)
INSERT INTO iam_employee (tenant_id, employee_no, employee_name, dept_id, position_id, mobile, employee_status, remark, created_by, updated_by)
SELECT u.tenant_id, 'EMP-RE-ADMIN-1111', COALESCE(NULLIF(u.nickname, ''), '房产应用管理员'), d.id, 0, '18200001111', 'ACTIVE', 'V141 补齐集团组织归属', 1, 1
FROM iam_user u
JOIN iam_department d ON d.tenant_id = u.tenant_id AND d.parent_id = 0 AND d.deleted = 0
WHERE u.username = '18200001111' AND u.deleted = 0 AND (u.employee_id IS NULL OR u.employee_id = 0)
  AND NOT EXISTS (
    SELECT 1 FROM iam_employee e WHERE e.tenant_id = u.tenant_id AND e.employee_no = 'EMP-RE-ADMIN-1111' AND e.deleted = 0
  )
LIMIT 1;

UPDATE iam_user u
JOIN iam_employee e ON e.tenant_id = u.tenant_id AND e.employee_no = 'EMP-RE-ADMIN-1111' AND e.deleted = 0
SET u.employee_id = e.id, u.mobile = COALESCE(NULLIF(u.mobile, ''), '18200001111')
WHERE u.username = '18200001111' AND u.deleted = 0 AND (u.employee_id IS NULL OR u.employee_id = 0);

-- ==================== 第二部分：按级别重新维护所有房产角色菜单权限 ====================
-- 先逻辑清理房产业务角色旧的 iam_role_menu 和 iam_menu_permission，再按标准层级重新灌入
UPDATE iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id
SET rm.deleted = 1, rm.updated_by = 1
WHERE rm.deleted = 0 AND r.deleted = 0
  AND r.role_code IN (
    're_app_admin', 're_group_analyst', 're_store_manager', 're_site_agent',
    're_cashier', 're_finance_reviewer', 're_commission_finance', 're_after_service',
    're_advisor', 'normal_staff'
  );

UPDATE iam_menu_permission mp
JOIN iam_role r ON mp.subject_type = 'ROLE' AND mp.subject_value = CAST(r.id AS CHAR) AND r.tenant_id = mp.tenant_id
SET mp.deleted = 1
WHERE mp.deleted = 0 AND r.deleted = 0
  AND r.role_code IN (
    're_app_admin', 're_group_analyst', 're_store_manager', 're_site_agent',
    're_cashier', 're_finance_reviewer', 're_commission_finance', 're_after_service',
    're_advisor', 'normal_staff'
  );

-- 2.1 L1 房产应用管理员 (re_app_admin)：平台总览 + 全部房产页面 + 基础治理（用户/角色/组织/菜单）
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_app_admin'
  AND (
    m.app_code = 'real_estate'
    OR m.menu_code IN ('dashboard', 'iam_user', 'iam_role', 'iam_menu', 'iam_permission', 'org_department', 'org_employee', 'org_position')
  );

-- 2.2 L1 集团经营 (re_group_analyst)：平台总览 + 经营决策全部 + 组织指挥台/目标辅导 + 在售项目/销控表 + 资金回款对账 + 审批/公告
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_group_analyst'
  AND m.menu_code IN (
    'dashboard',
    're_analytics_rankings', 're_analytics_screen', 're_analytics_inventory', 're_analytics_conversion',
    're_analytics_targets', 're_analytics_revenue', 're_analytics_group',
    're_team_roster', 're_team_coaching',
    're_projects_list', 're_projects_inventory',
    're_funds_accounts', 're_funds_receipts', 're_funds_reconciliation',
    're_oa_approvals', 're_oa_notices'
  );

-- 2.3 L2/L3 店长与团队经理 (re_store_manager)：经营决策核心 + 团队管理全部 + 门店OA全部 + 客户跟进全部(含客资管理) + 项目房源全部 + 案场交易全部 + 我的佣金/分摊
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_store_manager'
  AND m.menu_code IN (
    'dashboard',
    're_analytics_rankings', 're_analytics_screen', 're_analytics_inventory', 're_analytics_conversion', 're_analytics_targets',
    're_team_roster', 're_team_pipeline', 're_team_coaching', 're_team_cooperation', 're_team_transfers',
    're_oa_approvals', 're_oa_leave', 're_oa_expenses', 're_oa_purchasing', 're_oa_notices', 're_oa_training',
    're_work_today', 're_work_calendar', 're_customers_opportunities', 're_customers_pool', 're_customers_dispatch',
    're_visits_schedule', 're_visits_followups',
    're_projects_list', 're_projects_inventory', 're_projects_pricing', 're_projects_checks', 're_projects_materials',
    're_matching_needs', 're_matching_recommendations', 're_matching_compare', 're_matching_shares', 're_matching_waitlist',
    're_onsite_filings', 're_onsite_reception', 're_onsite_disputes', 're_onsite_holds', 're_onsite_registrations', 're_onsite_opening',
    're_contracts_quotes', 're_contracts_orders', 're_contracts_buyers', 're_contracts_changes', 're_contracts_claims',
    're_commissions_mine', 're_commissions_contributions'
  );

-- 2.4 L4 案场专员 (re_site_agent)：客户工作 + 客资管理(可给销售下发客资) + 公海 + 带看 + 项目房源 + 案场开盘与交易 + 门店OA基础
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_site_agent'
  AND m.menu_code IN (
    're_work_today', 're_work_calendar', 're_customers_dispatch', 're_customers_pool', 're_visits_schedule',
    're_projects_list', 're_projects_inventory', 're_projects_checks', 're_projects_materials',
    're_onsite_filings', 're_onsite_reception', 're_onsite_holds', 're_onsite_registrations', 're_onsite_opening',
    're_contracts_orders', 're_contracts_buyers',
    're_oa_approvals', 're_oa_leave', 're_oa_notices'
  );

-- 2.5 L4 出纳 (re_cashier) & 资金复核员 (re_finance_reviewer)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code IN ('re_cashier', 're_finance_reviewer')
  AND m.menu_code IN (
    're_work_today', 're_work_calendar',
    're_funds_accounts', 're_funds_receipts', 're_funds_invoices', 're_funds_partners', 're_funds_expenses', 're_funds_reconciliation',
    're_oa_approvals', 're_oa_expenses', 're_oa_purchasing', 're_oa_notices'
  );

-- 2.6 L4 佣金财务 (re_commission_finance)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_commission_finance'
  AND m.menu_code IN (
    're_work_today', 're_work_calendar',
    're_commissions_mine', 're_commissions_contributions', 're_commissions_schemes',
    're_commissions_payments', 're_commissions_adjustments', 're_commissions_disputes',
    're_oa_approvals', 're_oa_notices'
  );

-- 2.7 L4 售后客服 (re_after_service)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_after_service'
  AND m.menu_code IN (
    're_work_today', 're_work_calendar', 're_customers_opportunities', 're_visits_followups',
    're_aftersales_handover', 're_aftersales_mortgages', 're_aftersales_delivery', 're_aftersales_tickets',
    're_oa_approvals', 're_oa_leave', 're_oa_notices'
  );

-- 2.8 L5 一线销售顾问 (re_advisor & normal_staff)：专注一线拓客、带看、选房、认购签约与个人佣金（不含客资下发与团队管理）
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code IN ('re_advisor', 'normal_staff')
  AND m.menu_code IN (
    're_work_today', 're_work_calendar', 're_customers_opportunities', 're_customers_pool',
    're_visits_schedule', 're_visits_followups',
    're_projects_list', 're_projects_inventory', 're_projects_materials',
    're_matching_needs', 're_matching_recommendations', 're_matching_compare', 're_matching_shares', 're_matching_waitlist',
    're_onsite_filings', 're_onsite_reception', 're_onsite_holds', 're_onsite_registrations', 're_onsite_opening',
    're_contracts_quotes', 're_contracts_orders', 're_contracts_buyers',
    're_commissions_mine',
    're_oa_approvals', 're_oa_leave', 're_oa_notices'
  );

-- 同步写入 iam_menu_permission，使「角色管理」抽屉勾选态与 iam_role_menu 100% 一致
INSERT INTO iam_menu_permission (tenant_id, menu_id, menu_code, subject_type, subject_value, button_codes_json, status, remark)
SELECT rm.tenant_id, m.id, m.menu_code, 'ROLE', CAST(rm.role_id AS CHAR), '[]', 'ENABLED', 'V141 按层级初始化'
FROM iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id
WHERE rm.deleted = 0 AND r.deleted = 0 AND m.deleted = 0 AND m.menu_type IN ('MENU', 'LINK')
  AND r.role_code IN (
    're_app_admin', 're_group_analyst', 're_store_manager', 're_site_agent',
    're_cashier', 're_finance_reviewer', 're_commission_finance', 're_after_service',
    're_advisor', 'normal_staff'
  );

-- 自动补全所有已授菜单的二级父目录 & 一级根目录到 iam_role_menu，保证左侧树结构完整显示
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT rm.tenant_id, rm.role_id, p.id, 1, 1
FROM iam_role_menu rm
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id AND m.deleted = 0
JOIN iam_menu p ON p.id = m.parent_id AND p.tenant_id = rm.tenant_id AND p.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu x
    WHERE x.tenant_id = rm.tenant_id AND x.role_id = rm.role_id AND x.menu_id = p.id AND x.deleted = 0
  );

INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT rm.tenant_id, rm.role_id, gp.id, 1, 1
FROM iam_role_menu rm
JOIN iam_menu p ON p.id = rm.menu_id AND p.tenant_id = rm.tenant_id AND p.deleted = 0
JOIN iam_menu gp ON gp.id = p.parent_id AND gp.tenant_id = rm.tenant_id AND gp.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu x
    WHERE x.tenant_id = rm.tenant_id AND x.role_id = rm.role_id AND x.menu_id = gp.id AND x.deleted = 0
  );

-- ==================== 第三部分：各层级各新增 2 名标准中文用户（共 10 人） ====================
-- 1) 先在 iam_employee 创建 10 名员工并挂靠到对应组织节点（仅 tenant_id = 1 主租户）
INSERT INTO iam_employee (tenant_id, employee_no, employee_name, dept_id, position_id, mobile, employee_status, remark, created_by, updated_by)
SELECT 1, v.emp_no, v.emp_name, d.id, 0, v.mobile, 'ACTIVE', v.remark, 1, 1
FROM (
  SELECT 'EMP-L1-01' AS emp_no, '周明远' AS emp_name, 'PLATFORM' AS dept_code, '13900001001' AS mobile, 'L1集团房产应用管理员' AS remark
  UNION ALL SELECT 'EMP-L1-02', '林知行', 'PLATFORM', '13900001002', 'L1集团经营分析师'
  UNION ALL SELECT 'EMP-L2-01', '陈志强', 'PLATFORM_SECURITY', '13900002001', 'L2北京总区营销经理'
  UNION ALL SELECT 'EMP-L2-02', '赵海涛', 'PLATFORM_OPS', '13900002002', 'L2秦皇岛区域经理'
  UNION ALL SELECT 'EMP-L3-01', '孙丽华', 'haidian', '13900003001', 'L3海淀区门店店长'
  UNION ALL SELECT 'EMP-L3-02', '吴建军', 'RE_PREVIEW_STORE', '13900003002', 'L3玉带湾售楼处店长'
  UNION ALL SELECT 'EMP-L4-01', '钱思琪', 'RE_PREVIEW_STORE', '13900004001', 'L4玉带湾案场专员(含客资下发)'
  UNION ALL SELECT 'EMP-L4-02', '郑文博', 'PLATFORM', '13900004002', 'L4集团资金与佣金财务'
  UNION ALL SELECT 'EMP-L5-01', '李晓峰', 'haidian', '13900005001', 'L5海淀区置业顾问'
  UNION ALL SELECT 'EMP-L5-02', '张雨晴', 'RE_PREVIEW_STORE', '13900005002', 'L5玉带湾置业顾问'
) v
JOIN iam_department d ON d.tenant_id = 1 AND d.dept_code = v.dept_code AND d.deleted = 0
WHERE NOT EXISTS (
  SELECT 1 FROM iam_employee e WHERE e.tenant_id = 1 AND e.employee_no = v.emp_no AND e.deleted = 0
);

-- 2) 创建对应的 10 个登录账号（密码哈希复用 admin 密码，public_id 符合 UUIDv7 约束）
INSERT INTO iam_user (tenant_id, public_id, user_code, username, nickname, employee_id, user_type, status, mobile, password_hash, need_reset_password, remark, created_by, updated_by)
SELECT 1, v.pub_id, v.user_code, v.username, v.nickname, e.id, 'STAFF', 'ENABLED', v.mobile,
       (SELECT pwd.password_hash FROM (SELECT password_hash FROM iam_user WHERE tenant_id = 1 AND username = 'admin' AND deleted = 0 LIMIT 1) pwd),
       0, v.remark, 1, 1
FROM (
  SELECT '0193c400-0001-7000-8000-000000000101' AS pub_id, 'USR-L1-01' AS user_code, 're_admin_1' AS username, '周明远' AS nickname, 'EMP-L1-01' AS emp_no, '13900001001' AS mobile, 'L1集团房产应用管理员' AS remark
  UNION ALL SELECT '0193c400-0002-7000-8000-000000000102', 'USR-L1-02', 're_analyst_1', '林知行', 'EMP-L1-02', '13900001002', 'L1集团经营分析师'
  UNION ALL SELECT '0193c400-0003-7000-8000-000000000103', 'USR-L2-01', 'bj_director_1', '陈志强', 'EMP-L2-01', '13900002001', 'L2北京总区营销经理'
  UNION ALL SELECT '0193c400-0004-7000-8000-000000000104', 'USR-L2-02', 'qhd_director_1', '赵海涛', 'EMP-L2-02', '13900002002', 'L2秦皇岛区域经理'
  UNION ALL SELECT '0193c400-0005-7000-8000-000000000105', 'USR-L3-01', 'hd_manager_1', '孙丽华', 'EMP-L3-01', '13900003001', 'L3海淀区门店店长'
  UNION ALL SELECT '0193c400-0006-7000-8000-000000000106', 'USR-L3-02', 'ydw_manager_1', '吴建军', 'EMP-L3-02', '13900003002', 'L3玉带湾售楼处店长'
  UNION ALL SELECT '0193c400-0007-7000-8000-000000000107', 'USR-L4-01', 'site_agent_1', '钱思琪', 'EMP-L4-01', '13900004001', 'L4玉带湾案场专员'
  UNION ALL SELECT '0193c400-0008-7000-8000-000000000108', 'USR-L4-02', 'finance_comm_1', '郑文博', 'EMP-L4-02', '13900004002', 'L4集团资金与佣金财务'
  UNION ALL SELECT '0193c400-0009-7000-8000-000000000109', 'USR-L5-01', 'advisor_hd_1', '李晓峰', 'EMP-L5-01', '13900005001', 'L5海淀区置业顾问'
  UNION ALL SELECT '0193c400-0010-7000-8000-000000000110', 'USR-L5-02', 'advisor_ydw_1', '张雨晴', 'EMP-L5-02', '13900005002', 'L5玉带湾置业顾问'
) v
JOIN iam_employee e ON e.tenant_id = 1 AND e.employee_no = v.emp_no AND e.deleted = 0
WHERE NOT EXISTS (
  SELECT 1 FROM iam_user u WHERE u.tenant_id = 1 AND u.username = v.username AND u.deleted = 0
);

-- 3) 为 10 名新用户绑定对应层级角色
INSERT INTO iam_user_role (tenant_id, user_id, role_id, created_by, updated_by)
SELECT 1, u.id, r.id, 1, 1
FROM (
  SELECT 're_admin_1' AS username, 're_app_admin' AS role_code
  UNION ALL SELECT 're_analyst_1', 're_group_analyst'
  UNION ALL SELECT 'bj_director_1', 're_store_manager'
  UNION ALL SELECT 'qhd_director_1', 're_store_manager'
  UNION ALL SELECT 'hd_manager_1', 're_store_manager'
  UNION ALL SELECT 'ydw_manager_1', 're_store_manager'
  UNION ALL SELECT 'site_agent_1', 're_site_agent'
  UNION ALL SELECT 'finance_comm_1', 're_cashier'
  UNION ALL SELECT 'finance_comm_1', 're_commission_finance'
  UNION ALL SELECT 'advisor_hd_1', 're_advisor'
  UNION ALL SELECT 'advisor_ydw_1', 're_advisor'
) m
JOIN iam_user u ON u.tenant_id = 1 AND u.username = m.username AND u.deleted = 0
JOIN iam_role r ON r.tenant_id = 1 AND r.role_code = m.role_code AND r.deleted = 0
WHERE NOT EXISTS (
  SELECT 1 FROM iam_user_role ur WHERE ur.tenant_id = 1 AND ur.user_id = u.id AND ur.role_id = r.id AND ur.deleted = 0
);
