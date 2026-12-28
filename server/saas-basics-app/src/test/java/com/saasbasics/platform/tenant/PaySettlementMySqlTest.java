package com.saasbasics.platform.tenant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.iam.dto.AuthLoginRequest;
import com.saasbasics.platform.modules.iam.dto.AuthLoginResponse;
import com.saasbasics.platform.modules.iam.dto.WorkspaceDtos.Activate;
import com.saasbasics.platform.modules.iam.dto.WorkspaceDtos.Issue;
import com.saasbasics.platform.modules.iam.filter.AuthContextFilter;
import com.saasbasics.platform.modules.iam.service.AuthService;
import com.saasbasics.platform.modules.iam.service.WorkspaceService;
import com.saasbasics.platform.modules.integration.dto.PayOrderCreateRequest;
import com.saasbasics.platform.modules.integration.dto.PayOrderResponse;
import com.saasbasics.platform.modules.integration.service.PayCenterService;
import com.saasbasics.platform.modules.integration.service.PayChannelVerifier;
import com.saasbasics.platform.modules.tenant.service.PaySuccessOutboxHandler;
import com.saasbasics.platform.outbox.OutboxEventPayload;
import com.saasbasics.platform.outbox.PlatformOutboxService;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(classes = SaasBasicsApplication.class)
@Testcontainers(disabledWithoutDocker = true)
class PaySettlementMySqlTest {
    @Container
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics").withUsername("root").withPassword("root");

