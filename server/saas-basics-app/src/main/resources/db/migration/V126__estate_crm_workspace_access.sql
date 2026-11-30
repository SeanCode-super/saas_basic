-- Preserve customer operations for existing CRM roles; grant estate sales only shared customer operations.
INSERT INTO iam_api_resource (tenant_id,resource_code,resource_name,http_method,url_pattern,auth_required,status,created_by,updated_by)
SELECT DISTINCT m.tenant_id,p.code,p.label,p.method,p.path,1,'ENABLED',0,0
FROM iam_menu m CROSS JOIN (
 SELECT 'crm:customer:query' code,'查看 CRM 客户' label,'GET' method,'/api/crm/customers' path UNION ALL
 SELECT 'crm:customer:create' code,'新建 CRM 客户' label,'POST' method,'/api/crm/customers' path UNION ALL
 SELECT 'crm:customer:claim' code,'认领整位 CRM 客户' label,'POST' method,'/api/crm/customers/*/claim' path UNION ALL
 SELECT 'crm:customer:return' code,'将整位 CRM 客户转入公海' label,'POST' method,'/api/crm/customers/*/return-to-pool' path
) p WHERE m.menu_code='crm_customer' AND m.deleted=0
AND NOT EXISTS (SELECT 1 FROM iam_api_resource a WHERE a.tenant_id=m.tenant_id AND a.resource_code=p.code);

INSERT INTO iam_role_menu (tenant_id,role_id,menu_id,created_by,updated_by)
SELECT r.tenant_id,r.id,m.id,0,0 FROM iam_role r
JOIN iam_menu m ON m.tenant_id=r.tenant_id AND m.menu_code IN ('crm','crm_customer') AND m.deleted=0 AND m.status='ENABLED'
WHERE r.role_code IN ('re_advisor','re_store_manager') AND r.deleted=0
AND EXISTS (SELECT 1 FROM iam_role_api ra JOIN iam_api_resource a ON a.tenant_id=ra.tenant_id AND a.id=ra.api_resource_id
 WHERE ra.role_id=r.id AND ra.tenant_id=r.tenant_id AND ra.deleted=0 AND a.deleted=0 AND a.resource_code='biz_real_estate:create')
AND NOT EXISTS (SELECT 1 FROM iam_role_menu g WHERE g.tenant_id=r.tenant_id AND g.role_id=r.id AND g.menu_id=m.id);

INSERT INTO iam_role_api (tenant_id,role_id,api_resource_id,created_by,updated_by)
SELECT DISTINCT g.tenant_id,g.role_id,a.id,0,0 FROM iam_role_menu g
JOIN iam_menu m ON m.id=g.menu_id AND m.tenant_id=g.tenant_id AND m.menu_code='crm_customer' AND m.deleted=0
JOIN iam_api_resource a ON a.tenant_id=g.tenant_id AND a.resource_code IN ('crm:customer:query','crm:customer:create','crm:customer:claim','crm:customer:return') AND a.deleted=0
WHERE g.deleted=0 AND NOT EXISTS (SELECT 1 FROM iam_role_api ra WHERE ra.tenant_id=g.tenant_id AND ra.role_id=g.role_id AND ra.api_resource_id=a.id);
