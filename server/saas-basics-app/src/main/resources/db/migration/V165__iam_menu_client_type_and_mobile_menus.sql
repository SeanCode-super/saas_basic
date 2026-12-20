-- V165: Standard multi-terminal IAM menu model (client_type = PC | MOBILE)
-- Adds first-class client_type column + index, seeds Platform & Real Estate Mobile App menu trees
-- for all active tenants, and mirrors existing role menu permissions into Mobile App menus.

ALTER TABLE `iam_menu`
  ADD COLUMN `client_type` VARCHAR(16) NOT NULL DEFAULT 'PC' COMMENT '终端类型: PC / MOBILE' AFTER `menu_type`,
  ADD KEY `idx_menu_client_type` (`tenant_id`, `client_type`, `parent_id`, `sort_no`, `deleted`);

-- 1. Seed Platform Mobile App root directory (平台服务) for all active tenants
INSERT INTO `iam_menu` (
  `tenant_id`, `parent_id`, `menu_type`, `client_type`, `menu_code`, `app_code`, `menu_name`,
  `route_path`, `permission_code`, `icon`, `visible`, `keep_alive`, `sort_no`, `status`,
  `meta_json`, `remark`, `created_by`, `updated_by`, `deleted`
)
SELECT
  t.tenant_id, 0, 'DIRECTORY', 'MOBILE', 'mob_grp_platform', 'platform', '平台服务',
  NULL, NULL, 'LayoutGrid', 1, 0, 10, 'ENABLED',
  JSON_OBJECT('mobileCategory', 'platform', 'mobileIcon', 'grid', 'mobileTone', 'icon-blue'),
  '移动端工作台平台服务分组', 1, 1, 0
FROM (
  SELECT id AS tenant_id FROM plat_tenant WHERE deleted = 0
  UNION
  SELECT 1 AS tenant_id
) t
WHERE NOT EXISTS (
  SELECT 1 FROM iam_menu m
  WHERE m.tenant_id = t.tenant_id AND m.menu_code = 'mob_grp_platform' AND m.deleted = 0
);

-- 2. Seed Platform Mobile App pages under mob_grp_platform
INSERT INTO `iam_menu` (
  `tenant_id`, `parent_id`, `menu_type`, `client_type`, `menu_code`, `app_code`, `menu_name`,
  `route_path`, `permission_code`, `icon`, `visible`, `keep_alive`, `sort_no`, `status`,
  `meta_json`, `remark`, `created_by`, `updated_by`, `deleted`
)
SELECT
  p.tenant_id, p.id, 'MENU', 'MOBILE', seed.menu_code, seed.app_code, seed.menu_name,
  seed.route_path, seed.permission_code, seed.icon, 1, 0, seed.sort_no, 'ENABLED',
  seed.meta_json, seed.remark, 1, 1, 0
