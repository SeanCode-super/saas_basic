ALTER TABLE biz_re_project
    ADD COLUMN dossier_json JSON NULL,
    ADD COLUMN sandtable_id BIGINT NULL;

ALTER TABLE biz_re_unit
    ADD COLUMN interior_area DECIMAL(10,2) NULL,
    ADD COLUMN shared_area DECIMAL(10,2) NULL,
    ADD COLUMN clear_height DECIMAL(6,2) NULL,
    ADD COLUMN registry_no VARCHAR(100) NULL,
    ADD COLUMN title_restriction VARCHAR(256) NULL;

CREATE TABLE biz_re_sandtable (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    project_id BIGINT NULL,
    created_by BIGINT NOT NULL,
    image_width INT NOT NULL,
    image_height INT NOT NULL,
    reference_jpeg MEDIUMBLOB NOT NULL,
    nodes_json JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_re_sandtable_scope (tenant_id, id),
    KEY idx_re_sandtable_drafts (project_id, created_at),
    KEY idx_re_sandtable_project (tenant_id, project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
