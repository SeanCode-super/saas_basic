-- Map active estate OA grants to the personal workflow inbox. Preserve prior explicit revocations.
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by)
SELECT r.tenant_id, r.id, target.id, 0, 0
FROM iam_role r
JOIN iam_role_api grant_oa ON grant_oa.tenant_id=r.tenant_id AND grant_oa.role_id=r.id AND grant_oa.deleted=0
JOIN iam_api_resource source ON source.tenant_id=r.tenant_id AND source.id=grant_oa.api_resource_id
    AND source.deleted=0 AND source.status='ENABLED'
JOIN iam_api_resource target ON target.tenant_id=r.tenant_id AND target.deleted=0 AND target.status='ENABLED'
    AND ((source.resource_code='biz_real_estate:oa' AND target.resource_code='workflow:task:query')
      OR (source.resource_code='biz_real_estate:oa_review' AND target.resource_code='workflow:task:write'))
WHERE r.deleted=0 AND r.role_code IN ('re_advisor','re_site_agent','re_store_manager','re_cashier',
    're_finance_reviewer','re_commission_finance','re_after_service','re_group_analyst','re_app_admin')
AND NOT EXISTS (SELECT 1 FROM iam_role_api g WHERE g.tenant_id=r.tenant_id AND g.role_id=r.id AND g.api_resource_id=target.id);
