-- V102__real_estate_short_menu_names.sql
-- 将房地产销售平台 7 个子菜单名称简化为易辨认的业务短名，避免页签截断。

UPDATE `iam_menu` SET `menu_name` = '客户' WHERE `menu_code` = 're_opportunities' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '我的工作' WHERE `menu_code` = 're_workbench' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '在售项目' WHERE `menu_code` = 're_projects' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '帮客户选房' WHERE `menu_code` = 're_match' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '交易进度' WHERE `menu_code` = 're_trade' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '财务与佣金' WHERE `menu_code` = 're_finance' AND `deleted` = 0;
UPDATE `iam_menu` SET `menu_name` = '售后与经营' WHERE `menu_code` = 're_group' AND `deleted` = 0;
