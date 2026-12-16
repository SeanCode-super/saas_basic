-- V139__fix_lead_dispatch_menu_parent.sql
-- 修复 V138 中客户资源父目录编码（实际为 re_dir_customers），将「客资管理」挂载到「客户资源」下并设为可见菜单。

UPDATE iam_menu m
JOIN iam_menu p ON p.tenant_id = m.tenant_id AND p.menu_code = 're_dir_customers' AND p.deleted = 0
SET m.parent_id = p.id,
    m.menu_type = 'MENU',
    m.menu_code = 're_customers_dispatch',
    m.menu_name = '客资管理',
    m.route_path = '/apps/real_estate/customers/dispatch',
    m.component_path = 'real_estate/RealEstateView',
    m.permission_code = 'biz_real_estate:lead_dispatch',
    m.icon = 'Promotion',
    m.sort_no = 3,
    m.visible = 1
WHERE m.menu_code IN ('re_btn_lead_dispatch', 're_customers_dispatch') AND m.deleted = 0;

INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible)
SELECT p.tenant_id, p.id, 'MENU', 're_customers_dispatch', 'real_estate', '客资管理',
       '/apps/real_estate/customers/dispatch', 'real_estate/RealEstateView',
       'biz_real_estate:lead_dispatch', 'Promotion', 3, p.status, 1
FROM iam_menu p
WHERE p.menu_code = 're_dir_customers' AND p.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu m
    WHERE m.tenant_id = p.tenant_id AND m.menu_code = 're_customers_dispatch' AND m.deleted = 0
  );

INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.menu_code = 're_customers_dispatch' AND m.deleted = 0
WHERE r.deleted = 0 AND r.role_code IN ('platform_super_admin', 're_store_manager')
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu rm
    WHERE rm.tenant_id = r.tenant_id AND rm.role_id = r.id AND rm.menu_id = m.id AND rm.deleted = 0
  );
