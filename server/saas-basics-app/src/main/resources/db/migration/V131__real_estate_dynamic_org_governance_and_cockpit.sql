-- V131__real_estate_dynamic_org_governance_and_cockpit.sql
-- 动态多级组织目标拆解台账与四维横向治理范围配置（项目范围/法人范围/折扣审批上限/子树子管理员）。

CREATE TABLE biz_re_org_target (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  tenant_id BIGINT NOT NULL,
  dept_id BIGINT NOT NULL,
  parent_dept_id BIGINT NULL,
  period_month VARCHAR(7) NOT NULL,
  signed_amount DECIMAL(16,2) NOT NULL DEFAULT 0.00,
  signed_units INT NOT NULL DEFAULT 0,
  visit_target INT NOT NULL DEFAULT 0,
  cash_target DECIMAL(16,2) NOT NULL DEFAULT 0.00,
  created_by BIGINT NOT NULL,
  updated_by BIGINT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_re_org_target (tenant_id, dept_id, period_month),
  KEY ix_re_org_target_parent (tenant_id, parent_dept_id, period_month)
);

CREATE TABLE biz_re_scope_governance (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  tenant_id BIGINT NOT NULL,
  subject_type VARCHAR(16) NOT NULL,
  subject_id BIGINT NOT NULL,
  project_ids_json JSON NULL,
  legal_entities_json JSON NULL,
  max_discount_pct DECIMAL(5,2) NULL,
  subtree_admin_flag TINYINT NOT NULL DEFAULT 0,
  remark VARCHAR(300) NULL,
  updated_by BIGINT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_re_scope_gov (tenant_id, subject_type, subject_id)
);
