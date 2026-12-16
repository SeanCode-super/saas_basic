-- V148: Curate PC real-estate sidebar menus for Beijing Channel Edition
-- Hide duplicate renders, developer-only heavy lottery pages, and barebones tech tables (non-destructive: visible = 0).

UPDATE iam_menu
SET visible = 0,
    updated_at = NOW()
WHERE tenant_id = 1
  AND deleted = 0
  AND menu_code IN (
    -- 1. Duplicate renders (TeamCommandCenter / Opportunities / IAM overlap)
    're_analytics_targets',
    're_analytics_group',
    're_team_pipeline',
    're_matching_needs',
    're_settings_access',
    -- 2. Developer-only heavy onsite / redundant sub-tabs
    're_onsite_registrations',
    're_onsite_opening',
    're_onsite_reception',
    're_onsite_disputes',
    're_matching_waitlist',
    're_projects_pricing',
    're_projects_checks',
    're_projects_materials',
    're_contracts_buyers',
    're_aftersales_handover',
    're_aftersales_delivery',
    -- 3. Barebones queue & internal tech tables
    're_team_coaching',
    're_team_transfers',
    're_oa_purchasing',
    're_oa_training',
    're_funds_accounts',
    're_funds_invoices',
    're_funds_partners',
    're_commissions_contributions',
    're_commissions_payments',
    're_settings_integrations',
    're_settings_offline',
    're_analytics_revenue'
  );
