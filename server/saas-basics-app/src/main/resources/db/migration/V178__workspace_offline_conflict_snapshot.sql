-- Store the non-sensitive server state actually seen when the conflict was raised.
-- Never infer historical values for older drafts.
ALTER TABLE biz_re_offline_draft_conflict ADD COLUMN server_payload_json TEXT NULL AFTER local_payload_json;
