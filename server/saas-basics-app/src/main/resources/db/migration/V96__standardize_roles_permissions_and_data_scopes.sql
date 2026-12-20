-- V96: Standardize Enterprise Platform Role Hierarchy, Synchronized PC/Mobile Menus, APIs & Data Permission Matrix
-- 1. Clean up residual test roles and cross-tenant / wildcard '*' data permission rules
-- 2. Standardize 6 enterprise platform roles across L1-L4 (ALL / DEPT_AND_CHILDREN / DEPT_ONLY / SELF)
-- 3. Synchronize least-privilege API resources (iam_role_api)
-- 4. Synchronize PC menus + action buttons + Mobile App menus + parent directories (iam_role_menu & iam_menu_permission)
-- 5. Standardize 6 enterprise data scope templates (iam_data_scope) and complete role data permission rules (iam_data_permission_rule)

-- ==================== 1. 清理测试残余与孤儿/遮蔽规则 ====================
UPDATE iam_role
SET deleted = 1, deleted_at = NOW(3), status = 'DISABLED', updated_by = 1, updated_at = NOW(3)
WHERE deleted = 0
  AND (
    role_code IN ('RBAC_RO_PROBE', 'E2E测试角色', 'e2e_test_role_99')
    OR role_name IN ('只读权限校验临时角色', 'e2e_test_role_99', 'E2E测试角色')
  );

UPDATE iam_data_permission_rule d
LEFT JOIN iam_role r
  ON d.subject_type = 'ROLE'
 AND r.tenant_id = d.tenant_id
 AND r.deleted = 0
 AND (d.subject_value = CAST(r.id AS CHAR) OR d.subject_value = r.role_code)
SET d.deleted = 1, d.deleted_at = NOW(3), d.updated_by = 1
WHERE d.deleted = 0
  AND d.subject_type = 'ROLE'
  AND (r.id IS NULL OR d.resource_code = '*');

-- ==================== 2. 规范化 6 大标准企业平台角色（L1 -> L4） ====================
UPDATE iam_role SET role_name = '平台超级管理员', role_type = 'PLATFORM', data_scope_type = 'ALL', sort_no = 1, status = 'ENABLED',
  remark = 'L1 平台最高权限超级管理员，拥有全平台 PC/移动端菜单、接口与全企业数据访问权限'
WHERE deleted = 0 AND role_code = 'platform_super_admin';

UPDATE iam_role SET role_name = '安全审计总监', role_type = 'PLATFORM', data_scope_type = 'ALL', sort_no = 2, status = 'ENABLED',
  remark = 'L1 安全与合规审计角色，负责全企业操作审计、登录密码策略、权限诊断、文件访问审计与全域只读核查'
WHERE deleted = 0 AND role_code = 'platform_auditor';

UPDATE iam_role SET role_name = '平台运营总监', role_type = 'PLATFORM', data_scope_type = 'ALL', sort_no = 3, status = 'ENABLED',
  remark = 'L1 平台运营与服务治理角色，负责系统配置、调度任务、集成数据源、AI 助手、CRM/ERP 运营总览与审批办理'
WHERE deleted = 0 AND role_code = 'platform_ops';

UPDATE iam_role SET role_name = '普通业务员工', role_type = 'TENANT_CUSTOM', data_scope_type = 'SELF', sort_no = 50, status = 'ENABLED',
  remark = 'L4 标准一线业务员工，仅访问本人经办的客户档案、外勤跟进、移动审批待办与个人导出文件'
WHERE deleted = 0 AND role_code = 'normal_staff';

