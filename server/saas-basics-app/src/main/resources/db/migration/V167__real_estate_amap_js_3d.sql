-- V167: 为房产租户地图配置新增高德 Web 端 JS API Key 与安全密钥字段（支持真 3D 地图与实景沙盘）
SET @col_js_key = (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_re_tenant_config' AND COLUMN_NAME = 'map_js_key'
);
SET @sql_js_key = IF(@col_js_key = 0,
    'ALTER TABLE biz_re_tenant_config ADD COLUMN map_js_key VARCHAR(128) NULL COMMENT ''前端 Web 端 JS API Key（高德 3D 地图与沙盘）'' AFTER map_api_key',
    'SELECT 1'
);
PREPARE stmt_js_key FROM @sql_js_key;
EXECUTE stmt_js_key;
DEALLOCATE PREPARE stmt_js_key;

SET @col_js_sec = (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'biz_re_tenant_config' AND COLUMN_NAME = 'map_js_security_code'
);
SET @sql_js_sec = IF(@col_js_sec = 0,
    'ALTER TABLE biz_re_tenant_config ADD COLUMN map_js_security_code VARCHAR(128) NULL COMMENT ''前端 JS API 安全密钥（生产推荐配合 Nginx /_AMapService 代理）'' AFTER map_js_key',
    'SELECT 1'
);
PREPARE stmt_js_sec FROM @sql_js_sec;
EXECUTE stmt_js_sec;
DEALLOCATE PREPARE stmt_js_sec;
