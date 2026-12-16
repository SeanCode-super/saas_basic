-- V158: 商业化交付全量增强 —— 在售项目户型图库、客户访客雷达、外联渠道推送/线索Webhook配置、离职批量交接审计

CREATE TABLE IF NOT EXISTS biz_re_project_floor_plan (
    id BIGINT NOT NULL AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    project_id BIGINT NOT NULL,
    layout_code VARCHAR(32) NOT NULL COMMENT '户型编号，如 A1 / B2',
    layout_name VARCHAR(128) NOT NULL COMMENT '户型营销名，如 118㎡ 境悦三房两卫',
    room_structure VARCHAR(64) NOT NULL COMMENT '标准居室结构，如 3室2厅2卫（与房源 layout_text 联动）',
    bedrooms INT NOT NULL DEFAULT 3 COMMENT '卧室数，用于快速筛选',
    area_sqm DECIMAL(10,2) NULL COMMENT '建面(㎡)',
    orientation VARCHAR(64) NULL COMMENT '朝向，如 南北通透',
    efficiency_rate DECIMAL(5,2) NULL COMMENT '得房率(%)',
    balcony_count INT NOT NULL DEFAULT 1 COMMENT '阳台数',
    price_min DECIMAL(14,2) NULL COMMENT '参考最低总价(元)',
    price_max DECIMAL(14,2) NULL COMMENT '参考最高总价(元)',
    highlights_json VARCHAR(1024) NULL COMMENT '卖点标签 JSON 数组',
    image_url VARCHAR(512) NULL COMMENT '户型图 URL（静态资源或上传图片流地址）',
    image_bytes MEDIUMBLOB NULL COMMENT '上传户型图原始二进制',
    image_content_type VARCHAR(64) NULL COMMENT '上传图片 MIME',
    ai_pitch_script TEXT NULL COMMENT 'AI 金牌讲盘话术与抗性化解',
    is_main_layout TINYINT NOT NULL DEFAULT 0 COMMENT '是否主力户型',
    sort_order INT NOT NULL DEFAULT 0,
    created_by BIGINT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted TINYINT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_re_fp_tenant_project (tenant_id, project_id, deleted, sort_order),
    KEY idx_re_fp_structure (tenant_id, project_id, room_structure)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='在售项目户型图与讲盘库';

CREATE TABLE IF NOT EXISTS biz_re_share_visit_log (
    id BIGINT NOT NULL AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    share_grant_id BIGINT NOT NULL,
    share_token VARCHAR(64) NOT NULL,
    opportunity_id BIGINT NOT NULL,
    advisor_user_id BIGINT NOT NULL,
    visitor_label VARCHAR(64) NOT NULL,
    event_type VARCHAR(32) NOT NULL COMMENT 'OPEN_SHARE/VIEW_UNIT/VIEW_FLOOR_PLAN/DURATION_PING/FAVORITE_UNIT/ASK_AI',
    unit_id BIGINT NULL,
    unit_label VARCHAR(128) NULL,
    floor_plan_name VARCHAR(128) NULL,
    stay_seconds INT NOT NULL DEFAULT 0,
    detail_text VARCHAR(256) NULL,
    client_ip VARCHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_re_radar_advisor (tenant_id, advisor_user_id, created_at),
    KEY idx_re_radar_opp (tenant_id, opportunity_id, created_at),
    KEY idx_re_radar_token (share_token, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='外客选房单访客雷达行为日志';

CREATE TABLE IF NOT EXISTS biz_re_integration_channel (
    id BIGINT NOT NULL AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    channel_type VARCHAR(32) NOT NULL COMMENT 'WECOM_BOT/DINGTALK_BOT/LEAD_WEBHOOK',
    channel_name VARCHAR(128) NOT NULL,
    webhook_url VARCHAR(512) NULL,
    webhook_secret VARCHAR(128) NULL,
    enabled TINYINT NOT NULL DEFAULT 1,
    auto_assign_mode VARCHAR(32) NOT NULL DEFAULT 'POOL' COMMENT 'POOL/ROUND_ROBIN',
    notify_events_json VARCHAR(512) NULL,
    last_triggered_at DATETIME NULL,
    last_status VARCHAR(32) NULL,
    last_message VARCHAR(256) NULL,
    created_by BIGINT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_re_int_tenant_type (tenant_id, channel_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='房产外部线索与企微/钉钉机器人推送渠道配置';

CREATE TABLE IF NOT EXISTS biz_re_handover_log (
    id BIGINT NOT NULL AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    from_user_id BIGINT NOT NULL,
    from_user_name VARCHAR(64) NULL,
    to_user_id BIGINT NOT NULL,
    to_user_name VARCHAR(64) NULL,
    operator_user_id BIGINT NOT NULL,
    reason VARCHAR(256) NULL,
    opportunity_count INT NOT NULL DEFAULT 0,
    plan_count INT NOT NULL DEFAULT 0,
    visit_count INT NOT NULL DEFAULT 0,
    opportunity_ids_json TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_re_handover_tenant (tenant_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='离职/调岗客户资产一键交接审计日志';

-- 预置各在售楼盘主力户型图（与 biz_re_unit.layout_text 精准联动，按租户1现有项目幂等初始化）
INSERT INTO biz_re_project_floor_plan (
    tenant_id, project_id, layout_code, layout_name, room_structure, bedrooms,
    area_sqm, orientation, efficiency_rate, balcony_count, price_min, price_max,
    highlights_json, image_url, ai_pitch_script, is_main_layout, sort_order, deleted
)
SELECT u.tenant_id,
       u.project_id,
       CASE
           WHEN u.layout_text LIKE '%5室%' THEN 'E1'
           WHEN u.layout_text LIKE '%4室%3卫%' THEN 'D1'
           WHEN u.layout_text LIKE '%4室%' THEN 'C1'
           WHEN u.layout_text LIKE '%3室%2卫%' THEN 'B1'
           WHEN u.layout_text LIKE '%3室%' THEN 'A2'
           ELSE 'A1'
       END AS layout_code,
       CONCAT(ROUND(MIN(u.area_sqm), 0), '㎡ ',
              CASE
                  WHEN u.layout_text LIKE '%5室%' THEN '顶豪全景大平层'
                  WHEN u.layout_text LIKE '%4室%3卫%' THEN '双套房宽幕四居'
                  WHEN u.layout_text LIKE '%4室%' THEN '四叶草改善四居'
                  WHEN u.layout_text LIKE '%3室%2卫%' THEN '境悦三房两卫'
                  WHEN u.layout_text LIKE '%3室%' THEN '灵动三叶草三居'
                  ELSE '全明精致两居'
              END) AS layout_name,
       u.layout_text AS room_structure,
       CASE
           WHEN u.layout_text LIKE '%5室%' THEN 5
           WHEN u.layout_text LIKE '%4室%' THEN 4
           WHEN u.layout_text LIKE '%3室%' THEN 3
           ELSE 2
       END AS bedrooms,
       ROUND(MIN(u.area_sqm), 2) AS area_sqm,
       CASE
           WHEN u.layout_text LIKE '%5室%' THEN '四面朝南 · 270°端厅'
           WHEN u.layout_text LIKE '%4室%' THEN '南北通透 · 三面宽朝南'
           WHEN u.layout_text LIKE '%3室%' THEN '南北通透 · 餐客一体'
           ELSE '双卧朝南 · 全明方正'
       END AS orientation,
       CASE
           WHEN u.layout_text LIKE '%5室%' THEN 84.50
           WHEN u.layout_text LIKE '%4室%' THEN 83.20
           WHEN u.layout_text LIKE '%3室%' THEN 82.00
           ELSE 80.50
       END AS efficiency_rate,
       CASE WHEN u.layout_text LIKE '%4室%' OR u.layout_text LIKE '%5室%' THEN 2 ELSE 1 END AS balcony_count,
       MIN(u.total_price) AS price_min,
       MAX(u.total_price) AS price_max,
       CASE
           WHEN u.layout_text LIKE '%5室%' THEN '["一梯一户私家门厅","7.8m殿堂级宽厅","三套房设计","11.5m空中露台"]'
           WHEN u.layout_text LIKE '%4室%3卫%' THEN '["双独立套房","6.2m宽幕大横厅","中西双厨岛台","270°转角飘窗"]'
           WHEN u.layout_text LIKE '%4室%' THEN '["四叶草私密分布","LDKB大方厅","7.4m双联宽阳台","独立家政空间"]'
           WHEN u.layout_text LIKE '%3室%2卫%' THEN '["南向三面宽","主卧独立套房","6.8m跑道阳台","U型明厨动线"]'
           WHEN u.layout_text LIKE '%3室%' THEN '["零过道高得房","三叶草动静分离","6.2m南向观景阳台","三分离明卫"]'
           ELSE '["经典双南卧","全明干湿分离","总价门槛友好","高流通易转手"]'
       END AS highlights_json,
       CASE
           WHEN u.layout_text LIKE '%5室%' THEN '/floor-plans/layout-5r2h4b.svg'
           WHEN u.layout_text LIKE '%4室%3卫%' THEN '/floor-plans/layout-4r2h3b.svg'
           WHEN u.layout_text LIKE '%4室%' THEN '/floor-plans/layout-4r2h2b.svg'
           WHEN u.layout_text LIKE '%3室%2卫%' THEN '/floor-plans/layout-3r2h2b.svg'
           WHEN u.layout_text LIKE '%3室%' THEN '/floor-plans/layout-3r2h1b.svg'
           ELSE '/floor-plans/layout-2r2h1b.svg'
       END AS image_url,
       CASE
           WHEN u.layout_text LIKE '%4室%' OR u.layout_text LIKE '%5室%' THEN '【30秒讲盘核心】这套改善大户型主打「三代同堂互不打扰」：南向三面宽+阔景横厅，老人住南次卧、孩子住北书房、夫妻享主卧套房。若客户嫌总价偏高，重点对比周边二手次新房同面积段税费与得房率，强调新房免大额个税且附赠飘窗与阳台面积，实得单价反而低 8%~10%。'
           ELSE '【30秒讲盘核心】这套主力户型是全盘成交最快、二次流通性最好的王牌面积段：零浪费过道+餐客一体大方厅，采光面宽远超同面积竞品。针对刚改客户纠结预算时，直接用首付分期+低利率月供测算把总价拆成“每月多花一杯咖啡钱换一步到位十年不换房”。'
       END AS ai_pitch_script,
       CASE WHEN u.layout_text LIKE '%3室%2卫%' OR u.layout_text LIKE '%4室%2卫%' THEN 1 ELSE 0 END AS is_main_layout,
       CASE
           WHEN u.layout_text LIKE '%两室%' OR u.layout_text LIKE '%2室%' THEN 10
           WHEN u.layout_text LIKE '%3室%1卫%' THEN 20
           WHEN u.layout_text LIKE '%3室%2卫%' THEN 30
           WHEN u.layout_text LIKE '%4室%2卫%' THEN 40
           WHEN u.layout_text LIKE '%4室%3卫%' THEN 50
           ELSE 60
       END AS sort_order,
       0 AS deleted
FROM biz_re_unit u
WHERE u.deleted = 0
  AND u.layout_text IS NOT NULL
  AND u.layout_text <> ''
  AND NOT EXISTS (
      SELECT 1 FROM biz_re_project_floor_plan fp
      WHERE fp.tenant_id = u.tenant_id AND fp.project_id = u.project_id AND fp.room_structure = u.layout_text AND fp.deleted = 0
  )
GROUP BY u.tenant_id, u.project_id, u.layout_text;

-- 预置租户1外部线索 Webhook 与企微机器人推送配置
INSERT IGNORE INTO biz_re_integration_channel
    (tenant_id, channel_type, channel_name, webhook_url, webhook_secret, enabled, auto_assign_mode, notify_events_json, last_status, last_message)
VALUES
    (1, 'LEAD_WEBHOOK', '抖音/小红书/落地页线索自动入公海网关', '/api/public/real-estate/leads/webhook/douyin', CONCAT('whsec_', LOWER(REPLACE(UUID(), '-', ''))), 1, 'POOL', '["POOL_LEAD","AUTO_DISPATCH"]', 'READY', '已就绪，支持抖音巨量/小红书/官网表单 JSON 实时写入公海池'),
    (1, 'WECOM_BOT', '企业微信案场实时播报机器人', '', '', 0, 'POOL', '["POOL_LEAD","VISITOR_RADAR","APPROVAL_PENDING"]', 'NOT_CONFIGURED', '粘贴企微群机器人 Webhook 地址后即可推送公海抢客、访客雷达与审批通知'),
    (1, 'DINGTALK_BOT', '钉钉销售战报与预警机器人', '', '', 0, 'POOL', '["POOL_LEAD","VISITOR_RADAR"]', 'NOT_CONFIGURED', '粘贴钉钉群自定义机器人 Webhook 地址即可开启实时推送');
