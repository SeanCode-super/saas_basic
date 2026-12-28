package com.saasbasics.platform.modules.integration.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.integration.dto.PayOrderCreateRequest;
import com.saasbasics.platform.modules.integration.dto.PayOrderResponse;
import com.saasbasics.platform.modules.integration.dto.PaySubscriptionQuote;
import com.saasbasics.platform.modules.integration.entity.PayOrderEntity;
import com.saasbasics.platform.modules.integration.entity.PayRefundEntity;
import com.saasbasics.platform.modules.integration.mapper.PayOrderMapper;
import com.saasbasics.platform.modules.integration.mapper.PayOrderMapper.Account;
import com.saasbasics.platform.modules.integration.mapper.PayRefundMapper;
import com.saasbasics.platform.outbox.PlatformOutboxService;
import java.math.BigDecimal;
import java.net.URI;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(rollbackFor = Exception.class)
public class PayCenterService {
    private static final String SANDBOX = "MOCK_SANDBOX";
    private static final String LEGACY = "INTERNAL-SANDBOX";
    private static final Set<String> CHANNELS = Set.of(SANDBOX, "WECHAT", "ALIPAY");
    private static final Set<String> PURPOSES = Set.of("SUBSCRIPTION", "PROPERTY_PAYMENT", "TOP_UP");
    private final ObjectProvider<PayOrderMapper> orders;
    private final ObjectProvider<PayRefundMapper> refunds;
    private final ObjectProvider<PlatformOutboxService> events;
    private final ObjectProvider<PayChannelVerifier> verifiers;
    private final ObjectProvider<Environment> environments;

    @Autowired
    public PayCenterService(ObjectProvider<PayOrderMapper> orders, ObjectProvider<PayRefundMapper> refunds,
                            ObjectProvider<PlatformOutboxService> events, ObjectProvider<PayChannelVerifier> verifiers,
                            ObjectProvider<Environment> environments) {
        this.orders = orders;
        this.refunds = refunds;
        this.events = events;
        this.verifiers = verifiers;
        this.environments = environments;
    }

    public PaySubscriptionQuote subscriptionQuote(Long tenant) {
        return quote(authorize(tenant, "create", false));
    }

    public BigDecimal prepaidBalance(Long tenant, String currency) {
        authorize(tenant, "query", false);
        requireCurrency(currency);
        return orders.getObject().prepaidBalance(tenant, currency);
    }

    private PaySubscriptionQuote quote(Account account) {
        if (account.rateVersion() == null || account.seats() == null || account.baseSeats() == null
                || !("PERSONAL".equals(account.kind()) || "TEAM".equals(account.kind()))
                || account.seats() < account.baseSeats()
                || (account.seats() > account.baseSeats() && account.seatAmount() == null)) {
            throw new BizException("PAY_QUOTE_UNAVAILABLE", "当前空间没有适用的订阅报价，请核对套餐与席位");
        }
        BigDecimal total = account.baseAmount();
        int extra = account.seats() - account.baseSeats();
        if (extra > 0) total = total.add(account.seatAmount().multiply(BigDecimal.valueOf(extra)));
        return new PaySubscriptionQuote(total, account.currency(), account.durationDays(), account.seats(),
                account.kind(), availableChannels());
    }

