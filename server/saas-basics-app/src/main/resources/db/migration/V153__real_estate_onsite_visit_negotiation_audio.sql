-- V153__real_estate_onsite_visit_negotiation_audio.sql
-- 扩展录音表支持全触点场景：CALL(电话外呼) / VISIT_ONSITE(现场带看录音) / NEGOTIATION(案场谈单录音)

ALTER TABLE `biz_re_call_record`
    ADD COLUMN `scene_type` VARCHAR(24) NOT NULL DEFAULT 'CALL' COMMENT 'CALL=电话录音, VISIT_ONSITE=现场带看录音, NEGOTIATION=案场谈单录音' AFTER `source_channel`,
    ADD COLUMN `project_name` VARCHAR(128) NOT NULL DEFAULT '' COMMENT '带看或谈单涉及的楼盘名称' AFTER `customer_phone_hash`;

ALTER TABLE `biz_re_call_record`
    ADD INDEX `idx_re_call_scene` (`tenant_id`, `scene_type`, `deleted`, `started_at`);

-- 补两条真实场景示范录音（1条现场带看多角色录音 + 1条案场谈单逼定录音），开箱即可体验多决策人站队与谈单复盘
INSERT INTO biz_re_call_record (
    tenant_id, external_call_id, source_channel, scene_type, opportunity_id, customer_name, customer_phone_masked,
    project_name, advisor_user_id, advisor_name, device_code, work_phone, direction, connect_status,
    duration_sec, valid_call, recording_url, transcript_text, ai_summary,
    risk_flag, risk_reason, dual_forwarded, auto_followup_written, started_at
)
SELECT
    o.tenant_id,
    'ONSITE-VISIT-DEMO-001',
    'APP_LOCAL_UPLOAD',
    'VISIT_ONSITE',
    o.id,
    o.title,
    '139****6688',
    '中海·寰宇未来',
    o.owner_user_id,
    COALESCE(NULLIF(o.owner_user_name, ''), '置业顾问'),
    'IMEI-863921058801',
    '13810086601',
    'OUTBOUND',
    'CONNECTED',
    420,
    1,
    '/api/public/real-estate/workphone/audio/1.wav',
    '【顾问】：哥姐咱们现在进的是中海·寰宇未来125平南向三居样板间，您看这个LDK大横厅和U型厨房采光。\n【太太】：这厨房动线和南向主卧我挺满意的，飘窗改书桌正好给孩子用，小区人车分流也干净。\n【先生】：户型确实不错，但8号楼东边离主路有点近会不会吵？而且总价780万加上税费，咱们首付260万月供压力稍微有点紧。\n【顾问】：哥您非常细心！8号楼装的是三玻两腔隔音窗，如果介意临路，我带您对比下小区中庭的5号楼11层，完全不临街而且这周有内部98折特批名额！',
    '【现场带看多角色剖析】太太高度认可125㎡厨房/采光/学区（支持派），先生顾虑8号楼东侧临路噪音与780万月供压力（关键卡点人）；已顺势切换中庭5号楼11层并抛出98折特批。',
    0, '', 0, 1,
    DATE_SUB(NOW(), INTERVAL 20 MINUTE)
FROM biz_re_opportunity o
WHERE o.tenant_id = 1 AND o.deleted = 0
ORDER BY o.id ASC
LIMIT 1;

INSERT INTO biz_re_call_record (
    tenant_id, external_call_id, source_channel, scene_type, opportunity_id, customer_name, customer_phone_masked,
    project_name, advisor_user_id, advisor_name, device_code, work_phone, direction, connect_status,
    duration_sec, valid_call, recording_url, transcript_text, ai_summary,
    risk_flag, risk_reason, dual_forwarded, auto_followup_written, started_at
)
SELECT
    o.tenant_id,
    'NEGOTIATION-DEMO-001',
    'APP_LOCAL_UPLOAD',
    'NEGOTIATION',
    o.id,
    o.title,
    '139****6688',
    '中海·寰宇未来',
    o.owner_user_id,
    COALESCE(NULLIF(o.owner_user_name, ''), '置业顾问'),
    'IMEI-863921058801',
    '13810086601',
    'OUTBOUND',
    'CONNECTED',
    315,
    1,
    '/api/public/real-estate/workphone/audio/1.wav',
    '【客户】：5号楼11层我们挺中意的，但折后758万能不能再少15万？或者把车位优惠包进去？今天我们没带够钱，要不先回去再对比下隔壁盘。\n【顾问】：这个价格确实已经是最低了，要不您先回去跟家里再商量商量，想好了随时微信告诉我。',
    '【案场谈单复盘预警】客户已明确中意5号楼11层并开始主动砍价（强成交信号！），但顾问面对“回去再商量”直接放行，未请案场经理切入谈价、未锁定可退小定或48小时二看时间！',
    0, '', 0, 1,
    DATE_SUB(NOW(), INTERVAL 10 MINUTE)
FROM biz_re_opportunity o
WHERE o.tenant_id = 1 AND o.deleted = 0
ORDER BY o.id ASC
LIMIT 1;
