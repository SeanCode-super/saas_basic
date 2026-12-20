-- V166: Standardize Enterprise Role Hierarchy, Synchronized PC/Mobile Menus, APIs & Data Permission Matrix
-- 1. Clean up residual QA/E2E test roles and cross-tenant stray data permission rules
-- 2. Normalize all 13 standard roles (sort_no, role_name, role_type, data_scope_type, remark)
-- 3. Synchronize least-privilege API resources (iam_role_api) per role
-- 4. Synchronize PC menus + action buttons + Mobile App menus + parent directories (iam_role_menu & iam_menu_permission)
-- 5. Standardize 6 enterprise data scope templates (iam_data_scope) and complete role data permission rules (iam_data_permission_rule)

-- ==================== 1. 清理测试残余角色与无效/跨租户规则 ====================
UPDATE iam_role
SET deleted = 1, deleted_at = NOW(3), status = 'DISABLED', updated_by = 1, updated_at = NOW(3)
WHERE deleted = 0
  AND (
    role_code IN ('RBAC_RO_PROBE', 'E2E测试角色', 'e2e_test_role_99')
    OR role_name IN ('只读权限校验临时角色', 'e2e_test_role_99', 'E2E测试角色')
  );

UPDATE iam_user_role ur
JOIN iam_role r ON r.id = ur.role_id AND r.tenant_id = ur.tenant_id
SET ur.deleted = 1, ur.deleted_at = NOW(3), ur.updated_by = 1
WHERE ur.deleted = 0 AND r.deleted = 1;

UPDATE iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id
SET rm.deleted = 1, rm.deleted_at = NOW(3), rm.updated_by = 1
WHERE rm.deleted = 0 AND r.deleted = 1;

UPDATE iam_role_api ra
JOIN iam_role r ON r.id = ra.role_id AND r.tenant_id = ra.tenant_id
SET ra.deleted = 1, ra.deleted_at = NOW(3), ra.updated_by = 1
WHERE ra.deleted = 0 AND r.deleted = 1;

UPDATE iam_menu_permission mp
JOIN iam_role r ON mp.subject_type = 'ROLE' AND mp.subject_value = CAST(r.id AS CHAR) AND r.tenant_id = mp.tenant_id
SET mp.deleted = 1, mp.deleted_at = NOW(3), mp.updated_by = 1
WHERE mp.deleted = 0 AND r.deleted = 1;

-- 清理指向已删除角色或跨租户孤儿角色的规则，以及避免遮蔽新角色的全局 '*' 规则
UPDATE iam_data_permission_rule d
LEFT JOIN iam_role r
  ON d.subject_type = 'ROLE'
 AND r.tenant_id = d.tenant_id
 AND r.deleted = 0
 AND (d.subject_value = CAST(r.id AS CHAR) OR d.subject_value = r.role_code)
SET d.deleted = 1, d.deleted_at = NOW(3), d.updated_by = 1
WHERE d.deleted = 0
  AND d.subject_type = 'ROLE'
  AND (r.id IS NULL OR d.resource_code = '*');

-- ==================== 2. 规范化 13 个标准角色的排序、层级范围与职责说明 ====================
UPDATE iam_role SET role_name = '集团总裁（超管）', role_type = 'PLATFORM', data_scope_type = 'ALL', sort_no = 1, status = 'ENABLED',
  remark = 'L1 集团最高权限超级管理员，拥有全平台与全业务域 PC/移动端菜单、接口及全企业数据访问权限'
WHERE deleted = 0 AND role_code = 'platform_super_admin';

UPDATE iam_role SET role_name = '风控合规总监', role_type = 'PLATFORM', data_scope_type = 'ALL', sort_no = 2, status = 'ENABLED',
  remark = 'L1 风控与安全审计总监，负责全集团审计日志、安全策略、权限诊断、高危治理与经营风控只读核查'
WHERE deleted = 0 AND role_code = 'platform_auditor';

UPDATE iam_role SET role_name = '区域营销总监', role_type = 'PLATFORM', data_scope_type = 'ALL', sort_no = 3, status = 'ENABLED',
  remark = 'L1 跨区域营销与平台运营总监，负责经营战略大屏、业绩分析、团队协同、审批督办与平台运行治理'
WHERE deleted = 0 AND role_code = 'platform_ops';

UPDATE iam_role SET role_name = '房产应用管理员', role_type = 'BUSINESS', data_scope_type = 'ALL', sort_no = 10, status = 'ENABLED',
  remark = 'L1 房产业务总管理员，负责房产全模块配置、楼盘房源治理、组织账号与角色权限运维'
WHERE deleted = 0 AND role_code = 're_app_admin';

UPDATE iam_role SET role_name = '集团经营分析', role_type = 'BUSINESS', data_scope_type = 'ALL', sort_no = 11, status = 'ENABLED',
  remark = 'L1 集团经营分析角色，拥有全集团经营大屏、销售去化、客户转化、资金回款与多法人对账只读视角'
WHERE deleted = 0 AND role_code = 're_group_analyst';

UPDATE iam_role SET role_name = '店长与团队经理', role_type = 'BUSINESS', data_scope_type = 'DEPT_AND_CHILDREN', sort_no = 20, status = 'ENABLED',
  remark = 'L2 门店/团队管理者，管理本部门及下级客户公海、客资派单、带看排班、案场交易、团队业绩与门店OA审批'
WHERE deleted = 0 AND role_code = 're_store_manager';