FROM iam_menu p
JOIN (
  SELECT 'mob_app_workflow' AS menu_code, 'workflow' AS app_code, '待办审批' AS menu_name,
         '/pages/workflow/list' AS route_path, 'workflow:task:query' AS permission_code, 'Stamp' AS icon, 10 AS sort_no,
         JSON_OBJECT('mobileCategory', 'flow', 'mobileShortcut', true, 'mobileIcon', 'workflow', 'mobileTone', 'icon-indigo') AS meta_json,
         '移动端待办审批中心' AS remark
  UNION ALL
  SELECT 'mob_app_crm_pool', 'crm', '客户公海',
         '/pages/crm/customers', 'crm:customer:query', 'Users', 20,
         JSON_OBJECT('mobileCategory', 'crm', 'mobileShortcut', true, 'mobileIcon', 'users', 'mobileTone', 'icon-blue'),
         '移动端客户与公海列表'
  UNION ALL
  SELECT 'mob_app_crm_followup', 'crm', '外勤拜访',
         '/pages/crm/follow-up', 'crm:customer:query', 'ClipboardEdit', 25,
         JSON_OBJECT('mobileCategory', 'crm', 'mobileShortcut', false, 'mobileIcon', 'edit', 'mobileTone', 'icon-purple'),
         '移动端外勤拜访与跟进录入'
  UNION ALL
  SELECT 'mob_app_erp_inventory', 'erp', '智能仓储',
         '/pages/erp/inventory', 'erp:inventory:query', 'Package', 30,
         JSON_OBJECT('mobileCategory', 'erp', 'mobileShortcut', false, 'mobileIcon', 'box', 'mobileTone', 'icon-emerald'),
         '移动端实时库存与出入库'
  UNION ALL
  SELECT 'mob_app_ai_copilot', 'ai', 'AI查数助手',
         '/pages/ai/index', 'system:config:query', 'Sparkles', 40,
         JSON_OBJECT('mobileCategory', 'ai', 'mobileShortcut', false, 'mobileIcon', 'flash', 'mobileTone', 'icon-blue'),
         '移动端 AI 知识库与数据问答'
  UNION ALL
  SELECT 'mob_app_export_center', 'file', '下载中心',
         '/pages/ai/index?tab=exports', 'file:object:query', 'Download', 45,
         JSON_OBJECT('mobileCategory', 'ai', 'mobileShortcut', false, 'mobileIcon', 'download', 'mobileTone', 'icon-emerald'),
         '移动端导出任务与文件下载'
  UNION ALL
  SELECT 'mob_app_contact', 'iam', '组织通讯',
         '/pages/contact/index', 'iam:user:query', 'Contact', 50,
         JSON_OBJECT('mobileCategory', 'team', 'mobileShortcut', false, 'mobileIcon', 'contacts', 'mobileTone', 'icon-rose'),
         '移动端企业通讯录与一键拨号'
  UNION ALL
  SELECT 'mob_app_notify', 'system', '消息公告',
         '/pages/notify/index', NULL, 'Bell', 60,
         JSON_OBJECT('mobileCategory', 'team', 'mobileShortcut', true, 'mobileIcon', 'bell', 'mobileTone', 'icon-amber'),
         '移动端系统通知与公告中心'
  UNION ALL
  SELECT 'mob_app_dynamic', 'codegen', '动态业务表单',
         '/pages/dynamic/records', 'codegen:project:query', 'Code2', 70,
         JSON_OBJECT('mobileCategory', 'platform', 'mobileShortcut', false, 'mobileIcon', 'grid', 'mobileTone', 'icon-cyan'),
         '移动端低代码动态业务表单'
) seed ON 1 = 1
WHERE p.menu_code = 'mob_grp_platform'
  AND p.client_type = 'MOBILE'
  AND p.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu e
    WHERE e.tenant_id = p.tenant_id AND e.menu_code = seed.menu_code AND e.deleted = 0
  );

-- 3. Seed Platform Mobile App fine-grained action buttons
INSERT INTO `iam_menu` (
  `tenant_id`, `parent_id`, `menu_type`, `client_type`, `menu_code`, `app_code`, `menu_name`,
  `route_path`, `permission_code`, `icon`, `visible`, `keep_alive`, `sort_no`, `status`,
  `meta_json`, `remark`, `created_by`, `updated_by`, `deleted`
)
SELECT
  parent.tenant_id, parent.id, 'BUTTON', 'MOBILE', btn.menu_code, parent.app_code, btn.menu_name,
  NULL, btn.permission_code, NULL, 0, 0, btn.sort_no, 'ENABLED',
  NULL, btn.remark, 1, 1, 0
FROM iam_menu parent
JOIN (
  SELECT 'mob_app_workflow' AS parent_code, 'mob_app_workflow:handle' AS menu_code, '审批办理' AS menu_name, 'workflow:task:write' AS permission_code, 10 AS sort_no, '移动端同意/驳回审批单' AS remark
  UNION ALL
  SELECT 'mob_app_workflow', 'mob_app_workflow:apply', '发起审批', 'workflow:instance:write', 20, '移动端发起新审批申请'
  UNION ALL
  SELECT 'mob_app_crm_pool', 'mob_app_crm_pool:create', '新建客户', 'crm:customer:create', 10, '移动端新建客户与跟进'
  UNION ALL
  SELECT 'mob_app_crm_pool', 'mob_app_crm_pool:claim', '公海认领', 'crm:customer:claim', 20, '移动端从公海认领客户'
  UNION ALL
  SELECT 'mob_app_crm_pool', 'mob_app_crm_pool:return', '退回公海', 'crm:customer:return', 30, '移动端退回客户至公海'
  UNION ALL
  SELECT 'mob_app_erp_inventory', 'mob_app_erp_inventory:adjust', '出入库调账', 'erp:purchase:confirm', 10, '移动端库存调账与扫码盘点'
) btn ON btn.parent_code = parent.menu_code
WHERE parent.client_type = 'MOBILE'
  AND parent.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu e
    WHERE e.tenant_id = parent.tenant_id AND e.menu_code = btn.menu_code AND e.deleted = 0
  );

