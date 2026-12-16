-- V149: Seed default tenant-wide public pool for every tenant & backfill permanent origin_channel
-- Ensures every sales rep can immediately drop customers to the public pool and claim from it,
-- while preserving the customer's permanent original source (COMPANY_ASSIGNED / SELF_DEVELOPED / REFERRAL).

INSERT IGNORE INTO `biz_re_pool_config` (
    `tenant_id`,
    `pool_code`,
    `pool_name`,
    `scope_type`,
    `scope_ref_id`,
    `protect_days`,
    `claim_limit_per_user`,
    `require_effective_renewal`,
    `excluded_prev_owner_days`,
    `created_by`,
    `updated_by`,
    `deleted`
)
SELECT DISTINCT
    u.`tenant_id`,
    'POOL-PUBLIC-ALL',
    '全员公共客资池',
    'TENANT',
    u.`tenant_id`,
    15,
    30,
    1,
    3,
    1,
    1,
    0
FROM `iam_user` u
WHERE u.`deleted` = 0;

-- Backfill permanent origin_channel for any legacy opportunity missing it
UPDATE `biz_re_opportunity`
SET `origin_channel` = CASE
    WHEN `source_type` IN ('COMPANY_ASSIGNED', 'MARKETING_LEAD')
      OR `source_type` LIKE 'COMPANY%'
      OR COALESCE(`original_source`, '') LIKE '%公司%'
      OR COALESCE(`original_source`, '') LIKE '%派单%'
    THEN 'COMPANY_ASSIGNED'
    WHEN `source_type` = 'REFERRAL'
      OR COALESCE(`original_source`, '') LIKE '%转介绍%'
      OR COALESCE(`original_source`, '') LIKE '%老带新%'
    THEN 'REFERRAL'
    ELSE 'SELF_DEVELOPED'
END
WHERE `origin_channel` IS NULL OR `origin_channel` = '';
