-- Each decision belongs to a tenant and opportunity. Public replies are resolved
-- only against an active grant and the submitting browser's server-side reference.
CREATE TABLE biz_re_advisor_event (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    opportunity_id BIGINT NOT NULL,
    actor_id BIGINT NOT NULL,
    kind VARCHAR(24) NOT NULL,
    topic VARCHAR(40) NOT NULL,
    detail VARCHAR(700) NOT NULL,
    facts JSON,
    unit_id BIGINT,
    parent_id BIGINT,
    deadline DATETIME,
    grant_id BIGINT,
    member_ref CHAR(36),
    request_ref CHAR(36),
    appointment_id BIGINT,
    action_key CHAR(36) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    UNIQUE KEY uq_re_advisor_once (tenant_id,actor_id,action_key),
    UNIQUE KEY uq_re_advisor_response (tenant_id,grant_id,request_ref,kind),
    KEY ix_re_advisor_timeline (tenant_id,opportunity_id,id),
    KEY ix_re_advisor_requests (tenant_id,kind,parent_id,id),
    KEY ix_re_advisor_member (tenant_id,grant_id,member_ref,kind,id)
);
