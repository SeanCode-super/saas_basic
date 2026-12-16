-- ==============================================================================
-- V159: Drop 23 zero-reference legacy placeholder tables & streamline menu UX (merged from main V94)
-- ==============================================================================

-- 1. Drop legacy placeholder tables that have zero references across server Java/XML
DROP TABLE IF EXISTS `audit_event`;
DROP TABLE IF EXISTS `audit_security_incident`;
DROP TABLE IF EXISTS `erp_customer`;
DROP TABLE IF EXISTS `erp_sale_item`;
DROP TABLE IF EXISTS `file_relation`;
DROP TABLE IF EXISTS `gen_column`;
DROP TABLE IF EXISTS `gen_index`;
DROP TABLE IF EXISTS `gen_module`;
DROP TABLE IF EXISTS `gen_run_record`;
DROP TABLE IF EXISTS `gen_sql_artifact`;
DROP TABLE IF EXISTS `gen_table`;
DROP TABLE IF EXISTS `gen_template`;
DROP TABLE IF EXISTS `iam_auth_policy`;
DROP TABLE IF EXISTS `iam_role_group`;
DROP TABLE IF EXISTS `iam_user_group`;
DROP TABLE IF EXISTS `iam_user_group_member`;
DROP TABLE IF EXISTS `int_api_client`;
DROP TABLE IF EXISTS `int_datasource_health_log`;
DROP TABLE IF EXISTS `int_datasource_prop`;
DROP TABLE IF EXISTS `int_integration_log`;
DROP TABLE IF EXISTS `int_webhook_endpoint`;
DROP TABLE IF EXISTS `plat_feature_flag`;
DROP TABLE IF EXISTS `plat_tenant_setting`;

-- 2. Hide duplicate / redundant menu entries (routes remain enabled)
-- 'profile' is already permanently accessible in the top-right user dropdown and mobile footer
UPDATE `iam_menu`
SET `visible` = 0
WHERE `deleted` = 0
  AND `menu_code` IN ('profile', 'tenant:overview');

-- Fix missing app_code on DevOps service center so app entitlement filtering applies cleanly
UPDATE `iam_menu`
SET `app_code` = 'system'
WHERE `deleted` = 0
  AND `menu_code` = 'devops_service_center'
  AND (`app_code` IS NULL OR `app_code` = '');

-- 3. Group scattered top-level dynamic office apps under a single directory ('日常行政办公')
INSERT INTO `iam_menu` (
  `tenant_id`, `parent_id`, `menu_type`, `menu_code`, `app_code`, `menu_name`,
  `route_path`, `component_path`, `permission_code`, `icon`,
  `visible`, `keep_alive`, `sort_no`, `status`, `meta_json`, `remark`,
  `created_by`, `updated_by`, `deleted`, `version`
)
SELECT
  t.`id`, 0, 'DIRECTORY', 'office_apps', 'codegen', '日常行政办公',
  '/office', NULL, 'codegen:project:query', 'Briefcase',
  1, 0, 25, 'ENABLED', JSON_OBJECT('cluster', 'business', 'domain', 'office_apps'),
  '会议室预约、办公用品领用与固定资产盘点统一入口',
  1, 1, 0, 0
FROM `plat_tenant` t
WHERE t.`deleted` = 0
  AND EXISTS (
    SELECT 1 FROM `iam_menu` dm
    WHERE dm.`tenant_id` = t.`id`
      AND dm.`deleted` = 0
      AND dm.`menu_code` IN ('dyn_meeting_booking', 'dyn_supply_requisition', 'dyn_asset_inventory')
  )
  AND NOT EXISTS (
    SELECT 1 FROM `iam_menu` m
    WHERE m.`tenant_id` = t.`id`
      AND m.`menu_code` = 'office_apps'
      AND m.`deleted` = 0
  );

UPDATE `iam_menu` child
INNER JOIN `iam_menu` parent
  ON parent.`tenant_id` = child.`tenant_id`
  AND parent.`menu_code` = 'office_apps'
  AND parent.`deleted` = 0
SET child.`parent_id` = parent.`id`,
    child.`menu_name` = CASE child.`menu_code`
      WHEN 'dyn_meeting_booking' THEN '会议室预约'
      WHEN 'dyn_supply_requisition' THEN '办公用品领用'
      WHEN 'dyn_asset_inventory' THEN '固定资产盘点'
      ELSE child.`menu_name`
    END,
    child.`sort_no` = CASE child.`menu_code`
      WHEN 'dyn_meeting_booking' THEN 10
      WHEN 'dyn_supply_requisition' THEN 20
      WHEN 'dyn_asset_inventory' THEN 30
      ELSE child.`sort_no`
    END
WHERE child.`deleted` = 0
  AND child.`menu_code` IN ('dyn_meeting_booking', 'dyn_supply_requisition', 'dyn_asset_inventory');

