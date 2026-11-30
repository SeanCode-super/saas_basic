-- Both pages use biz_real_estate:query. Keep each tenant's existing menu grants and API permissions.
CREATE TEMPORARY TABLE re_map_menu_merge AS
SELECT old.tenant_id, old.id AS old_id, current_menu.id AS current_id
FROM iam_menu old
JOIN iam_menu current_menu ON current_menu.tenant_id=old.tenant_id AND current_menu.app_code='real_estate'
    AND current_menu.menu_code='re_projects_list' AND current_menu.deleted=0
JOIN plat_tenant_app app ON app.tenant_id=old.tenant_id AND app.app_code='real_estate' AND app.deleted=0
WHERE old.app_code='real_estate' AND old.menu_code='re_projects_map' AND old.deleted=0
    AND (old.status='ENABLED' OR app.status<>'ENABLED');

INSERT INTO iam_role_menu(tenant_id,role_id,menu_id,created_by,updated_by)
SELECT m.tenant_id,g.role_id,m.current_id,0,0
FROM re_map_menu_merge m
JOIN iam_role_menu g ON g.tenant_id=m.tenant_id AND g.menu_id=m.old_id AND g.deleted=0
WHERE NOT EXISTS (SELECT 1 FROM iam_role_menu target WHERE target.tenant_id=m.tenant_id
    AND target.role_id=g.role_id AND target.menu_id=m.current_id AND target.deleted=0);

-- Relative button codes belonged to the old menu. Qualify them before moving the grant, so
-- an old custom button cannot silently become a different action on the destination menu.
CREATE TEMPORARY TABLE re_map_subject_merge AS
SELECT m.tenant_id, m.current_id, g.subject_type, g.subject_value,
    COALESCE((SELECT JSON_ARRAYAGG(IF(INSTR(btn.code,':')>0, btn.code, CONCAT('re_projects_map:',btn.code)))
              FROM JSON_TABLE(COALESCE(g.button_codes_json,JSON_ARRAY()), '$[*]'
                  COLUMNS(code VARCHAR(255) PATH '$')) btn WHERE TRIM(btn.code)<>''),
             JSON_ARRAY()) AS actions
FROM re_map_menu_merge m
JOIN iam_menu_permission g ON g.tenant_id=m.tenant_id AND g.menu_id=m.old_id
    AND g.deleted=0 AND g.status='ENABLED';

UPDATE iam_menu_permission target
JOIN re_map_subject_merge original ON original.tenant_id=target.tenant_id AND original.current_id=target.menu_id
    AND original.subject_type=target.subject_type AND original.subject_value=target.subject_value
SET target.button_codes_json=JSON_MERGE_PRESERVE(COALESCE(target.button_codes_json,JSON_ARRAY()),
    COALESCE((SELECT JSON_ARRAYAGG(b.code)
              FROM JSON_TABLE(original.actions,'$[*]' COLUMNS(code VARCHAR(255) PATH '$')) b
              WHERE NOT JSON_CONTAINS(COALESCE(target.button_codes_json,JSON_ARRAY()),JSON_QUOTE(b.code))),JSON_ARRAY())),
    target.updated_by=0, target.version=target.version+1
WHERE target.deleted=0 AND target.status='ENABLED'
    AND NOT JSON_CONTAINS(COALESCE(target.button_codes_json,JSON_ARRAY()),original.actions);

INSERT INTO iam_menu_permission(tenant_id,menu_id,menu_code,subject_type,subject_value,button_codes_json,status,created_by,updated_by)
SELECT s.tenant_id,s.current_id,'re_projects_list',s.subject_type,s.subject_value,s.actions,'ENABLED',0,0
FROM re_map_subject_merge s
WHERE NOT EXISTS (SELECT 1 FROM iam_menu_permission target WHERE target.tenant_id=s.tenant_id
    AND target.menu_id=s.current_id AND target.subject_type=s.subject_type AND target.subject_value=s.subject_value AND target.deleted=0);

UPDATE iam_role_menu g JOIN re_map_menu_merge m ON m.tenant_id=g.tenant_id AND m.old_id=g.menu_id
SET g.deleted=1,g.deleted_at=CURRENT_TIMESTAMP(3),g.updated_by=0,g.version=g.version+1 WHERE g.deleted=0;
UPDATE iam_menu_permission g JOIN re_map_menu_merge m ON m.tenant_id=g.tenant_id AND m.old_id=g.menu_id
SET g.deleted=1,g.deleted_at=CURRENT_TIMESTAMP(3),g.updated_by=0,g.version=g.version+1 WHERE g.deleted=0;
UPDATE iam_menu SET status='DISABLED',visible=0,updated_by=0,version=version+1
WHERE app_code='real_estate' AND menu_code='re_projects_map' AND deleted=0;

DROP TEMPORARY TABLE re_map_subject_merge;
DROP TEMPORARY TABLE re_map_menu_merge;
