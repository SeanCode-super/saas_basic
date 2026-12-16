-- V143__real_estate_fix_iam_data_scope_for_app_admin.sql
-- 修复 re_app_admin（房产应用管理员）进入 /iam/user、/iam/department、/iam/employee 时显示 0 部门 0 账号的问题：
-- IamController 使用 @RequireDataPermission("iam:department:list") / "iam:user:list" / "iam:employee:list" / "iam:position:list" 精确匹配，
-- 必须为 re_app_admin 补齐这 4 条 TENANT 级显式数据权限规则。

INSERT INTO iam_data_permission_rule (tenant_id, resource_code, resource_name, subject_type, subject_value, scope_type, status, remark, created_by, updated_by)
SELECT r.tenant_id, v.resource_code, v.resource_name, 'ROLE', CAST(r.id AS CHAR), 'TENANT', 'ENABLED', 'V143 房产应用管理员全企业组织与账号视图', 1, 1
FROM iam_role r
JOIN (
  SELECT 'iam:department:list' AS resource_code, '部门列表' AS resource_name
  UNION ALL SELECT 'iam:user:list', '用户列表'
  UNION ALL SELECT 'iam:employee:list', '员工列表'
  UNION ALL SELECT 'iam:position:list', '岗位列表'
) v
WHERE r.deleted = 0 AND r.role_code = 're_app_admin'
  AND NOT EXISTS (
    SELECT 1 FROM iam_data_permission_rule dpr
    WHERE dpr.tenant_id = r.tenant_id
      AND dpr.resource_code = v.resource_code
      AND dpr.subject_type = 'ROLE'
      AND dpr.subject_value = CAST(r.id AS CHAR)
      AND dpr.deleted = 0
  );