UPDATE iam_role SET role_name = '资金复核员', role_type = 'BUSINESS', data_scope_type = 'DEPT_AND_CHILDREN', sort_no = 30, status = 'ENABLED',
  remark = 'L2 资金风控与复核岗位，负责本部门及下级项目费用预算复核、发票退款审核、多法人对账与往来核验'
WHERE deleted = 0 AND role_code = 're_finance_reviewer';

UPDATE iam_role SET role_name = '佣金财务', role_type = 'BUSINESS', data_scope_type = 'DEPT_AND_CHILDREN', sort_no = 31, status = 'ENABLED',
  remark = 'L2 业绩佣金财务岗位，负责本部门及下级分佣方案维护、贡献归属分摊、佣金计提发放、退佣调账与异议处理'
WHERE deleted = 0 AND role_code = 're_commission_finance';

UPDATE iam_role SET role_name = '出纳', role_type = 'BUSINESS', data_scope_type = 'DEPT_ONLY', sort_no = 32, status = 'ENABLED',
  remark = 'L3 资金出纳岗位，负责本部门日常应收应付、实收登记、收付款核销与合作方票据结算'
WHERE deleted = 0 AND role_code = 're_cashier';

UPDATE iam_role SET role_name = '案场专员', role_type = 'BUSINESS', data_scope_type = 'DEPT_ONLY', sort_no = 40, status = 'ENABLED',
  remark = 'L3 案场执行岗位，负责本案场客资下发、到场核销、房源销控核查、认筹排号、开盘选房与认购签约办理'
WHERE deleted = 0 AND role_code = 're_site_agent';

UPDATE iam_role SET role_name = '售后客服', role_type = 'BUSINESS', data_scope_type = 'DEPT_ONLY', sort_no = 41, status = 'ENABLED',
  remark = 'L3 客户履约与售后岗位，负责本部门签约交接、网签按揭办证、交付承诺与客诉回访闭环'
WHERE deleted = 0 AND role_code = 're_after_service';

UPDATE iam_role SET role_name = '销售顾问', role_type = 'BUSINESS', data_scope_type = 'SELF', sort_no = 50, status = 'ENABLED',
  remark = 'L4 一线置业销售顾问，仅访问本人经办的客户档案、跟进带看、智能选房、报备认购与个人佣金数据'
WHERE deleted = 0 AND role_code = 're_advisor';

UPDATE iam_role SET role_name = '普通业务员工', role_type = 'TENANT_CUSTOM', data_scope_type = 'SELF', sort_no = 51, status = 'ENABLED',
  remark = 'L4 标准企业一线员工角色，具备基础个人客户跟进、在售项目查阅、移动审批待办与消息公告权限'
WHERE deleted = 0 AND role_code = 'normal_staff';

-- ==================== 3. 重置并精准同步所有 13 个标准角色的 API 接口权限 ====================
UPDATE iam_role_api ra
JOIN iam_role r ON r.id = ra.role_id AND r.tenant_id = ra.tenant_id
SET ra.deleted = 1, ra.deleted_at = NOW(3), ra.updated_by = 1
WHERE ra.deleted = 0 AND r.deleted = 0
  AND r.role_code IN (
    'platform_super_admin', 'platform_auditor', 'platform_ops',
    're_app_admin', 're_group_analyst', 're_store_manager',
    're_finance_reviewer', 're_commission_finance', 're_cashier',
    're_site_agent', 're_after_service', 're_advisor', 'normal_staff'
  );

-- 3.1 platform_super_admin: 全量启用 API
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard super admin api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'platform_super_admin';

-- 3.2 platform_auditor (风控合规总监): 审计 + 安全写 + 全域只读查询
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard auditor api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'platform_auditor'
  AND ar.resource_code IN (
    'dashboard:metrics:query',
    'audit:operation:query', 'audit:security:write',
    'iam:overview:query', 'iam:user:query', 'iam:role:query', 'iam:menu:query',
    'iam:api-resource:query', 'iam:data-scope:query', 'iam:login-policy:query',
    'iam:password-policy:query', 'iam:role-api:query', 'iam:user-role:query', 'iam:user-person-binding:query',
    'file:object:query', 'report:print:query', 'system:config:query',
    'workflow:definition:query', 'workflow:instance:query', 'workflow:task:query',
    'crm:customer:query', 'crm:contract:query',
    'biz_real_estate:query', 'biz_real_estate:analytics', 'biz_real_estate:fund_documents',
    'biz_real_estate:governance', 'biz_real_estate:notif'
  );

-- 3.3 platform_ops (区域营销总监): 经营分析 + 团队协同 + 审批办理 + 系统运营
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard ops api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'platform_ops'
  AND ar.resource_code IN (
    'dashboard:metrics:query',
    'system:config:query', 'system:sequence:query', 'scheduler:job:query', 'scheduler:job:write',
    'integration:datasource:query', 'file:object:query', 'report:print:query',
    'iam:overview:query', 'iam:user:query', 'iam:role:query',
    'crm:customer:query', 'crm:clue:query', 'crm:business:query', 'crm:contract:query', 'crm:receivable:query',
    'erp:inventory:query', 'erp:product:query', 'erp:purchase:query',
    'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write',
    'workflow:task:query', 'workflow:task:write',
    'biz_real_estate:query', 'biz_real_estate:analytics', 'biz_real_estate:team',
    'biz_real_estate:manage', 'biz_real_estate:cooperate', 'biz_real_estate:oa',
    'biz_real_estate:oa_review', 'biz_real_estate:notif'
  );

