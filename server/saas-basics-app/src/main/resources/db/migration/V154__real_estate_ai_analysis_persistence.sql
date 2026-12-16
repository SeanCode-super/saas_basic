-- V154: 房产 AI 全触点录音深度解剖与全链路研判结果持久化（支持入库自动异步预分析 + 重启秒开）

ALTER TABLE biz_re_call_record
    ADD COLUMN deep_analysis_status VARCHAR(24) NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/PROCESSING/DONE/FAILED' AFTER ai_summary,
    ADD COLUMN deep_analysis_source VARCHAR(64) NOT NULL DEFAULT '' COMMENT 'LLM:qwen-plus / RULE_FALLBACK' AFTER deep_analysis_status,
    ADD COLUMN deep_analysis_hash VARCHAR(64) NOT NULL DEFAULT '' COMMENT '转写+话术规范指纹哈希' AFTER deep_analysis_source,
    ADD COLUMN deep_analysis_json LONGTEXT NULL COMMENT '大模型双向深度解剖结构化JSON持久化' AFTER deep_analysis_hash,
    ADD COLUMN deep_analysis_at DATETIME NULL COMMENT '最近一次AI深度解剖完成时间' AFTER deep_analysis_json;

CREATE TABLE IF NOT EXISTS biz_re_ai_journey_snapshot (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    data_hash VARCHAR(64) NOT NULL DEFAULT '',
    ai_source VARCHAR(64) NOT NULL DEFAULT '',
    analysis_json LONGTEXT NOT NULL,
    analyzed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_re_journey_snap_tenant_opp (tenant_id, opportunity_id),
    KEY idx_re_journey_snap_analyzed (tenant_id, analyzed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='客户完整链路AI全景研判持久化快照';
