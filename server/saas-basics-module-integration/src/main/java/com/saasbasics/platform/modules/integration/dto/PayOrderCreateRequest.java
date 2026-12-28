package com.saasbasics.platform.modules.integration.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

/** Order intent. The public contract always specifies a purpose and currency. */
public record PayOrderCreateRequest(
        @NotBlank String orderNo,
        @NotNull @DecimalMin("0.01") BigDecimal amount,
        @NotBlank String channel,
        String subject,
        String returnUrl,
        @NotBlank String purpose,
        @NotBlank String currency,
        @JsonIgnore boolean internalSandbox
) {
    public PayOrderCreateRequest(String orderNo, BigDecimal amount, String channel, String subject,
                                 String returnUrl, String purpose, String currency) {
        this(orderNo, amount, channel, subject, returnUrl, purpose, currency, false);
    }

    /**
     * Legacy in-process sandbox orders have no external checkout. Keep the
     * original three contracts separate from public, server-priced orders.
     * Neither HTTP nor a callback can opt into this constructor.
     */
    @Deprecated
    public PayOrderCreateRequest(String orderNo, BigDecimal amount, String channel, String subject, String returnUrl) {
        this(orderNo, amount, channel, subject, returnUrl, switch (subject == null ? "" : subject) {
            case "软件订阅续费" -> "SUBSCRIPTION";
            case "预付余额充值" -> "TOP_UP";
            case "购房款" -> "PROPERTY_PAYMENT";
            default -> null;
        }, "CNY", true);
    }
}