-- 3.4 re_app_admin (房产应用管理员): 全量 biz_real_estate:* + 全量 iam:* + 基础业务支撑 API
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard re_app_admin api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_app_admin'
  AND (
    ar.resource_code LIKE 'biz_real_estate:%'
    OR ar.resource_code LIKE 'iam:%'
    OR ar.resource_code IN (
      'dashboard:metrics:query', 'file:object:query', 'report:print:query', 'system:config:query',
      'crm:customer:query', 'crm:customer:create', 'crm:customer:claim', 'crm:customer:return',
      'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write',
      'workflow:task:query', 'workflow:task:write'
    )
  );

-- 3.5 re_group_analyst (集团经营分析): 经营大屏、分析、团队目标、房源去化、回款对账只读
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard re_group_analyst api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_group_analyst'
  AND ar.resource_code IN (
    'dashboard:metrics:query', 'iam:user:query', 'file:object:query', 'report:print:query',
    'workflow:instance:query', 'workflow:task:query',
    'biz_real_estate:query', 'biz_real_estate:analytics', 'biz_real_estate:team',
    'biz_real_estate:fund_documents', 'biz_real_estate:oa', 'biz_real_estate:notif'
  );

-- 3.6 re_store_manager (店长与团队经理): 一线全动作 + 团队管理 + 审批核准 + 经营分析（不含全局系统治理）
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard re_store_manager api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_store_manager'
  AND ar.resource_code IN (
    'dashboard:metrics:query', 'iam:user:query', 'file:object:query', 'report:print:query',
    'crm:customer:query', 'crm:customer:create', 'crm:customer:claim', 'crm:customer:return',
    'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write',
    'workflow:task:query', 'workflow:task:write',
    'biz_real_estate:query', 'biz_real_estate:create', 'biz_real_estate:update', 'biz_real_estate:phone',
    'biz_real_estate:followup', 'biz_real_estate:visit', 'biz_real_estate:pool', 'biz_real_estate:assign',
    'biz_real_estate:lead_dispatch', 'biz_real_estate:merge', 'biz_real_estate:ai', 'biz_real_estate:unit',
    'biz_real_estate:trade', 'biz_real_estate:lottery', 'biz_real_estate:cooperate', 'biz_real_estate:team',
    'biz_real_estate:manage', 'biz_real_estate:analytics', 'biz_real_estate:oa', 'biz_real_estate:oa_review',
    'biz_real_estate:notif', 'biz_real_estate:commission_self', 'biz_real_estate:commission_review'
  );

-- 3.7 re_finance_reviewer (资金复核员)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard re_finance_reviewer api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_finance_reviewer'
  AND ar.resource_code IN (
    'dashboard:metrics:query', 'iam:user:query', 'file:object:query', 'report:print:query',
    'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query', 'workflow:task:write',
    'biz_real_estate:query', 'biz_real_estate:cash_review', 'biz_real_estate:fund_documents',
    'biz_real_estate:oa', 'biz_real_estate:oa_review', 'biz_real_estate:notif'
  );

-- 3.8 re_commission_finance (佣金财务)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard re_commission_finance api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_commission_finance'
  AND ar.resource_code IN (
    'dashboard:metrics:query', 'iam:user:query', 'file:object:query', 'report:print:query',
    'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query', 'workflow:task:write',
    'biz_real_estate:query', 'biz_real_estate:commission_self', 'biz_real_estate:commission_review',
    'biz_real_estate:commission_adjust', 'biz_real_estate:commission_rules',
    'biz_real_estate:oa', 'biz_real_estate:notif'
  );

-- 3.9 re_cashier (出纳)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard re_cashier api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_cashier'
  AND ar.resource_code IN (
    'iam:user:query', 'file:object:query', 'report:print:query',
    'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query',
    'biz_real_estate:query', 'biz_real_estate:cashier', 'biz_real_estate:fund_documents',
    'biz_real_estate:oa', 'biz_real_estate:notif'
  );

-- 3.10 re_site_agent (案场专员)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard re_site_agent api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_site_agent'
  AND ar.resource_code IN (
    'iam:user:query', 'file:object:query',
    'crm:customer:query', 'crm:customer:create', 'crm:customer:claim',
    'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query',
    'biz_real_estate:query', 'biz_real_estate:create', 'biz_real_estate:update',
    'biz_real_estate:unit', 'biz_real_estate:trade', 'biz_real_estate:lottery',
    'biz_real_estate:visit', 'biz_real_estate:pool', 'biz_real_estate:lead_dispatch',
    'biz_real_estate:oa', 'biz_real_estate:notif'
  );

-- 3.11 re_after_service (售后客服)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard re_after_service api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_after_service'
  AND ar.resource_code IN (
    'iam:user:query', 'file:object:query',
    'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query',
    'biz_real_estate:query', 'biz_real_estate:service', 'biz_real_estate:oa', 'biz_real_estate:notif'
  );

-- 3.12 re_advisor (销售顾问)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard re_advisor api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 're_advisor'
  AND ar.resource_code IN (
    'iam:user:query',
    'crm:customer:query', 'crm:customer:create', 'crm:customer:claim', 'crm:customer:return',
    'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query',
    'biz_real_estate:query', 'biz_real_estate:create', 'biz_real_estate:update', 'biz_real_estate:phone',
    'biz_real_estate:followup', 'biz_real_estate:visit', 'biz_real_estate:pool', 'biz_real_estate:ai',
    'biz_real_estate:trade', 'biz_real_estate:lottery', 'biz_real_estate:cooperate',
    'biz_real_estate:commission_self', 'biz_real_estate:oa', 'biz_real_estate:notif'
  );

