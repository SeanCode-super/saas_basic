-- V142__real_estate_fix_admin_iam_403_and_sync_role_apis.sql
-- 1. 修复 re_app_admin（房产应用管理员）访问 /iam/user、/iam/role、/iam/department 报 403 的问题：
--    补齐真实的组织与身份菜单编码（iam_department/iam_employee/iam_position/iam_menu_center/iam_data_scope_center/iam_user_role/iam_role_api/organization）
--    以及对应的全部 iam:* 与 biz_real_estate:* 接口权限。
-- 2. 按级别同步校准所有房产业务角色的 iam_role_api 接口动作权限（create/update/phone/oa_review/manage 等），确保菜单与接口权限 100% 匹配无 403。

-- 1) 为 re_app_admin 补齐真实存在的组织与身份管理菜单
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_app_admin'
  AND m.menu_code IN (
    'organization', 'iam_overview', 'iam_department', 'iam_position', 'iam_employee',
    'iam_user', 'iam_role', 'iam_menu_center', 'iam_data_scope_center', 'iam_user_role', 'iam_role_api'
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu rm
    WHERE rm.tenant_id = r.tenant_id AND rm.role_id = r.id AND rm.menu_id = m.id AND rm.deleted = 0
  );

INSERT INTO iam_menu_permission (tenant_id, menu_id, menu_code, subject_type, subject_value, button_codes_json, status, remark)
SELECT rm.tenant_id, m.id, m.menu_code, 'ROLE', CAST(rm.role_id AS CHAR), '[]', 'ENABLED', 'V142 补齐房产管理员组织与权限菜单'
FROM iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id
WHERE rm.deleted = 0 AND r.deleted = 0 AND r.role_code = 're_app_admin'
  AND m.deleted = 0 AND m.menu_type IN ('MENU', 'LINK')
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu_permission mp
    WHERE mp.tenant_id = rm.tenant_id AND mp.menu_id = m.id
      AND mp.subject_type = 'ROLE' AND mp.subject_value = CAST(rm.role_id AS CHAR) AND mp.deleted = 0
  );

-- 补齐新增菜单的父目录（二级与一级）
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

-- 2) 为 re_app_admin 授予全部 biz_real_estate:*、iam:* 与 dashboard:metrics:query 接口资源
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, ar.id, 1, 1
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_app_admin'
  AND (
    ar.resource_code LIKE 'biz_real_estate:%'
    OR ar.resource_code LIKE 'iam:%'
    OR ar.resource_code = 'dashboard:metrics:query'
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_api ra
    WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.api_resource_id = ar.id AND ra.deleted = 0
  );

-- 3) 为 re_store_manager 补齐完整管理与一线动作接口权限（含 create/update/phone/manage/oa_review/assign/merge 等）
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, ar.id, 1, 1
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_store_manager'
  AND ar.resource_code IN (
    'dashboard:metrics:query',
    'biz_real_estate:query', 'biz_real_estate:create', 'biz_real_estate:update', 'biz_real_estate:phone',
    'biz_real_estate:followup', 'biz_real_estate:visit', 'biz_real_estate:pool', 'biz_real_estate:assign',
    'biz_real_estate:merge', 'biz_real_estate:ai', 'biz_real_estate:unit', 'biz_real_estate:trade',
    'biz_real_estate:lottery', 'biz_real_estate:cooperate', 'biz_real_estate:team', 'biz_real_estate:manage',
    'biz_real_estate:analytics', 'biz_real_estate:oa', 'biz_real_estate:oa_review', 'biz_real_estate:notif',
    'biz_real_estate:commission_self', 'biz_real_estate:commission_review'
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_api ra
    WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.api_resource_id = ar.id AND ra.deleted = 0
  );

-- 4) 为 re_site_agent（案场专员）补齐客资建档与案场操作权限
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, ar.id, 1, 1
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_site_agent'
  AND ar.resource_code IN (
    'biz_real_estate:query', 'biz_real_estate:create', 'biz_real_estate:update',
    'biz_real_estate:unit', 'biz_real_estate:trade', 'biz_real_estate:lottery',
    'biz_real_estate:visit', 'biz_real_estate:pool', 'biz_real_estate:oa', 'biz_real_estate:notif'
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_api ra
    WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.api_resource_id = ar.id AND ra.deleted = 0
  );

-- 5) 为 re_advisor / normal_staff（一线销售）补齐建档/编辑/查号/跟进/带看/选房/交易权限
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, ar.id, 1, 1
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code IN ('re_advisor', 'normal_staff')
  AND ar.resource_code IN (
    'biz_real_estate:query', 'biz_real_estate:create', 'biz_real_estate:update', 'biz_real_estate:phone',
    'biz_real_estate:followup', 'biz_real_estate:visit', 'biz_real_estate:pool', 'biz_real_estate:ai',
    'biz_real_estate:trade', 'biz_real_estate:lottery', 'biz_real_estate:commission_self',
    'biz_real_estate:oa', 'biz_real_estate:notif'
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_api ra
    WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.api_resource_id = ar.id AND ra.deleted = 0
  );

-- 6) 为 re_group_analyst 补齐 dashboard 与只读查询接口
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, ar.id, 1, 1
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_group_analyst'
  AND ar.resource_code IN (
    'dashboard:metrics:query', 'biz_real_estate:query', 'biz_real_estate:analytics',
    'biz_real_estate:team', 'biz_real_estate:fund_documents', 'biz_real_estate:oa', 'biz_real_estate:notif'
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_api ra
    WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.api_resource_id = ar.id AND ra.deleted = 0
  );
