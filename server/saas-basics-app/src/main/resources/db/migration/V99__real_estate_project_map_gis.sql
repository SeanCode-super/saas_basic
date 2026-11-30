-- =====================================================================
-- V99__real_estate_project_map_gis.sql
-- 天枢房地产销售平台：在售项目 GIS 坐标、周边核验 POI 测距与可切换开源地图配置
-- =====================================================================

ALTER TABLE `biz_re_project`
    ADD COLUMN `longitude` DECIMAL(10,7) NULL COMMENT '项目经度' AFTER `sales_office_address`,
    ADD COLUMN `latitude` DECIMAL(10,7) NULL COMMENT '项目纬度' AFTER `longitude`,
    ADD COLUMN `coord_system` VARCHAR(16) NOT NULL DEFAULT 'GCJ02' COMMENT '原始坐标系 CGCS2000/WGS84/GCJ02/BD09' AFTER `latitude`,
    ADD COLUMN `panorama_url` VARCHAR(256) NULL COMMENT '720度航拍/实景全景链接' AFTER `coord_system`;

ALTER TABLE `biz_re_tenant_config`
    ADD COLUMN `map_provider` VARCHAR(24) NOT NULL DEFAULT 'TIANDITU' COMMENT '默认地图引擎 TIANDITU/AMAP/BAIDU/OSM' AFTER `audio_recording_enabled`,
    ADD COLUMN `map_api_key` VARCHAR(256) NULL COMMENT '租户地图公钥/tk' AFTER `map_provider`;

CREATE TABLE IF NOT EXISTS `biz_re_project_poi` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `project_id` BIGINT NOT NULL,
    `poi_type` VARCHAR(24) NOT NULL COMMENT 'SUBWAY/SCHOOL/MALL/HOSPITAL/PARK/ADVERSE',
    `poi_name` VARCHAR(128) NOT NULL,
    `longitude` DECIMAL(10,7) NOT NULL,
    `latitude` DECIMAL(10,7) NOT NULL,
    `coord_system` VARCHAR(16) NOT NULL DEFAULT 'GCJ02',
    `distance_meters` INT NOT NULL DEFAULT 0,
    `adverse_flag` TINYINT NOT NULL DEFAULT 0,
    `verify_status` VARCHAR(24) NOT NULL DEFAULT 'VERIFIED',
    `note` VARCHAR(256),
    `created_by` BIGINT,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `deleted` TINYINT NOT NULL DEFAULT 0,
    KEY `idx_re_poi_proj` (`tenant_id`, `project_id`, `poi_type`, `deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
