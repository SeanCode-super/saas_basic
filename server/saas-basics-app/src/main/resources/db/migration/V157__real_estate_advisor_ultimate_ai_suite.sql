-- V157: 销售顾问侧「穷极 AI 赋能」6大引擎持久化表
-- 1) 30秒拨前/带看前极速战前简报快照 (biz_re_ai_battle_card)
-- 2) 事中微信/谈单秒回副驾驶日志 (biz_re_ai_copilot_log)
-- 3) 事后零打字自动回写CRM审计记录 (biz_re_ai_crm_sync_log)
-- 4) 基于真实丢分录音的AI刁钻客户对练会话 (biz_re_ai_roleplay_session)

CREATE TABLE IF NOT EXISTS biz_re_ai_battle_card (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    source_call_count INT NOT NULL DEFAULT 0,
    source_wechat_count INT NOT NULL DEFAULT 0,
    ai_source VARCHAR(80) NOT NULL DEFAULT '',
    payload_json LONGTEXT NOT NULL,
    analyzed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_re_ai_battle_card_opp (tenant_id, opportunity_id),
    KEY idx_re_ai_battle_card_tenant (tenant_id, analyzed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='房产顾问30秒拨前/带看前AI战前简报持久化快照';

CREATE TABLE IF NOT EXISTS biz_re_ai_copilot_log (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    opportunity_id BIGINT NULL,
    scene VARCHAR(32) NOT NULL DEFAULT 'WECHAT',
    customer_message TEXT NOT NULL,
    ai_source VARCHAR(80) NOT NULL DEFAULT '',
    response_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_re_ai_copilot_user (tenant_id, user_id, created_at),
    KEY idx_re_ai_copilot_opp (tenant_id, opportunity_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='房产顾问事中微信/谈单秒回AI副驾驶记录';

CREATE TABLE IF NOT EXISTS biz_re_ai_crm_sync_log (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    operator_user_id BIGINT NOT NULL,
    updated_fields_json VARCHAR(1000) NOT NULL DEFAULT '[]',
    preferences_added INT NOT NULL DEFAULT 0,
    work_plan_id BIGINT NULL,
    follow_up_id BIGINT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_re_ai_crm_sync_opp (tenant_id, opportunity_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='房产顾问AI零打字自动回写CRM档案审计记录';

CREATE TABLE IF NOT EXISTS biz_re_ai_roleplay_session (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    advisor_user_id BIGINT NOT NULL,
    call_id BIGINT NULL,
    opportunity_id BIGINT NULL,
    persona_title VARCHAR(160) NOT NULL DEFAULT '',
    scenario_brief VARCHAR(500) NOT NULL DEFAULT '',
    original_weak_quote VARCHAR(500) NOT NULL DEFAULT '',
    target_objection VARCHAR(300) NOT NULL DEFAULT '',
    round_no INT NOT NULL DEFAULT 0,
    latest_score INT NOT NULL DEFAULT 0,
    passed TINYINT NOT NULL DEFAULT 0,
    ai_source VARCHAR(80) NOT NULL DEFAULT '',
    history_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_re_ai_rp_advisor (tenant_id, advisor_user_id, updated_at),
    KEY idx_re_ai_rp_call (tenant_id, call_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='房产顾问基于真实丢分录音的AI刁钻客户实战对练会话';
