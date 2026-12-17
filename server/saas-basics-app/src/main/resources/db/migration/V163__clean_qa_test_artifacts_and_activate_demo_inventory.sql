-- ==============================================================================
-- V163: Clean QA/E2E test pollution, align platform config & devops ports,
--       normalize ERP/IAM/AI metadata, and refresh demo real-estate inventory.
-- ==============================================================================

-- 1. Soft-delete QA / E2E test tenants (strictly protect platform tenant id=1)
UPDATE plat_tenant
SET deleted = 1,
    deleted_at = NOW(),
    updated_at = NOW()
WHERE deleted = 0
  AND id <> 1
  AND tenant_code <> 'platform'
  AND (
    tenant_name IN ('P0 MVP Tenant', '测试租户', '矩阵法', '测速', '危险作业管理')
    OR tenant_name LIKE 'P0 MVP%'
    OR tenant_name LIKE 'QA测试租户%'
  );

-- 2. Soft-delete QA / E2E test opportunities and corresponding CRM test customers
UPDATE biz_re_opportunity
SET deleted = 1,
    updated_at = NOW()
WHERE deleted = 0
  AND (
    title LIKE 'QA测试%'
    OR title LIKE '%三分大赛%'
    OR title LIKE '%全量闭环测试%'
    OR title LIKE '%闭环测试%'
    OR title LIKE 'E2E%'
  );

UPDATE crm_customer
SET deleted = 1,
    updated_at = NOW()
WHERE deleted = 0
  AND (
    name LIKE 'QA测试%'
    OR name LIKE '%三分大赛%'
    OR name LIKE '%全量闭环测试%'
    OR name LIKE '%闭环测试%'
    OR name LIKE 'E2E%'
  );

-- 3. Soft-delete empty placeholder project '玉带湾' if it has no address and no units
UPDATE biz_re_project p
SET p.deleted = 1,
    p.updated_at = NOW()
WHERE p.deleted = 0
  AND p.project_name = '玉带湾'
  AND (p.address IS NULL OR TRIM(p.address) = '')
  AND NOT EXISTS (
    SELECT 1 FROM biz_re_unit u
    WHERE u.project_id = p.id AND u.tenant_id = p.tenant_id AND u.deleted = 0
  );

-- 4. Refresh sample real-estate inventory verification timestamps so demo units remain saleable & matchable
UPDATE biz_re_project
SET last_inventory_verified_at = NOW(),
    inventory_freshness_hours = GREATEST(COALESCE(inventory_freshness_hours, 24), 720),
    updated_at = NOW()
WHERE deleted = 0
  AND sale_status = 'ON_SALE';

UPDATE biz_re_unit
SET last_verified_at = NOW(),
    updated_at = NOW()
WHERE deleted = 0
  AND unit_status IN ('AVAILABLE', 'FOR_SALE')
  AND external_conflict_flag = 0;

-- 5. Soft-delete QA workflow test instances and their child tasks
UPDATE wf_process_instance
SET instance_no = CONCAT(LEFT(instance_no, 48), '_D', id),
    deleted = 1,
    updated_at = NOW()
WHERE deleted = 0
  AND (
    title LIKE '2026全链路复测自动化申请单%'
    OR title LIKE 'Flowable 工业级 BPMN 2.0 验证审批%'
    OR title LIKE '测试旗舰版多级会签%'
  );

UPDATE wf_task t
INNER JOIN wf_process_instance i
  ON i.id = t.instance_id AND i.tenant_id = t.tenant_id
SET t.deleted = 1,
    t.updated_at = NOW()
WHERE t.deleted = 0
  AND i.deleted = 1;

-- 6. Clean QA ERP purchase orders, backfill missing warehouse_id on historical received POs,
--    and restore canonical SKU names for shifted seed products
UPDATE erp_purchase_order
SET deleted = 1,
    updated_at = NOW()
WHERE deleted = 0
  AND (
    order_no LIKE 'E2E_PO_%'
    OR order_no LIKE 'DBG_%'
    OR remark LIKE '%QA回归采购单%'
    OR remark LIKE '%自动化联调采购单%'
  );