    public PayOrderResponse createPayOrder(Long tenant, PayOrderCreateRequest request) {
        boolean internal = request.internalSandbox();
        String purpose = request.purpose();
        String channel = request.channel();
        String number = request.orderNo();
        if (purpose == null || !PURPOSES.contains(purpose) || channel == null || !CHANNELS.contains(channel)
                || number == null || !number.matches("[a-zA-Z0-9_-]{1,60}")
                || (request.subject() != null && request.subject().length() > 128)) {
            throw new BizException("PAY_ORDER_INVALID", "请核对订单号、支付渠道、用途及摘要");
        }
        requireCurrency(request.currency());
        BigDecimal amount = request.amount();
        if (amount == null || amount.signum() <= 0 || amount.scale() > 2 || amount.precision() - amount.scale() > 10) {
            throw new BizException("INVALID_PAY_AMOUNT", "请输入有效金额，最多保留两位小数");
        }
        if (internal && (!SANDBOX.equals(channel) || production() || !hasSigningKey(channel))) throw unavailable();
        Account account = authorize(tenant, "create", internal);
        if (account.expired() && !"SUBSCRIPTION".equals(purpose)) throw forbidden();
        if ("PROPERTY_PAYMENT".equals(purpose) && !internal) {
            AuthPrincipal actor = AuthContext.requirePrincipal();
            if (!permitted(actor, "biz_real_estate:cashier") || actor.isPlatformTenant()) throw forbidden();
        }
        PayOrderMapper mapper = orders.getObject();
        PayOrderEntity previous = find(tenant, number, false);
        if (previous != null) {
            if (previous.getAmount().compareTo(amount) != 0 || !channel.equals(previous.getChannel())
                    || !purpose.equals(previous.getPurpose()) || !request.currency().equals(previous.getCurrency())
                    || !Objects.equals(previous.getSubject(), request.subject())
                    || internal != LEGACY.equals(previous.getRateVersion())) {
                throw new BizException("PAY_ORDER_CONFLICT", "订单号已用于其他支付请求，请核对原单");
            }
            return response(previous);
        }

        int days = 0;
        String rate = internal ? LEGACY : "DIRECT-1";
        if ("SUBSCRIPTION".equals(purpose)) {
            if (internal) {
                days = 30;
            } else {
                PaySubscriptionQuote price = quote(account);
                if (!price.currency().equals(request.currency()) || amount.compareTo(price.amount()) != 0) {
                    throw new BizException("PAY_QUOTE_CHANGED", "订阅金额与当前报价不符，请重新确认");
                }
                days = price.durationDays();
                rate = account.rateVersion();
            }
        }
        if (!internal && !availableChannels().contains(channel)) throw unavailable();
        PayOrderEntity order = new PayOrderEntity();
        order.setTenantId(tenant);
        order.setPayTradeNo("PAY" + UUID.randomUUID().toString().replace("-", ""));
        order.setOrderNo(number);
        order.setAmount(amount);
        order.setChannel(channel);
        order.setStatus("PENDING");
        order.setSubject(request.subject());
        order.setPurpose(purpose);
        order.setCurrency(request.currency());
        order.setDurationDays(days);
        order.setRateVersion(rate);
        order.setWorkspaceId(account.workspaceId());
        order.setQuotedSeats(account.seats());
        if (!SANDBOX.equals(channel)) order.setPayUrl(checkout(channel) + "?payTradeNo=" + order.getPayTradeNo());
        order.setExpireAt(mapper.databaseTime().plusMinutes(30));
        if (mapper.insert(order) != 1) throw conflict();
        return response(order);
    }

    public PayOrderResponse getOrderStatus(String number) {
        long tenant = TenantAccessContextHolder.requiredTenantId();
        authorize(tenant, "query", false);
        return response(required(tenant, number, true));
    }

    public List<PayOrderResponse> listRecentOrders(Long tenant) {
        authorize(tenant, "query", false);
        var now = orders.getObject().databaseTime();
        return orders.getObject().selectList(new LambdaQueryWrapper<PayOrderEntity>()
                .eq(PayOrderEntity::getTenantId, tenant)
                .orderByDesc(PayOrderEntity::getId).last("LIMIT 50")).stream().map(order -> response(order, now)).toList();
    }

    public PayOrderResponse mockPaySuccess(String number) {
        if (production()) throw new BizException("MOCK_PAY_DISABLED_IN_PROD", "生产环境禁止模拟支付");
        if (!sandboxEnabled()) throw unavailable();
        long tenant = TenantAccessContextHolder.requiredTenantId();
        authorize(tenant, "create", false);
        PayOrderEntity order = required(tenant, number, true);
        if (!SANDBOX.equals(order.getChannel()) || LEGACY.equals(order.getRateVersion())) throw unavailable();
        return settle(order, "MOCK-" + order.getPayTradeNo());
    }

    public PayOrderResponse handleVerifiedWebhook(String channel, String rawBody, String signature, String timestamp) {
        if (channel == null || !CHANNELS.contains(channel) || (SANDBOX.equals(channel) && production())
                || !hasSigningKey(channel)) throw unavailable();
        verifiers.getObject().verifyOrThrow(channel, rawBody, signature, timestamp);
        PayNotice notice = PayNotice.parse(channel, rawBody, timestamp);
        // The gateway supplies no user token. Only a verified body may select a tenant,
        // and all subsequent statements run with normal tenant filtering enabled.
        try (var ignored = TenantAccessContextHolder.openTenant(notice.tenantId(), "payment-" + notice.tenantId(), 0L)) {
            lockAccount(notice.tenantId());
            PayOrderEntity order = required(notice.tenantId(), notice.orderNo(), false);
            notice.check(order);
            if (SANDBOX.equals(channel) && !sandboxEnabled() && !LEGACY.equals(order.getRateVersion())) throw unavailable();
            if ("REFUNDED".equals(notice.status())) return reverse(order, notice.refundNo(), "渠道全额退款");
            return settle(order, notice.channelTradeNo());
        }
    }

