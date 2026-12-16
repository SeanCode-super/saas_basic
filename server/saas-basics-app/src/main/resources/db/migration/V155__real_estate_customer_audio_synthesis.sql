-- V155: 以客户为中心的多阶段录音（电话 + 现场带看 + 坐下谈单）合并 AI 研判持久化表

CREATE TABLE IF NOT EXISTS biz_re_customer_audio_synthesis (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    data_hash VARCHAR(64) NOT NULL DEFAULT '',
    ai_source VARCHAR(64) NOT NULL DEFAULT '',
    total_audio_count INT NOT NULL DEFAULT 0,
    call_audio_count INT NOT NULL DEFAULT 0,
    visit_audio_count INT NOT NULL DEFAULT 0,
    negotiation_audio_count INT NOT NULL DEFAULT 0,
    synthesis_json LONGTEXT NOT NULL,
    analyzed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_re_cust_audio_syn_tenant_opp (tenant_id, opportunity_id),
    KEY idx_re_cust_audio_syn_analyzed (tenant_id, analyzed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='客户全阶段录音(电话+带看+谈单)合并AI研判持久化表';
