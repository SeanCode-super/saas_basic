-- V146: Fix wildcard '*' data permission rule shadowing all non-admin roles on @DataScope queries
-- and explicitly register real_estate:opportunity & real_estate:team rules for all real-estate roles.

-- 1. Remove the overly broad '*' rule for re_app_admin (re_app_admin already has explicit iam:* rules from V143
--    and explicit real_estate:* rules below). Leaving '*' for a single role causes DataPermissionRuleService to
--    short-circuit before resolveRoleFallbackSpec() and return denyAll() for every other role!
UPDATE iam_data_permission_rule
SET deleted = 1,
    deleted_at = NOW(),
    updated_at = NOW()
WHERE tenant_id = 1
  AND resource_code = '*'
  AND subject_type = 'ROLE'
  AND deleted = 0;

-- 2. Explicitly seed real_estate:opportunity data permission rules for all enabled real-estate roles
INSERT INTO iam_data_permission_rule (
    tenant_id, resource_code, resource_name, subject_type, subject_value,
    scope_type, config_json, status, created_by, created_at, updated_by, updated_at, deleted, version, remark
)
SELECT
    r.tenant_id,
    'real_estate:opportunity',
    '房产商机与客户数据范围',
    'ROLE',
    CAST(r.id AS CHAR),
    CASE WHEN r.data_scope_type = 'ALL' THEN 'TENANT' ELSE r.data_scope_type END,
    '{}',
    'ENABLED',
    1, NOW(), 1, NOW(), 0, 0,
    'V146 real-estate role data scope baseline'
FROM iam_role r
WHERE r.tenant_id = 1
  AND r.deleted = 0
  AND r.role_code LIKE 're_%'
  AND NOT EXISTS (
      SELECT 1 FROM iam_data_permission_rule p
      WHERE p.tenant_id = r.tenant_id
        AND p.resource_code = 'real_estate:opportunity'
        AND p.subject_type = 'ROLE'
        AND p.subject_value = CAST(r.id AS CHAR)
        AND p.deleted = 0
  );

-- 3. Explicitly seed real_estate:team data permission rules for all enabled real-estate roles
INSERT INTO iam_data_permission_rule (
    tenant_id, resource_code, resource_name, subject_type, subject_value,
    scope_type, config_json, status, created_by, created_at, updated_by, updated_at, deleted, version, remark
)
SELECT
    r.tenant_id,
    'real_estate:team',
    '房产团队与排班数据范围',
    'ROLE',
    CAST(r.id AS CHAR),
    CASE WHEN r.data_scope_type = 'ALL' THEN 'TENANT' ELSE r.data_scope_type END,
    '{}',
    'ENABLED',
    1, NOW(), 1, NOW(), 0, 0,
    'V146 real-estate role data scope baseline'
FROM iam_role r
WHERE r.tenant_id = 1
  AND r.deleted = 0
  AND r.role_code LIKE 're_%'
  AND NOT EXISTS (
      SELECT 1 FROM iam_data_permission_rule p
      WHERE p.tenant_id = r.tenant_id
        AND p.resource_code = 'real_estate:team'
        AND p.subject_type = 'ROLE'
        AND p.subject_value = CAST(r.id AS CHAR)
        AND p.deleted = 0
  );