-- 3.13 normal_staff (普通业务员工)
INSERT INTO iam_role_api (tenant_id, role_id, api_resource_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, ar.id, 1, 1, 'V166 standard normal_staff api'
FROM iam_role r
JOIN iam_api_resource ar ON ar.tenant_id = r.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'normal_staff'
  AND ar.resource_code IN (
    'dashboard:metrics:query', 'iam:user:query', 'file:object:query',
    'crm:customer:query', 'crm:customer:create', 'crm:customer:claim', 'crm:customer:return',
    'workflow:definition:query', 'workflow:instance:query', 'workflow:instance:write', 'workflow:task:query',
    'biz_real_estate:query', 'biz_real_estate:create', 'biz_real_estate:update',
    'biz_real_estate:followup', 'biz_real_estate:visit', 'biz_real_estate:pool',
    'biz_real_estate:oa', 'biz_real_estate:notif'
  );

-- ==================== 4. 重置并强同步所有 13 个标准角色的 PC 菜单 + 按钮 + 移动端 App 菜单 ====================
UPDATE iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id
SET rm.deleted = 1, rm.deleted_at = NOW(3), rm.updated_by = 1
WHERE rm.deleted = 0 AND r.deleted = 0
  AND r.role_code IN (
    'platform_super_admin', 'platform_auditor', 'platform_ops',
    're_app_admin', 're_group_analyst', 're_store_manager',
    're_finance_reviewer', 're_commission_finance', 're_cashier',
    're_site_agent', 're_after_service', 're_advisor', 'normal_staff'
  );

UPDATE iam_menu_permission mp
JOIN iam_role r ON mp.subject_type = 'ROLE' AND mp.subject_value = CAST(r.id AS CHAR) AND r.tenant_id = mp.tenant_id
SET mp.deleted = 1, mp.deleted_at = NOW(3), mp.updated_by = 1
WHERE mp.deleted = 0 AND r.deleted = 0
  AND r.role_code IN (
    'platform_super_admin', 'platform_auditor', 'platform_ops',
    're_app_admin', 're_group_analyst', 're_store_manager',
    're_finance_reviewer', 're_commission_finance', 're_cashier',
    're_site_agent', 're_after_service', 're_advisor', 'normal_staff'
  );

-- 4.1 platform_super_admin: 全量启用 PC + MOBILE 菜单
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT r.tenant_id, r.id, m.id, 1, 1, 'V166 super admin all menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
WHERE r.deleted = 0 AND r.role_code = 'platform_super_admin';

-- 4.2 platform_auditor (风控合规总监): 总览 + 审计安全全部 + 权限只读诊断 + 文件审计 + 经营/资金只读核查
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 auditor pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 'platform_auditor'
  AND (
    m.app_code = 'audit'
    OR m.menu_code IN (
      'dashboard', 'file_audit', 'file_download_center', 'workflow',
      'iam_overview', 'iam_user', 'iam_role', 'iam_menu_center', 'iam_api_resource',
      'iam_data_scope_center', 'iam_login_policy', 'iam_password_policy', 'iam_inspector',
      're_analytics_screen', 're_analytics_revenue', 're_analytics_group',
      're_funds_reconciliation', 're_settings_privacy', 're_settings_access'
    )
  );

-- 4.3 platform_ops (区域营销总监): 总览 + 经营分析全部 + 团队管理 + 审批 + CRM + 报表与系统运行
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 ops pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 'platform_ops'
  AND (
    m.app_code IN ('crm', 'scheduler')
    OR m.menu_code IN (
      'dashboard', 'workflow', 'file_download_center', 'report_print',
      'server_monitor', 'system_notification',
      're_analytics_rankings', 're_analytics_screen', 're_analytics_inventory',
      're_analytics_conversion', 're_analytics_targets', 're_analytics_revenue', 're_analytics_group',
      're_team_roster', 're_team_pipeline', 're_team_coaching', 're_team_cooperation',
      're_projects_list', 're_projects_inventory', 're_oa_approvals', 're_oa_notices'
    )
  );

-- 4.4 re_app_admin (房产应用管理员): 总览 + 全部房产 PC 菜单 + 组织/IAM/审批/客户/导出
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 re_app_admin pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_app_admin'
  AND (
    m.app_code = 'real_estate'
    OR m.menu_code IN (
      'dashboard', 'workflow', 'crm_customer', 'file_download_center', 'report_print',
      'organization', 'iam_overview', 'iam_department', 'iam_position', 'iam_employee',
      'iam_user', 'iam_role', 'iam_menu_center', 'iam_api_resource', 'iam_data_scope_center',
      'iam_user_role', 'iam_role_api', 'iam_login_policy', 'iam_password_policy'
    )
  );

-- 4.5 re_group_analyst (集团经营分析)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 re_group_analyst pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_group_analyst'
  AND m.menu_code IN (
    'dashboard', 'file_download_center', 'report_print',
    're_analytics_rankings', 're_analytics_screen', 're_analytics_inventory', 're_analytics_conversion',
    're_analytics_targets', 're_analytics_revenue', 're_analytics_group',
    're_team_roster', 're_team_coaching',
    're_projects_list', 're_projects_inventory',
    're_funds_accounts', 're_funds_receipts', 're_funds_reconciliation',
    're_oa_approvals', 're_oa_notices'
  );

-- 4.6 re_store_manager (店长与团队经理): 全套一线与团队管理（不含全局 EC 密钥设置）
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 re_store_manager pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_store_manager'
  AND m.menu_code IN (
    'dashboard', 'workflow', 'crm_customer', 'file_download_center',
    're_analytics_rankings', 're_analytics_screen', 're_analytics_inventory', 're_analytics_conversion', 're_analytics_targets',
    're_team_roster', 're_team_pipeline', 're_team_coaching', 're_team_cooperation', 're_team_transfers',
    're_oa_approvals', 're_oa_leave', 're_oa_expenses', 're_oa_purchasing', 're_oa_notices', 're_oa_training',
    're_work_today', 're_work_calendar', 're_customers_opportunities', 're_customers_pool', 're_customers_dispatch',
    're_visits_schedule', 're_visits_followups', 're_visits_invitations', 're_visits_records', 're_visits_recordings',
    're_projects_list', 're_projects_inventory', 're_projects_pricing', 're_projects_checks', 're_projects_materials',
    're_matching_needs', 're_matching_recommendations', 're_matching_compare', 're_matching_shares', 're_matching_waitlist',
    're_onsite_filings', 're_onsite_reception', 're_onsite_disputes', 're_onsite_holds', 're_onsite_registrations', 're_onsite_opening',
    're_contracts_quotes', 're_contracts_orders', 're_contracts_buyers', 're_contracts_changes', 're_contracts_claims',
    're_commissions_mine', 're_commissions_contributions'
  );

-- 4.7 re_finance_reviewer (资金复核员)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 re_finance_reviewer pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_finance_reviewer'
  AND m.menu_code IN (
    'dashboard', 'workflow', 'file_download_center', 'report_print',
    're_work_today', 're_work_calendar',
    're_funds_accounts', 're_funds_receipts', 're_funds_invoices', 're_funds_partners', 're_funds_expenses', 're_funds_reconciliation',
    're_oa_approvals', 're_oa_leave', 're_oa_expenses', 're_oa_notices'
  );

-- 4.8 re_commission_finance (佣金财务)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 re_commission_finance pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_commission_finance'
  AND m.menu_code IN (
    'dashboard', 'workflow', 'file_download_center', 'report_print',
    're_work_today', 're_work_calendar',
    're_commissions_mine', 're_commissions_contributions', 're_commissions_schemes',
    're_commissions_payments', 're_commissions_adjustments', 're_commissions_disputes',
    're_oa_approvals', 're_oa_leave', 're_oa_notices'
  );

-- 4.9 re_cashier (出纳)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 re_cashier pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_cashier'
  AND m.menu_code IN (
    'workflow', 'file_download_center', 'report_print',
    're_work_today', 're_work_calendar',
    're_funds_accounts', 're_funds_receipts', 're_funds_invoices', 're_funds_partners',
    're_oa_approvals', 're_oa_leave', 're_oa_notices'
  );

-- 4.10 re_site_agent (案场专员)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 re_site_agent pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_site_agent'
  AND m.menu_code IN (
    'workflow', 'crm_customer',
    're_work_today', 're_work_calendar', 're_customers_dispatch', 're_customers_pool',
    're_visits_schedule', 're_visits_records',
    're_projects_list', 're_projects_inventory', 're_projects_checks', 're_projects_materials',
    're_onsite_filings', 're_onsite_reception', 're_onsite_holds', 're_onsite_registrations', 're_onsite_opening',
    're_contracts_orders', 're_contracts_buyers', 're_contracts_quotes',
    're_oa_approvals', 're_oa_leave', 're_oa_notices'
  );

-- 4.11 re_after_service (售后客服)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 re_after_service pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_after_service'
  AND m.menu_code IN (
    'workflow', 'file_download_center',
    're_work_today', 're_work_calendar',
    're_aftersales_handover', 're_aftersales_mortgages', 're_aftersales_delivery', 're_aftersales_tickets',
    're_projects_list', 're_projects_materials',
    're_oa_approvals', 're_oa_leave', 're_oa_notices'
  );

-- 4.12 re_advisor (销售顾问)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 re_advisor pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 're_advisor'
  AND m.menu_code IN (
    'workflow', 'crm_customer',
    're_work_today', 're_work_calendar',
    're_customers_families', 're_customers_opportunities', 're_customers_pool',
    're_visits_followups', 're_visits_invitations', 're_visits_schedule', 're_visits_records', 're_visits_recordings',
    're_projects_list', 're_projects_inventory', 're_projects_materials',
    're_matching_needs', 're_matching_recommendations', 're_matching_compare', 're_matching_shares', 're_matching_waitlist',
    're_onsite_filings', 're_onsite_holds', 're_onsite_registrations',
    're_contracts_quotes', 're_contracts_orders', 're_contracts_buyers',
    're_commissions_mine', 're_team_cooperation',
    're_oa_approvals', 're_oa_leave', 're_oa_notices', 're_oa_training'
  );

-- 4.13 normal_staff (普通业务员工)
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, m.id, 1, 1, 'V166 normal_staff pc menus'
FROM iam_role r
JOIN iam_menu m ON m.tenant_id = r.tenant_id AND m.deleted = 0 AND m.status = 'ENABLED'
 AND COALESCE(m.client_type, 'PC') = 'PC' AND m.menu_type IN ('MENU', 'LINK')
WHERE r.deleted = 0 AND r.role_code = 'normal_staff'
  AND m.menu_code IN (
    'dashboard', 'workflow', 'crm_customer', 'file_download_center',
    're_work_today', 're_work_calendar',
    're_customers_opportunities', 're_customers_pool',
    're_visits_followups', 're_visits_schedule',
    're_projects_list', 're_projects_materials',
    're_oa_approvals', 're_oa_leave', 're_oa_notices'
  );

-- 4.14 为所有非超管角色自动匹配其已授权 PC 页面下、且持有对应 API 权限的 BUTTON 按钮节点
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT rm.tenant_id, rm.role_id, btn.id, 1, 1, 'V166 auto-matched pc buttons'
FROM iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id AND r.deleted = 0 AND r.role_code != 'platform_super_admin'
JOIN iam_menu btn
  ON btn.parent_id = rm.menu_id
 AND btn.tenant_id = rm.tenant_id
 AND COALESCE(btn.client_type, 'PC') = 'PC'
 AND btn.menu_type = 'BUTTON'
 AND btn.status = 'ENABLED'
 AND btn.deleted = 0
WHERE rm.deleted = 0
  AND (
    btn.permission_code IS NULL
    OR EXISTS (
      SELECT 1 FROM iam_role_api ra
      JOIN iam_api_resource ar ON ar.id = ra.api_resource_id AND ar.tenant_id = ra.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
      WHERE ra.tenant_id = rm.tenant_id AND ra.role_id = rm.role_id AND ra.deleted = 0
        AND ar.resource_code = btn.permission_code
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = rm.tenant_id AND g.role_id = rm.role_id AND g.menu_id = btn.id AND g.deleted = 0
  );

-- 4.15 精准镜像所有非超管角色的房产 MOBILE 菜单（严格 1:1 跟随其 PC real_estate 菜单）
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT rm.tenant_id, rm.role_id, mob.id, 1, 1, 'V166 mirrored mobile estate menus'
FROM iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id AND r.deleted = 0 AND r.role_code != 'platform_super_admin'
JOIN iam_menu pc
  ON pc.id = rm.menu_id
 AND pc.tenant_id = rm.tenant_id
 AND COALESCE(pc.client_type, 'PC') = 'PC'
 AND pc.app_code = 'real_estate'
 AND pc.deleted = 0
JOIN iam_menu mob
  ON mob.tenant_id = pc.tenant_id
 AND mob.client_type = 'MOBILE'
 AND mob.menu_code = CONCAT('mob_', pc.menu_code)
 AND mob.status = 'ENABLED'
 AND mob.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = rm.tenant_id AND g.role_id = rm.role_id AND g.menu_id = mob.id AND g.deleted = 0
  );

-- 4.16 精准镜像所有非超管角色的平台 MOBILE 页面与按钮（严格依据其 iam_role_api 权限匹配，不再误全开）
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT r.tenant_id, r.id, mob.id, 1, 1, 'V166 matched mobile platform menus'
FROM iam_role r
JOIN iam_menu mob
  ON mob.tenant_id = r.tenant_id
 AND mob.client_type = 'MOBILE'
 AND COALESCE(mob.app_code, '') != 'real_estate'
 AND mob.menu_type IN ('MENU', 'LINK', 'BUTTON')
 AND mob.status = 'ENABLED'
 AND mob.deleted = 0
WHERE r.deleted = 0
  AND r.status = 'ENABLED'
  AND r.role_code IN (
    'platform_auditor', 'platform_ops',
    're_app_admin', 're_group_analyst', 're_store_manager',
    're_finance_reviewer', 're_commission_finance', 're_cashier',
    're_site_agent', 're_after_service', 're_advisor', 'normal_staff'
  )
  AND (
    mob.permission_code IS NULL
    OR EXISTS (
      SELECT 1 FROM iam_role_api ra
      JOIN iam_api_resource ar ON ar.id = ra.api_resource_id AND ar.tenant_id = ra.tenant_id AND ar.deleted = 0 AND ar.status = 'ENABLED'
      WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.deleted = 0
        AND ar.resource_code = mob.permission_code
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu g
    WHERE g.tenant_id = r.tenant_id AND g.role_id = r.id AND g.menu_id = mob.id AND g.deleted = 0
  );

-- 4.17 三级递归补齐 PC 与 MOBILE 全部上级祖先目录（支持三级目录树）
INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT rm.tenant_id, rm.role_id, p.id, 1, 1, 'V166 ancestor dir L1'
FROM iam_role_menu rm
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id AND m.deleted = 0 AND m.parent_id > 0
JOIN iam_menu p ON p.id = m.parent_id AND p.tenant_id = rm.tenant_id AND p.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu x
    WHERE x.tenant_id = rm.tenant_id AND x.role_id = rm.role_id AND x.menu_id = p.id AND x.deleted = 0
  );

INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT rm.tenant_id, rm.role_id, p.id, 1, 1, 'V166 ancestor dir L2'
FROM iam_role_menu rm
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id AND m.deleted = 0 AND m.parent_id > 0
JOIN iam_menu p ON p.id = m.parent_id AND p.tenant_id = rm.tenant_id AND p.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu x
    WHERE x.tenant_id = rm.tenant_id AND x.role_id = rm.role_id AND x.menu_id = p.id AND x.deleted = 0
  );

