-- The sales model is independent of the original image, dossier and inventory.
CREATE TABLE biz_re_tour_profile (
    tenant_id BIGINT NOT NULL,
    project_id BIGINT NOT NULL,
    revision INT NOT NULL,
    profile_json JSON NOT NULL,
    updated_by BIGINT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (tenant_id, project_id)
);

-- Deliberate, advisor-confirmed presentation records. Never store destinations or personal travel traces.
CREATE TABLE biz_re_tour_session (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    project_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    advisor_id BIGINT NOT NULL,
    unit_id BIGINT NULL,
    rival_id BIGINT NULL,
    concern VARCHAR(24) NOT NULL,
    presented_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY ix_tour_period (tenant_id,project_id,presented_at),
    KEY ix_tour_contact (tenant_id,opportunity_id,project_id)
);

ALTER TABLE biz_re_share_grant ADD COLUMN include_tour TINYINT NOT NULL DEFAULT 0;
