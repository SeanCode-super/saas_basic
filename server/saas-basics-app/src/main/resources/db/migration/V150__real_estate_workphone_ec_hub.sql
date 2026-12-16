-- V150__real_estate_workphone_ec_hub.sql
-- EC 开放平台双推同步 & 定制工作机通话录音 / 微信会话留痕与防飞单质检中心

-- 1. 租户级 EC 开放平台 & 工作机 / 企微双推接入配置表
CREATE TABLE IF NOT EXISTS `biz_re_workphone_config` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `provider_mode` VARCHAR(32) NOT NULL DEFAULT 'EC_DUAL_SYNC' COMMENT 'EC_DUAL_SYNC=EC双推并行, CUSTOM_WORKPHONE=定制工作机直推, WECOM_DIRECT=企微会话存档直连',
    `ec_enabled` TINYINT NOT NULL DEFAULT 1,
    `ec_corp_id` VARCHAR(64) NOT NULL DEFAULT '',
    `ec_app_id` VARCHAR(64) NOT NULL DEFAULT '',
    `ec_app_secret` VARCHAR(128) NOT NULL DEFAULT '',
    `ec_api_base_url` VARCHAR(255) NOT NULL DEFAULT 'https://open.workec.com',
    `webhook_secret` VARCHAR(128) NOT NULL DEFAULT '',
    `dual_forward_enabled` TINYINT NOT NULL DEFAULT 1 COMMENT '接收企微/工作机回调后是否同时原样转发给EC或第三方地址',
    `dual_forward_url` VARCHAR(512) NOT NULL DEFAULT '',
    `valid_call_min_seconds` INT NOT NULL DEFAULT 30 COMMENT '有效跟进最低通话秒数门槛',
    `auto_write_followup` TINYINT NOT NULL DEFAULT 1 COMMENT '有效通话/微信互动后自动写入客户跟进记录并刷新保护期',
    `risk_keywords_json` TEXT COMMENT '防飞单/私单/私返佣敏感词JSON数组',
    `last_sync_at` DATETIME NULL,
    `updated_by` BIGINT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_workphone_cfg_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. 定制工作手机 & EC 坐席 / 工作微信人机绑定台账表
CREATE TABLE IF NOT EXISTS `biz_re_workphone_device` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `device_code` VARCHAR(64) NOT NULL COMMENT '手机IMEI或设备SN编码',
    `device_model` VARCHAR(80) NOT NULL DEFAULT 'Redmi Note 13 政企定制版',
    `work_phone` VARCHAR(32) NOT NULL DEFAULT '' COMMENT '工作机本机手机号',
    `wechat_id` VARCHAR(64) NOT NULL DEFAULT '' COMMENT '绑定的工作微信号/wxid',
    `wechat_nickname` VARCHAR(64) NOT NULL DEFAULT '' COMMENT '工作微信昵称',
    `ec_user_id` VARCHAR(64) NOT NULL DEFAULT '' COMMENT 'EC平台员工坐席ID',
    `bound_user_id` BIGINT NULL COMMENT '当前领用系统员工ID',
    `bound_user_name` VARCHAR(64) NOT NULL DEFAULT '',
    `bound_dept_name` VARCHAR(120) NOT NULL DEFAULT '',
    `device_status` VARCHAR(24) NOT NULL DEFAULT 'ONLINE' COMMENT 'ONLINE=在线, OFFLINE=离线, UNBOUND=待分配',
    `last_heartbeat_at` DATETIME NULL,
    `remark` VARCHAR(255) NOT NULL DEFAULT '',
    `created_by` BIGINT NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_wp_device_tenant` (`tenant_id`, `deleted`, `bound_user_id`),
    KEY `idx_re_wp_device_lookup` (`tenant_id`, `device_code`, `work_phone`, `wechat_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. 工作机 / EC 同步通话记录与录音质检表