INSERT INTO iam_role_menu (tenant_id, role_id, menu_id, created_by, updated_by, remark)
SELECT DISTINCT rm.tenant_id, rm.role_id, p.id, 1, 1, 'V166 ancestor dir L3'
FROM iam_role_menu rm
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id AND m.deleted = 0 AND m.parent_id > 0
JOIN iam_menu p ON p.id = m.parent_id AND p.tenant_id = rm.tenant_id AND p.deleted = 0
WHERE rm.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM iam_role_menu x
    WHERE x.tenant_id = rm.tenant_id AND x.role_id = rm.role_id AND x.menu_id = p.id AND x.deleted = 0
  );

-- 4.18 同步刷新 iam_menu_permission 兼容表（按角色汇总页面与按钮）
INSERT INTO iam_menu_permission (
  tenant_id, menu_id, menu_code, subject_type, subject_value, button_codes_json, status, remark, created_by, updated_by
)
SELECT
  rm.tenant_id,
  m.id,
  m.menu_code,
  'ROLE',
  CAST(rm.role_id AS CHAR),
  IFNULL((
    SELECT JSON_ARRAYAGG(b.menu_code)
    FROM iam_role_menu brm
    JOIN iam_menu b ON b.id = brm.menu_id AND b.tenant_id = brm.tenant_id AND b.deleted = 0
    WHERE brm.tenant_id = rm.tenant_id AND brm.role_id = rm.role_id AND brm.deleted = 0
      AND b.parent_id = m.id AND b.menu_type = 'BUTTON'
  ), JSON_ARRAY()),
  'ENABLED',
  'V166 角色菜单权限强同步',
  1,
  1
