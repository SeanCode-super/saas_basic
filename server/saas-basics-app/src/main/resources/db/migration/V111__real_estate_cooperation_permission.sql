-- Preserve the pre-existing team permission for manager reviews and give the invited advisor a distinct action.
INSERT INTO iam_api_resource (tenant_id,resource_code,resource_name,http_method,url_pattern,status)
SELECT a.tenant_id,'biz_real_estate:cooperate','跨店联卖查看与受理','POST','/api/real-estate/coops/*/decide',
       CASE WHEN a.status='ENABLED' AND (a.expired_at IS NULL OR a.expired_at>CURRENT_TIMESTAMP) THEN 'ENABLED' ELSE 'DISABLED' END
FROM plat_tenant_app a WHERE a.app_code='real_estate' AND a.deleted=0 AND a.installed_revision>0
ON DUPLICATE KEY UPDATE resource_name='跨店联卖查看与受理';

UPDATE iam_api_resource SET url_pattern='/api/real-estate/work-pages/funds/**'
WHERE resource_code='biz_real_estate:fund_documents' AND deleted=0;

UPDATE iam_menu m JOIN plat_tenant_app a ON a.tenant_id=m.tenant_id AND a.app_code='real_estate'
    AND a.deleted=0 AND a.installed_revision>0
SET m.permission_code='biz_real_estate:cooperate'
WHERE m.app_code='real_estate' AND m.menu_code='re_team_cooperation' AND m.deleted=0;

INSERT INTO iam_role_api(tenant_id,role_id,api_resource_id,created_by,updated_by)
SELECT DISTINCT action.tenant_id,r.id,action.id,0,0
FROM iam_api_resource action JOIN iam_role r ON r.tenant_id=action.tenant_id AND r.deleted=0
JOIN iam_role_api old_grant ON old_grant.tenant_id=r.tenant_id AND old_grant.role_id=r.id AND old_grant.deleted=0
JOIN iam_api_resource old_action ON old_action.id=old_grant.api_resource_id AND old_action.tenant_id=r.tenant_id AND old_action.deleted=0
WHERE action.resource_code='biz_real_estate:cooperate' AND action.deleted=0
  AND (old_action.resource_code='biz_real_estate:team'
       OR (r.role_code='re_advisor' AND old_action.resource_code='biz_real_estate:trade'))
  AND NOT EXISTS (SELECT 1 FROM iam_role_api existing WHERE existing.tenant_id=r.tenant_id
      AND existing.role_id=r.id AND existing.api_resource_id=action.id AND existing.deleted=0);

INSERT INTO iam_role_menu(tenant_id,role_id,menu_id,created_by,updated_by)
SELECT m.tenant_id,r.id,m.id,0,0 FROM iam_menu m
JOIN iam_role r ON r.tenant_id=m.tenant_id AND r.role_code='re_advisor' AND r.deleted=0
JOIN iam_api_resource action ON action.tenant_id=r.tenant_id AND action.resource_code='biz_real_estate:cooperate' AND action.deleted=0
JOIN iam_role_api granted ON granted.tenant_id=r.tenant_id AND granted.role_id=r.id AND granted.api_resource_id=action.id AND granted.deleted=0
WHERE m.menu_code='re_team_cooperation' AND m.app_code='real_estate' AND m.deleted=0
  AND NOT EXISTS (SELECT 1 FROM iam_role_menu existing WHERE existing.tenant_id=m.tenant_id
      AND existing.role_id=r.id AND existing.menu_id=m.id AND existing.deleted=0);
