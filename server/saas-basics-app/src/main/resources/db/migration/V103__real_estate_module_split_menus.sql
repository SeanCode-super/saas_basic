-- V103__real_estate_module_split_menus.sql
-- 将原拥挤在「交易进度」「售后与经营」内的重业务拆分为独立专注的左侧菜单入口，确保一页一中心任务。

-- 1. 调整现有菜单顺序与精准名称
UPDATE `iam_menu` SET `menu_name` = '我的工作', `sort_no` = 1 WHERE `menu_code` = 're_workbench' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '客户与公海', `sort_no` = 2 WHERE `menu_code` = 're_opportunities' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '在售项目与销控', `sort_no` = 3 WHERE `menu_code` = 're_projects' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '帮客户选房', `sort_no` = 4 WHERE `menu_code` = 're_match' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '交易进度', `sort_no` = 5 WHERE `menu_code` = 're_trade' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '财务与佣金', `sort_no` = 7 WHERE `menu_code` = 're_finance' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '门店与集团经营', `sort_no` = 9 WHERE `menu_code` = 're_group' AND `deleted` = 0;

-- 2. 拆出独立子菜单：「开盘认筹与认领」(opening)、「售后服务」(after_sales)
INSERT INTO `iam_menu` (`tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`, `route_path`, `component_path`, `permission_code`, `icon`, `sort_no`, `status`, `visible`)
SELECT d.tenant_id, d.id, 'MENU', 're_opening', 'real_estate', '开盘认筹与认领', '/apps/real_estate/opening', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:query', 'Tickets', 6, d.status, 1
FROM `iam_menu` d
WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM `iam_menu` m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 're_opening' AND m.deleted = 0);

INSERT INTO `iam_menu` (`tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`, `route_path`, `component_path`, `permission_code`, `icon`, `sort_no`, `status`, `visible`)
SELECT d.tenant_id, d.id, 'MENU', 're_after_sales', 'real_estate', '售后服务', '/apps/real_estate/after_sales', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:query', 'Service', 8, d.status, 1
FROM `iam_menu` d
WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM `iam_menu` m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 're_after_sales' AND m.deleted = 0);

-- 3. 同步授予持有 ext_real_estate 的角色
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