FROM iam_role_menu rm
JOIN iam_role r ON r.id = rm.role_id AND r.tenant_id = rm.tenant_id AND r.deleted = 0
JOIN iam_menu m ON m.id = rm.menu_id AND m.tenant_id = rm.tenant_id AND m.deleted = 0
WHERE rm.deleted = 0
  AND m.menu_type IN ('MENU', 'LINK')
  AND r.role_code IN (
    'platform_super_admin', 'platform_auditor', 'platform_ops',
    're_app_admin', 're_group_analyst', 're_store_manager',
    're_finance_reviewer', 're_commission_finance', 're_cashier',
    're_site_agent', 're_after_service', 're_advisor', 'normal_staff'
  )
  AND NOT EXISTS (
    SELECT 1 FROM iam_menu_permission mp
    WHERE mp.tenant_id = rm.tenant_id AND mp.menu_id = m.id
      AND mp.subject_type = 'ROLE' AND mp.subject_value = CAST(rm.role_id AS CHAR) AND mp.deleted = 0
  );

-- ==================== 5. 标准化 6 大企业级数据范围模板 (iam_data_scope) ====================
UPDATE iam_data_scope
SET scope_name = '全企业全部数据', scope_type = 'ALL', status = 'ENABLED', remark = '全企业穿透查看，无部门行级隔离'
WHERE deleted = 0 AND scope_code = 'ALL_ACCESS';

