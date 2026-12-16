-- V144__real_estate_grant_workflow_permissions_for_oa_roles.sql
-- 为所有拥有「门店 OA / 审批中心」的房产业务角色补齐对应级别的工作流接口权限，彻底消除「审批模板未能加载，请检查工作流权限」报错。

-- 1) 房产应用管理员 (re_app_admin)：全部工作流权限（含流程模板设计维护与审批办理）
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, ar.id, 1, 1
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_app_admin'
  AND ar.resource_code LIKE 'workflow:%'
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_api ra
    WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.api_resource_id = ar.id AND ra.deleted = 0
  );

-- 2) 店长与团队经理 (re_store_manager)：查询模板、发起/查询审批单、查看并办理下级审批任务
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, ar.id, 1, 1
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_store_manager'
  AND ar.resource_code IN (
    'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write',
    'workflow:task:query', 'workflow:task:write'
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_api ra
    WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.api_resource_id = ar.id AND ra.deleted = 0
  );

-- 3) 其他拥有门店 OA 权限的业务与职能角色：查询审批模板、发起与追踪自己的审批单
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, ar.id, 1, 1
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0
  AND r.role_code IN (
    're_group_analyst', 're_site_agent', 're_cashier', 're_finance_reviewer',
    're_commission_finance', 're_after_service', 're_advisor', 'normal_staff'
  )
  AND ar.resource_code IN (
    'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query'
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_api ra
    WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.api_resource_id = ar.id AND ra.deleted = 0
  );
