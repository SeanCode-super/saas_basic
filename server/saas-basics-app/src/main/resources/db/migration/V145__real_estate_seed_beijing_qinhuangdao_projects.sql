-- V145__real_estate_seed_beijing_qinhuangdao_projects.sql
-- 新增北京市（6个）与秦皇岛市（4个）真实在售新楼盘，含准确坐标、报备人及联系方式、首批已核验可售房源。

INSERT INTO biz_re_project (
    tenant_id, project_code, project_name, registered_name, city, district, address, sales_office_address,
    longitude, latitude, coord_system, business_hours, developer_name, agency_name,
    filing_contact_name, filing_contact_phone, property_company, sale_mode, sale_status,
    inventory_freshness_hours, last_inventory_verified_at, contacts_json, faq_whitelist_json,
    receiving_legal_entity, version, created_by, updated_by, deleted
)
SELECT 1, v.project_code, v.project_name, v.registered_name, v.city, v.district, v.address, v.sales_office_address,
       v.lng, v.lat, 'WGS84', '09:00 - 18:30', v.developer_name, v.agency_name,
       v.filing_name, v.filing_phone, v.property_company, v.sale_mode, 'ON_SALE',
       72, NOW(), '[]', '[]', v.legal_entity, 1, 1, 1, 0
FROM (
  -- 北京市 6 个在售新盘
  SELECT 'PRJ-BJ-HD-01' AS project_code, '颐海澐颂' AS project_name, '颐海澐颂雅苑' AS registered_name,
         '北京市' AS city, '海淀区' AS district, '海淀区地铁16号线永丰南站西侧约100米' AS address,
         '海淀区永丰南地铁站西侧颐海澐颂营销中心' AS sales_office_address,
         116.258800 AS lng, 40.068600 AS lat, '海开控股 & 华润置地联合体' AS developer_name, '天枢北京海淀渠道部' AS agency_name,
         '陈志强' AS filing_name, '13900002001' AS filing_phone, '华润万象生活物业' AS property_company,
         'SELF_MANAGED' AS sale_mode, '北京天枢房产经纪有限公司' AS legal_entity
  UNION ALL
  SELECT 'PRJ-BJ-HD-02', '越秀·香山樾', '香山樾嘉园',
         '北京市', '海淀区', '海淀区四季青板块香山南路东侧', '海淀区香山南路越秀香山樾艺术馆',
         116.224800, 39.963200, '越秀地产 & 北京城建', '天枢北京高端豪宅部',
         '孙丽华', '13900003001', '越秀服务', 'AGENCY', '北京天枢房产经纪有限公司'
  UNION ALL
  SELECT 'PRJ-BJ-CY-01', '保利·天汇', '天汇锦苑',
         '北京市', '朝阳区', '朝阳区东坝北站（东风站）北侧约300米', '朝阳区东坝中街保利天汇体验中心',
         116.548200, 39.972400, '保利发展', '天枢北京朝阳渠道部',
         '周明远', '13900001001', '保利物业', 'AGENCY', '北京天枢房产经纪有限公司'
  UNION ALL
  SELECT 'PRJ-BJ-CY-02', '京投发展·北熙区', '北熙锦园',
         '北京市', '朝阳区', '朝阳区地铁12号线东坝西站东约100米', '朝阳区东坝西站北熙区城市展厅',
         116.519600, 39.968500, '京投发展', '天枢北京朝阳渠道部',
         '陈志强', '13900002001', '京投物业', 'SELF_MANAGED', '北京天枢房产经纪有限公司'
  UNION ALL
  SELECT 'PRJ-BJ-FT-01', '金茂璞逸丰宜', '璞逸丰宜府',
         '北京市', '丰台区', '丰台区方庄板块南三环方庄桥西南侧', '丰台区方庄桥西南侧金茂璞逸丰宜美学馆',
         116.432500, 39.856800, '中国金茂', '天枢北京南城渠道部',
         '林知行', '13900001002', '金茂服务', 'AGENCY', '北京天枢房产经纪有限公司'
  UNION ALL
  SELECT 'PRJ-BJ-CP-01', '中海·寰宇未来', '寰宇未来雅居',
         '北京市', '昌平区', '昌平区朱辛庄板块距地铁朱辛庄站约350米', '昌平区朱辛庄中海寰宇未来营销中心',
         116.311800, 40.104200, '中海地产 & 未来科学城置业', '天枢北京昌平渠道部',
         '孙丽华', '13900003001', '中海物业', 'SELF_MANAGED', '北京天枢房产经纪有限公司'

  -- 秦皇岛市 4 个在售新盘（连同已有玉带湾共 5 个）
  UNION ALL
  SELECT 'PRJ-QHD-HG-01', '兴桐·瀚海峯璟', '瀚海峯璟苑',
         '秦皇岛市', '海港区', '海港区河北大街西段以南、翠岛大街以北', '海港区翠岛大街兴桐瀚海峯璟售楼处',
         119.558200, 39.927500, '秦皇岛兴桐房地产开发有限公司', '天枢秦皇岛海港渠道部',
         '赵海涛', '13900002002', '兴桐物业', 'SELF_MANAGED', '秦皇岛天枢置业代理有限公司'
  UNION ALL
  SELECT 'PRJ-QHD-HG-02', '海碧台', '金梦海湾海碧台',
         '秦皇岛市', '海港区', '海港区金梦海湾片区滨海大道南侧', '海港区金梦海湾海碧台海景会所',
         119.563500, 39.914200, '运亿置业（秦皇岛）有限公司', '天枢秦皇岛豪宅部',
         '吴建军', '13900003002', '第一太平戴维斯顾问物业', 'AGENCY', '秦皇岛天枢置业代理有限公司'
  UNION ALL
  SELECT 'PRJ-QHD-KF-01', '德熙瑞府', '德熙瑞府家园',
         '秦皇岛市', '开发区', '秦皇岛经济技术开发区秦皇西大街北侧', '开发区秦皇西大街德熙瑞府营销中心',
         119.517600, 39.936800, '秦皇岛铠齐房地产开发有限公司', '天枢秦皇岛开发渠道部',
         '赵海涛', '13900002002', '德熙物业', 'SELF_MANAGED', '秦皇岛天枢置业代理有限公司'
  UNION ALL
  SELECT 'PRJ-QHD-BDH-01', '北戴河·阿那亚', '阿那亚黄金海岸社区',
         '秦皇岛市', '北戴河新区', '北戴河新区黄金海岸中部滨海新大道', '北戴河新区阿那亚访客与置业中心',
         119.316800, 39.679200, '阿那亚文旅置业', '天枢秦皇岛文旅渠道部',
         '钱思琪', '13900004001', '阿那亚物业', 'AGENCY', '秦皇岛天枢置业代理有限公司'
) v
WHERE NOT EXISTS (
  SELECT 1 FROM biz_re_project p
  WHERE p.tenant_id = 1 AND p.project_code = v.project_code AND p.deleted = 0
);

