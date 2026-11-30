ALTER TABLE biz_re_opportunity ADD COLUMN origin_channel VARCHAR(32) NULL AFTER original_source;

-- Only assign a historical channel when the original record establishes it.
UPDATE biz_re_opportunity o SET o.origin_channel = CASE
    WHEN o.original_source IN ('SELF_DEVELOPED','COMPANY_ASSIGNED','REFERRAL') THEN o.original_source
    WHEN o.source_type IN ('SELF_DEVELOPED','COMPANY_ASSIGNED','REFERRAL') AND NOT EXISTS (
        SELECT 1 FROM biz_re_opportunity_assignment a WHERE a.tenant_id=o.tenant_id AND a.opportunity_id=o.id
    ) THEN o.source_type
    ELSE NULL END;