CREATE TABLE IF NOT EXISTS `biz_re_call_record` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `external_call_id` VARCHAR(100) NOT NULL DEFAULT '' COMMENT '外部幂等通话ID',
    `source_channel` VARCHAR(32) NOT NULL DEFAULT 'EC_SYNC' COMMENT 'EC_SYNC / WORKPHONE_WEBHOOK / APP_LOCAL_UPLOAD / CLOUD_AXB',
    `opportunity_id` BIGINT NULL COMMENT '自动匹配归属的客户商机ID',
    `customer_name` VARCHAR(64) NOT NULL DEFAULT '',
    `customer_phone_masked` VARCHAR(32) NOT NULL DEFAULT '',
    `customer_phone_hash` VARCHAR(128) NOT NULL DEFAULT '',
    `advisor_user_id` BIGINT NULL,
    `advisor_name` VARCHAR(64) NOT NULL DEFAULT '',
    `device_code` VARCHAR(64) NOT NULL DEFAULT '',
    `work_phone` VARCHAR(32) NOT NULL DEFAULT '',
    `direction` VARCHAR(16) NOT NULL DEFAULT 'OUTBOUND' COMMENT 'OUTBOUND=呼出, INBOUND=呼入',
    `connect_status` VARCHAR(24) NOT NULL DEFAULT 'CONNECTED' COMMENT 'CONNECTED=已接通, MISSED=未接通, REJECTED=拒接, BUSY=占线',
    `duration_sec` INT NOT NULL DEFAULT 0,
    `valid_call` TINYINT NOT NULL DEFAULT 0 COMMENT '1=达到有效通时门槛, 0=无效/敷衍短呼',
    `recording_url` VARCHAR(512) NOT NULL DEFAULT '',
    `audio_file_path` VARCHAR(512) NOT NULL DEFAULT '',
    `transcript_text` TEXT COMMENT 'AI语音转写对话原文',
    `ai_summary` VARCHAR(500) NOT NULL DEFAULT '' COMMENT 'AI提炼客户意向与抗性摘要',
    `risk_flag` TINYINT NOT NULL DEFAULT 0 COMMENT '1=命中疑似飞单/私返佣敏感词',
    `risk_reason` VARCHAR(255) NOT NULL DEFAULT '',
    `dual_forwarded` TINYINT NOT NULL DEFAULT 0 COMMENT '是否已同步双推',
    `auto_followup_written` TINYINT NOT NULL DEFAULT 0,
    `started_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_call_tenant_time` (`tenant_id`, `deleted`, `started_at`),
    KEY `idx_re_call_opp` (`tenant_id`, `opportunity_id`, `deleted`),
    KEY `idx_re_call_advisor` (`tenant_id`, `advisor_user_id`, `started_at`),
    KEY `idx_re_call_risk` (`tenant_id`, `risk_flag`, `started_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. 微信 / 企业微信会话存档消息流表
CREATE TABLE IF NOT EXISTS `biz_re_wechat_message` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `external_msg_id` VARCHAR(100) NOT NULL DEFAULT '',
    `source_channel` VARCHAR(32) NOT NULL DEFAULT 'EC_SYNC' COMMENT 'EC_SYNC / WORKPHONE_WEBHOOK / WECOM_ARCHIVE / APP_IMPORT',
    `opportunity_id` BIGINT NULL,
    `customer_name` VARCHAR(64) NOT NULL DEFAULT '',
    `customer_wechat_id` VARCHAR(64) NOT NULL DEFAULT '',
    `customer_wechat_nick` VARCHAR(64) NOT NULL DEFAULT '',
    `customer_phone_masked` VARCHAR(32) NOT NULL DEFAULT '',
    `advisor_user_id` BIGINT NULL,
    `advisor_name` VARCHAR(64) NOT NULL DEFAULT '',
    `work_wechat_id` VARCHAR(64) NOT NULL DEFAULT '',
    `device_code` VARCHAR(64) NOT NULL DEFAULT '',
    `sender_role` VARCHAR(16) NOT NULL DEFAULT 'ADVISOR' COMMENT 'ADVISOR=销售发出, CUSTOMER=客户发来',
    `msg_type` VARCHAR(24) NOT NULL DEFAULT 'TEXT' COMMENT 'TEXT / VOICE / IMAGE / TRANSFER / FILE',
    `content_text` TEXT COMMENT '消息文本/语音转文字/转账说明',
    `media_url` VARCHAR(512) NOT NULL DEFAULT '',
    `recalled` TINYINT NOT NULL DEFAULT 0 COMMENT '1=撤回消息留底',
    `risk_flag` TINYINT NOT NULL DEFAULT 0 COMMENT '1=命中疑似飞单/私返佣敏感词',
    `risk_reason` VARCHAR(255) NOT NULL DEFAULT '',
    `dual_forwarded` TINYINT NOT NULL DEFAULT 0,
    `sent_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_wx_tenant_time` (`tenant_id`, `deleted`, `sent_at`),
    KEY `idx_re_wx_opp` (`tenant_id`, `opportunity_id`, `deleted`, `sent_at`),
    KEY `idx_re_wx_advisor` (`tenant_id`, `advisor_user_id`, `sent_at`),
    KEY `idx_re_wx_risk` (`tenant_id`, `risk_flag`, `sent_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. 启用并升级 PC 菜单：
-- (a) 客户跟进 -> 跟进带看 -> 「通话与微信留痕」 (/apps/real_estate/visits/recordings)
UPDATE iam_menu
SET menu_name = '通话与微信留痕',
    route_path = '/apps/real_estate/visits/recordings',
    component_path = 'real_estate/RealEstateView',
    permission_code = 'biz_real_estate:query',
    icon = 'Headset',
    visible = 1,
    status = 'ENABLED',
    sort_no = 4,
    updated_at = NOW()
WHERE menu_code = 're_visits_recordings' AND deleted = 0;

-- (b) 基础治理 -> 「EC与工作机接入」 (/apps/real_estate/settings/integrations)
UPDATE iam_menu
SET menu_name = 'EC与工作机接入',
    route_path = '/apps/real_estate/settings/integrations',
    component_path = 'real_estate/RealEstateView',
    permission_code = 'biz_real_estate:manage',
    icon = 'Cellphone',
    visible = 1,
    status = 'ENABLED',
    sort_no = 2,
    updated_at = NOW()
WHERE menu_code = 're_settings_integrations' AND deleted = 0;

-- 6. 补齐角色菜单授权与 iam_menu_permission 同步
-- 「通话与微信留痕」授权给顾问、案场、店长、集团分析、房产管理员、超管
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.menu_code = 're_visits_recordings' AND m.deleted = 0
WHERE r.deleted = 0
  AND r.role_code IN ('platform_super_admin', 're_app_admin', 're_store_manager', 're_group_analyst', 're_advisor', 're_site_agent')
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu rm
    WHERE rm.tenant_id = r.tenant_id AND rm.role_id = r.id AND rm.menu_id = m.id AND rm.deleted = 0
  );