-- 补齐标准 L2 部门业务经理与 L3 运营财务专员（及如缺失则补齐 normal_staff）
INSERT INTO iam_role (
  tenant_id, role_group_id, role_code, role_name, role_type, data_scope_type, status, is_system, sort_no, remark, created_by, updated_by
)
SELECT 1, 0, seed.role_code, seed.role_name, seed.role_type, seed.data_scope_type, 'ENABLED', 0, seed.sort_no, seed.remark, 1, 1
FROM (
  SELECT 'dept_manager' AS role_code, '部门业务经理' AS role_name, 'BUSINESS' AS role_type, 'DEPT_AND_CHILDREN' AS data_scope_type, 20 AS sort_no,
         'L2 部门与团队负责人，管理本部门及下级客户公海、商机合同、仓储采购订单、审批办理与团队组织档案' AS remark
  UNION ALL
  SELECT 'finance_specialist', '运营与财务专员', 'BUSINESS', 'DEPT_ONLY', 30,
         'L3 本部门运营与财务执行岗位，负责本部门合同回款核算、采购履约单据、报表打印与审批流转'
  UNION ALL
  SELECT 'normal_staff', '普通业务员工', 'TENANT_CUSTOM', 'SELF', 50,
         'L4 标准一线业务员工，仅访问本人经办的客户档案、外勤跟进、移动审批待办与个人导出文件'
) seed
WHERE NOT EXISTS (
  SELECT 1 FROM iam_role r WHERE r.tenant_id = 1 AND r.role_code = seed.role_code AND r.deleted = 0
);

-- ==================== 3. 重置并精准同步 6 个标准平台角色的 API 权限 ====================
UPDATE iam_role_api ra
JOIN iam_role r ON r.id = ra.role_id AND r.tenant_id = ra.tenant_id
SET ra.deleted = 1, ra.deleted_at = NOW(3), ra.updated_by = 1
WHERE ra.deleted = 0 AND r.deleted = 0
  AND r.role_code IN (
    'platform_super_admin', 'platform_auditor', 'platform_ops',
    'dept_manager', 'finance_specialist', 'normal_staff'
  );

-- 3.1 platform_super_admin: 全量启用 API
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V96 super admin api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'platform_super_admin';

-- 3.2 platform_auditor: 审计 + 安全策略 + 全域 IAM/文件/流程只读查询
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V96 auditor api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'platform_auditor'
  AND ar.resource_code IN (
    'dashboard:metrics:query',
    'audit:operation:query', 'audit:security:write',
    'iam:overview:query', 'iam:user:query', 'iam:role:query', 'iam:menu:query',
    'iam:api-resource:query', 'iam:data-scope:query', 'iam:login-policy:query',
    'iam:password-policy:query', 'iam:role-api:query', 'iam:user-role:query', 'iam:user-person-binding:query',
    'file:object:query', 'report:print:query', 'system:config:query',
    'workflow:definition:query', 'workflow:instance:query', 'workflow:task:query',
    'crm:customer:query', 'crm:contract:query'
  );

-- 3.3 platform_ops: 平台运维、调度、集成、AI、CRM/ERP 只读与审批办理
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V96 ops api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'platform_ops'
  AND ar.resource_code IN (
    'dashboard:metrics:query',
    'system:config:query', 'system:config:write', 'system:sequence:query', 'system:sequence:write',
    'scheduler:job:query', 'scheduler:job:write',
    'integration:datasource:query', 'integration:datasource:write',
    'file:object:query', 'file:storage:write', 'report:print:query',
    'iam:overview:query', 'iam:user:query', 'iam:role:query',
    'crm:customer:query', 'crm:clue:query', 'crm:business:query', 'crm:contract:query', 'crm:receivable:query',
    'erp:inventory:query', 'erp:product:query', 'erp:purchase:query',
    'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write',
    'workflow:task:query', 'workflow:task:write'
  );

-- 3.4 dept_manager (L2 部门业务经理)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V96 dept_manager api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'dept_manager'
  AND ar.resource_code IN (
    'dashboard:metrics:query', 'iam:user:query', 'file:object:query', 'report:print:query', 'system:config:query',
    'crm:customer:query', 'crm:customer:create', 'crm:customer:claim', 'crm:customer:return',
    'crm:clue:query', 'crm:business:query', 'crm:contract:query', 'crm:receivable:query',
    'erp:inventory:query', 'erp:product:query', 'erp:purchase:query', 'erp:purchase:confirm',
    'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write',
    'workflow:task:query', 'workflow:task:write', 'codegen:project:query'
  );

