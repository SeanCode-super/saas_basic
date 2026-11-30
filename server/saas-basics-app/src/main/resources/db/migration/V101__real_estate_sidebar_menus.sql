-- =====================================================================
-- V101__real_estate_sidebar_menus.sql
-- 将「房地产销售平台」升级为运行支撑域的左侧多级目录与独立业务子页面（对齐 CRM / ERP 架构）
-- =====================================================================

-- 1. 已开通 ext_real_estate 的租户将父菜单切换为 DIRECTORY 并归入运行支撑(runtime)
UPDATE `iam_menu`
SET `menu_type` = 'DIRECTORY',
    `component_path` = NULL,
    `icon` = 'OfficeBuilding',
    `sort_no` = 8,
    `meta_json` = '{"cluster":"runtime"}'
WHERE `menu_code` = 'ext_real_estate'
  AND `deleted` = 0;

-- 2. 为所有已开通 ext_real_estate 的租户自动生成 7 个独立左侧功能菜单
INSERT INTO `iam_menu` (`tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`, `route_path`, `component_path`, `permission_code`, `icon`, `sort_no`, `status`, `visible`)
SELECT d.tenant_id, d.id, 'MENU', 're_opportunities', 'real_estate', '客户与家庭机会', '/apps/real_estate/opportunities', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:query', 'UserFilled', 1, d.status, 1
FROM `iam_menu` d
WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM `iam_menu` m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 're_opportunities' AND m.deleted = 0);

INSERT INTO `iam_menu` (`tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`, `route_path`, `component_path`, `permission_code`, `icon`, `sort_no`, `status`, `visible`)
SELECT d.tenant_id, d.id, 'MENU', 're_workbench', 'real_estate', '跟进日历与通知', '/apps/real_estate/workbench', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:query', 'Calendar', 2, d.status, 1
FROM `iam_menu` d
WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM `iam_menu` m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 're_workbench' AND m.deleted = 0);

INSERT INTO `iam_menu` (`tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`, `route_path`, `component_path`, `permission_code`, `icon`, `sort_no`, `status`, `visible`)
SELECT d.tenant_id, d.id, 'MENU', 're_projects', 'real_estate', '在售项目与地图', '/apps/real_estate/projects', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:query', 'Location', 3, d.status, 1
FROM `iam_menu` d
WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM `iam_menu` m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 're_projects' AND m.deleted = 0);

INSERT INTO `iam_menu` (`tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`, `route_path`, `component_path`, `permission_code`, `icon`, `sort_no`, `status`, `visible`)
SELECT d.tenant_id, d.id, 'MENU', 're_match', 'real_estate', '智能选房与外客分享', '/apps/real_estate/match', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:query', 'MagicStick', 4, d.status, 1
FROM `iam_menu` d
WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM `iam_menu` m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 're_match' AND m.deleted = 0);

INSERT INTO `iam_menu` (`tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`, `route_path`, `component_path`, `permission_code`, `icon`, `sort_no`, `status`, `visible`)
SELECT d.tenant_id, d.id, 'MENU', 're_trade', 'real_estate', '报备锁房与交易签约', '/apps/real_estate/trade', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:query', 'Document', 5, d.status, 1
FROM `iam_menu` d
WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM `iam_menu` m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 're_trade' AND m.deleted = 0);

INSERT INTO `iam_menu` (`tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`, `route_path`, `component_path`, `permission_code`, `icon`, `sort_no`, `status`, `visible`)
SELECT d.tenant_id, d.id, 'MENU', 're_finance', 'real_estate', '财务结佣与欠款台账', '/apps/real_estate/finance', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:query', 'Wallet', 6, d.status, 1
FROM `iam_menu` d
WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM `iam_menu` m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 're_finance' AND m.deleted = 0);

INSERT INTO `iam_menu` (`tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`, `route_path`, `component_path`, `permission_code`, `icon`, `sort_no`, `status`, `visible`)
SELECT d.tenant_id, d.id, 'MENU', 're_group', 'real_estate', '售后办证与集团管控', '/apps/real_estate/group', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:query', 'DataLine', 7, d.status, 1
FROM `iam_menu` d
WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM `iam_menu` m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 're_group' AND m.deleted = 0);

-- 3. 同步给持有 ext_real_estate 的角色授予全部子菜单权限
INSERT INTO `iam_role_menu` (`tenant_id`, `role_id`, `menu_id`, `created_by`, `updated_by`)
SELECT DISTINCT rm.tenant_id, rm.role_id, child.id, 1, 1
FROM `iam_role_menu` rm
JOIN `iam_menu` dir ON dir.id = rm.menu_id AND dir.menu_code = 'ext_real_estate' AND dir.deleted = 0
JOIN `iam_menu` child ON child.tenant_id = dir.tenant_id AND child.app_code = 'real_estate' AND child.parent_id = dir.id AND child.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM `iam_role_menu` g
    WHERE g.tenant_id = rm.tenant_id AND g.role_id = rm.role_id AND g.menu_id = child.id AND g.deleted = 0
  );
