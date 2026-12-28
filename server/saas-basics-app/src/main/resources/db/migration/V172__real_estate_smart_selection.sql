CREATE TABLE biz_re_selection_plan (
  tenant_id BIGINT NOT NULL,
  opportunity_id BIGINT NOT NULL,
  revision INT NOT NULL,
  payload JSON NOT NULL,
  edited_by BIGINT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id, opportunity_id)
);

-- Existing installations retain the same menu and role boundaries as AI recommendations.
INSERT INTO iam_menu (tenant_id,parent_id,app_code,menu_code,menu_name,menu_type,client_type,permission_code,
    route_path,component_path,icon,sort_no,status,visible,keep_alive,meta_json,created_by,updated_by)
SELECT a.tenant_id,a.parent_id,a.app_code,REPLACE(a.menu_code,'recommendations','selection'),'智能选盘',
    a.menu_type,a.client_type,a.permission_code,REPLACE(a.route_path,'recommendations','selection'),a.component_path,
    a.icon,0,a.status,a.visible,a.keep_alive,
    IF(a.client_type='MOBILE',JSON_SET(COALESCE(a.meta_json,JSON_OBJECT()),'$.rePage','selection','$.mobileShortcutLabel','智能选盘'),a.meta_json),0,0
FROM iam_menu a
WHERE a.menu_code IN ('re_matching_recommendations','mob_re_matching_recommendations')
    AND a.app_code='real_estate' AND a.deleted=0
    AND NOT EXISTS (SELECT 1 FROM iam_menu b WHERE b.tenant_id=a.tenant_id AND b.menu_code=REPLACE(a.menu_code,'recommendations','selection'));

INSERT INTO iam_role_menu(tenant_id,role_id,menu_id,created_by,updated_by)
SELECT rm.tenant_id,rm.role_id,s.id,0,0 FROM iam_role_menu rm
JOIN iam_menu a ON a.id=rm.menu_id AND a.tenant_id=rm.tenant_id AND a.deleted=0
JOIN iam_menu s ON s.tenant_id=a.tenant_id AND s.menu_code=REPLACE(a.menu_code,'recommendations','selection') AND s.deleted=0
WHERE rm.deleted=0 AND a.menu_code IN ('re_matching_recommendations','mob_re_matching_recommendations')
  AND NOT EXISTS (SELECT 1 FROM iam_role_menu r WHERE r.tenant_id=rm.tenant_id AND r.menu_id=s.id AND r.role_id=rm.role_id);
INSERT INTO iam_menu_permission(tenant_id,subject_type,subject_value,menu_id,menu_code,status,button_codes_json,created_by,updated_by)
SELECT g.tenant_id,g.subject_type,g.subject_value,s.id,s.menu_code,g.status,g.button_codes_json,0,0
FROM iam_menu_permission g JOIN iam_menu a ON a.id=g.menu_id AND a.tenant_id=g.tenant_id AND a.deleted=0
JOIN iam_menu s ON s.tenant_id=a.tenant_id AND s.menu_code=REPLACE(a.menu_code,'recommendations','selection') AND s.deleted=0
WHERE g.deleted=0 AND a.menu_code IN ('re_matching_recommendations','mob_re_matching_recommendations')
  AND NOT EXISTS (SELECT 1 FROM iam_menu_permission b WHERE b.tenant_id=g.tenant_id AND b.menu_id=s.id
      AND b.subject_type=g.subject_type AND b.subject_value=g.subject_value);
