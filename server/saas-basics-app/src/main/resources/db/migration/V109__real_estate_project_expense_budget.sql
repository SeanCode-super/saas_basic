CREATE TABLE biz_re_project_expense_budget (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT NOT NULL,
    project_id BIGINT NOT NULL,
    period_month CHAR(7) NOT NULL,
    currency VARCHAR(8) NOT NULL,
    legal_entity VARCHAR(128) NOT NULL,
    authorized_amount DECIMAL(16,2) NOT NULL,
    approved_by BIGINT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_re_budget_period (tenant_id,project_id,period_month,currency)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
