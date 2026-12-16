-- V140__real_estate_project_filing_contact.sql
-- 在售项目新增「报备人」与「报备人联系方式」字段
ALTER TABLE biz_re_project
    ADD COLUMN filing_contact_name VARCHAR(64) NULL COMMENT '报备人' AFTER agency_name,
    ADD COLUMN filing_contact_phone VARCHAR(40) NULL COMMENT '报备人联系方式' AFTER filing_contact_name;