-- 3.5 finance_specialist (L3 运营与财务专员)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V96 finance_specialist api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'finance_specialist'
  AND ar.resource_code IN (
    'dashboard:metrics:query', 'iam:user:query', 'file:object:query', 'report:print:query',
    'crm:customer:query', 'crm:contract:query', 'crm:receivable:query',
    'erp:inventory:query', 'erp:product:query', 'erp:purchase:query', 'erp:purchase:confirm',
    'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query'
  );

-- 3.6 normal_staff (L4 普通业务员工)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V96 normal_staff api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'normal_staff'
  AND ar.resource_code IN (
    'dashboard:metrics:query', 'iam:user:query', 'file:object:query',
    'crm:customer:query', 'crm:customer:create', 'crm:customer:claim', 'crm:customer:return',
    'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query'
  );

-- ==================== 4. 重置并强同步 PC 菜单 + 按钮 + 移动端 App 菜单 ====================
UPDATE iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id
SET rm.deleted = 1, rm.deleted_at = NOW(3), rm.updated_by = 1
WHERE rm.deleted = 0 AND r.deleted = 0
  AND r.role_code IN (
    'platform_super_admin', 'platform_auditor', 'platform_ops',
    'dept_manager', 'finance_specialist', 'normal_staff'
  );

UPDATE iam_menu_permission mp
JOIN iam_role r ON mp.subject_type = 'ROLE' AND mp.subject_value = CAST(r.id AS CHAR) AND r.tenant_id = mp.tenant_id
SET mp.deleted = 1, mp.deleted_at = NOW(3), mp.updated_by = 1
WHERE mp.deleted = 0 AND r.deleted = 0
  AND r.role_code IN (
    'platform_super_admin', 'platform_auditor', 'platform_ops',
    'dept_manager', 'finance_specialist', 'normal_staff'
  );

-- 4.1 platform_super_admin: 全量启用 PC + MOBILE 菜单
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, m.id, 1, 1, 'V96 super admin all menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'platform_super_admin';

-- 4.2 platform_auditor: 审计安全 + 权限只读 + 文件审计 + 审批只读
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V96 auditor pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 'platform_auditor'
  AND (
    m.app_code = 'audit'
    OR m.menu_code IN (
      'dashboard', 'file_audit', 'file_download_center', 'workflow',
      'iam_overview', 'iam_user', 'iam_role', 'iam_menu_center', 'iam_api_resource',
      'iam_data_scope_center', 'iam_login_policy', 'iam_password_policy', 'iam_inspector'
    )
  );

-- 4.3 platform_ops: 运营、调度、集成、系统配置、CRM/ERP 概览与审批
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V96 ops pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 'platform_ops'
  AND (
    m.app_code IN ('crm', 'erp', 'scheduler', 'integration')
    OR m.menu_code IN ('dashboard', 'workflow', 'file_download_center', 'report_print', 'server_monitor', 'system_notification')
  );

-- 4.4 dept_manager: 部门业务全模块（总览 + CRM 全部 + ERP 全部 + 审批 + 导出 + 报表 + 组织查看）
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V96 dept_manager pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 'dept_manager'
  AND (
    m.app_code IN ('crm', 'erp')
    OR m.menu_code IN ('dashboard', 'workflow', 'file_download_center', 'report_print', 'organization', 'iam_user')
  );

-- 4.5 finance_specialist: 合同回款 + 采购库存 + 报表打印 + 审批 + 导出
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V96 finance_specialist pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 'finance_specialist'
  AND m.menu_code IN (
    'dashboard', 'workflow', 'file_download_center', 'report_print',
    'crm_customer', 'crm_contract', 'crm_receivable',
    'erp_product', 'erp_inventory', 'erp_purchase'
  );

