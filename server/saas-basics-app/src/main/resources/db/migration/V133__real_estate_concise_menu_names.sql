-- V133__real_estate_concise_menu_names.sql
-- 统一精简房地产销售平台全量侧边栏菜单名称为 4-5 字清晰短名，消除窄侧边栏与顶部多页签截断。

-- 1. 6 个一级主菜单
UPDATE iam_menu SET menu_name = '经营决策' WHERE menu_code = 'ext_re_executive' AND deleted = 0;
UPDATE iam_menu SET menu_name = '团队管理' WHERE menu_code = 'ext_re_governance' AND deleted = 0;
UPDATE iam_menu SET menu_name = '客户跟进' WHERE menu_code = 'ext_re_work' AND deleted = 0;
UPDATE iam_menu SET menu_name = '项目房源' WHERE menu_code = 'ext_re_inventory' AND deleted = 0;
UPDATE iam_menu SET menu_name = '案场交易' WHERE menu_code = 'ext_re_trade' AND deleted = 0;
UPDATE iam_menu SET menu_name = '资金佣金' WHERE menu_code = 'ext_re_finance' AND deleted = 0;

-- 2. 二级目录短名
UPDATE iam_menu SET menu_name = '客户资源' WHERE menu_code = 're_dir_customers' AND deleted = 0;
UPDATE iam_menu SET menu_name = '跟进带看' WHERE menu_code = 're_dir_visits' AND deleted = 0;
UPDATE iam_menu SET menu_name = '在售房源' WHERE menu_code = 're_dir_projects' AND deleted = 0;
UPDATE iam_menu SET menu_name = '智能选房' WHERE menu_code = 're_dir_matching' AND deleted = 0;
UPDATE iam_menu SET menu_name = '案场开盘' WHERE menu_code = 're_dir_onsite' AND deleted = 0;
UPDATE iam_menu SET menu_name = '交易合同' WHERE menu_code = 're_dir_contracts' AND deleted = 0;
UPDATE iam_menu SET menu_name = '资金结算' WHERE menu_code = 're_dir_funds' AND deleted = 0;
UPDATE iam_menu SET menu_name = '业绩佣金' WHERE menu_code = 're_dir_commissions' AND deleted = 0;
UPDATE iam_menu SET menu_name = '系统治理' WHERE menu_code = 're_dir_settings' AND deleted = 0;

-- 3. 经营决策子菜单
UPDATE iam_menu SET menu_name = '销售龙虎榜' WHERE menu_code = 're_analytics_rankings' AND deleted = 0;
UPDATE iam_menu SET menu_name = '经营大屏' WHERE menu_code = 're_analytics_screen' AND deleted = 0;
UPDATE iam_menu SET menu_name = '项目去化' WHERE menu_code = 're_analytics_inventory' AND deleted = 0;
UPDATE iam_menu SET menu_name = '转化漏斗' WHERE menu_code = 're_analytics_conversion' AND deleted = 0;
UPDATE iam_menu SET menu_name = '目标业绩' WHERE menu_code = 're_analytics_targets' AND deleted = 0;
UPDATE iam_menu SET menu_name = '回款贡献' WHERE menu_code = 're_analytics_revenue' AND deleted = 0;
UPDATE iam_menu SET menu_name = 'AI经营分析' WHERE menu_code = 're_analytics_group' AND deleted = 0;

-- 4. 工作台、客户与带看
UPDATE iam_menu SET menu_name = '日历计划' WHERE menu_code = 're_work_calendar' AND deleted = 0;
UPDATE iam_menu SET menu_name = '客户家庭' WHERE menu_code = 're_customers_families' AND deleted = 0;
UPDATE iam_menu SET menu_name = '派单交接' WHERE menu_code = 're_customers_assignments' AND deleted = 0;
UPDATE iam_menu SET menu_name = '查重归属' WHERE menu_code = 're_customers_dedup' AND deleted = 0;
UPDATE iam_menu SET menu_name = '邀约回访' WHERE menu_code = 're_visits_invitations' AND deleted = 0;
UPDATE iam_menu SET menu_name = '带看记录' WHERE menu_code = 're_visits_records' AND deleted = 0;
UPDATE iam_menu SET menu_name = '录音复盘' WHERE menu_code = 're_visits_recordings' AND deleted = 0;

-- 5. 项目房源与智能选房
UPDATE iam_menu SET menu_name = '调价维护' WHERE menu_code = 're_projects_pricing' AND deleted = 0;
UPDATE iam_menu SET menu_name = '资料沙盘' WHERE menu_code = 're_projects_materials' AND deleted = 0;
UPDATE iam_menu SET menu_name = '购房需求' WHERE menu_code = 're_matching_needs' AND deleted = 0;
UPDATE iam_menu SET menu_name = 'AI好房推荐' WHERE menu_code = 're_matching_recommendations' AND deleted = 0;
UPDATE iam_menu SET menu_name = '对比测算' WHERE menu_code = 're_matching_compare' AND deleted = 0;
UPDATE iam_menu SET menu_name = '候补置换' WHERE menu_code = 're_matching_waitlist' AND deleted = 0;

