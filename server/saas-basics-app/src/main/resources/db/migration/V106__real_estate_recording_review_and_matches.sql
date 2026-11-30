ALTER TABLE biz_re_visit_recording
    ADD COLUMN capture_key VARCHAR(72),
    ADD COLUMN consent_participants_json TEXT,
    ADD COLUMN audio_key_cipher VARCHAR(512),
    ADD COLUMN audio_mime VARCHAR(80),
    ADD COLUMN audio_digest CHAR(64),
    ADD COLUMN attempt_token VARCHAR(36),
    ADD COLUMN failure_note VARCHAR(200),
    ADD COLUMN confirmed_follow_up_id BIGINT,
    ADD UNIQUE KEY uk_re_capture_key (tenant_id, recorder_user_id, capture_key),
    ADD KEY idx_re_asr_queue (transcription_status, updated_at, id);

-- Historical transcripts were supplied by clients and have no verified ASR provenance.
UPDATE biz_re_visit_recording
SET transcription_status = 'LEGACY_REVIEW'
WHERE consent_withdrawn = 0 AND transcription_status IN ('PENDING','TRANSCRIBED','AUDIO_UPLOADED');
UPDATE biz_re_visit_recording SET transcript_segments_json = '[]'
WHERE JSON_VALID(transcript_segments_json)
  AND (JSON_SEARCH(transcript_segments_json, 'one', '现场录音已合规归档') IS NOT NULL
       OR JSON_SEARCH(transcript_segments_json, 'one', '现场合规录音上传完成') IS NOT NULL);

CREATE TABLE biz_re_recommendation_unit (
    tenant_id BIGINT NOT NULL,
    recommendation_id BIGINT NOT NULL,
    unit_id BIGINT NOT NULL,
    PRIMARY KEY (tenant_id, recommendation_id, unit_id),
    KEY idx_re_recommendation_unit_stock (tenant_id, unit_id, recommendation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO biz_re_recommendation_unit (tenant_id, recommendation_id, unit_id)
SELECT DISTINCT r.tenant_id, r.id, jt.unit_id
FROM biz_re_ai_recommendation r CROSS JOIN JSON_TABLE(
    IF(JSON_VALID(r.recommendations_json), r.recommendations_json, JSON_ARRAY()),
    '$[*]' COLUMNS (unit_id BIGINT PATH '$.unit.id' NULL ON EMPTY NULL ON ERROR)) AS jt
WHERE jt.unit_id IS NOT NULL;
