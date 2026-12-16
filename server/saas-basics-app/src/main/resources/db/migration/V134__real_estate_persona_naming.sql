-- V134__real_estate_persona_naming.sql
-- 将演示环境中的通用平台角色、员工姓名、组织归属全部升级为贴合房地产销售业务的角色与人员档案，
-- 同时保留登录账号 username 不变（admin / user / fangchan_demo 等均可照常登录）。

-- 1. 升级角色名称为房产行业岗位
UPDATE iam_role SET role_name = '集团总裁（超管）' WHERE tenant_id = 1 AND role_code = 'platform_super_admin' AND deleted = 0;
UPDATE iam_role SET role_name = '风控合规总监' WHERE tenant_id = 1 AND role_code = 'platform_auditor' AND deleted = 0;
UPDATE iam_role SET role_name = '区域营销总监' WHERE tenant_id = 1 AND role_code = 'platform_ops' AND deleted = 0;
UPDATE iam_role SET role_name = '置业顾问' WHERE tenant_id = 1 AND role_code = 'normal_staff' AND deleted = 0;

-- 清理历史自动化测试残留角色与账号
UPDATE iam_role SET deleted = 1, deleted_at = NOW() WHERE tenant_id = 1 AND role_code LIKE 'auto_r_%' AND deleted = 0;
UPDATE iam_user SET deleted = 1, deleted_at = NOW() WHERE tenant_id = 1 AND username LIKE 'u_179233%' AND deleted = 0;

-- 2. 升级部门与员工档案名称
UPDATE iam_department SET dept_name = '玉带湾售楼处' WHERE tenant_id = 1 AND dept_code = 'RE_PREVIEW_STORE' AND deleted = 0;

UPDATE iam_user SET nickname = '集团营销总裁' WHERE tenant_id = 1 AND username = 'admin' AND deleted = 0;
UPDATE iam_employee SET employee_name = '集团营销总裁', remark = '集团营销负责人' WHERE tenant_id = 1 AND employee_no = 'EMP-0001' AND deleted = 0;

UPDATE iam_user SET nickname = '北京大区总监' WHERE tenant_id = 1 AND username = 'platform.auditor' AND deleted = 0;
UPDATE iam_employee SET employee_name = '北京大区总监', remark = '北京大区营销负责人' WHERE tenant_id = 1 AND employee_no = 'EMP-0002' AND deleted = 0;

UPDATE iam_user SET nickname = '秦皇岛区域总' WHERE tenant_id = 1 AND username = 'platform.ops' AND deleted = 0;
UPDATE iam_employee SET employee_name = '秦皇岛区域总', remark = '秦皇岛区域营销负责人' WHERE tenant_id = 1 AND employee_no = 'EMP-0003' AND deleted = 0;

UPDATE iam_user SET nickname = '玉带湾案场店长' WHERE tenant_id = 1 AND username = 'fangchan_demo' AND deleted = 0;
UPDATE iam_employee SET employee_name = '玉带湾案场店长', remark = '玉带湾案场销售店长' WHERE tenant_id = 1 AND employee_name = '房产体验店长' AND deleted = 0;

-- 3. 为原先未绑定部门的「测试」「体验员工」建立真实房产员工档案并归属到海淀区/朝阳区
INSERT INTO iam_employee (tenant_id, employee_no, employee_name, dept_id, position_id, mobile, email, gender, hire_date, employee_status, remark, created_by, updated_by, deleted, version)
SELECT 1, 'RE-EMP-HD01', '海淀案场经理', COALESCE((SELECT id FROM iam_department WHERE tenant_id = 1 AND dept_code = 'haidian' AND deleted = 0 LIMIT 1), 2), 0, '13800000011', 'haidian.mgr@real-estate.local', 'MALE', '2026-03-01', 'ACTIVE', '海淀区案场负责人', 1, 1, 0, 1
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM iam_employee WHERE tenant_id = 1 AND employee_no = 'RE-EMP-HD01' AND deleted = 0);

UPDATE iam_user
SET nickname = '海淀案场经理',
    employee_id = COALESCE((SELECT id FROM iam_employee WHERE tenant_id = 1 AND employee_no = 'RE-EMP-HD01' AND deleted = 0 LIMIT 1), employee_id)
WHERE tenant_id = 1 AND username = '测试' AND deleted = 0;

INSERT INTO iam_employee (tenant_id, employee_no, employee_name, dept_id, position_id, mobile, email, gender, hire_date, employee_status, remark, created_by, updated_by, deleted, version)
SELECT 1, 'RE-EMP-CY01', '朝阳置业顾问', COALESCE((SELECT id FROM iam_department WHERE tenant_id = 1 AND dept_code = 'chaoyang' AND deleted = 0 LIMIT 1), 2), 0, '13800000012', 'chaoyang.advisor@real-estate.local', 'FEMALE', '2026-03-15', 'ACTIVE', '朝阳区高级置业顾问', 1, 1, 0, 1
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM iam_employee WHERE tenant_id = 1 AND employee_no = 'RE-EMP-CY01' AND deleted = 0);

UPDATE iam_user
SET nickname = '朝阳置业顾问',
    employee_id = COALESCE((SELECT id FROM iam_employee WHERE tenant_id = 1 AND employee_no = 'RE-EMP-CY01' AND deleted = 0 LIMIT 1), employee_id)
WHERE tenant_id = 1 AND username = 'user' AND deleted = 0;

-- 4. 同步刷新商机表与跟进表中的展示姓名
UPDATE biz_re_opportunity SET owner_user_name = '集团营销总裁' WHERE tenant_id = 1 AND owner_user_name = '平台管理员';
UPDATE biz_re_opportunity SET owner_user_name = '北京大区总监' WHERE tenant_id = 1 AND owner_user_name = '审计专员';
UPDATE biz_re_opportunity SET owner_user_name = '秦皇岛区域总' WHERE tenant_id = 1 AND owner_user_name = '运维工程师';
UPDATE biz_re_opportunity SET owner_user_name = '玉带湾案场店长' WHERE tenant_id = 1 AND owner_user_name = '房产体验店长';
