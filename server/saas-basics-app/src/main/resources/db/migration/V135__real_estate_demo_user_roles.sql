-- V135__real_estate_demo_user_roles.sql
-- 为房产演示环境中的各级管理者与普通顾问绑定对应的房产业务角色，确保菜单与数据权限严格按层级隔离：
-- - 北京大区总监 / 秦皇岛区域总 / 海淀案场经理 -> re_store_manager（管辖子树数据 + 管理菜单）
-- - 朝阳置业顾问 (user) -> re_advisor（仅本人数据，不含管理菜单）

-- 1. 绑定各级区域/案场管理者到 re_store_manager
INSERT INTO iam_user_role (tenant_id, user_id, role_id, source_type, remark, created_by, updated_by, deleted, version)
SELECT u.tenant_id, u.id, r.id, 'MANUAL', '房产层级管理者授权', 1, 1, 0, 1
FROM iam_user u
JOIN iam_role r ON r.tenant_id = u.tenant_id AND r.role_code = 're_store_manager' AND r.deleted = 0
WHERE u.tenant_id = 1 AND u.deleted = 0 AND u.username IN ('platform.auditor', 'platform.ops', '测试')
  AND NOT EXISTS (
    SELECT 1 FROM iam_user_role ur
    WHERE ur.tenant_id = u.tenant_id AND ur.user_id = u.id AND ur.role_id = r.id AND ur.deleted = 0
  );

-- 2. 绑定普通置业顾问 (user) 到 re_advisor（仅本人数据，无管理菜单）
INSERT INTO iam_user_role (tenant_id, user_id, role_id, source_type, remark, created_by, updated_by, deleted, version)
SELECT u.tenant_id, u.id, r.id, 'MANUAL', '普通置业顾问授权', 1, 1, 0, 1
FROM iam_user u
JOIN iam_role r ON r.tenant_id = u.tenant_id AND r.role_code = 're_advisor' AND r.deleted = 0
WHERE u.tenant_id = 1 AND u.deleted = 0 AND u.username = 'user'
  AND NOT EXISTS (
    SELECT 1 FROM iam_user_role ur
    WHERE ur.tenant_id = u.tenant_id AND ur.user_id = u.id AND ur.role_id = r.id AND ur.deleted = 0
  );