-- 4.6 normal_staff: 总览 + 审批 + 客户公海 + 导出中心
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V96 normal_staff pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 'normal_staff'
  AND m.menu_code IN ('dashboard', 'workflow', 'crm_customer', 'file_download_center');

-- 4.7 自动匹配已授权 PC 页面下持有对应 API 权限的 BUTTON 按钮
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT rm.tenant_id, rm.role_id, btn.id, 1, 1, 'V96 auto-matched pc buttons'
FROM iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id AND r.deleted = 0 AND r.role_code != 'platform_super_admin'
JOIN iam_menu btn
  ON btn.parent_id = rm.menu_id
 AND btn.tenant_id = rm.tenant_id
 AND COALESCE(btn.client_type, 'PC') = 'PC'
 AND btn.menu_type = 'BUTTON'
 AND btn.status = 'ENABLED'
 AND btn.deleted = 0
WHERE rm.deleted = 0
  AND (
    btn.permission_code IS NULL
    OR EXISTS (
      SELECT 1 FROM iam_role_api ra
      JOIN iam_api_resource ar ON ar.id = ra.api_resource_id AND ar.tenant_id = ra.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
      WHERE ra.tenant_id = rm.tenant_id AND ra.role_id = rm.role_id AND ra.deleted = 0
        AND ar.resource_code = btn.permission_code
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = rm.tenant_id AND g.role_id = rm.role_id AND g.menu_id = btn.id AND g.deleted = 0
  );

-- 4.8 精准同步非超管角色的 MOBILE 菜单（严格依据 iam_role_api 匹配）
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, mob.id, 1, 1, 'V96 matched mobile menus'
FROM iam_role r
JOIN iam_menu mob
  ON mob.tenant_id = r.tenant_id
 AND mob.client_type = 'MOBILE'
 AND mob.menu_type IN ('MENU', 'LINK', 'BUTTON')
 AND mob.status = 'ENABLED'
 AND mob.deleted = 0
WHERE r.deleted = 0
  AND r.status = 'ENABLED'
  AND r.role_code IN ('platform_auditor', 'platform_ops', 'dept_manager', 'finance_specialist', 'normal_staff')
  AND (
    mob.permission_code IS NULL
    OR EXISTS (
      SELECT 1 FROM iam_role_api ra
      JOIN iam_api_resource ar ON ar.id = ra.api_resource_id AND ar.tenant_id = ra.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
      WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.deleted = 0
        AND ar.resource_code = mob.permission_code
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = r.tenant_id AND g.role_id = r.id AND g.menu_id = mob.id AND g.deleted = 0
  );

-- 4.9 递归补齐祖先目录
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT rm.tenant_id, rm.role_id, p.id, 1, 1, 'V96 ancestor dir L1'
FROM iam_role_menu rm
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id AND m.deleted = 0 AND m.parent_id > 0
JOIN iam_menu p ON p.id = m.parent_id AND p.tenant_id = rm.tenant_id AND p.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu x
    WHERE x.tenant_id = rm.tenant_id AND x.role_id = rm.role_id AND x.menu_id = p.id AND x.deleted = 0
  );

INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT rm.tenant_id, rm.role_id, p.id, 1, 1, 'V96 ancestor dir L2'
FROM iam_role_menu rm
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id AND m.deleted = 0 AND m.parent_id > 0
JOIN iam_menu p ON p.id = m.parent_id AND p.tenant_id = rm.tenant_id AND p.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu x
    WHERE x.tenant_id = rm.tenant_id AND x.role_id = rm.role_id AND x.menu_id = p.id AND x.deleted = 0
  );

