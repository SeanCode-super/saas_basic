-- ==============================================================================
-- V164: Enterprise RAG V2 (Phase 1 + Phase 2)
--   - Knowledge Base chunking strategy, rerank model, pluggable vector store
--   - Document-level ACL (visibility_scope / security_level / depts / roles)
--   - SHA-256 content hash & source_ref incremental sync metadata
--   - Parent-child hierarchical chunk columns & embedding metadata
--   - Golden Evaluation Dataset & Online RAG Query Observability Traces
-- ==============================================================================

ALTER TABLE `ai_knowledge_base`
  ADD COLUMN `chunk_strategy` VARCHAR(32) NOT NULL DEFAULT 'LAYOUT_AWARE' AFTER `chunk_overlap`,
  ADD COLUMN `rerank_model` VARCHAR(128) NULL AFTER `embedding_model`,
  ADD COLUMN `vector_store_type` VARCHAR(32) NOT NULL DEFAULT 'MYSQL_HYBRID' AFTER `rerank_model`,
  ADD COLUMN `vector_endpoint` VARCHAR(512) NULL AFTER `vector_store_type`,
  ADD COLUMN `vector_collection` VARCHAR(128) NULL AFTER `vector_endpoint`,
  ADD COLUMN `vector_api_key` VARCHAR(512) NULL AFTER `vector_collection`,
  ADD COLUMN `default_security_level` VARCHAR(32) NOT NULL DEFAULT 'INTERNAL' AFTER `vector_api_key`,
  ADD COLUMN `enable_ocr` TINYINT(1) NOT NULL DEFAULT 1 AFTER `default_security_level`,
  ADD COLUMN `enable_query_rewrite` TINYINT(1) NOT NULL DEFAULT 1 AFTER `enable_ocr`,
  ADD COLUMN `enable_hallucination_guard` TINYINT(1) NOT NULL DEFAULT 1 AFTER `enable_query_rewrite`,
  ADD COLUMN `last_synced_at` DATETIME(3) NULL AFTER `enable_hallucination_guard`;

ALTER TABLE `ai_knowledge_doc`
  ADD COLUMN `content_sha256` VARCHAR(64) NULL AFTER `object_key`,
  ADD COLUMN `source_type` VARCHAR(32) NOT NULL DEFAULT 'MANUAL' AFTER `content_sha256`,
  ADD COLUMN `source_ref` VARCHAR(128) NULL AFTER `source_type`,
  ADD COLUMN `visibility_scope` VARCHAR(32) NOT NULL DEFAULT 'ALL' AFTER `source_ref`,
  ADD COLUMN `security_level` VARCHAR(32) NOT NULL DEFAULT 'INTERNAL' AFTER `visibility_scope`,
  ADD COLUMN `allowed_dept_ids` VARCHAR(500) NULL AFTER `security_level`,
  ADD COLUMN `allowed_role_codes` VARCHAR(500) NULL AFTER `allowed_dept_ids`,
  ADD COLUMN `parse_mode` VARCHAR(32) NOT NULL DEFAULT 'TEXT' AFTER `parse_status`,
  ADD COLUMN `doc_version` INT NOT NULL DEFAULT 1 AFTER `parse_mode`,
  ADD INDEX `idx_ai_kb_doc_source_ref` (`tenant_id`, `kb_id`, `source_ref`, `deleted`),
  ADD INDEX `idx_ai_kb_doc_acl` (`tenant_id`, `kb_id`, `visibility_scope`, `security_level`, `deleted`);

ALTER TABLE `ai_knowledge_chunk`
  ADD COLUMN `parent_chunk_index` INT NULL AFTER `chunk_index`,
  ADD COLUMN `parent_content` MEDIUMTEXT NULL AFTER `content`,
  ADD COLUMN `embedding_model` VARCHAR(128) NULL AFTER `embedding_json`,
  ADD COLUMN `embedding_dims` INT NOT NULL DEFAULT 128 AFTER `embedding_model`,
  ADD COLUMN `content_sha256` VARCHAR(64) NULL AFTER `embedding_dims`;

ALTER TABLE `ai_rag_eval_run`
  ADD COLUMN `faithfulness` DECIMAL(8,4) NOT NULL DEFAULT 0.0000 AFTER `hit_rate`,
  ADD COLUMN `answer_relevance` DECIMAL(8,4) NOT NULL DEFAULT 0.0000 AFTER `faithfulness`,
  ADD COLUMN `context_precision` DECIMAL(8,4) NOT NULL DEFAULT 0.0000 AFTER `answer_relevance`,
  ADD COLUMN `retrieval_engine` VARCHAR(64) NULL AFTER `context_precision`,
  ADD COLUMN `rerank_used` TINYINT(1) NOT NULL DEFAULT 0 AFTER `retrieval_engine`;

CREATE TABLE IF NOT EXISTS `ai_rag_eval_case` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL,
  `kb_id` BIGINT UNSIGNED NOT NULL,
  `case_name` VARCHAR(160) NOT NULL,
  `question` VARCHAR(1000) NOT NULL,
  `expected_doc_ids` VARCHAR(500) NULL,
  `expected_keywords` VARCHAR(1000) NULL,
  `reference_answer` TEXT NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_by` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_by` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `deleted_at` DATETIME(3) NULL,
  `version` INT UNSIGNED NOT NULL DEFAULT 0,
  `remark` VARCHAR(500) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ai_rag_eval_case_kb` (`tenant_id`, `kb_id`, `deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Enterprise RAG golden evaluation test cases';