-- 4. Seed Real Estate Mobile App domain directories for every tenant with active real_estate PC menus
INSERT INTO `iam_menu` (
  `tenant_id`, `parent_id`, `menu_type`, `client_type`, `menu_code`, `app_code`, `menu_name`,
  `route_path`, `permission_code`, `icon`, `visible`, `keep_alive`, `sort_no`, `status`,
  `meta_json`, `remark`, `created_by`, `updated_by`, `deleted`
)
SELECT
  t.tenant_id, 0, 'DIRECTORY', 'MOBILE', CONCAT('mob_re_dir_', dom.domain_key), 'real_estate', dom.domain_label,
  NULL, 'biz_real_estate:query', dom.icon, 1, 0, dom.sort_no, 'ENABLED',
  JSON_OBJECT('mobileCategory', 'estate', 'reDomain', dom.domain_key, 'mobileIcon', dom.mobile_icon, 'mobileTone', dom.mobile_tone),
  CONCAT('房产移动端业务分组: ', dom.domain_label), 1, 1, 0
FROM (
  SELECT DISTINCT tenant_id
  FROM iam_menu
  WHERE app_code = 'real_estate'
    AND client_type = 'PC'
    AND status = 'ENABLED'
    AND deleted = 0
) t
JOIN (
  SELECT 'work' AS domain_key, '我的工作' AS domain_label, 'CalendarClock' AS icon, 'clock' AS mobile_icon, 'icon-blue' AS mobile_tone, 110 AS sort_no
  UNION ALL SELECT 'customers', '客户与资源', 'Users', 'users', 'icon-emerald', 120
  UNION ALL SELECT 'visits', '跟进与带看', 'Clock', 'visit', 'icon-cyan', 130
  UNION ALL SELECT 'projects', '在售项目与房源', 'Building2', 'building', 'icon-amber', 140
  UNION ALL SELECT 'matching', '智能选房与谈单', 'Search', 'search', 'icon-indigo', 150
  UNION ALL SELECT 'onsite', '案场与开盘', 'MapPin', 'scan', 'icon-purple', 160
  UNION ALL SELECT 'contracts', '交易与合同', 'FileCheck2', 'clipboard', 'icon-purple', 170
  UNION ALL SELECT 'funds', '资金与结算', 'Wallet', 'wallet', 'icon-emerald', 180
  UNION ALL SELECT 'commissions', '业绩与佣金', 'Coins', 'chart', 'icon-amber', 190
  UNION ALL SELECT 'aftersales', '售后服务', 'Headset', 'chat', 'icon-blue', 200
  UNION ALL SELECT 'team', '团队管理', 'UsersRound', 'users', 'icon-indigo', 210
  UNION ALL SELECT 'oa', '门店 OA', 'NotebookPen', 'workflow', 'icon-cyan', 220
  UNION ALL SELECT 'analytics', '经营分析', 'BarChart3', 'chart', 'icon-blue', 230
  UNION ALL SELECT 'settings', '应用设置与数据治理', 'Settings', 'settings', 'icon-slate', 240
) dom ON EXISTS (
  SELECT 1 FROM iam_menu pc
  WHERE pc.tenant_id = t.tenant_id
    AND pc.app_code = 'real_estate'
    AND pc.client_type = 'PC'
    AND pc.deleted = 0
    AND pc.route_path LIKE CONCAT('/apps/real_estate/', dom.domain_key, '/%')
)
WHERE NOT EXISTS (
  SELECT 1 FROM iam_menu e
  WHERE e.tenant_id = t.tenant_id AND e.menu_code = CONCAT('mob_re_dir_', dom.domain_key) AND e.deleted = 0
);