-- 4.10 同步刷新 iam_menu_permission 兼容表
INSERT INTO iam_menu_permission (
  tenant_id, menu_id, menu_code, subject_type, subject_value, button_codes_json, status, remark, created_by, updated_by
)
SELECT
  rm.tenant_id,
  m.id,
  m.menu_code,
  'ROLE',
  CAST(rm.role_id AS CHAR),
  IFNULL((
    SELECT JSON_ARRAYAGG(b.menu_code)
    FROM iam_role_menu brm
    JOIN iam_menu b ON b.id = brm.menu_id AND b.tenant_id = brm.tenant_id AND b.deleted = 0
    WHERE brm.tenant_id = rm.tenant_id AND brm.role_id = rm.role_id AND brm.deleted = 0
      AND b.parent_id = m.id AND b.menu_type = 'BUTTON'
  ), JSON_ARRAY()),
  'ENABLED',
  'V96 角色菜单权限强同步',
  1,
  1
FROM iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id AND r.deleted = 0
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id AND m.deleted = 0
WHERE rm.deleted = 0
  AND m.menu_type IN ('MENU', 'LINK')
  AND r.role_code IN ('platform_super_admin', 'platform_auditor', 'platform_ops', 'dept_manager', 'finance_specialist', 'normal_staff')
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu_permission mp
    WHERE mp.tenant_id = rm.tenant_id AND mp.menu_id = m.id
      AND mp.subject_type = 'ROLE' AND mp.subject_value = CAST(rm.role_id AS CHAR) AND mp.deleted = 0
  );

-- ==================== 5. 标准化 6 大企业级数据范围模板 (iam_data_scope) ====================
UPDATE iam_data_scope
SET scope_name = '全企业全部数据', scope_type = 'ALL', status = 'ENABLED', remark = '全企业穿透查看，无部门行级隔离'
WHERE deleted = 0 AND scope_code = 'ALL_ACCESS';

UPDATE iam_data_scope
SET scope_name = '本部门及下级子部门', scope_type = 'DEPT_AND_CHILDREN', status = 'ENABLED', remark = '动态穿透所属部门及全部递归下级子部门数据'
WHERE deleted = 0 AND scope_code = 'ORG_TREE';

UPDATE iam_data_scope
SET scope_name = '仅限本人经办数据', scope_type = 'SELF', status = 'ENABLED', remark = '最严格行级隔离，仅查看本人创建或经办的数据'
WHERE deleted = 0 AND scope_code = 'SELF_ONLY';

INSERT INTO iam_data_scope (tenant_id, scope_code, scope_name, scope_type, scope_rule_json, status, remark, created_by, updated_by)
SELECT t.tenant_id, tpl.scope_code, tpl.scope_name, tpl.scope_type, JSON_OBJECT(), 'ENABLED', tpl.remark, 1, 1
FROM (
  SELECT id AS tenant_id FROM plat_tenant WHERE deleted = 0
  UNION
  SELECT 1 AS tenant_id
) t
JOIN (
  SELECT 'ALL_ACCESS' AS scope_code, '全企业全部数据' AS scope_name, 'ALL' AS scope_type, '全企业穿透查看，无部门行级隔离' AS remark
  UNION ALL SELECT 'ORG_BRANCH', '本公司及下属分支', 'ORG_AND_CHILDREN', '查阅所属法人公司主体及全部下属分支机构数据'
  UNION ALL SELECT 'ORG_TREE', '本部门及下级子部门', 'DEPT_AND_CHILDREN', '动态穿透所属部门及全部递归下级子部门数据'
  UNION ALL SELECT 'DEPT_ONLY', '仅限本部门数据', 'DEPT_ONLY', '仅能查阅本人直接归属部门数据，不含下级子部门'
  UNION ALL SELECT 'SELF_SUBORDINATES', '本人及直属下级', 'SELF_AND_SUBORDINATES', '查阅本人经办及组织汇报线直属下属数据'
  UNION ALL SELECT 'SELF_ONLY', '仅限本人经办数据', 'SELF', '最严格行级隔离，仅查看本人创建或经办的数据'
) tpl ON 1 = 1
WHERE NOT EXISTS (
  SELECT 1 FROM iam_data_scope s
  WHERE s.tenant_id = t.tenant_id AND s.scope_code = tpl.scope_code AND s.deleted = 0
);