UPDATE erp_purchase_order po
SET po.warehouse_id = (
    SELECT MIN(w.id)
    FROM erp_warehouse w
    WHERE w.tenant_id = po.tenant_id AND w.deleted = 0
),
    po.updated_at = NOW()
WHERE po.deleted = 0
  AND po.warehouse_id IS NULL
  AND po.status IN ('IN_STORAGE', 'COMPLETED', 'RECEIVED', 'APPROVED')
  AND EXISTS (
    SELECT 1 FROM erp_warehouse w
    WHERE w.tenant_id = po.tenant_id AND w.deleted = 0
  );

UPDATE erp_product
SET product_name = '高频工业级 UPS 50kVA 主机',
    category = '电力装备',
    specification = '50kVA/380V 三相',
    unit = '台',
    updated_at = NOW()
WHERE deleted = 0 AND product_code = 'PRD-UPS-50K';

UPDATE erp_product
SET product_name = '微模块智能机柜',
    category = 'IT设施',
    specification = '42U 600*1200mm',
    unit = '套',
    updated_at = NOW()
WHERE deleted = 0 AND product_code = 'PRD-CAB-42U';

UPDATE erp_product
SET product_name = '磷酸铁锂储能电池组',
    category = '新能源',
    specification = '51.2V 100Ah 储能专用',
    unit = '组',
    updated_at = NOW()
WHERE deleted = 0 AND product_code = 'PRD-BAT-100A';

UPDATE erp_product
SET product_name = '高精度工业温湿度变送器',
    category = '传感器',
    specification = 'RS485 Modbus-RTU 精度0.2%',
    unit = '支',
    updated_at = NOW()
WHERE deleted = 0 AND product_code = 'PRD-SENS-IOT';

-- 7. Remove QA sys_config entries and align password.min_length with IAM policy (8)
DELETE FROM sys_config
WHERE config_group = 'TEST_GROUP'
   OR config_key LIKE 'test_key_%';

UPDATE sys_config
SET config_value = '8',
    updated_at = NOW()
WHERE deleted = 0
  AND config_key = 'password.min_length'
  AND config_value = '12';

-- 8. Clean dirty negative / test pay_order rows and backfill missing success_at on SUCCESS orders
UPDATE pay_order
SET pay_trade_no = CONCAT(LEFT(pay_trade_no, 48), '_D', id),
    deleted = 1,
    deleted_at = NOW(),
    updated_at = NOW()
WHERE deleted = 0
  AND (
    amount < 0
    OR order_no LIKE 'TEST-BIZ-%'
  );

UPDATE pay_order
SET success_at = COALESCE(updated_at, created_at),
    updated_at = NOW()
WHERE deleted = 0
  AND status = 'SUCCESS'
  AND success_at IS NULL;

-- 9. Resolve duplicate sort_no=5 on top-level iam_menu (workflow -> 9)
UPDATE iam_menu
SET sort_no = 9,
    updated_at = NOW()
WHERE deleted = 0
  AND parent_id = 0
  AND menu_code = 'workflow'
  AND sort_no = 5;

-- 10. Normalize employee_status ('ENABLED' -> 'ACTIVE') and clean test bio text
UPDATE iam_employee
SET employee_status = 'ACTIVE',
    updated_at = NOW()
WHERE deleted = 0
  AND employee_status = 'ENABLED';

UPDATE iam_user
SET bio = '集团营销与数字化运营管理',
    updated_at = NOW()
WHERE deleted = 0
  AND bio LIKE '%个人资料完整度测试%';

-- 11. Align knowledge base category for '楼盘库'
UPDATE ai_knowledge_base
SET category = 'REAL_ESTATE',
    updated_at = NOW()
WHERE deleted = 0
  AND kb_name = '楼盘库'
  AND category <> 'REAL_ESTATE';

-- 12. Align DevOps service registry ports to active preview/runtime ports
UPDATE sys_app_service
SET port = 18082,
    health_url = 'http://127.0.0.1:18082/actuator/health',
    updated_at = NOW()
WHERE service_code = 'backend-main'
  AND port = 8080;

UPDATE sys_app_service
SET port = 9528,
    health_url = 'http://127.0.0.1:9528',
    updated_at = NOW()
WHERE service_code = 'web-console'
  AND port = 9527;
