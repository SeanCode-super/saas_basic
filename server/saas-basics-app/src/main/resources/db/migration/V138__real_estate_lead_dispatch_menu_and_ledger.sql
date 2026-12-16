-- V138__real_estate_lead_dispatch_menu_and_ledger.sql
-- 1. 创建公司客资下发与改派追踪流水表 biz_re_lead_dispatch_record
CREATE TABLE IF NOT EXISTS biz_re_lead_dispatch_record (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    dispatcher_user_id BIGINT NOT NULL,
    dispatcher_user_name VARCHAR(100) NOT NULL,
    target_user_id BIGINT NOT NULL,
    target_user_name VARCHAR(100) NOT NULL,
    target_dept_id BIGINT NULL,
    target_dept_name VARCHAR(120) NULL,
    source_channel VARCHAR(120) NULL,
    dispatch_note VARCHAR(500) NULL,
    dispatch_type VARCHAR(32) NOT NULL DEFAULT 'INITIAL' COMMENT 'INITIAL=首次下发, REASSIGN=改派',
    dispatched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_re_lead_dispatch_tenant_opp (tenant_id, opportunity_id, dispatched_at),
    INDEX idx_re_lead_dispatch_tenant_time (tenant_id, dispatched_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. 将原按钮级权限 re_btn_lead_dispatch 升级为「客户资源」分组下的独立菜单「客资管理」
-- 保留原有角色授权关系，普通人员（电销/客服/助理）与管理人员只要授予该权限即可在左侧看到「客资管理」
UPDATE iam_menu m
JOIN iam_menu p ON p.tenant_id = m.tenant_id AND p.menu_code = 're_customers' AND p.deleted = 0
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
WHERE m.menu_code = 're_btn_lead_dispatch' AND m.deleted = 0;

-- 兜底：若某些租户尚无该记录，则直接插入「客资管理」菜单
INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible)
SELECT p.tenant_id, p.id, 'MENU', 're_customers_dispatch', 'real_estate', '客资管理',
       '/apps/real_estate/customers/dispatch', 'real_estate/RealEstateView',
       'biz_real_estate:lead_dispatch', 'Promotion', 3, p.status, 1
FROM iam_menu p
WHERE p.menu_code = 're_customers' AND p.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu m
    WHERE m.tenant_id = p.tenant_id AND m.menu_code = 're_customers_dispatch' AND m.deleted = 0
  );

-- 兜底确保集团超管与店长/团队经理默认拥有「客资管理」权限
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.menu_code = 're_customers_dispatch' AND m.deleted = 0
WHERE r.deleted = 0 AND r.role_code IN ('platform_super_admin', 're_store_manager')
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu rm
    WHERE rm.tenant_id = r.tenant_id AND rm.role_id = r.id AND rm.menu_id = m.id AND rm.deleted = 0
  );