-- 「EC与工作机接入」授权给店长、房产管理员、超管
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.menu_code = 're_settings_integrations' AND m.deleted = 0
WHERE r.deleted = 0
  AND r.role_code IN ('platform_super_admin', 're_app_admin', 're_store_manager')
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu rm
    WHERE rm.tenant_id = r.tenant_id AND rm.role_id = r.id AND rm.menu_id = m.id AND rm.deleted = 0
  );

-- 补齐父目录授权（二级与一级）
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT rm.tenant_id, rm.role_id, p.id, 1, 1
FROM iam_role_menu rm
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id AND m.deleted = 0
JOIN iam_menu p ON p.id = m.parent_id AND p.tenant_id = rm.tenant_id AND p.deleted = 0
WHERE rm.deleted = 0
  AND m.menu_code IN ('re_visits_recordings', 're_settings_integrations')
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu x
    WHERE x.tenant_id = rm.tenant_id AND x.role_id = rm.role_id AND x.menu_id = p.id AND x.deleted = 0
  );

INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by)
SELECT DISTINCT rm.tenant_id, rm.role_id, gp.id, 1, 1
FROM iam_role_menu rm
JOIN iam_menu p ON p.id = rm.menu_id AND p.tenant_id = rm.tenant_id AND p.deleted = 0
JOIN iam_menu gp ON gp.id = p.parent_id AND gp.tenant_id = rm.tenant_id AND gp.deleted = 0
WHERE rm.deleted = 0
  AND p.menu_code IN ('re_visits', 're_settings')
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu x
    WHERE x.tenant_id = rm.tenant_id AND x.role_id = rm.role_id AND x.menu_id = gp.id AND x.deleted = 0
  );