-- 5. Seed Real Estate Mobile App pages mirroring each tenant's real_estate PC pages with native Mobile routes
INSERT INTO `iam_menu` (
  `tenant_id`, `parent_id`, `menu_type`, `client_type`, `menu_code`, `app_code`, `menu_name`,
  `route_path`, `permission_code`, `icon`, `visible`, `keep_alive`, `sort_no`, `status`,
  `meta_json`, `remark`, `created_by`, `updated_by`, `deleted`
)
SELECT
  pc.tenant_id,
  dir.id,
  'MENU',
  'MOBILE',
  CONCAT('mob_', pc.menu_code),
  'real_estate',
  pc.menu_name,
  CASE CONCAT(
    SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 4), '/', -1), '/',
    SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 5), '/', -1)
  )
    WHEN 'work/today' THEN '/pages/real-estate/workbench?domain=work&page=today&tab=today'
    WHEN 'work/calendar' THEN '/pages/real-estate/workbench?domain=work&page=calendar&tab=today'
    WHEN 'work/tasks' THEN '/pages/real-estate/workbench?domain=work&page=tasks&tab=today'
    WHEN 'customers/families' THEN '/pages/real-estate/opportunities?domain=customers&page=families'
    WHEN 'customers/opportunities' THEN '/pages/real-estate/opportunities?domain=customers&page=opportunities'
    WHEN 'customers/pool' THEN '/pages/real-estate/workbench?domain=customers&page=pool&tab=pool'
    WHEN 'customers/dispatch' THEN '/pages/real-estate/dispatch?domain=customers&page=dispatch'
    WHEN 'visits/schedule' THEN '/pages/real-estate/workbench?domain=visits&page=schedule&tab=today'
    WHEN 'oa/leave' THEN '/pages/real-estate/workbench?domain=oa&page=leave&tab=leave'
    WHEN 'projects/list' THEN '/pages/real-estate/projects?domain=projects&page=list'
    WHEN 'projects/inventory' THEN '/pages/real-estate/projects?domain=projects&page=inventory'
    WHEN 'projects/materials' THEN '/pages/real-estate/projects?domain=projects&page=materials'
    WHEN 'projects/checks' THEN '/pages/real-estate/projects?domain=projects&page=checks'
    WHEN 'projects/pricing' THEN '/pages/real-estate/projects?domain=projects&page=pricing'
    WHEN 'matching/recommendations' THEN '/pages/real-estate/projects?domain=matching&page=recommendations'
    WHEN 'matching/shares' THEN '/pages/real-estate/projects?domain=matching&page=shares'
    WHEN 'funds/expenses' THEN '/pages/real-estate/finance?domain=funds&page=expenses&tab=expenses'
    WHEN 'contracts/orders' THEN '/pages/real-estate/trade?domain=contracts&page=orders&tab=orders'
    WHEN 'contracts/buyers' THEN '/pages/real-estate/trade?domain=contracts&page=buyers&tab=orders'
    WHEN 'contracts/quotes' THEN '/pages/real-estate/trade?domain=contracts&page=quotes&tab=quotes'
    WHEN 'contracts/claims' THEN '/pages/real-estate/trade?domain=contracts&page=claims&tab=orphan'
    WHEN 'onsite/holds' THEN '/pages/real-estate/trade?domain=onsite&page=holds&tab=holds'
    WHEN 'commissions/mine' THEN '/pages/real-estate/finance?domain=commissions&page=mine&tab=ledgers'
    WHEN 'commissions/disputes' THEN '/pages/real-estate/finance?domain=commissions&page=disputes&tab=disputes'
    WHEN 'team/roster' THEN '/pages/real-estate/team?domain=team&page=roster'
    WHEN 'team/pipeline' THEN '/pages/real-estate/team?domain=team&page=pipeline&tab=opportunities'
    WHEN 'team/coaching' THEN '/pages/real-estate/team?domain=team&page=coaching'
    WHEN 'analytics/targets' THEN '/pages/real-estate/team?domain=analytics&page=targets'
    WHEN 'analytics/rankings' THEN '/pages/real-estate/team?domain=analytics&page=rankings'
    ELSE CONCAT(
      '/pages/real-estate/queue?domain=',
      SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 4), '/', -1),
      '&page=',
      SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 5), '/', -1)
    )
  END,
  pc.permission_code,
  COALESCE(NULLIF(pc.icon, ''), dir.icon),
  pc.visible,
  0,
  pc.sort_no,
  pc.status,
  JSON_OBJECT(
    'mobileCategory', 'estate',
    'reDomain', SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 4), '/', -1),
    'rePage', SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 5), '/', -1),
    'mobileShortcut', CASE CONCAT(
        SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 4), '/', -1), '/',
        SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 5), '/', -1)
      )
      WHEN 'work/today' THEN true
      WHEN 'customers/opportunities' THEN true
      WHEN 'customers/dispatch' THEN true
      WHEN 'projects/list' THEN true
      WHEN 'visits/followups' THEN true
      WHEN 'visits/schedule' THEN true
      WHEN 'contracts/orders' THEN true
      WHEN 'commissions/mine' THEN true
      ELSE false
    END,
    'mobileShortcutLabel', CASE CONCAT(
        SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 4), '/', -1), '/',
        SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 5), '/', -1)
      )
      WHEN 'customers/opportunities' THEN '我的客户'
      WHEN 'commissions/mine' THEN '我的佣金'
      ELSE pc.menu_name
    END,
    'mobileIcon', CASE CONCAT(
        SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 4), '/', -1), '/',
        SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 5), '/', -1)
      )
      WHEN 'work/today' THEN 'clock'
      WHEN 'customers/opportunities' THEN 'users'
      WHEN 'customers/dispatch' THEN 'users'
      WHEN 'projects/list' THEN 'building'
      WHEN 'visits/followups' THEN 'chat'
      WHEN 'visits/schedule' THEN 'visit'
      WHEN 'contracts/orders' THEN 'clipboard'
      WHEN 'commissions/mine' THEN 'wallet'
      ELSE COALESCE(JSON_UNQUOTE(JSON_EXTRACT(dir.meta_json, '$.mobileIcon')), 'building')
    END,
    'mobileTone', CASE CONCAT(
        SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 4), '/', -1), '/',
        SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 5), '/', -1)
      )
      WHEN 'work/today' THEN 'icon-blue'
      WHEN 'customers/opportunities' THEN 'icon-emerald'
      WHEN 'customers/dispatch' THEN 'icon-blue'
      WHEN 'projects/list' THEN 'icon-amber'
      WHEN 'visits/followups' THEN 'icon-indigo'
      WHEN 'visits/schedule' THEN 'icon-cyan'
      WHEN 'contracts/orders' THEN 'icon-purple'
      WHEN 'commissions/mine' THEN 'icon-emerald'
      ELSE COALESCE(JSON_UNQUOTE(JSON_EXTRACT(dir.meta_json, '$.mobileTone')), 'icon-blue')
    END
  ),
  CONCAT('房产移动端页面: ', pc.menu_name),
  1,
  1,
  0