    private PayOrderResponse settle(PayOrderEntity order, String reference) {
        if ("SUCCESS".equals(order.getStatus())) {
            if (!reference.equals(order.getChannelTradeNo())) throw conflict();
            return response(order);
        }
        if (!"PENDING".equals(order.getStatus()) || order.getChannelTradeNo() != null
                || order.getPurpose() == null || order.getRateVersion() == null) throw conflict();
        var mapper = orders.getObject();
        LocalDateTime now = mapper.databaseTime();
        if (order.getExpireAt() == null || !order.getExpireAt().isAfter(now)) {
            throw new BizException("PAY_ORDER_EXPIRED", "支付单已超时，请先核对渠道流水");
        }
        try {
            if (mapper.claimChannelTrade(order, reference) != 1) throw conflict();
        } catch (DuplicateKeyException e) {
            throw new BizException("PAY_REFERENCE_REUSED", "该渠道流水已关联其他订单");
        }
        if (mapper.markPaid(order, reference, now) != 1) throw conflict();
        order.setStatus("SUCCESS");
        order.setSuccessAt(now);
        order.setChannelTradeNo(reference);
        publish(order, null);
        return response(order);
    }

    public PayOrderResponse refundOrder(String number, BigDecimal refundAmount, String reason) {
        long tenant = TenantAccessContextHolder.requiredTenantId();
        authorize(tenant, "refund", true);
        PayOrderEntity order = required(tenant, number, true);
        if (!SANDBOX.equals(order.getChannel()) || production()
                || (!sandboxEnabled() && !LEGACY.equals(order.getRateVersion()))) {
            throw new BizException("PAY_REFUND_VERIFICATION_REQUIRED", "请在支付渠道完成退款，等待退款通知核验");
        }
        if (refundAmount != null && refundAmount.compareTo(order.getAmount()) != 0) {
            throw new BizException("INVALID_REFUND_AMOUNT", "仅支持原单全额退款");
        }
        return reverse(order, "REF-" + order.getPayTradeNo(), reason);
    }

    private PayOrderResponse reverse(PayOrderEntity order, String refundNo, String reason) {
        if ("REFUNDED".equals(order.getStatus())) {
            var original = refunds.getObject().selectOne(new LambdaQueryWrapper<PayRefundEntity>()
                    .eq(PayRefundEntity::getTenantId, order.getTenantId())
                    .eq(PayRefundEntity::getPayTradeNo, order.getPayTradeNo())
                    .eq(PayRefundEntity::getStatus, "SUCCESS"));
            if (original == null || !refundNo.equals(original.getRefundNo())) throw conflict();
            return response(order);
        }
        if (!"SUCCESS".equals(order.getStatus()) || order.getChannelTradeNo() == null || order.getPurpose() == null)
            throw conflict();
        var refund = new PayRefundEntity();
        refund.setTenantId(order.getTenantId());
        refund.setRefundNo(refundNo);
        refund.setPayTradeNo(order.getPayTradeNo());
        refund.setRefundAmount(order.getAmount());
        refund.setReason(reason);
        refund.setStatus("SUCCESS");
        if (refunds.getObject().insert(refund) != 1 || orders.getObject().markRefunded(order) != 1) throw conflict();
        order.setStatus("REFUNDED");
        publish(order, refundNo);
        return response(order);
    }