CREATE TABLE IF NOT EXISTS `ai_rag_query_trace` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tenant_id` BIGINT UNSIGNED NOT NULL,
  `kb_id` BIGINT UNSIGNED NULL,
  `user_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `username` VARCHAR(64) NULL,
  `raw_question` VARCHAR(1000) NOT NULL,
  `rewritten_question` VARCHAR(1000) NULL,
  `acl_filter_summary` VARCHAR(500) NULL,
  `retrieval_engine` VARCHAR(64) NULL,
  `embedding_engine` VARCHAR(64) NULL,
  `rerank_engine` VARCHAR(64) NULL,
  `vector_store_type` VARCHAR(32) NOT NULL DEFAULT 'MYSQL_HYBRID',
  `rewrite_ms` BIGINT NOT NULL DEFAULT 0,
  `retrieve_ms` BIGINT NOT NULL DEFAULT 0,
  `rerank_ms` BIGINT NOT NULL DEFAULT 0,
  `llm_ms` BIGINT NOT NULL DEFAULT 0,
  `total_ms` BIGINT NOT NULL DEFAULT 0,
  `hit_count` INT NOT NULL DEFAULT 0,
  `faithfulness_score` DECIMAL(6,4) NOT NULL DEFAULT 0.0000,
  `injection_blocked` TINYINT(1) NOT NULL DEFAULT 0,
  `hallucination_flagged` TINYINT(1) NOT NULL DEFAULT 0,
  `feedback_rating` TINYINT NOT NULL DEFAULT 0,
  `feedback_note` VARCHAR(500) NULL,
  `created_by` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_by` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `deleted_at` DATETIME(3) NULL,
  `version` INT UNSIGNED NOT NULL DEFAULT 0,
  `remark` VARCHAR(500) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ai_rag_trace_tenant_kb` (`tenant_id`, `kb_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Enterprise RAG online query observability, stage latency waterfall and user feedback';

-- Backfill SHA-256 content hashes for existing knowledge docs so incremental sync recognizes them
UPDATE `ai_knowledge_doc`
SET `content_sha256` = SHA2(COALESCE(`raw_text`, ''), 256)
WHERE `deleted` = 0 AND `content_sha256` IS NULL;

-- Seed starter golden evaluation cases for existing Real Estate, Compliance and Operations KBs
INSERT INTO `ai_rag_eval_case` (`tenant_id`, `kb_id`, `case_name`, `question`, `expected_keywords`, `reference_answer`, `category`, `created_by`, `updated_by`)
SELECT kb.`tenant_id`, kb.`id`, c.`case_name`, c.`question`, c.`expected_keywords`, c.`reference_answer`, 'REAL_ESTATE', 1, 1
FROM `ai_knowledge_base` kb
CROSS JOIN (
  SELECT '首付比例与商贷利率' AS `case_name`, '首套和二套房商业贷款最低首付比例是多少？契税怎么收？' AS `question`, '15%,契税,140' AS `expected_keywords`, '首套及二套商业贷款最低首付比例低至15%，140㎡及以下契税1%。' AS `reference_answer`
  UNION ALL
  SELECT '竞品价格抗性拆解', '客户觉得隔壁竞品便宜20万怎么算账应对？', '月供,得房率,30年', '使用30年月供摊薄法、得房率实得面积重算及十年居住品质对比。'
  UNION ALL
  SELECT '案场飞单合规红线', '销售顾问能私下承诺返现或跳过报备成交吗？', '飞单,红线,报备', '严禁私下承诺未审批返现或飞单，一经核实取消全部佣金并追责。'
) c
WHERE kb.`deleted` = 0 AND kb.`kb_code` = 're-sales-knowledge-hub'
  AND NOT EXISTS (
    SELECT 1 FROM `ai_rag_eval_case` e
    WHERE e.`tenant_id` = kb.`tenant_id` AND e.`kb_id` = kb.`id` AND e.`case_name` = c.`case_name` AND e.`deleted` = 0
  );

INSERT INTO `ai_rag_eval_case` (`tenant_id`, `kb_id`, `case_name`, `question`, `expected_keywords`, `reference_answer`, `category`, `created_by`, `updated_by`)
SELECT kb.`tenant_id`, kb.`id`, c.`case_name`, c.`question`, c.`expected_keywords`, c.`reference_answer`, 'COMPLIANCE', 1, 1
FROM `ai_knowledge_base` kb
CROSS JOIN (
  SELECT '商务合同首付红线' AS `case_name`, '商务合同首付款比例与尾款账期红线分别是多少？' AS `question`, '30%,45' AS `expected_keywords`, '首付款不低于30%，尾款账期不超过45个工作日。' AS `reference_answer`
  UNION ALL
  SELECT '违约赔付责任上限', '违约赔偿责任上限如何约定？是否允许无限连带赔偿？', '上限,无限,100%', '严禁无限连带赔偿，累计赔付以合同已收款总额100%为上限。'
) c
WHERE kb.`deleted` = 0 AND kb.`category` = 'COMPLIANCE' AND kb.`doc_count` > 0
  AND NOT EXISTS (
    SELECT 1 FROM `ai_rag_eval_case` e
    WHERE e.`tenant_id` = kb.`tenant_id` AND e.`kb_id` = kb.`id` AND e.`case_name` = c.`case_name` AND e.`deleted` = 0
  );
