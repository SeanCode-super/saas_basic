-- ==============================================================================
-- V162: Standardize sales ranking menu name to enterprise terminology
-- ==============================================================================

UPDATE iam_menu
SET menu_name = '业绩排行'
WHERE menu_code = 're_analytics_rankings'
  AND deleted = 0;