UPDATE iam_data_scope
SET scope_name = '本部门及下级子部门', scope_type = 'DEPT_AND_CHILDREN', status = 'ENABLED', remark = '动态穿透所属部门及全部递归下级子部门数据'
WHERE deleted = 0 AND scope_code = 'ORG_TREE';

UPDATE iam_data_scope
SET scope_name = '仅限本人经办数据', scope_type = 'SELF', status = 'ENABLED', remark = '最严格行级隔离，仅查看本人创建或经办的数据'
WHERE deleted = 0 AND scope_code = 'SELF_ONLY';

INSERT INTO iam_data_scope (tenant_id, scope_code, scope_name, scope_type, scope_rule_json, status, remark, created_by, updated_by)
SELECT t.tenant_id, tpl.scope_code, tpl.scope_name, tpl.scope_type, JSON_OBJECT(), 'ENABLED', tpl.remark, 1, 1
FROM (
  SELECT id AS tenant_id FROM plat_tenant WHERE deleted = 0
  UNION
  SELECT 1 AS tenant_id
) t
JOIN (
  SELECT 'ALL_ACCESS' AS scope_code, '全企业全部数据' AS scope_name, 'ALL' AS scope_type, '全企业穿透查看，无部门行级隔离' AS remark
  UNION ALL SELECT 'ORG_BRANCH', '本公司及下属分支', 'ORG_AND_CHILDREN', '查阅所属法人公司主体及全部下属分支机构数据'
  UNION ALL SELECT 'ORG_TREE', '本部门及下级子部门', 'DEPT_AND_CHILDREN', '动态穿透所属部门及全部递归下级子部门数据'
  UNION ALL SELECT 'DEPT_ONLY', '仅限本部门数据', 'DEPT_ONLY', '仅能查阅本人直接归属部门数据，不含下级子部门'
  UNION ALL SELECT 'SELF_SUBORDINATES', '本人及直属下级', 'SELF_AND_SUBORDINATES', '查阅本人经办及组织汇报线直属下属数据'
  UNION ALL SELECT 'SELF_ONLY', '仅限本人经办数据', 'SELF', '最严格行级隔离，仅查看本人创建或经办的数据'
) tpl ON 1 = 1
WHERE NOT EXISTS (
  SELECT 1 FROM iam_data_scope s
  WHERE s.tenant_id = t.tenant_id AND s.scope_code = tpl.scope_code AND s.deleted = 0
);

-- ==================== 6. 全量重建标准角色数据权限规则矩阵 (iam_data_permission_rule) ====================
-- 软删除所有标准角色旧的零散/命名不一致规则，按最优方案全量重建（覆盖全部 12 个受控业务域，零盲区、零遮蔽）
UPDATE iam_data_permission_rule d
JOIN iam_role r
  ON d.subject_type = 'ROLE'
 AND r.tenant_id = d.tenant_id
 AND r.deleted = 0
 AND (d.subject_value = CAST(r.id AS CHAR) OR d.subject_value = r.role_code)
