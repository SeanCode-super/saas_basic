-- V132__real_estate_top_level_menus_and_rankings.sql
-- 1. 将房产平台拆分为 6 个清晰的一级菜单，并将平台/管理层级（经营决策与排行、团队与组织治理）置顶排在前两位；
-- 2. 新增「销售龙虎榜与排行」(/apps/real_estate/analytics/rankings) 与「全屏经营大屏」(/real-estate-screen)。

-- 插入 6 个一级菜单（按已开通 ext_real_estate 的租户幂等创建）
INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible, meta_json)
SELECT d.tenant_id, 0, 'DIRECTORY', 'ext_re_executive', 'real_estate', '经营决策与排行', '/apps/real_estate/analytics', NULL, 'biz_real_estate:analytics', 'DataAnalysis', 2, d.status, 1, '{"cluster":"real_estate","standalone":true}'
FROM iam_menu d WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM iam_menu m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 'ext_re_executive' AND m.deleted = 0);

INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible, meta_json)
SELECT d.tenant_id, 0, 'DIRECTORY', 'ext_re_governance', 'real_estate', '团队与组织治理', '/apps/real_estate/team', NULL, 'biz_real_estate:team', 'User', 3, d.status, 1, '{"cluster":"real_estate","standalone":true}'
FROM iam_menu d WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM iam_menu m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 'ext_re_governance' AND m.deleted = 0);

INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible, meta_json)
SELECT d.tenant_id, 0, 'DIRECTORY', 'ext_re_work', 'real_estate', '工作台与客户', '/apps/real_estate/work', NULL, 'biz_real_estate:query', 'Calendar', 4, d.status, 1, '{"cluster":"real_estate","standalone":true}'
FROM iam_menu d WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM iam_menu m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 'ext_re_work' AND m.deleted = 0);

INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible, meta_json)
SELECT d.tenant_id, 0, 'DIRECTORY', 'ext_re_inventory', 'real_estate', '项目房源与选房', '/apps/real_estate/projects', NULL, 'biz_real_estate:query', 'OfficeBuilding', 5, d.status, 1, '{"cluster":"real_estate","standalone":true}'
FROM iam_menu d WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM iam_menu m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 'ext_re_inventory' AND m.deleted = 0);

INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible, meta_json)
SELECT d.tenant_id, 0, 'DIRECTORY', 'ext_re_trade', 'real_estate', '案场交易与售后', '/apps/real_estate/contracts', NULL, 'biz_real_estate:query', 'Document', 6, d.status, 1, '{"cluster":"real_estate","standalone":true}'
FROM iam_menu d WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM iam_menu m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 'ext_re_trade' AND m.deleted = 0);

INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible, meta_json)
SELECT d.tenant_id, 0, 'DIRECTORY', 'ext_re_finance', 'real_estate', '资金与佣金', '/apps/real_estate/funds', NULL, 'biz_real_estate:query', 'Wallet', 7, d.status, 1, '{"cluster":"real_estate","standalone":true}'
FROM iam_menu d WHERE d.menu_code = 'ext_real_estate' AND d.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM iam_menu m WHERE m.tenant_id = d.tenant_id AND m.menu_code = 'ext_re_finance' AND m.deleted = 0);

-- 在「经营决策与排行」下新增「销售龙虎榜与排行」与「全屏经营大屏」
INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible)
SELECT p.tenant_id, p.id, 'MENU', 're_analytics_rankings', 'real_estate', '销售龙虎榜与排行', '/apps/real_estate/analytics/rankings', '@/views/real_estate/RealEstateView.vue', 'biz_real_estate:analytics', 'Trophy', 1, p.status, 1
FROM iam_menu p WHERE p.menu_code = 'ext_re_executive' AND p.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM iam_menu m WHERE m.tenant_id = p.tenant_id AND m.menu_code = 're_analytics_rankings' AND m.deleted = 0);