INSERT INTO iam_menu_permission (tenant_id, menu_id, menu_code, subject_type, subject_value, button_codes_json, status, remark)
SELECT rm.tenant_id, m.id, m.menu_code, 'ROLE', CAST(rm.role_id AS CHAR), '[]', 'ENABLED', 'V150 开通通话微信留痕与EC工作机接入菜单'
FROM iam_role_menu rm
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id
WHERE rm.deleted = 0 AND m.deleted = 0
  AND m.menu_code IN ('re_visits_recordings', 're_settings_integrations')
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu_permission mp
    WHERE mp.tenant_id = rm.tenant_id AND mp.menu_id = m.id
      AND mp.subject_type = 'ROLE' AND mp.subject_value = CAST(rm.role_id AS CHAR) AND mp.deleted = 0
  );

-- 7. 为所有租户初始化默认 EC & 工作机双推配置
INSERT INTO biz_re_workphone_config (
    tenant_id, provider_mode, ec_enabled, ec_corp_id, ec_app_id, ec_app_secret,
    ec_api_base_url, webhook_secret, dual_forward_enabled, dual_forward_url,
    valid_call_min_seconds, auto_write_followup, risk_keywords_json
)
SELECT DISTINCT
    u.tenant_id,
    'EC_DUAL_SYNC',
    1,
    'EC-CORP-2088901',
    'ec_app_bj_channel_01',
    'ec_sec_live_demo_9f8a7b6c5d4e',
    'https://open.workec.com',
    CONCAT('whsec_tianshu_', u.tenant_id, '_8a9b7c6d5e4f'),
    1,
    'https://open.workec.com/v2/webhook/passthrough-mirror',
    30,
    1,
    '["加我私人微信","加我私信","私下返佣","私下给你返点","走别的渠道","换个名字买","别跟公司说","绕开案场"]'
FROM iam_user u
WHERE u.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM biz_re_workphone_config c WHERE c.tenant_id = u.tenant_id
  );

-- 8. 为主租户初始化 2 台示范定制工作机设备绑定（方便开箱查看人机绑定与离职交接）
INSERT INTO biz_re_workphone_device (
    tenant_id, device_code, device_model, work_phone, wechat_id, wechat_nickname,
    ec_user_id, bound_user_id, bound_user_name, bound_dept_name, device_status, last_heartbeat_at, remark
)
SELECT
    u.tenant_id,
    'IMEI-863921058801',
    'Redmi Note 13 政企定制版 (EC工作机)',
    '13810086601',
    'wxid_tianshu_bj01',
    '天枢新房严选-金牌顾问',
    'EC_UID_1001',
    u.id,
    COALESCE(NULLIF(u.nickname, ''), u.username),
    '北京渠道一部',
    'ONLINE',
    NOW(),
    'EC双推在线 · 已锁定通话强制自动录音与企微会话存档'
FROM iam_user u
WHERE u.tenant_id = 1 AND u.deleted = 0
ORDER BY CASE WHEN u.username = '18200001111' THEN 0 WHEN u.username = 'admin' THEN 1 ELSE 2 END, u.id
LIMIT 1;

