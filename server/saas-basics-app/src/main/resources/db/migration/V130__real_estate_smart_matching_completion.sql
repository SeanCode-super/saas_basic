-- V130__real_estate_smart_matching_completion.sql
-- 智能选房与谈单完整版增量结构：置换日期确定度、候补目标房源状态联动、推荐房源“标记不合适及原因”沉淀。

ALTER TABLE biz_re_home_plan
  ADD COLUMN funds_date_certainty VARCHAR(24) NOT NULL DEFAULT 'ESTIMATED',
  ADD COLUMN target_project_id BIGINT NULL,
  ADD COLUMN target_unit_id BIGINT NULL,
  ADD COLUMN target_unit_label VARCHAR(120) NULL;

CREATE TABLE biz_re_match_rejection (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  tenant_id BIGINT NOT NULL,
  opportunity_id BIGINT NOT NULL,
  unit_id BIGINT NOT NULL,
  reason_code VARCHAR(48) NOT NULL,
  reason_note VARCHAR(300) NULL,
  created_by BIGINT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_re_match_rej (tenant_id, opportunity_id, unit_id),
  KEY ix_re_match_rej_opp (tenant_id, opportunity_id)
);