    static final String KEY = UUID.randomUUID().toString();
    static final String CHANNEL = "MOCK_SANDBOX";

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
        registry.add("saas.pay.webhook-secret", () -> KEY);
        registry.add("saas.pay.sandbox-enabled", () -> true);
    }

    @Autowired PayCenterService pay;
    @Autowired PaySuccessOutboxHandler consumer;
    @Autowired PlatformOutboxService outbox;
    @Autowired AuthService auth;
    @Autowired AuthContextFilter authFilter;
    @Autowired WorkspaceService spaces;
    @Autowired WebApplicationContext web;
    @Autowired JdbcTemplate db;
    @Autowired ObjectMapper json;

    private String id() { return UUID.randomUUID().toString(); }
    private long tenant(AuthLoginResponse user) { return user.currentUser().tenantId(); }
    private <T> T as(AuthLoginResponse user, Supplier<T> action) {
        var actor = auth.resolvePrincipal(user.accessToken());
        assertThat(actor).isNotNull();
        try (var ignored = TenantAccessContextHolder.openAuthenticated(actor)) {
            AuthContext.set(actor);
            return action.get();
        } finally { AuthContext.clear(); }
    }
    private AuthLoginResponse workspace(String kind) {
        var issuer = auth.issueSessionForVerifiedUser(1L, 1L, "PASSKEY", "127.0.0.1", "payment-tests");
        String code = as(issuer, () -> spaces.issue(new Issue(kind, id())).code());
        String suffix = id().substring(0, 8);
        var req = new Activate(code, kind, "订阅验证" + suffix, "pay" + suffix, "Aa!9" + suffix + "x", id());
        var hint = spaces.activate(req);
        return auth.login(new AuthLoginRequest(hint.tenantCode(), null, null, null, null, null,
                hint.username(), req.password()), "127.0.0.1", "payment-tests");
    }
    private LocalDateTime expiry(long tenant) {
        return db.queryForObject("SELECT expire_at FROM plat_tenant WHERE id=?", LocalDateTime.class, tenant);
    }
    private int count(String query, Object... args) { return db.queryForObject(query, Integer.class, args); }
    private PayOrderCreateRequest intent(String order, String amount, String purpose) {
        return new PayOrderCreateRequest(order, new BigDecimal(amount), CHANNEL, "任意摘要", null, purpose, "CNY");
    }
    private PayOrderResponse create(AuthLoginResponse actor, String amount, String purpose) {
        return as(actor, () -> pay.createPayOrder(tenant(actor), intent(id(), amount, purpose)));
    }
    private JsonNode postOrder(AuthLoginResponse user, String orderNo, String amount, String purpose) throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(web).addFilters(authFilter).build();
        String data = """
                {"orderNo":"%s","amount":%s,"channel":"MOCK_SANDBOX","subject":"软件订阅续费",
                "purpose":"%s","currency":"CNY","internalSandbox":true,"durationDays":999,"tenantId":1}
                """.formatted(orderNo, amount, purpose);
        var res = mvc.perform(post("/api/pay/create-order").header("Authorization", "Bearer " + user.accessToken())
                .contentType("application/json;charset=UTF-8").content(data)).andReturn().getResponse();
        return json.readTree(res.getContentAsByteArray());
    }
    private PayOrderResponse deliver(long tenant, PayOrderResponse order, String trade, Map<String, Object> changes) {
        var body = json.createObjectNode();
        body.put("tenantId", tenant);
        body.put("orderNo", order.orderNo());
        body.put("payTradeNo", order.payTradeNo());
        body.put("channelTradeNo", trade);
        body.put("amount", order.amount());
        body.put("purpose", order.purpose());
        body.put("channel", order.channel());
        body.put("currency", order.currency());
        body.put("status", "SUCCESS");
        changes.forEach((field, value) -> body.set(field, json.valueToTree(value)));
        String stamp = String.valueOf(Instant.now().getEpochSecond());
        String signature = PayChannelVerifier.hmacSha256Hex(KEY, stamp + "." + body);
        return pay.handleVerifiedWebhook(CHANNEL, body.toString(), signature, stamp);
    }

    @Test void publicOrderCannotSelectLegacyContractOrGrantExtraDaysAndRetriesReuseOrder() throws Exception {
        var person = workspace("PERSONAL");
        long tenant = tenant(person);
        var quote = as(person, () -> pay.subscriptionQuote(tenant));
        assertThat(quote.amount()).isEqualByComparingTo("99");
        assertThat(quote.availableChannels()).containsExactly(CHANNEL);
        String key = id();
        assertThat(postOrder(person, key, "0.01", "SUBSCRIPTION").path("success").asBoolean()).isFalse();
        assertThat(postOrder(person, key, "79", "SUBSCRIPTION").path("success").asBoolean()).isFalse();
        assertThat(count("SELECT COUNT(*) FROM pay_order WHERE tenant_id=?", tenant)).isZero();
        var ok = postOrder(person, key, "99", "SUBSCRIPTION");
        assertThat(ok.path("success").asBoolean()).as(ok.toString()).isTrue();
        assertThat(ok.at("/data/durationDays").intValue()).isEqualTo(30);
        assertThat(postOrder(person, key, "99", "SUBSCRIPTION").at("/data/payTradeNo"))
                .isEqualTo(ok.at("/data/payTradeNo"));
        assertThat(postOrder(person, key, "99", "TOP_UP").path("success").asBoolean()).isFalse();
        assertThat(count("SELECT COUNT(*) FROM pay_order WHERE tenant_id=? AND rate_version='PILOT-1'", tenant)).isOne();
        var prior = expiry(tenant);
        assertThat(as(person, () -> pay.mockPaySuccess(key)).status()).isEqualTo("SUCCESS");
        assertThat(expiry(tenant)).isEqualTo(prior.plusDays(30));
        assertThat(auth.resolvePrincipal(person.accessToken())).isNull();
    }

    @Test void staleOrderCannotReturnCheckoutLinksOrCreateAnotherChargeOnRetry() {
        var person = workspace("PERSONAL");
        long tenant = tenant(person);
        var prior = expiry(tenant);
        var order = create(person, "99", "SUBSCRIPTION");
        db.update("UPDATE pay_order SET expire_at=NOW(3),pay_url='https://example.invalid/pay',qr_code_url='stale' WHERE tenant_id=? AND order_no=?",
                tenant, order.orderNo());
        var retry = as(person, () -> pay.createPayOrder(tenant, intent(order.orderNo(), "99", "SUBSCRIPTION")));
        assertThat(retry.status()).isEqualTo("EXPIRED");
        assertThat(retry.payUrl()).isNull();
        assertThat(retry.qrCodeUrl()).isNull();
        assertThat(as(person, () -> pay.getOrderStatus(order.orderNo()))).isEqualTo(retry);
        assertThat(as(person, () -> pay.listRecentOrders(tenant))).containsExactly(retry);
        assertThatThrownBy(() -> as(person, () -> pay.mockPaySuccess(order.orderNo()))).isInstanceOf(BizException.class);
        assertThat(count("SELECT COUNT(*) FROM pay_order WHERE tenant_id=?", tenant)).isOne();
        assertThat(count("SELECT COUNT(*) FROM plat_tenant_bill WHERE tenant_id=?", tenant)).isZero();
        assertThat(expiry(tenant)).isEqualTo(prior);
    }

    @Test void expiredFounderMayRenewButCannotUseTheSamePostForCreditOrHousing() throws Exception {
        var original = workspace("PERSONAL");
        long tenant = tenant(original);
        db.update("UPDATE plat_tenant SET expire_at=DATE_SUB(NOW(3), INTERVAL 1 DAY) WHERE id=?", tenant);
        var expired = auth.issueSessionForVerifiedUser(tenant, original.currentUser().userId(), "PASSKEY",
                "127.0.0.1", "payment-tests");
        assertThat(postOrder(expired, id(), "99", "TOP_UP").path("success").asBoolean()).isFalse();
        assertThat(postOrder(expired, id(), "99", "PROPERTY_PAYMENT").path("success").asBoolean()).isFalse();
        String key = id();
        assertThat(postOrder(expired, key, "99", "SUBSCRIPTION").path("success").asBoolean()).isTrue();
        var order = as(expired, () -> pay.getOrderStatus(key));
        var settled = deliver(tenant, order, id(), Map.of());
        assertThat(expiry(tenant)).isEqualTo(settled.successAt().plusDays(30));
        assertThat(count("SELECT COUNT(*) FROM pay_order WHERE tenant_id=?", tenant)).isOne();
    }

    @Test void refundReplayAcrossExpiryUsesRecordedPaymentTimeEvenIfPostingWasDelayed() {
        var person = workspace("PERSONAL");
        long tenant = tenant(person);
        var first = create(person, "99", "SUBSCRIPTION");
        var later = create(person, "99", "SUBSCRIPTION");
        db.update("UPDATE plat_tenant SET expire_at=DATE_SUB(NOW(3), INTERVAL 1 DAY) WHERE id=?", tenant);
        String a = id();
        deliver(tenant, first, a, Map.of());
        // Keep the order and tenant locks held during the second callback. The
        // payment timestamp is fixed before the insert and the posting reads NOW(3) afterwards.
        db.execute("CREATE TRIGGER pay_delay BEFORE INSERT ON plat_outbox_event FOR EACH ROW SET @pay_delay=SLEEP(0.1)");
        PayOrderResponse paid;
        try {
            paid = deliver(tenant, later, id(), Map.of());
        } finally { db.execute("DROP TRIGGER pay_delay"); }
        assertThat(db.queryForObject("SELECT posted_at FROM plat_pay_posting WHERE tenant_id=? AND pay_trade_no=?",
                LocalDateTime.class, tenant, later.payTradeNo())).isEqualTo(paid.successAt());
        deliver(tenant, first, a, Map.of("status", "REFUNDED", "refundNo", id()));
        assertThat(expiry(tenant)).isEqualTo(paid.successAt().plusDays(30));
    }

    @Test void propertyCreditsAndRefundsOnlyAffectThePropertyLedger() {
        var person = workspace("PERSONAL");
        long tenant = tenant(person);
        var before = expiry(tenant);
        PayOrderResponse order;
        try (var scope = TenantAccessContextHolder.openTenant(tenant, "sandbox", 0L)) {
            order = pay.createPayOrder(tenant, new PayOrderCreateRequest(id(), new BigDecimal("100.00"),
                    CHANNEL, "购房款", null));
        }
        String ref = id();
        deliver(tenant, order, ref, Map.of());
        assertThat(count("SELECT COUNT(*) FROM plat_pay_property_ledger WHERE tenant_id=? AND amount=100", tenant)).isOne();
        deliver(tenant, order, ref, Map.of("status", "REFUNDED", "refundNo", id()));
        assertThat(db.queryForObject("SELECT SUM(amount) FROM plat_pay_property_ledger WHERE tenant_id=?",
                BigDecimal.class, tenant)).isZero();
        assertThat(count("SELECT COUNT(*) FROM plat_pay_prepaid_ledger WHERE tenant_id=?", tenant)).isZero();
        assertThat(count("SELECT COUNT(*) FROM plat_tenant_bill WHERE tenant_id=?", tenant)).isZero();
        assertThat(expiry(tenant)).isEqualTo(before);
    }

    @Test void currentSeatQuoteAndLateSeatDriftAreCheckedBeforeGrant() {
        var user = workspace("TEAM");
        long tenant = tenant(user);
        var original = as(user, () -> pay.subscriptionQuote(tenant));
        assertThat(original.amount()).isEqualByComparingTo("399");
        db.update("UPDATE plat_workspace SET seats=7 WHERE local_tenant_id=?", tenant);
        var founder = auth.issueSessionForVerifiedUser(tenant, user.currentUser().userId(), "PASSKEY",
                "127.0.0.1", "payment-tests");
        assertThat(as(founder, () -> pay.subscriptionQuote(tenant)).amount()).isEqualByComparingTo("517");
        assertThatThrownBy(() -> create(founder, "399", "SUBSCRIPTION")).isInstanceOf(BizException.class);
        var order = create(founder, "517", "SUBSCRIPTION");
        var prior = expiry(tenant);
        db.update("UPDATE plat_workspace SET seats=8 WHERE local_tenant_id=?", tenant);
        deliver(tenant, order, id(), Map.of());
        assertThat(expiry(tenant)).isEqualTo(prior);
        assertThat(count("SELECT COUNT(*) FROM plat_pay_subscription_ledger WHERE tenant_id=? AND state='HELD'", tenant)).isOne();
    }

    @Test void currentMemberAndTenantMustStillMatchEvenWithPriorIdentity() {
        var person = workspace("PERSONAL");
        var other = workspace("PERSONAL");
        long tenant = tenant(person);
        var order = create(other, "99", "SUBSCRIPTION");
        as(person, () -> {
            assertThatThrownBy(() -> pay.subscriptionQuote(tenant(other))).isInstanceOf(BizException.class);
            assertThatThrownBy(() -> pay.getOrderStatus(order.payTradeNo())).isInstanceOf(BizException.class);
            db.update("UPDATE plat_workspace_member SET status='REVOKED' WHERE local_tenant_id=?", tenant);
            assertThatThrownBy(() -> pay.subscriptionQuote(tenant)).isInstanceOf(BizException.class);
            assertThatThrownBy(() -> pay.listRecentOrders(tenant)).isInstanceOf(BizException.class);
            return null;
        });
    }

    @Test void refundAnEarlierSubscriptionRetainsLaterTermAndRejectsForgedEvents() throws Exception {
        var actor = workspace("PERSONAL");
        long tenant = tenant(actor);
        var until = expiry(tenant);
        var one = create(actor, "99", "SUBSCRIPTION");
        var two = create(actor, "99", "SUBSCRIPTION");
        String ref = id();
        deliver(tenant, one, ref, Map.of());
        deliver(tenant, two, id(), Map.of());
        assertThat(expiry(tenant)).isEqualTo(until.plusDays(60));
        var refund = Map.<String, Object>of("status", "REFUNDED", "refundNo", id());
        deliver(tenant, one, ref, refund);
        deliver(tenant, one, ref, refund);
        assertThat(expiry(tenant)).isEqualTo(until.plusDays(30));
        assertThat(count("SELECT COUNT(*) FROM plat_pay_subscription_ledger WHERE tenant_id=?", tenant)).isEqualTo(3);
        assertThat(count("SELECT COUNT(*) FROM plat_tenant_bill WHERE tenant_id=? AND payment_status='REFUNDED'", tenant)).isOne();
        var event = outbox.listRecentEvents(100).stream().filter(row -> one.orderNo().equals(row.aggregateId())
                && "PAY_ORDER_SUCCEEDED".equals(row.eventType())).findFirst().orElseThrow();
        try (var scope = TenantAccessContextHolder.openTenant(tenant, "audit", 0L)) {
            consumer.handle(new OutboxEventPayload(event.eventId(), event.eventType(), event.aggregateType(),
                    event.aggregateId(), tenant, event.payloadJson()));
            assertThatThrownBy(() -> consumer.handle(new OutboxEventPayload(event.eventId(), event.eventType(),
                    event.aggregateType(), event.aggregateId(), tenant, event.payloadJson().replace("SUBSCRIPTION", "TOP_UP"))))
                    .isInstanceOf(BizException.class);
        }
        assertThat(expiry(tenant)).isEqualTo(until.plusDays(30));
    }

    @Test void signedPurposeAndTradeMismatchDoNotPoisonRetryAndPrepaidRefundNetsToZero() {
        var actor = workspace("PERSONAL");
        long tenant = tenant(actor);
        var before = expiry(tenant);
        var order = create(actor, "12.34", "TOP_UP");
        String trade = id();
        for (Map<String, Object> mismatch : List.<Map<String, Object>>of(Map.of("purpose", "SUBSCRIPTION"),
                Map.of("payTradeNo", id()), Map.of("channel", "WECHAT"), Map.of("tenantId", tenant + 0.5),
                Map.of("out_trade_no", id()), Map.of("amount", "12.3401"), Map.of("transaction_id", id()))) {
            assertThatThrownBy(() -> deliver(tenant, order, trade, mismatch)).isInstanceOf(BizException.class);
        }
        assertThat(as(actor, () -> pay.prepaidBalance(tenant, "CNY"))).isZero();
        deliver(tenant, order, trade, Map.of());
        assertThat(as(actor, () -> pay.prepaidBalance(tenant, "CNY"))).isEqualByComparingTo("12.34");
        assertThatThrownBy(() -> deliver(tenant, order, id(), Map.of())).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> as(actor, () -> pay.refundOrder(order.orderNo(), BigDecimal.ONE, "部分退款")))
                .isInstanceOf(BizException.class);
        as(actor, () -> pay.refundOrder(order.orderNo(), null, "全额退款"));
        as(actor, () -> pay.refundOrder(order.orderNo(), null, "重试"));
        assertThat(as(actor, () -> pay.prepaidBalance(tenant, "CNY"))).isZero();
        assertThat(count("SELECT COUNT(*) FROM plat_pay_prepaid_ledger WHERE tenant_id=?", tenant)).isEqualTo(2);
        assertThat(count("SELECT COUNT(*) FROM plat_tenant_bill WHERE tenant_id=?", tenant)).isZero();
        assertThat(expiry(tenant)).isEqualTo(before);
    }

    @Test void billFailureRollsBackClaimOrderAndEventBeforeRetry() {
        var person = workspace("PERSONAL");
        long tenant = tenant(person);
        var before = expiry(tenant);
        var order = create(person, "99", "SUBSCRIPTION");
        String trade = id();
        db.execute("CREATE TRIGGER pay_fail_bill BEFORE INSERT ON plat_tenant_bill FOR EACH ROW " +
                "SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='synthetic bill failure'");
        try {
            assertThatThrownBy(() -> deliver(tenant, order, trade, Map.of())).isInstanceOf(RuntimeException.class);
            assertThat(expiry(tenant)).isEqualTo(before);
            assertThat(as(person, () -> pay.getOrderStatus(order.orderNo())).status()).isEqualTo("PENDING");
            assertThat(count("SELECT COUNT(*) FROM plat_pay_posting WHERE tenant_id=?", tenant)).isZero();
            assertThat(count("SELECT COUNT(*) FROM plat_pay_channel_claim WHERE tenant_id=?", tenant)).isZero();
            assertThat(count("SELECT COUNT(*) FROM plat_outbox_event WHERE scope_tenant_id=? AND aggregate_id=?",
                    tenant, order.orderNo())).isZero();
        } finally { db.execute("DROP TRIGGER pay_fail_bill"); }
        deliver(tenant, order, trade, Map.of());
        assertThat(expiry(tenant)).isEqualTo(before.plusDays(30));
    }

    @Test void sameProviderReferenceCanOnlyBeClaimedOnceAcrossTenantsUnderContention() throws Exception {
        var a = workspace("PERSONAL");
        var b = workspace("PERSONAL");
        var left = create(a, "5.00", "TOP_UP");
        var right = create(b, "5.00", "TOP_UP");
        String provider = id();
        var gate = new CyclicBarrier(2);
        var results = new HashMap<Long, PayOrderResponse>();
        results.put(tenant(a), left);
        results.put(tenant(b), right);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var work = results.entrySet().stream().<Callable<String>>map(item -> () -> {
                gate.await(10, TimeUnit.SECONDS);
                try { return deliver(item.getKey(), item.getValue(), provider, Map.of()).status(); }
                catch (BizException error) { return error.getCode(); }
            }).toList();
            var outcomes = pool.invokeAll(work, 15, TimeUnit.SECONDS);
            assertThat(List.of(outcomes.getFirst().get(), outcomes.getLast().get()))
                    .containsExactlyInAnyOrder("SUCCESS", "PAY_REFERENCE_REUSED");
        }
        assertThat(count("SELECT COUNT(*) FROM plat_pay_prepaid_ledger WHERE tenant_id IN (?,?)", tenant(a), tenant(b))).isOne();
    }
}
