-- Set @tenant_id before sourcing this file in the same MySQL session.
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;
SELECT t.id tenant_id,t.tenant_code,a.installed_revision,a.status
FROM plat_tenant t LEFT JOIN plat_tenant_app a ON a.tenant_id=t.id AND a.app_code='real_estate' AND a.deleted=0
WHERE t.id=@tenant_id AND t.deleted=0;

SELECT
 (SELECT COUNT(*) FROM crm_customer WHERE tenant_id=@tenant_id AND deleted=0) customers,
 (SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id=@tenant_id AND deleted=0 AND stage!='LOST') active_demands,
 (SELECT COUNT(*) FROM crm_customer WHERE tenant_id=@tenant_id AND is_pool=1 AND deleted=0) unclaimed_people,
 (SELECT COUNT(*) FROM biz_re_opportunity WHERE tenant_id=@tenant_id AND in_pool=1 AND deleted=0) unclaimed_demands;

WITH cash AS (
 SELECT r.currency COLLATE utf8mb4_unicode_ci currency,r.receipt_kind COLLATE utf8mb4_unicode_ci receipt_kind,r.amount FROM biz_re_receipt_record r
 WHERE r.tenant_id=@tenant_id AND r.status='CONFIRMED' AND r.settlement_channel NOT IN ('BARTER','OFFSET')
 UNION ALL
 SELECT f.currency COLLATE utf8mb4_unicode_ci,r.receipt_kind COLLATE utf8mb4_unicode_ci,-f.amount FROM biz_re_finance_document f
 JOIN biz_re_receipt_record r ON r.id=f.source_receipt_id AND r.tenant_id=f.tenant_id AND r.order_id=f.order_id
 WHERE f.tenant_id=@tenant_id AND f.document_kind='REFUND' AND f.status='SETTLED' AND r.settlement_channel NOT IN ('BARTER','OFFSET')
), amounts AS (
 SELECT currency,receipt_kind measure,amount FROM cash WHERE receipt_kind IN ('HOUSING_CASH','COMPANY_HOUSING_CASH','AGENCY_SERVICE_FEE')
 UNION ALL
 SELECT currency COLLATE utf8mb4_unicode_ci,'PAID_COMMISSION',COALESCE(paid_commission_amount,commission_amount) FROM biz_re_commission_ledger
 WHERE tenant_id=@tenant_id AND settlement_status='PAID'
) SELECT currency,measure,SUM(amount) amount FROM amounts GROUP BY currency,measure ORDER BY currency,measure;

WITH demand AS (
 SELECT o.*,b.stage business_stage,b.owner_user_id business_owner,b.dept_id business_dept,
        b.customer_id business_customer,c.id customer_found,b.id business_found,
        CASE WHEN EXISTS(SELECT 1 FROM biz_re_order t WHERE t.tenant_id=o.tenant_id AND t.opportunity_id=o.id AND t.deleted=0 AND t.order_status!='CANCELLED' AND t.signed_at IS NOT NULL) THEN 'WON'
             WHEN EXISTS(SELECT 1 FROM biz_re_order t WHERE t.tenant_id=o.tenant_id AND t.opportunity_id=o.id AND t.deleted=0 AND t.order_status!='CANCELLED') THEN 'SUBSCRIBED'
             WHEN o.stage='LOST' THEN 'LOST' ELSE 'INITIAL' END expected_stage
 FROM biz_re_opportunity o
 LEFT JOIN crm_business b ON b.tenant_id=o.tenant_id AND b.id=o.crm_business_id AND b.deleted=0
 LEFT JOIN crm_customer c ON c.tenant_id=o.tenant_id AND c.id=o.primary_customer_id AND c.deleted=0
 WHERE o.tenant_id=@tenant_id AND o.deleted=0
), discrepancies AS (
 SELECT 'CUSTOMER_LINK' issue,id demand_id,crm_business_id business_id FROM demand WHERE customer_found IS NULL OR NOT (business_customer <=> primary_customer_id)
 UNION ALL SELECT 'BUSINESS_LINK',id,crm_business_id FROM demand WHERE business_found IS NULL
 UNION ALL SELECT 'OWNER',id,crm_business_id FROM demand WHERE business_found IS NOT NULL AND (NOT (business_owner <=> owner_user_id) OR NOT (business_dept <=> dept_id))
 UNION ALL SELECT 'STAGE',id,crm_business_id FROM demand WHERE business_found IS NOT NULL AND NOT (business_stage <=> expected_stage)
 UNION ALL SELECT 'MULTIPLE_DEMANDS_PER_BUSINESS',MIN(id),crm_business_id FROM demand WHERE crm_business_id IS NOT NULL GROUP BY crm_business_id HAVING COUNT(*)>1
 UNION ALL SELECT 'ORPHAN_ESTATE_BUSINESS',NULL,b.id FROM crm_business b WHERE b.tenant_id=@tenant_id AND b.deleted=0 AND b.business_code LIKE 'BIZ-RE-%'
 AND NOT EXISTS(SELECT 1 FROM demand o WHERE o.crm_business_id=b.id)
 UNION ALL SELECT 'POOL_ENTRY',o.id,o.crm_business_id FROM demand o LEFT JOIN biz_re_opportunity_assignment a
 ON a.tenant_id=o.tenant_id AND a.opportunity_id=o.id AND a.status='POOL_OPEN'
 GROUP BY o.id,o.crm_business_id,o.in_pool,o.current_pool_id
 HAVING COUNT(a.id)<>o.in_pool OR (o.in_pool=1 AND NOT (MAX(a.pool_id) <=> o.current_pool_id))
) SELECT * FROM discrepancies ORDER BY issue,demand_id,business_id;
COMMIT;
