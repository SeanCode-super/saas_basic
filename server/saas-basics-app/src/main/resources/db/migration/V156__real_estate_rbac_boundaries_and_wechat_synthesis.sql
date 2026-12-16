-- V156: 收敛 4 层角色权限边界（收回店长对全局 EC 密钥配置的菜单）+ 客户全渠道合并研判纳入微信消息统计

-- 1. 收回店长(re_store_manager)对全局「EC与工作机接入」(re_settings_integrations) 的菜单权限，仅保留给总管理侧(re_app_admin)与平台超管(platform_super_admin)
UPDATE iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id
SET rm.deleted = 1, rm.updated_by = 1
WHERE rm.deleted = 0
  AND r.deleted = 0
  AND m.deleted = 0
  AND r.role_code = 're_store_manager'
  AND m.menu_code = 're_settings_integrations';

UPDATE iam_menu_permission mp
JOIN iam_role r ON mp.subject_type = 'ROLE' AND mp.subject_value = CAST(r.id AS CHAR) AND r.tenant_id = mp.tenant_id
SET mp.deleted = 1
WHERE mp.deleted = 0
  AND r.deleted = 0
  AND r.role_code = 're_store_manager'
  AND mp.menu_code = 're_settings_integrations';

-- 2. 客户全阶段合并研判表新增微信消息计数字段，支持「电话 + 带看 + 谈单 + 微信」四触点合一研判
ALTER TABLE biz_re_customer_audio_synthesis
    ADD COLUMN wechat_msg_count INT NOT NULL DEFAULT 0 COMMENT '参与合并研判的微信消息条数' AFTER negotiation_audio_count;
