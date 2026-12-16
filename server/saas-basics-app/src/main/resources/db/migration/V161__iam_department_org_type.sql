-- ==============================================================================
-- V161: Standard Enterprise Organization Node Types & Legal Entity Code
-- ==============================================================================

ALTER TABLE iam_department
    ADD COLUMN dept_type VARCHAR(32) NOT NULL DEFAULT 'DEPARTMENT' COMMENT '组织节点类型: GROUP/COMPANY/REGION/DEPARTMENT/STORE/TEAM',
    ADD COLUMN legal_entity_code VARCHAR(64) NULL COMMENT '法人主体编码/统一社会信用代码(仅集团/公司选填)';

CREATE INDEX idx_iam_department_tenant_type ON iam_department (tenant_id, dept_type);

-- Smart backfill for existing departments without disturbing hierarchy
UPDATE iam_department
SET dept_type = CASE
    WHEN (dept_name LIKE '%集团%' OR dept_name LIKE '%总部%') AND parent_id = 0 THEN 'GROUP'
    WHEN dept_name LIKE '%分公司%' OR dept_name LIKE '%子公司%' OR dept_name LIKE '%公司%' THEN 'COMPANY'
    WHEN dept_name LIKE '%大区%' OR dept_name LIKE '%区域%' OR dept_name LIKE '%片区%' OR dept_name LIKE '%事业部%' OR dept_name LIKE '%战区%' THEN 'REGION'
    WHEN dept_name LIKE '%门店%' OR dept_name LIKE '%案场%' OR dept_name LIKE '%售楼%' OR dept_name LIKE '%店' THEN 'STORE'
    WHEN dept_name LIKE '%小组%' OR dept_name LIKE '%战队%' OR dept_name LIKE '%小队%' OR dept_name LIKE '%组' THEN 'TEAM'
    WHEN parent_id = 0 THEN 'COMPANY'
    ELSE 'DEPARTMENT'
END
WHERE deleted = 0;
