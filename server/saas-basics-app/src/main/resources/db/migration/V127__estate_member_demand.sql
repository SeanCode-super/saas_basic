-- Contact permissions follow the purchasing intent on which the contact was registered.
ALTER TABLE biz_re_family_member ADD COLUMN opportunity_id BIGINT NULL,
 ADD KEY idx_re_member_demand (tenant_id,opportunity_id,deleted);
UPDATE biz_re_family_member m JOIN (
 SELECT tenant_id,family_id,MIN(id) opportunity_id FROM biz_re_opportunity WHERE deleted=0
 GROUP BY tenant_id,family_id HAVING COUNT(*)=1
) o ON o.tenant_id=m.tenant_id AND o.family_id=m.family_id
SET m.opportunity_id=o.opportunity_id WHERE m.deleted=0;
