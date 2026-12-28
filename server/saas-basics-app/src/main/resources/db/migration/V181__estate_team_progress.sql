-- A task, handover or response is never an order, payment or customer contact.
CREATE TABLE biz_re_team_progress (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    actor_id BIGINT NOT NULL,
    from_advisor BIGINT NOT NULL,
    to_advisor BIGINT NOT NULL,
    action_kind VARCHAR(20) NOT NULL,
    request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    note VARCHAR(300) NOT NULL,
    deadline DATETIME NULL,
    task_id BIGINT NULL,
    parent_id BIGINT NULL,
    source_version INT NOT NULL,
    plans INT NOT NULL DEFAULT 0,
    appointments INT NOT NULL DEFAULT 0,
    invitations INT NOT NULL DEFAULT 0,
    closed_cards INT NOT NULL DEFAULT 0,
    feedback_cards INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_re_team_action(tenant_id,actor_id,request_id),
    UNIQUE KEY uq_re_team_response(tenant_id,parent_id),
    KEY ix_re_team_customer(tenant_id,opportunity_id,id),
    KEY ix_re_team_queue(tenant_id,to_advisor,action_kind,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Earlier team workspaces had the pool permission but no pool on first use.
INSERT INTO biz_re_pool_config(tenant_id,pool_code,pool_name,scope_type,scope_ref_id)
SELECT w.local_tenant_id,'TEAM_SHARED','团队公海','STORE',d.id
FROM plat_workspace w
JOIN iam_department d ON d.tenant_id=w.local_tenant_id AND d.dept_code='ADVISORS'
  AND d.deleted=0 AND d.status='ENABLED'
WHERE w.kind='TEAM' AND NOT EXISTS (
    SELECT 1 FROM biz_re_pool_config p
    WHERE p.tenant_id=w.local_tenant_id AND (p.pool_code='TEAM_SHARED' OR
        (p.deleted=0 AND (p.scope_type='TENANT' OR (p.scope_type IN ('STORE','DEPT') AND p.scope_ref_id=d.id))))
);

-- The external channel gives the advisor a receipt reference. This is a
-- separate internal review log: it never creates a trade or a commission.
CREATE TABLE biz_re_team_evidence (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    actor_id BIGINT NOT NULL,
    submitter BIGINT NOT NULL,
    request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    action_kind VARCHAR(12) NOT NULL,
    parent_id BIGINT NULL,
    project_id BIGINT NOT NULL,
    project_name VARCHAR(128) NOT NULL,
    receipt_code VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    signed_on DATE NOT NULL,
    note VARCHAR(300) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_re_evidence_request(tenant_id,actor_id,request_id),
    UNIQUE KEY uq_re_evidence_transition(tenant_id,parent_id),
    KEY ix_re_evidence_receipt(tenant_id,project_id,receipt_code,id),
    KEY ix_re_evidence_customer(tenant_id,opportunity_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