-- ==================== 6. 全量重建标准角色数据权限规则矩阵 (iam_data_permission_rule) ====================
UPDATE iam_data_permission_rule d
JOIN iam_role r
  ON d.subject_type = 'ROLE'
 AND r.tenant_id = d.tenant_id
 AND r.deleted = 0
 AND (d.subject_value = CAST(r.id AS CHAR) OR d.subject_value = r.role_code)
SET d.deleted = 1, d.deleted_at = NOW(3), d.updated_by = 1
WHERE d.deleted = 0
  AND r.status = 'ENABLED';

-- 6.1 组织架构基础字典域（部门、岗位）：所有启用角色授予 ALL
INSERT INTO iam_data_permission_rule (
  tenant_id, resource_code, resource_name, subject_type, subject_value, scope_type, config_json, status, remark, created_by, updated_by
)
SELECT
  r.tenant_id, res.resource_code, res.resource_name, 'ROLE', CAST(r.id AS CHAR), 'ALL', JSON_OBJECT(), 'ENABLED',
  CONCAT('标准组织架构可读基线 · ', r.role_name), 1, 1
FROM iam_role r
JOIN (
  SELECT 'iam:department:list' AS resource_code, '组织部门架构数据' AS resource_name
  UNION ALL SELECT 'iam:position:list', '岗位职务体系数据'
) res ON 1 = 1
WHERE r.deleted = 0 AND r.status = 'ENABLED'
ON DUPLICATE KEY UPDATE
  resource_name = VALUES(resource_name),
  config_json = VALUES(config_json),
  status = 'ENABLED',
  remark = VALUES(remark),
  deleted = 0,
  deleted_at = NULL,
  updated_by = 1,
  updated_at = NOW(3);

-- 6.2 平台核心受控业务域：严格按角色层级 data_scope_type 同步配置
INSERT INTO iam_data_permission_rule (
  tenant_id, resource_code, resource_name, subject_type, subject_value, scope_type, config_json, status, remark, created_by, updated_by
)
SELECT
  r.tenant_id,
  res.resource_code,
  res.resource_name,
  'ROLE',
  CAST(r.id AS CHAR),
  CASE
    WHEN r.data_scope_type IN ('ALL', 'TENANT') THEN 'ALL'
    WHEN r.data_scope_type IN ('DEPT_AND_CHILDREN', 'DEPT_ONLY', 'SELF', 'SELF_AND_SUBORDINATES', 'ORG_AND_CHILDREN') THEN r.data_scope_type
    ELSE 'SELF'
  END,
  JSON_OBJECT(),
  'ENABLED',
  CONCAT('标准角色数据边界同步 · ', r.role_name),
  1,
  1
FROM iam_role r
JOIN (
  SELECT 'iam:user:list' AS resource_code, 'IAM 用户档案台账' AS resource_name
  UNION ALL SELECT 'iam:employee:list', '员工花名册档案'
  UNION ALL SELECT 'crm:customer', 'CRM 客户档案主数据'
  UNION ALL SELECT 'crm:*', 'CRM 线索/商机/合同/跟进域'
  UNION ALL SELECT 'erp:order', 'ERP 采购履约订单'
  UNION ALL SELECT 'erp:*', 'ERP 商品与库存流水域'
  UNION ALL SELECT 'workflow:instance', '工作流审批实例'
  UNION ALL SELECT 'file:object', '文件中心与导出对象'
) res ON 1 = 1
WHERE r.deleted = 0 AND r.status = 'ENABLED'
ON DUPLICATE KEY UPDATE
  resource_name = VALUES(resource_name),
  config_json = VALUES(config_json),
  status = 'ENABLED',
  remark = VALUES(remark),
  deleted = 0,
  deleted_at = NULL,
  updated_by = 1,
  updated_at = NOW(3);