FROM iam_menu pc
JOIN iam_menu dir
  ON dir.tenant_id = pc.tenant_id
 AND dir.client_type = 'MOBILE'
 AND dir.deleted = 0
 AND dir.menu_code = CONCAT('mob_re_dir_', SUBSTRING_INDEX(SUBSTRING_INDEX(pc.route_path, '/', 4), '/', -1))
WHERE pc.app_code = 'real_estate'
  AND pc.client_type = 'PC'
  AND pc.menu_type = 'MENU'
  AND pc.deleted = 0
  AND pc.route_path REGEXP '^/apps/real_estate/[a-z_]+/[a-z_]+$'
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu e
    WHERE e.tenant_id = pc.tenant_id AND e.menu_code = CONCAT('mob_', pc.menu_code) AND e.deleted = 0
  );

-- 6. Grant all MOBILE menus to system / super-admin roles
INSERT INTO `iam_role_menu` (`tenant_id`, `role_id`, `menu_id`, `created_by`, `updated_by`, `remark`)
SELECT r.tenant_id, r.id, m.id, 1, 1, 'V165 mobile menu sync (admin)'
FROM iam_role r
JOIN iam_menu m
  ON m.tenant_id = r.tenant_id
 AND m.client_type = 'MOBILE'
 AND m.status = 'ENABLED'
 AND m.deleted = 0