-- 6. 案场交易与售后
UPDATE iam_menu SET menu_name = '到场核销' WHERE menu_code = 're_onsite_reception' AND deleted = 0;
UPDATE iam_menu SET menu_name = '锁房回执' WHERE menu_code = 're_onsite_holds' AND deleted = 0;
UPDATE iam_menu SET menu_name = '认筹排号' WHERE menu_code = 're_onsite_registrations' AND deleted = 0;
UPDATE iam_menu SET menu_name = '报价审批' WHERE menu_code = 're_contracts_quotes' AND deleted = 0;
UPDATE iam_menu SET menu_name = '认购签约' WHERE menu_code = 're_contracts_orders' AND deleted = 0;
UPDATE iam_menu SET menu_name = '买受人付款' WHERE menu_code = 're_contracts_buyers' AND deleted = 0;
UPDATE iam_menu SET menu_name = '换退违约' WHERE menu_code = 're_contracts_changes' AND deleted = 0;
UPDATE iam_menu SET menu_name = '成交认领' WHERE menu_code = 're_contracts_claims' AND deleted = 0;
UPDATE iam_menu SET menu_name = '按揭办证' WHERE menu_code = 're_aftersales_mortgages' AND deleted = 0;
UPDATE iam_menu SET menu_name = '交付承诺' WHERE menu_code = 're_aftersales_delivery' AND deleted = 0;
UPDATE iam_menu SET menu_name = '客诉回访' WHERE menu_code = 're_aftersales_tickets' AND deleted = 0;

-- 7. 资金与佣金
UPDATE iam_menu SET menu_name = '收付核销' WHERE menu_code = 're_funds_receipts' AND deleted = 0;
UPDATE iam_menu SET menu_name = '发票退款' WHERE menu_code = 're_funds_invoices' AND deleted = 0;
UPDATE iam_menu SET menu_name = '代理费结算' WHERE menu_code = 're_funds_partners' AND deleted = 0;
UPDATE iam_menu SET menu_name = '费用预算' WHERE menu_code = 're_funds_expenses' AND deleted = 0;
UPDATE iam_menu SET menu_name = '我的佣金' WHERE menu_code = 're_commissions_mine' AND deleted = 0;
UPDATE iam_menu SET menu_name = '贡献分摊' WHERE menu_code = 're_commissions_contributions' AND deleted = 0;
UPDATE iam_menu SET menu_name = '计提发放' WHERE menu_code = 're_commissions_payments' AND deleted = 0;
UPDATE iam_menu SET menu_name = '退佣调账' WHERE menu_code = 're_commissions_adjustments' AND deleted = 0;
UPDATE iam_menu SET menu_name = '佣金异议' WHERE menu_code = 're_commissions_disputes' AND deleted = 0;

-- 8. 团队、OA 与系统治理
UPDATE iam_menu SET menu_name = '组织指挥台' WHERE menu_code = 're_team_roster' AND deleted = 0;
UPDATE iam_menu SET menu_name = '团队商机' WHERE menu_code = 're_team_pipeline' AND deleted = 0;
UPDATE iam_menu SET menu_name = '目标辅导' WHERE menu_code = 're_team_coaching' AND deleted = 0;
UPDATE iam_menu SET menu_name = '调岗交接' WHERE menu_code = 're_team_transfers' AND deleted = 0;
UPDATE iam_menu SET menu_name = '审批中心' WHERE menu_code = 're_oa_approvals' AND deleted = 0;
UPDATE iam_menu SET menu_name = '请假外勤' WHERE menu_code = 're_oa_leave' AND deleted = 0;
UPDATE iam_menu SET menu_name = '报销用印' WHERE menu_code = 're_oa_expenses' AND deleted = 0;
UPDATE iam_menu SET menu_name = '采购付款' WHERE menu_code = 're_oa_purchasing' AND deleted = 0;
UPDATE iam_menu SET menu_name = '公告签收' WHERE menu_code = 're_oa_notices' AND deleted = 0;
UPDATE iam_menu SET menu_name = '会议培训' WHERE menu_code = 're_oa_training' AND deleted = 0;
UPDATE iam_menu SET menu_name = '岗位授权' WHERE menu_code = 're_settings_access' AND deleted = 0;
UPDATE iam_menu SET menu_name = '政策规则' WHERE menu_code = 're_settings_policies' AND deleted = 0;
UPDATE iam_menu SET menu_name = '安全审计' WHERE menu_code = 're_settings_privacy' AND deleted = 0;
UPDATE iam_menu SET menu_name = '存量导入' WHERE menu_code = 're_settings_imports' AND deleted = 0;
UPDATE iam_menu SET menu_name = '同步异常' WHERE menu_code = 're_settings_integrations' AND deleted = 0;
UPDATE iam_menu SET menu_name = '离线冲突' WHERE menu_code = 're_settings_offline' AND deleted = 0;