SET d.deleted = 1, d.deleted_at = NOW(3), d.updated_by = 1
WHERE d.deleted = 0
  AND r.status = 'ENABLED';

-- 6.1 组织结构基础字典域（部门树、岗位体系）：所有启用角色均授予 ALL，保障选人/通讯录/组织架构下拉正常
INSERT INTO iam_data_permission_rule (
  tenant_id, resource_code, resource_name, subject_type, subject_value, scope_type, config_json, status, remark, created_by, updated_by
)
SELECT
  r.tenant_id,
  res.resource_code,
  res.resource_name,
  'ROLE',
  CAST(r.id AS CHAR),
  'ALL',
  JSON_OBJECT(),
  'ENABLED',
  CONCAT('标准组织架构可读基线 · ', r.role_name),
  1,
  1
FROM iam_role r
JOIN (
  SELECT 'iam:department:list' AS resource_code, '组织部门架构数据' AS resource_name
  UNION ALL SELECT 'iam:position:list', '岗位职务体系数据'
) res ON 1 = 1
WHERE r.deleted = 0 AND r.status = 'ENABLED'
ON DUPLICATE KEY UPDATE
  resource_name = VALUES(resource_name),
  config_json = VALUES(config_json),
  status = 'ENABLED',
  remark = VALUES(remark),
  deleted = 0,
  deleted_at = NULL,
  updated_by = 1,
  updated_at = NOW(3);

-- 6.2 平台核心受控业务域（用户/员工/CRM/ERP/流程/文件）：严格按角色层级 data_scope_type 同步配置
INSERT INTO iam_data_permission_rule (
  tenant_id, resource_code, resource_name, subject_type, subject_value, scope_type, config_json, status, remark, created_by, updated_by
)
SELECT
  r.tenant_id,
  res.resource_code,
  res.resource_name,
  'ROLE',
  CAST(r.id AS CHAR),
  CASE
    WHEN r.data_scope_type IN ('ALL', 'TENANT') THEN 'ALL'
    WHEN r.data_scope_type IN ('DEPT_AND_CHILDREN', 'DEPT_ONLY', 'SELF', 'SELF_AND_SUBORDINATES', 'ORG_AND_CHILDREN') THEN r.data_scope_type
    ELSE 'SELF'
  END,
  JSON_OBJECT(),
  'ENABLED',
  CONCAT('标准角色数据边界同步 · ', r.role_name),
  1,
  1
FROM iam_role r
JOIN (
  SELECT 'iam:user:list' AS resource_code, 'IAM 用户档案台账' AS resource_name
  UNION ALL SELECT 'iam:employee:list', '员工花名册档案'
  UNION ALL SELECT 'crm:customer', 'CRM 客户档案主数据'
  UNION ALL SELECT 'crm:*', 'CRM 线索/商机/合同/跟进域'
  UNION ALL SELECT 'erp:order', 'ERP 采购履约订单'
  UNION ALL SELECT 'erp:*', 'ERP 商品与库存流水域'
  UNION ALL SELECT 'workflow:instance', '工作流审批实例'
  UNION ALL SELECT 'file:object', '文件中心与导出对象'
) res ON 1 = 1
WHERE r.deleted = 0 AND r.status = 'ENABLED'
ON DUPLICATE KEY UPDATE
  resource_name = VALUES(resource_name),
  config_json = VALUES(config_json),
  status = 'ENABLED',
  remark = VALUES(remark),
  deleted = 0,
  deleted_at = NULL,
  updated_by = 1,
  updated_at = NOW(3);

-- 6.3 房产核心受控业务域（商机与客户 / 团队与排班）：仅对开通房产应用的租户启用角色配置，严格匹配层级 data_scope_type
INSERT INTO iam_data_permission_rule (
  tenant_id, resource_code, resource_name, subject_type, subject_value, scope_type, config_json, status, remark, created_by, updated_by
)
SELECT
  r.tenant_id,
  res.resource_code,
  res.resource_name,
  'ROLE',
  CAST(r.id AS CHAR),
  CASE
    WHEN r.data_scope_type IN ('ALL', 'TENANT') THEN 'ALL'
    WHEN r.data_scope_type IN ('DEPT_AND_CHILDREN', 'DEPT_ONLY', 'SELF', 'SELF_AND_SUBORDINATES', 'ORG_AND_CHILDREN') THEN r.data_scope_type
    ELSE 'SELF'
  END,
  JSON_OBJECT(),
  'ENABLED',
  CONCAT('标准房产业务数据边界 · ', r.role_name),
  1,
  1
FROM iam_role r
JOIN (
  SELECT 'real_estate:opportunity' AS resource_code, '房产商机与客户数据' AS resource_name
  UNION ALL SELECT 'real_estate:team', '房产团队与排班数据'
) res ON 1 = 1
WHERE r.deleted = 0 AND r.status = 'ENABLED'
  AND EXISTS (
    SELECT 1 FROM iam_menu m
    WHERE m.tenant_id = r.tenant_id AND m.app_code = 'real_estate' AND m.status = 'ENABLED' AND m.deleted = 0
  )
ON DUPLICATE KEY UPDATE
  resource_name = VALUES(resource_name),
  config_json = VALUES(config_json),
  status = 'ENABLED',
  remark = VALUES(remark),
  deleted = 0,
  deleted_at = NULL,
  updated_by = 1,
  updated_at = NOW(3);
