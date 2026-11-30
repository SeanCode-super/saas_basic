-- Keep corrections and redress as new evidence rows. Protect existing tenant and actor attribution.
CREATE TRIGGER re_audit_block_update BEFORE UPDATE ON biz_re_audit_log
 FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Real estate audit entries are append-only';
CREATE TRIGGER re_audit_block_delete BEFORE DELETE ON biz_re_audit_log
 FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Real estate audit entries are append-only';
