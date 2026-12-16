-- V137__real_estate_lead_dispatch_permission.sql
-- 新增独立权限点「客户资源下发」(biz_real_estate:lead_dispatch)：
-- 拥有此权限的普通人员（如电销/客服/案场助理）或管理人员均可向一线销售人员下发公司客户资源。

INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible)
SELECT p.tenant_id, p.id, 'BUTTON', 're_btn_lead_dispatch', 'real_estate', '客户资源下发', NULL, NULL, 'biz_real_estate:lead_dispatch', NULL, 99, p.status, 0
FROM iam_menu p
WHERE p.menu_code = 're_customers_opportunities' AND p.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu m
    WHERE m.tenant_id = p.tenant_id AND m.menu_code = 're_btn_lead_dispatch' AND m.deleted = 0
  );

-- 默认授予集团超管与店长/团队经理角色；管理员可在「角色与权限治理」中单独勾选授予任意普通员工角色
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.menu_code = 're_btn_lead_dispatch' AND m.deleted = 0
WHERE r.deleted = 0 AND r.role_code IN ('platform_super_admin', 're_store_manager')
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu rm
    WHERE rm.tenant_id = r.tenant_id AND rm.role_id = r.id AND rm.menu_id = m.id AND rm.deleted = 0
  );
