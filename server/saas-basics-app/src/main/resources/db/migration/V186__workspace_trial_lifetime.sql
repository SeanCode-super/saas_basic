-- Trial provenance is immutable on renewal. A subscription extends only the tenant service deadline.
ALTER TABLE plat_workspace ADD COLUMN trial_ends_at DATETIME(3) NULL;
-- Give existing unbilled pilot workspaces a full notice period. Never shorten a contract,
-- override an explicit expiry, or resurrect a disabled tenant.
UPDATE plat_workspace w
JOIN plat_tenant t ON t.id=w.local_tenant_id
SET w.trial_ends_at=DATE_ADD(NOW(3), INTERVAL 14 DAY),
    t.expire_at=DATE_ADD(NOW(3), INTERVAL 14 DAY), t.version=t.version+1
WHERE w.kind IN ('PERSONAL','TEAM') AND w.trial_ends_at IS NULL
  AND t.id<>1 AND t.deleted=0 AND t.status IN ('ACTIVE','ENABLED','TRIAL')
  AND t.remark='房产顾问试点' AND COALESCE(t.package_id,0)=0 AND t.expire_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM plat_tenant_bill b WHERE b.tenant_id=t.id);
