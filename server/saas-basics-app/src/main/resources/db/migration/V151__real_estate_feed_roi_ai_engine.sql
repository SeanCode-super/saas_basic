-- V151__real_estate_feed_roi_ai_engine.sql
-- 信息流投放 ROI 归因预算台账 & 转化漏斗菜单升级

CREATE TABLE IF NOT EXISTS `biz_re_ad_channel_budget` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `budget_month` VARCHAR(7) NOT NULL COMMENT '投放月份 YYYY-MM',
    `channel_code` VARCHAR(64) NOT NULL COMMENT '对应客户 original_source 或渠道编码',
    `channel_name` VARCHAR(128) NOT NULL COMMENT '信息流计划/渠道名称',
    `platform_name` VARCHAR(32) NOT NULL DEFAULT '抖音巨量' COMMENT '抖音巨量 / 微信朋友圈 / 百度搜索 / 小红书 / 贝壳端口',
    `monthly_spend` DECIMAL(14,2) NOT NULL DEFAULT 0.00 COMMENT '当月信息流投放花费(元)',
    `reported_leads` INT NOT NULL DEFAULT 0 COMMENT '广告后台回传线索条数(可与EC同步数交叉比对)',
    `remark` VARCHAR(255) NOT NULL DEFAULT '',
    `updated_by` BIGINT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    UNIQUE KEY `uk_re_ad_budget_tenant_month_ch` (`tenant_id`, `budget_month`, `channel_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 升级菜单名称：经营决策 -> 「AI转化与ROI」 (原名: 转化漏斗)
UPDATE iam_menu
SET menu_name = 'AI转化与ROI',
    updated_at = NOW()
WHERE menu_code = 're_analytics_conversion' AND deleted = 0;

-- 为所有租户初始化当月 30 万元信息流示范投放结构（可在页面直接修改为真实花费）
INSERT INTO biz_re_ad_channel_budget (
    tenant_id, budget_month, channel_code, channel_name, platform_name, monthly_spend, reported_leads, remark, updated_by
)
SELECT DISTINCT
    u.tenant_id,
    DATE_FORMAT(NOW(), '%Y-%m'),
    'DOUYIN_HAIDIAN_3B',
    '抖音-海淀学区三居信息流',
    '抖音巨量',
    110000.00,
    720,
    '主投海淀/昌平改善三居，单条线索约153元',
    1
FROM iam_user u
WHERE u.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM biz_re_ad_channel_budget b
    WHERE b.tenant_id = u.tenant_id AND b.budget_month = DATE_FORMAT(NOW(), '%Y-%m') AND b.channel_code = 'DOUYIN_HAIDIAN_3B'
  );

INSERT INTO biz_re_ad_channel_budget (
    tenant_id, budget_month, channel_code, channel_name, platform_name, monthly_spend, reported_leads, remark, updated_by
)
SELECT DISTINCT
    u.tenant_id,
    DATE_FORMAT(NOW(), '%Y-%m'),
    'DOUYIN_CHAOYANG_LIVE',
    '抖音-朝阳现房特价短视频',
    '抖音巨量',
    90000.00,
    580,
    '短视频钩子引流，需重点抓5分钟首呼破冰',
    1
FROM iam_user u
WHERE u.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM biz_re_ad_channel_budget b
    WHERE b.tenant_id = u.tenant_id AND b.budget_month = DATE_FORMAT(NOW(), '%Y-%m') AND b.channel_code = 'DOUYIN_CHAOYANG_LIVE'
  );

INSERT INTO biz_re_ad_channel_budget (
    tenant_id, budget_month, channel_code, channel_name, platform_name, monthly_spend, reported_leads, remark, updated_by
)
SELECT DISTINCT
    u.tenant_id,
    DATE_FORMAT(NOW(), '%Y-%m'),
    'WECHAT_MOMENTS_DISCOUNT',
    '朋友圈-内部工抵特价房定向',
    '微信朋友圈',
    60000.00,
    340,
    '高净值定向，加微率与到访率较高',
    1
FROM iam_user u
WHERE u.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM biz_re_ad_channel_budget b
    WHERE b.tenant_id = u.tenant_id AND b.budget_month = DATE_FORMAT(NOW(), '%Y-%m') AND b.channel_code = 'WECHAT_MOMENTS_DISCOUNT'
  );

INSERT INTO biz_re_ad_channel_budget (
    tenant_id, budget_month, channel_code, channel_name, platform_name, monthly_spend, reported_leads, remark, updated_by
)
SELECT DISTINCT
    u.tenant_id,
    DATE_FORMAT(NOW(), '%Y-%m'),
    'BAIDU_SEM_GENERIC',
    '百度搜索-北京新房泛词计划',
    '百度搜索',
    40000.00,
    210,
    '泛词同行探盘较多，重点监控低接通止损',
    1
FROM iam_user u
WHERE u.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM biz_re_ad_channel_budget b
    WHERE b.tenant_id = u.tenant_id AND b.budget_month = DATE_FORMAT(NOW(), '%Y-%m') AND b.channel_code = 'BAIDU_SEM_GENERIC'
  );