INSERT INTO iam_menu (tenant_id, parent_id, menu_type, menu_code, app_code, menu_name, route_path, component_path, permission_code, icon, sort_no, status, visible)
SELECT p.tenant_id, p.id, 'MENU', 're_analytics_screen', 'real_estate', '全屏经营大屏', '/real-estate-screen', '@/views/real_estate/RealEstateDataScreenView.vue', 'biz_real_estate:analytics', 'Monitor', 2, p.status, 1
FROM iam_menu p WHERE p.menu_code = 'ext_re_executive' AND p.deleted = 0
  AND NOT EXISTS (SELECT 1 FROM iam_menu m WHERE m.tenant_id = p.tenant_id AND m.menu_code = 're_analytics_screen' AND m.deleted = 0);

-- 将原 re_dir_analytics 下的页面直接挂到一级「经营决策与排行」下，减少一层点击
UPDATE iam_menu c
JOIN iam_menu dir ON dir.tenant_id = c.tenant_id AND dir.id = c.parent_id AND dir.menu_code = 're_dir_analytics' AND dir.deleted = 0
JOIN iam_menu top_m ON top_m.tenant_id = c.tenant_id AND top_m.menu_code = 'ext_re_executive' AND top_m.deleted = 0
SET c.parent_id = top_m.id, c.sort_no = c.sort_no + 2
WHERE c.deleted = 0;

-- 重新挂载其余二级目录到对应的新一级菜单
UPDATE iam_menu c
JOIN iam_menu top_m ON top_m.tenant_id = c.tenant_id AND top_m.menu_code = 'ext_re_governance' AND top_m.deleted = 0
SET c.parent_id = top_m.id
WHERE c.deleted = 0 AND c.menu_code IN ('re_dir_team', 're_dir_oa', 're_dir_settings');

UPDATE iam_menu c
JOIN iam_menu top_m ON top_m.tenant_id = c.tenant_id AND top_m.menu_code = 'ext_re_work' AND top_m.deleted = 0
SET c.parent_id = top_m.id
WHERE c.deleted = 0 AND c.menu_code IN ('re_dir_work', 're_dir_customers', 're_dir_visits');

UPDATE iam_menu c
JOIN iam_menu top_m ON top_m.tenant_id = c.tenant_id AND top_m.menu_code = 'ext_re_inventory' AND top_m.deleted = 0
SET c.parent_id = top_m.id
WHERE c.deleted = 0 AND c.menu_code IN ('re_dir_projects', 're_dir_matching');

UPDATE iam_menu c
JOIN iam_menu top_m ON top_m.tenant_id = c.tenant_id AND top_m.menu_code = 'ext_re_trade' AND top_m.deleted = 0
SET c.parent_id = top_m.id
WHERE c.deleted = 0 AND c.menu_code IN ('re_dir_onsite', 're_dir_contracts', 're_dir_aftersales');

UPDATE iam_menu c
JOIN iam_menu top_m ON top_m.tenant_id = c.tenant_id AND top_m.menu_code = 'ext_re_finance' AND top_m.deleted = 0
SET c.parent_id = top_m.id
WHERE c.deleted = 0 AND c.menu_code IN ('re_dir_funds', 're_dir_commissions');

-- 隐藏原单一超大目录与已扁平化的 re_dir_analytics
UPDATE iam_menu SET visible = 0 WHERE menu_code IN ('ext_real_estate', 're_dir_analytics') AND deleted = 0;

-- 同步授予持有房产应用权限的角色
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT rm.tenant_id, rm.role_id, target.id, 1, 1
FROM iam_role_menu rm
JOIN iam_menu old_m ON old_m.id = rm.menu_id AND old_m.menu_code IN ('ext_real_estate', 're_analytics_group') AND old_m.deleted = 0
JOIN iam_menu target ON target.tenant_id = old_m.tenant_id AND target.menu_code IN (
  'ext_re_executive', 'ext_re_governance', 'ext_re_work', 'ext_re_inventory', 'ext_re_trade', 'ext_re_finance',
  're_analytics_rankings', 're_analytics_screen'
) AND target.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = rm.tenant_id AND g.role_id = rm.role_id AND g.menu_id = target.id AND g.deleted = 0
  );
