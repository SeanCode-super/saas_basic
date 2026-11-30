ALTER TABLE biz_re_tenant_config ADD COLUMN sales_cities MEDIUMTEXT NULL
    COMMENT '地图展示城市，每行一个；NULL 使用初始名单，空字符串仅展示实际在售城市';