WHERE r.deleted = 0
  AND r.status = 'ENABLED'
  AND (r.is_system = 1 OR r.role_code IN ('platform_super_admin', 'TENANT_ADMIN') OR r.role_code LIKE '%_super_admin')
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = r.tenant_id AND g.role_id = r.id AND g.menu_id = m.id AND g.deleted = 0
  );

-- 7. Mirror Real Estate MOBILE page grants from existing PC Real Estate role grants (1:1 by menu_code)
INSERT INTO `iam_role_menu` (`tenant_id`, `role_id`, `menu_id`, `created_by`, `updated_by`, `remark`)
SELECT rm.tenant_id, rm.role_id, mob.id, 1, 1, 'V165 mobile menu mirror (real_estate)'
FROM iam_role_menu rm
JOIN iam_menu pc
  ON pc.id = rm.menu_id
 AND pc.tenant_id = rm.tenant_id
 AND pc.client_type = 'PC'
 AND pc.app_code = 'real_estate'
 AND pc.deleted = 0
JOIN iam_menu mob
  ON mob.tenant_id = pc.tenant_id
 AND mob.client_type = 'MOBILE'
 AND mob.menu_code = CONCAT('mob_', pc.menu_code)
 AND mob.status = 'ENABLED'
 AND mob.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = rm.tenant_id AND g.role_id = rm.role_id AND g.menu_id = mob.id AND g.deleted = 0
  );

-- 8. Mirror Platform MOBILE page & button grants for every role holding matching permission_code via PC menus or API resources
INSERT INTO `iam_role_menu` (`tenant_id`, `role_id`, `menu_id`, `created_by`, `updated_by`, `remark`)
SELECT DISTINCT r.tenant_id, r.id, mob.id, 1, 1, 'V165 mobile menu mirror (platform)'
FROM iam_role r
JOIN iam_menu mob
  ON mob.tenant_id = r.tenant_id
 AND mob.client_type = 'MOBILE'
 AND COALESCE(mob.app_code, '') != 'real_estate'
 AND mob.menu_type IN ('MENU', 'LINK', 'BUTTON')
 AND mob.status = 'ENABLED'
 AND mob.deleted = 0
WHERE r.deleted = 0
  AND r.status = 'ENABLED'
  AND (
    mob.permission_code IS NULL
    OR EXISTS (
      SELECT 1 FROM iam_role_api ra
      JOIN iam_api_resource api
        ON api.id = ra.api_resource_id AND api.tenant_id = ra.tenant_id AND api.deleted = 0 AND api.status = 'ENABLED'
      WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.deleted = 0
        AND api.resource_code = mob.permission_code
    )
    OR EXISTS (
      SELECT 1 FROM iam_role_menu rm
      JOIN iam_menu pc
        ON pc.id = rm.menu_id AND pc.tenant_id = rm.tenant_id AND pc.client_type = 'PC' AND pc.deleted = 0 AND pc.status = 'ENABLED'
      WHERE rm.tenant_id = r.tenant_id AND rm.role_id = r.id AND rm.deleted = 0
        AND pc.permission_code = mob.permission_code
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = r.tenant_id AND g.role_id = r.id AND g.menu_id = mob.id AND g.deleted = 0
  );

-- 9. Auto-grant parent directories for every granted MOBILE menu node
INSERT INTO `iam_role_menu` (`tenant_id`, `role_id`, `menu_id`, `created_by`, `updated_by`, `remark`)
SELECT DISTINCT rm.tenant_id, rm.role_id, parent.id, 1, 1, 'V165 mobile parent directory'
FROM iam_role_menu rm
JOIN iam_menu child
  ON child.id = rm.menu_id
 AND child.tenant_id = rm.tenant_id
 AND child.client_type = 'MOBILE'
 AND child.parent_id > 0
 AND child.deleted = 0
JOIN iam_menu parent
  ON parent.id = child.parent_id
 AND parent.tenant_id = child.tenant_id
 AND parent.client_type = 'MOBILE'
 AND parent.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = rm.tenant_id AND g.role_id = rm.role_id AND g.menu_id = parent.id AND g.deleted = 0
  );