INSERT IGNORE INTO `iam_role_menu` (`tenant_id`, `role_id`, `menu_id`, `created_by`, `updated_by`, `deleted`, `version`)
SELECT m.`tenant_id`, r.`id`, m.`id`, 1, 1, 0, 0
FROM `iam_menu` m
INNER JOIN `iam_role` r
  ON r.`tenant_id` = m.`tenant_id`
  AND r.`deleted` = 0
  AND (r.`role_code` IN ('SUPER_ADMIN', 'TENANT_ADMIN', 'platform_super_admin', 'tenant_admin') OR r.`data_scope_type` = 'ALL')
WHERE m.`menu_code` = 'office_apps'
  AND m.`deleted` = 0;

-- 4. Order top-level menus by daily operational frequency & assign human-friendly labels/clusters
UPDATE `iam_menu` SET `sort_no` = 1  WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'dashboard';
UPDATE `iam_menu` SET `sort_no` = 5,  `menu_name` = '审批与流程',     `meta_json` = JSON_OBJECT('cluster', 'business', 'domain', 'workflow')     WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'workflow';
UPDATE `iam_menu` SET `sort_no` = 10, `menu_name` = '客户管理 (CRM)', `meta_json` = JSON_OBJECT('cluster', 'business', 'domain', 'crm')          WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'crm';
UPDATE `iam_menu` SET `sort_no` = 15, `menu_name` = '进销存 (ERP)',   `meta_json` = JSON_OBJECT('cluster', 'business', 'domain', 'erp')          WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'erp';
UPDATE `iam_menu` SET `sort_no` = 20, `menu_name` = 'AI 智能助手',    `meta_json` = JSON_OBJECT('cluster', 'business', 'domain', 'ai_center')    WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'ai_center';
UPDATE `iam_menu` SET `sort_no` = 28, `menu_name` = '单据打印与报表', `meta_json` = JSON_OBJECT('cluster', 'business', 'domain', 'report_print') WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'report_print';
UPDATE `iam_menu` SET `sort_no` = 35, `menu_name` = '组织与成员',     `meta_json` = JSON_OBJECT('cluster', 'foundation', 'domain', 'organization') WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'organization';
UPDATE `iam_menu` SET `sort_no` = 40, `menu_name` = '账号与权限',     `meta_json` = JSON_OBJECT('cluster', 'foundation', 'domain', 'iam')        WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'iam';
UPDATE `iam_menu` SET `sort_no` = 45, `menu_name` = '租户中心',       `meta_json` = JSON_OBJECT('cluster', 'foundation', 'domain', 'tenant')     WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'tenant';
UPDATE `iam_menu` SET `sort_no` = 50, `menu_name` = '文件与下载',     `meta_json` = JSON_OBJECT('cluster', 'runtime', 'domain', 'file')          WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'file';
UPDATE `iam_menu` SET `sort_no` = 55, `menu_name` = '支付与消息集成', `meta_json` = JSON_OBJECT('cluster', 'runtime', 'domain', 'integration')   WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'integration';
UPDATE `iam_menu` SET `sort_no` = 60, `menu_name` = '系统设置',       `meta_json` = JSON_OBJECT('cluster', 'foundation', 'domain', 'system')     WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'system';
UPDATE `iam_menu` SET `sort_no` = 65, `menu_name` = '定时任务',       `meta_json` = JSON_OBJECT('cluster', 'runtime', 'domain', 'scheduler')     WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'scheduler';
UPDATE `iam_menu` SET `sort_no` = 70, `menu_name` = '应用与代码生成', `meta_json` = JSON_OBJECT('cluster', 'engineering', 'domain', 'codegen')   WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'codegen';
UPDATE `iam_menu` SET `sort_no` = 75, `menu_name` = '安全与审计',     `meta_json` = JSON_OBJECT('cluster', 'assurance', 'domain', 'audit')       WHERE `deleted` = 0 AND `parent_id` = 0 AND `menu_code` = 'audit';

-- 5. Prioritize daily-used submenus & simplify technical labels for non-technical users
UPDATE `iam_menu` SET `sort_no` = 10, `menu_name` = '导出与下载中心' WHERE `deleted` = 0 AND `menu_code` = 'file_download_center';
UPDATE `iam_menu` SET `menu_name` = '菜单管理'     WHERE `deleted` = 0 AND `menu_code` = 'iam_menu_center';
UPDATE `iam_menu` SET `menu_name` = '数据权限'     WHERE `deleted` = 0 AND `menu_code` = 'iam_data_scope_center';
UPDATE `iam_menu` SET `menu_name` = '登录安全'     WHERE `deleted` = 0 AND `menu_code` = 'iam_login_policy_center';
UPDATE `iam_menu` SET `menu_name` = '密码规则'     WHERE `deleted` = 0 AND `menu_code` = 'iam_password_policy_center';
UPDATE `iam_menu` SET `menu_name` = '系统参数'     WHERE `deleted` = 0 AND `menu_code` = 'system_registry';
UPDATE `iam_menu` SET `menu_name` = '数据字典与语言' WHERE `deleted` = 0 AND `menu_code` = 'system_locale';
UPDATE `iam_menu` SET `menu_name` = '单据编号规则' WHERE `deleted` = 0 AND `menu_code` = 'system_sequence';