    private void publish(PayOrderEntity order, String refundNo) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("payTradeNo", order.getPayTradeNo());
        payload.put("orderNo", order.getOrderNo());
        payload.put("tenantId", order.getTenantId());
        payload.put("amount", order.getAmount().toPlainString());
        payload.put("channel", order.getChannel());
        payload.put("channelTradeNo", order.getChannelTradeNo());
        payload.put("currency", order.getCurrency());
        payload.put("purpose", order.getPurpose());
        payload.put("durationDays", order.getDurationDays());
        if (refundNo != null) payload.put("refundNo", refundNo);
        var outbox = events.getObject();
        String id = outbox.enqueue(refundNo == null ? "PAY_ORDER_SUCCEEDED" : "PAY_ORDER_REFUNDED",
                "PAY_ORDER", order.getOrderNo(), order.getTenantId(), payload);
        outbox.dispatchEnqueuedEvent(id);
    }

    private Account authorize(Long tenant, String action, boolean allowSystem) {
        if (!TenantAccessContextHolder.requiredTenantId().equals(tenant)) throw forbidden();
        var actor = AuthContext.get();
        Long actorId = TenantAccessContextHolder.current().actorId();
        boolean system = allowSystem && actor == null && Long.valueOf(0L).equals(actorId);
        if (!system && (actor == null || !tenant.equals(actor.tenantId()) || !Objects.equals(actorId, actor.userId())))
            throw forbidden();
        Account account = lockAccount(tenant);
        if (!Set.of("ACTIVE", "ENABLED", "TRIAL").contains(account.status())) throw forbidden();
        if (system) return account;
        if ("PERSONAL".equals(account.kind()) || "TEAM".equals(account.kind())) {
            if (orders.getObject().lockFounder(tenant, actorId) == null) throw forbidden();
        } else if (!permitted(actor, "integration:pay:" + action)) {
            throw forbidden();
        }
        return account;
    }

    private Account lockAccount(long tenant) {
        var result = orders.getObject().lockAccount(tenant);
        if (result == null) throw forbidden();
        return result;
    }

    private boolean permitted(AuthPrincipal actor, String permission) {
        return actor.isSuperAdmin() || (actor.permissions() != null && actor.permissions().contains(permission));
    }

    private PayOrderEntity required(long tenant, String key, boolean allowTradeNo) {
        var result = find(tenant, key, allowTradeNo);
        if (result == null) throw new BizException("PAY_ORDER_NOT_FOUND", "未找到该支付订单");
        return result;
    }

    private PayOrderEntity find(long tenant, String key, boolean allowTradeNo) {
        if (key == null || key.isBlank()) throw conflict();
        var matches = orders.getObject().lockOrder(tenant, key, allowTradeNo);
        if (matches.isEmpty()) return null;
        if (matches.size() != 1) throw conflict();
        var order = matches.getFirst();
        if (!Integer.valueOf(0).equals(order.getDeleted()) || order.getTenantId() != tenant
                || !(key.equals(order.getOrderNo()) || (allowTradeNo && key.equals(order.getPayTradeNo()))))
            throw conflict();
        return order;
    }

    private PayOrderResponse response(PayOrderEntity order) {
        return response(order, orders.getObject().databaseTime());
    }

    private PayOrderResponse response(PayOrderEntity order, LocalDateTime now) {
        boolean pending = "PENDING".equals(order.getStatus());
        boolean payable = pending && order.getExpireAt() != null && order.getExpireAt().isAfter(now);
        return new PayOrderResponse(order.getPayTradeNo(), order.getOrderNo(), order.getAmount(), order.getChannel(),
                pending && !payable ? "EXPIRED" : order.getStatus(), payable ? order.getPayUrl() : null,
                payable ? order.getQrCodeUrl() : null, order.getExpireAt(), order.getSuccessAt(),
                order.getPurpose(), order.getCurrency(), order.getDurationDays());
    }

    private List<String> availableChannels() {
        var available = new ArrayList<String>();
        for (String channel : List.of("WECHAT", "ALIPAY")) {
            if (hasSigningKey(channel) && checkout(channel) != null) available.add(channel);
        }
        if (sandboxEnabled()) available.add(SANDBOX);
        return List.copyOf(available);
    }

    private boolean production() {
        return environments.getObject().acceptsProfiles(Profiles.of("prod", "production"));
    }

    private boolean sandboxEnabled() {
        return !production() && environments.getObject().getProperty("saas.pay.sandbox-enabled", Boolean.class, false);
    }

    private boolean hasSigningKey(String channel) {
        var env = environments.getObject();
        return !env.getProperty("saas.pay.webhook-secret", "").isBlank()
                || !env.getProperty("saas.pay." + channel.toLowerCase(Locale.ROOT) + ".public-key", "").isBlank();
    }

    private String checkout(String channel) {
        String raw = environments.getObject().getProperty("saas.pay." + channel.toLowerCase(Locale.ROOT) + ".checkout-url", "");
        try {
            URI uri = URI.create(raw);
            return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null
                    && uri.getQuery() == null && uri.getFragment() == null ? raw : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private void requireCurrency(String currency) {
        if (!"CNY".equals(currency)) throw new BizException("PAY_CURRENCY_UNSUPPORTED", "当前收款协议不支持该币种");
    }

    private BizException unavailable() {
        return new BizException("PAY_CHANNEL_UNAVAILABLE", "支付渠道未启用或缺少验签配置");
    }

    private BizException conflict() {
        return new BizException("PAY_ORDER_CONFLICT", "订单状态或流水冲突，请核对原单");
    }

    private BizException forbidden() {
        return new BizException("PAY_FORBIDDEN", "当前身份无权处理该空间的支付");
    }
}