INSERT INTO biz_re_workphone_device (
    tenant_id, device_code, device_model, work_phone, wechat_id, wechat_nickname,
    ec_user_id, bound_user_id, bound_user_name, bound_dept_name, device_status, last_heartbeat_at, remark
)
SELECT
    u.tenant_id,
    'IMEI-863921058802',
    'OPPO K11 渠道定制工作机',
    '13810086602',
    'wxid_tianshu_bj02',
    '天枢置业-海淀专享顾问',
    'EC_UID_1002',
    u.id,
    COALESCE(NULLIF(u.nickname, ''), u.username),
    '海淀案场直营组',
    'ONLINE',
    NOW(),
    '定制ROM保活在线 · 本地录音自动静默回传'
FROM iam_user u
WHERE u.tenant_id = 1 AND u.deleted = 0
ORDER BY CASE WHEN u.username = 'user' THEN 0 ELSE 1 END, u.id DESC
LIMIT 1;

-- 9. 初始化示范通话录音记录与微信聊天记录（自动关联到租户现有首个客户商机上，开箱即可在线播放录音与查看微信聊天气泡）
INSERT INTO biz_re_call_record (
    tenant_id, external_call_id, source_channel, opportunity_id, customer_name, customer_phone_masked,
    advisor_user_id, advisor_name, device_code, work_phone, direction, connect_status,
    duration_sec, valid_call, recording_url, transcript_text, ai_summary,
    risk_flag, risk_reason, dual_forwarded, auto_followup_written, started_at
)
SELECT
    o.tenant_id,
    'EC-CALL-DEMO-001',
    'EC_SYNC',
    o.id,
    o.title,
    '139****6688',
    o.owner_user_id,
    COALESCE(NULLIF(o.owner_user_name, ''), '置业顾问'),
    'IMEI-863921058801',
    '13810086601',
    'OUTBOUND',
    'CONNECTED',
    146,
    1,
    '/api/public/real-estate/workphone/audio/1.wav',
    '【顾问】：姐您好，我是天枢新房顾问，刚给您发了中海·寰宇未来125平南向三居的一房一价表，您看到了吗？\n【客户】：看到了，总价780万稍微超了一点预算，如果首付能分期或者周末去现场有渠道团购折扣吗？\n【顾问】：有的！这周六案场有经理特批98折名额，我帮您提前办好渠道报备锁定15天保护期，周六上午10点派专车接您过去实地看采光！\n【客户】：行，那你先把位置和报备单发我微信吧。',
    '高意向有效沟通(146秒)：客户认可125㎡三居户型，核心关注780万总价优惠空间；已约本周六上午10点专车带看，需立即跟进楼盘报备。',
    0,
    '',
    1,
    1,
    DATE_SUB(NOW(), INTERVAL 45 MINUTE)
FROM biz_re_opportunity o
WHERE o.tenant_id = 1 AND o.deleted = 0
ORDER BY o.id ASC
LIMIT 1;

INSERT INTO biz_re_call_record (
    tenant_id, external_call_id, source_channel, opportunity_id, customer_name, customer_phone_masked,
    advisor_user_id, advisor_name, device_code, work_phone, direction, connect_status,
    duration_sec, valid_call, recording_url, transcript_text, ai_summary,
    risk_flag, risk_reason, dual_forwarded, auto_followup_written, started_at
)
SELECT
    o.tenant_id,
    'EC-CALL-DEMO-002',
    'WORKPHONE_WEBHOOK',
    o.id,
    o.title,
    '139****6688',
    o.owner_user_id,
    COALESCE(NULLIF(o.owner_user_name, ''), '置业顾问'),
    'IMEI-863921058801',
    '13810086601',
    'OUTBOUND',
    'CONNECTED',
    12,
    0,
    '/api/public/real-estate/workphone/audio/2.wav',
    '【顾问】：喂您好请问现在方便听电话吗？\n【客户】：在开会，晚点微信说。',
    '短时通话(12秒 < 30秒门槛)：客户正在开会要求改用微信沟通，未达有效通时标准，不自动延长掉公海保护期。',
    0,
    '',
    1,
    0,
    DATE_SUB(NOW(), INTERVAL 3 HOUR)