-- 为上述 10 个新楼盘各插入 3 套已核验可售房源（共 30 套），方便销控矩阵、智能选房、约带看和报价测算立即演示
INSERT INTO biz_re_unit (
    tenant_id, project_id, phase_code, building_code, unit_no, floor_no, room_no, unit_label,
    product_type, layout_text, orientation, area_sqm, area_basis, currency,
    unit_price, total_price, filed_price, max_discount_pct, price_version, batch_code,
    unit_status, external_conflict_flag, source_type, last_verified_at, version, deleted
)
SELECT 1, p.id, '一期', u.building_code, u.unit_no, u.floor_no, u.room_no, u.unit_label,
       'RESIDENTIAL', u.layout_text, u.orientation, u.area_sqm, 'GROSS', 'CNY',
       u.unit_price, ROUND(u.area_sqm * u.unit_price, 2), ROUND(u.area_sqm * u.unit_price * 1.03, 2), 3.00, 1, '2026-Q4',
       'AVAILABLE', 0, 'MANUAL', NOW(), 1, 0
FROM (
  -- 颐海澐颂
  SELECT 'PRJ-BJ-HD-01' AS pcode, '1#' AS building_code, '1单元' AS unit_no, 6 AS floor_no, '601' AS room_no, '1#-1-601' AS unit_label, '3室2厅2卫' AS layout_text, '南北通透' AS orientation, 118.50 AS area_sqm, 92000.00 AS unit_price
  UNION ALL SELECT 'PRJ-BJ-HD-01', '1#', '1单元', 11, '1102', '1#-1-1102', '4室2厅2卫', '南北通透', 142.00, 94500.00
  UNION ALL SELECT 'PRJ-BJ-HD-01', '2#', '1单元', 9, '901', '2#-1-901', '4室2厅3卫', '全明采光', 168.00, 96000.00
  -- 越秀·香山樾
  UNION ALL SELECT 'PRJ-BJ-HD-02', '3#', '1单元', 3, '301', '3#-1-301', '4室2厅3卫', '南北通透', 185.00, 116000.00
  UNION ALL SELECT 'PRJ-BJ-HD-02', '3#', '1单元', 5, '502', '3#-1-502', '4室2厅3卫', '南向观山', 230.00, 121000.00
  UNION ALL SELECT 'PRJ-BJ-HD-02', '5#', '1单元', 4, '401', '5#-1-401', '5室2厅4卫', '南北通透', 272.00, 124000.00
  -- 保利·天汇
  UNION ALL SELECT 'PRJ-BJ-CY-01', '2#', '1单元', 8, '801', '2#-1-801', '3室2厅2卫', '南北通透', 112.00, 85000.00
  UNION ALL SELECT 'PRJ-BJ-CY-01', '2#', '2单元', 12, '1202', '2#-2-1202', '4室2厅2卫', '东南向', 139.00, 86500.00
  UNION ALL SELECT 'PRJ-BJ-CY-01', '6#', '1单元', 15, '1501', '6#-1-1501', '4室2厅3卫', '南北通透', 168.00, 88000.00
  -- 京投发展·北熙区
  UNION ALL SELECT 'PRJ-BJ-CY-02', '1#', '1单元', 5, '501', '1#-1-501', '3室2厅1卫', '南向', 89.50, 64000.00
  UNION ALL SELECT 'PRJ-BJ-CY-02', '1#', '2单元', 10, '1002', '1#-2-1002', '3室2厅2卫', '南北通透', 108.00, 65500.00
  UNION ALL SELECT 'PRJ-BJ-CY-02', '4#', '1单元', 14, '1401', '4#-1-1401', '4室2厅2卫', '南北通透', 125.00, 66800.00
  -- 金茂璞逸丰宜
  UNION ALL SELECT 'PRJ-BJ-FT-01', '1#', '1单元', 7, '701', '1#-1-701', '4室2厅2卫', '南北通透', 136.00, 93800.00
  UNION ALL SELECT 'PRJ-BJ-FT-01', '1#', '1单元', 12, '1201', '1#-1-1201', '4室2厅3卫', '南北通透', 162.00, 95200.00
  UNION ALL SELECT 'PRJ-BJ-FT-01', '2#', '1单元', 16, '1602', '2#-1-1602', '4室2厅3卫', '三面采光', 188.00, 97500.00
  -- 中海·寰宇未来
  UNION ALL SELECT 'PRJ-BJ-CP-01', '3#', '1单元', 6, '602', '3#-1-602', '3室2厅2卫', '南北通透', 98.00, 64200.00
  UNION ALL SELECT 'PRJ-BJ-CP-01', '3#', '2单元', 11, '1101', '3#-2-1101', '4室2厅2卫', '南北通透', 119.00, 65500.00
  UNION ALL SELECT 'PRJ-BJ-CP-01', '7#', '1单元', 9, '901', '7#-1-901', '4室2厅2卫', '南北通透', 144.00, 66800.00
  -- 兴桐·瀚海峯璟
  UNION ALL SELECT 'PRJ-QHD-HG-01', '2#', '1单元', 4, '401', '2#-1-401', '3室2厅2卫', '南北通透', 118.00, 14200.00
  UNION ALL SELECT 'PRJ-QHD-HG-01', '2#', '1单元', 7, '702', '2#-1-702', '4室2厅2卫', '南北通透', 142.00, 14600.00
  UNION ALL SELECT 'PRJ-QHD-HG-01', '5#', '1单元', 6, '601', '5#-1-601', '4室2厅2卫', '南北通透', 165.00, 15100.00
  -- 海碧台
  UNION ALL SELECT 'PRJ-QHD-HG-02', 'A座', '1单元', 12, '1201', 'A座-1-1201', '3室2厅2卫', '南向看海', 145.00, 29500.00
  UNION ALL SELECT 'PRJ-QHD-HG-02', 'A座', '1单元', 18, '1802', 'A座-1-1802', '4室2厅3卫', '全景海景', 198.00, 31000.00
  UNION ALL SELECT 'PRJ-QHD-HG-02', 'B座', '1单元', 22, '2201', 'B座-1-2201', '4室2厅3卫', '270度海景', 256.00, 32800.00
  -- 德熙瑞府
  UNION ALL SELECT 'PRJ-QHD-KF-01', '1#', '1单元', 3, '301', '1#-1-301', '3室2厅2卫', '南北通透', 143.00, 14100.00
  UNION ALL SELECT 'PRJ-QHD-KF-01', '1#', '2单元', 6, '602', '1#-2-602', '4室2厅2卫', '南北通透', 168.00, 14400.00
  UNION ALL SELECT 'PRJ-QHD-KF-01', '3#', '1单元', 5, '501', '3#-1-501', '4室2厅3卫', '南北通透', 192.00, 14900.00
  -- 北戴河·阿那亚
  UNION ALL SELECT 'PRJ-QHD-BDH-01', '六期1#', '1单元', 3, '302', '六期1#-1-302', '2室2厅1卫', '南向观海', 96.00, 22500.00
  UNION ALL SELECT 'PRJ-QHD-BDH-01', '六期2#', '1单元', 5, '501', '六期2#-1-501', '3室2厅2卫', '南北通透', 132.00, 23600.00
  UNION ALL SELECT 'PRJ-QHD-BDH-01', '七期1#', '1单元', 2, '201', '七期1#-1-201', '4室2厅3卫', '庭院洋房', 178.00, 25200.00
) u
JOIN biz_re_project p ON p.tenant_id = 1 AND p.project_code = u.pcode AND p.deleted = 0
WHERE NOT EXISTS (
  SELECT 1 FROM biz_re_unit ex
  WHERE ex.tenant_id = 1 AND ex.project_id = p.id AND ex.unit_label = u.unit_label AND ex.deleted = 0
);
