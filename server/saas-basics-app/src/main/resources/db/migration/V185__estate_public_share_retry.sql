-- Existing invitations retain their original tokens, recipients and consent records.
-- Separate keys for independent actions by the same advisor, scoped to their workspace.
ALTER TABLE biz_re_share_grant
    ADD COLUMN issue_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
    ADD COLUMN issue_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
    ADD COLUMN public_stock_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
    ADD UNIQUE KEY uk_re_share_issue (tenant_id,creator_user_id,issue_key);
