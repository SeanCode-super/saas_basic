package com.saasbasics.platform.modules.integration.service;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.integration.entity.PayOrderEntity;
import java.math.BigDecimal;
import java.time.Instant;

/** Parsed only after verifying the original bytes. Never use JSON coercion for money or identities. */
record PayNotice(long tenantId, String orderNo, String payTradeNo, String channelTradeNo, String channel,
                 BigDecimal amount, String currency, String purpose, String status, String refundNo) {
    private static final ObjectMapper JSON = new ObjectMapper()
            .enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);

    static PayNotice parse(String channel, String body, String timestamp) {
        try {
            if (timestamp == null || !timestamp.matches("[0-9]{10}") ||
                    Math.abs(Instant.now().getEpochSecond() - Long.parseLong(timestamp)) > 300) {
                throw new BizException("PAY_NOTIFY_TIMESTAMP", "回调签名已过期，请重新签发");
            }
            JsonNode node = JSON.readTree(body);
            JsonNode tenant = node.path("tenantId");
            if (!tenant.isIntegralNumber() || !tenant.canConvertToLong() || tenant.longValue() <= 0) throw invalid();
            String status = required(node, "status");
            boolean refund = "REFUNDED".equals(status);
            if (!refund && !"SUCCESS".equals(status)) throw invalid();
            if (node.has("channel") && !channel.equals(required(node, "channel"))) throw invalid();
            String order = identifier(node, "orderNo", "out_trade_no");
            String provider = identifier(node, "channelTradeNo", "transaction_id");
            String trade = node.has("payTradeNo") ? identifier(node, "payTradeNo", null) : null;
            // A shared gateway secret must bind the path and the gateway order in the signed body.
            if (!"MOCK_SANDBOX".equals(channel) && (trade == null || !node.has("channel"))) throw invalid();
            BigDecimal amount = money(node.path("amount"));
            if (node.has("refundAmount") && (!refund || amount.compareTo(money(node.path("refundAmount"))) != 0))
                throw invalid();
            if (!refund && node.has("refundNo")) throw invalid();
            return new PayNotice(tenant.longValue(), order, trade, provider, channel, amount,
                    required(node, "currency"), required(node, "purpose"), status,
                    refund ? identifier(node, "refundNo", null) : null);
        } catch (BizException e) {
            throw e;
        } catch (Exception e) {
            throw invalid();
        }
    }

    void check(PayOrderEntity order) {
        if (order.getTenantId() != tenantId || !orderNo.equals(order.getOrderNo())
                || (payTradeNo != null && !payTradeNo.equals(order.getPayTradeNo()))
                || !channel.equals(order.getChannel()) || !purpose.equals(order.getPurpose())
                || !currency.equals(order.getCurrency()) || amount.compareTo(order.getAmount()) != 0
                || (order.getChannelTradeNo() != null && !channelTradeNo.equals(order.getChannelTradeNo()))) {
            throw new BizException("PAY_NOTIFY_MISMATCH", "支付通知与原订单不符");
        }
    }

    private static String required(JsonNode node, String key) {
        JsonNode value = node.path(key);
        if (!value.isTextual() || value.textValue().isBlank()) throw invalid();
        return value.textValue();
    }

    private static String identifier(JsonNode node, String key, String alias) {
        String value = required(node, node.has(key) || alias == null ? key : alias);
        if (alias != null && node.has(alias) && !value.equals(required(node, alias))) throw invalid();
        if (!value.matches("[a-zA-Z0-9._:-]{1,64}")) throw invalid();
        return value;
    }

    private static BigDecimal money(JsonNode value) {
        if (value.isNumber()) {
            BigDecimal amount = value.decimalValue();
            if (amount.signum() <= 0 || amount.scale() > 2 || amount.precision() - amount.scale() > 10) throw invalid();
            return amount;
        }
        if (!value.isTextual()) throw invalid();
        String raw = value.asText();
        if (!raw.matches("[0-9]{1,10}(\\.[0-9]{1,2})?")) throw invalid();
        BigDecimal amount = new BigDecimal(raw);
        if (amount.signum() <= 0) throw invalid();
        return amount;
    }

    private static BizException invalid() {
        return new BizException("PAY_NOTIFY_INVALID", "回调缺少有效的订单、金额、币种、用途、支付状态或流水");
    }
}
