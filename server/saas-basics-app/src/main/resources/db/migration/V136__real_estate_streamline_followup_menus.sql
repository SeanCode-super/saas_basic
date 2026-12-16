-- V136__real_estate_streamline_followup_menus.sql
-- 将「客户跟进」下 14 个重复/最小化菜单收敛为 6 个清晰无歧义的标准业务入口：
-- 1. 我的工作：保留「今日工作」（融合待办+逾期预警+实时提醒）与「日历计划」，隐藏重复的「我的待办」「消息提醒」；
-- 2. 客户资源：合并「客户家庭」「购房机会」为「我的客户」，保留「公海客户」，隐藏重复及最小化队列页「派单交接」「查重归属」；
-- 3. 跟进带看：保留「带看管理」（一站式邀约/排班/到访登记）与「跟进与录音」，隐藏碎裂的「邀约回访」「带看记录」「录音复盘」。

-- 1. 重命名收敛后的 6 个核心入口
UPDATE iam_menu SET menu_name = '今日工作', sort_no = 1 WHERE menu_code = 're_work_today' AND deleted = 0;
UPDATE iam_menu SET menu_name = '日历计划', sort_no = 2 WHERE menu_code = 're_work_calendar' AND deleted = 0;

UPDATE iam_menu SET menu_name = '我的客户', sort_no = 1 WHERE menu_code = 're_customers_opportunities' AND deleted = 0;
UPDATE iam_menu SET menu_name = '公海客户', sort_no = 2 WHERE menu_code = 're_customers_pool' AND deleted = 0;

UPDATE iam_menu SET menu_name = '带看管理', sort_no = 1 WHERE menu_code = 're_visits_schedule' AND deleted = 0;
UPDATE iam_menu SET menu_name = '跟进与录音', sort_no = 2 WHERE menu_code = 're_visits_followups' AND deleted = 0;

-- 2. 隐藏重复拆碎及最小化队列入口（路由仍保留兼容，避免历史链接失效）
UPDATE iam_menu
SET visible = 0
WHERE menu_code IN (
  're_work_tasks',
  're_work_notifications',
  're_customers_families',
  're_customers_assignments',
  're_customers_dedup',
  're_visits_invitations',
  're_visits_records',
  're_visits_recordings'
) AND deleted = 0;
