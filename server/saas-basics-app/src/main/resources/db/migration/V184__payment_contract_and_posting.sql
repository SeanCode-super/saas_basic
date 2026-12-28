-- Pre-V184 orders did not carry a verified purpose or currency. Preserve them
-- for reconciliation. Never infer those fields from free text or a webhook.
ALTER TABLE pay_order
    ADD COLUMN purpose VARCHAR(24) NULL,
    ADD COLUMN currency CHAR(3) NULL,
    ADD COLUMN duration_days INT UNSIGNED NULL,
    ADD COLUMN workspace_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD COLUMN quoted_seats INT UNSIGNED NULL,
    ADD COLUMN rate_version VARCHAR(32) NULL,
    ADD UNIQUE KEY uq_pay_merchant (tenant_id, order_no, (CASE WHEN purpose IS NOT NULL THEN 1 ELSE NULL END)),
    ADD CONSTRAINT ck_pay_intent CHECK (purpose IS NULL OR
        (currency IS NOT NULL AND rate_version IS NOT NULL AND amount > 0 AND duration_days IS NOT NULL AND
          ((purpose = 'SUBSCRIPTION' AND duration_days > 0) OR
           (purpose IN ('TOP_UP','PROPERTY_PAYMENT') AND duration_days = 0))));

-- A provider reference belongs to one payment, even after a refund. Reserve all
-- old references, including ambiguous historical rows, without rewriting them.
CREATE TABLE plat_pay_channel_claim (
    channel VARCHAR(32) NOT NULL,
    channel_trade_no VARCHAR(64) NOT NULL,
    tenant_id BIGINT UNSIGNED NULL,
    pay_trade_no VARCHAR(64) NULL,
    claimed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (channel, channel_trade_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
INSERT INTO plat_pay_channel_claim (channel, channel_trade_no)
SELECT DISTINCT channel, channel_trade_no FROM pay_order WHERE channel_trade_no IS NOT NULL AND channel_trade_no <> '';

-- Only the two approved pilot products are available for online quotation.
CREATE TABLE plat_pay_tariff (
    workspace_type VARCHAR(16) NOT NULL PRIMARY KEY,
    rate_version VARCHAR(32) NOT NULL,
    currency CHAR(3) NOT NULL,
    base_seats INT UNSIGNED NOT NULL,
    base_amount DECIMAL(12,2) NOT NULL,
    extra_seat_amount DECIMAL(12,2) NULL,
    duration_days INT UNSIGNED NOT NULL,
    CHECK (base_seats > 0 AND base_amount > 0 AND duration_days > 0),
    CHECK (extra_seat_amount IS NULL OR extra_seat_amount > 0)
) ENGINE=InnoDB;
INSERT INTO plat_pay_tariff VALUES
    ('PERSONAL','PILOT-1','CNY',1,99,NULL,30),
    ('TEAM','PILOT-1','CNY',5,399,59,30);

-- The posting is the idempotency key, not the outbox acknowledgement. Reversals
-- append a negative movement and retain the originally paid amount and dates.
CREATE TABLE plat_pay_posting (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tenant_id BIGINT UNSIGNED NOT NULL,
    pay_trade_no VARCHAR(64) NOT NULL,
    order_no VARCHAR(64) NOT NULL,
    purpose VARCHAR(24) NOT NULL,
    entry_type VARCHAR(12) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    currency CHAR(3) NOT NULL,
    duration_days INT NOT NULL,
    event_id VARCHAR(64) NOT NULL,
    state VARCHAR(16) NOT NULL,
    before_expire_at DATETIME(3) NULL,
    after_expire_at DATETIME(3) NULL,
    posted_at DATETIME(3) NOT NULL,
    UNIQUE KEY uq_pay_post_trade (tenant_id,pay_trade_no,entry_type),
    UNIQUE KEY uq_pay_post_order (tenant_id,order_no,entry_type),
    UNIQUE KEY uq_pay_post_event (event_id),
    KEY ix_pay_post_history (tenant_id,purpose,currency,id),
    CHECK (purpose IN ('SUBSCRIPTION','TOP_UP','PROPERTY_PAYMENT')),
    CHECK (state IN ('APPLIED','HELD')),
    CHECK ((entry_type='CREDIT' AND amount>0 AND duration_days>=0)
        OR (entry_type='REVERSAL' AND amount<0 AND duration_days<=0))
) ENGINE=InnoDB;

CREATE VIEW plat_pay_property_ledger AS
    SELECT * FROM plat_pay_posting WHERE purpose='PROPERTY_PAYMENT';
CREATE VIEW plat_pay_subscription_ledger AS
    SELECT * FROM plat_pay_posting WHERE purpose='SUBSCRIPTION';
CREATE VIEW plat_pay_prepaid_ledger AS
    SELECT * FROM plat_pay_posting WHERE purpose='TOP_UP';