FROM biz_re_opportunity o
WHERE o.tenant_id = 1 AND o.deleted = 0
ORDER BY o.id ASC
LIMIT 1;

INSERT INTO biz_re_wechat_message (
    tenant_id, external_msg_id, source_channel, opportunity_id, customer_name,
    customer_wechat_id, customer_wechat_nick, customer_phone_masked,
    advisor_user_id, advisor_name, work_wechat_id, device_code,
    sender_role, msg_type, content_text, recalled, risk_flag, risk_reason, dual_forwarded, sent_at
)
SELECT
    o.tenant_id, 'WX-DEMO-001', 'EC_SYNC', o.id, o.title,
    'wxid_cust_8801', CONCAT(o.title, '(微信)'), '139****6688',
    o.owner_user_id, COALESCE(NULLIF(o.owner_user_name, ''), '置业顾问'), 'wxid_tianshu_bj01', 'IMEI-863921058801',
    'ADVISOR', 'FILE', '[户型图与一房一价表] 中海·寰宇未来_125㎡南北通透三居_渠道专享测算单.pdf', 0, 0, '', 1, DATE_SUB(NOW(), INTERVAL 40 MINUTE)
FROM biz_re_opportunity o WHERE o.tenant_id = 1 AND o.deleted = 0 ORDER BY o.id ASC LIMIT 1;

INSERT INTO biz_re_wechat_message (
    tenant_id, external_msg_id, source_channel, opportunity_id, customer_name,
    customer_wechat_id, customer_wechat_nick, customer_phone_masked,
    advisor_user_id, advisor_name, work_wechat_id, device_code,
    sender_role, msg_type, content_text, recalled, risk_flag, risk_reason, dual_forwarded, sent_at
)
SELECT
    o.tenant_id, 'WX-DEMO-002', 'EC_SYNC', o.id, o.title,
    'wxid_cust_8801', CONCAT(o.title, '(微信)'), '139****6688',
    o.owner_user_id, COALESCE(NULLIF(o.owner_user_name, ''), '置业顾问'), 'wxid_tianshu_bj01', 'IMEI-863921058801',
    'CUSTOMER', 'VOICE', '[语音 14″ 转文字] 算价单我看了，首付260万差不多够，就是得看周六现场能不能再申请点物业费减免或者车位优惠。', 0, 0, '', 1, DATE_SUB(NOW(), INTERVAL 36 MINUTE)
FROM biz_re_opportunity o WHERE o.tenant_id = 1 AND o.deleted = 0 ORDER BY o.id ASC LIMIT 1;

INSERT INTO biz_re_wechat_message (
    tenant_id, external_msg_id, source_channel, opportunity_id, customer_name,
    customer_wechat_id, customer_wechat_nick, customer_phone_masked,
    advisor_user_id, advisor_name, work_wechat_id, device_code,
    sender_role, msg_type, content_text, recalled, risk_flag, risk_reason, dual_forwarded, sent_at
)
SELECT
    o.tenant_id, 'WX-DEMO-003', 'WECOM_ARCHIVE', o.id, o.title,
    'wxid_cust_8801', CONCAT(o.title, '(微信)'), '139****6688',
    o.owner_user_id, COALESCE(NULLIF(o.owner_user_name, ''), '置业顾问'), 'wxid_tianshu_bj01', 'IMEI-863921058801',
    'ADVISOR', 'TEXT', '姐您先别在群里说，加我私人微信我私下给你返点1.5%，咱们换个名字买不走公司单子', 1, 1, '命中防飞单高危词：[加我私人微信, 私下给你返点, 换个名字买]（员工已撤回，会话存档已强制留底）', 1, DATE_SUB(NOW(), INTERVAL 25 MINUTE)
FROM biz_re_opportunity o WHERE o.tenant_id = 1 AND o.deleted = 0 ORDER BY o.id ASC LIMIT 1;
