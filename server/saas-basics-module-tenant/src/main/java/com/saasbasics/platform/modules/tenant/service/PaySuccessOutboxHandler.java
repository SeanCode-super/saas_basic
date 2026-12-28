package com.saasbasics.platform.modules.tenant.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.tenant.entity.PlatTenantBillEntity;
import com.saasbasics.platform.modules.tenant.entity.TenantEntity;
import com.saasbasics.platform.modules.tenant.mapper.PlatTenantBillMapper;
import com.saasbasics.platform.modules.tenant.mapper.PlatTenantBillMapper.Entry;
import com.saasbasics.platform.modules.tenant.mapper.PlatTenantBillMapper.Payment;
import com.saasbasics.platform.modules.tenant.mapper.TenantMapper;
import com.saasbasics.platform.outbox.OutboxEventHandler;
import com.saasbasics.platform.outbox.OutboxEventPayload;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.HashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** All writers take the tenant lock before the order lock. Outbox delivery is at least once. */
@Component
public class PaySuccessOutboxHandler implements OutboxEventHandler {
    private final ObjectProvider<TenantMapper> tenants;
    private final ObjectProvider<PlatTenantBillMapper> bills;
    private final ObjectMapper json;

    public PaySuccessOutboxHandler(ObjectProvider<TenantMapper> tenants, ObjectProvider<PlatTenantBillMapper> bills,
                                   ObjectMapper json) {
        this.tenants = tenants;
        this.bills = bills;
        this.json = json;
    }

    @Override
    public String supportedEventType() {
        return "PAY_ORDER_SUCCEEDED";
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void handle(OutboxEventPayload event) throws Exception {
        post(event, false);
    }

    @Transactional(rollbackFor = Exception.class)
    public void refund(OutboxEventPayload event) throws Exception {
        post(event, true);
    }

    private void post(OutboxEventPayload event, boolean reversing) throws Exception {
        long tenant = TenantAccessContextHolder.requiredTenantId();
        if (!Long.valueOf(tenant).equals(event.tenantId()) || !"PAY_ORDER".equals(event.aggregateType())
                || !(reversing ? "PAY_ORDER_REFUNDED" : supportedEventType()).equals(event.eventType())) throw conflict();
        var mapper = bills.getObject();
        TenantEntity account = mapper.lockTenant(tenant);
        if (account == null) throw conflict();
        Payment payment = mapper.lockPayment(tenant, event.aggregateId(), event.eventId(), event.eventType());
        if (payment == null || !payment.orderNo().equals(event.aggregateId())) throw conflict();
        validate(payment, tenant, json.readTree(event.payloadJson()), reversing);
        String type = reversing ? "REVERSAL" : "CREDIT";
        if (mapper.findEntry(tenant, payment.payTradeNo(), type) != null) return;
        if (!reversing && "REFUNDED".equals(payment.status())) return;

        boolean subscription = "SUBSCRIPTION".equals(payment.purpose());
        boolean held = subscription && (!Set.of("ACTIVE", "ENABLED", "TRIAL").contains(account.getStatus())
                || !Objects.equals(payment.workspaceId(), payment.currentWorkspaceId())
                || !Objects.equals(payment.quotedSeats(), payment.currentSeats()));
        LocalDateTime before = subscription ? account.getExpireAt() : null;
        LocalDateTime after = before;
        int days = payment.durationDays();
        if (reversing) {
            Entry credit = mapper.findEntry(tenant, payment.payTradeNo(), "CREDIT");
            if (credit == null || !credit.purpose().equals(payment.purpose()) ||
                    !credit.currency().equals(payment.currency()) || credit.amount().compareTo(payment.amount()) != 0)
                throw conflict();
            held = "HELD".equals(credit.state());
            days = -credit.durationDays();
        }
        if (held) days = 0;
        if (subscription && !held) {
            after = reversing ? withoutRefundedTerm(mapper, tenant, payment.payTradeNo(), before)
                    : extend(before, payment.paidAt(), days);
        }
        var entry = new Entry(tenant, payment.payTradeNo(), payment.orderNo(), payment.purpose(), type,
                reversing ? payment.amount().negate() : payment.amount(), payment.currency(), days,
                event.eventId(), held ? "HELD" : "APPLIED", before, after, reversing ? payment.now() : payment.paidAt());
        requireOne(mapper.append(entry));
        // Prepaid balances and property receipts are separate projections of this immutable journal.
        if (!subscription) return;

        String number = "BIL_" + payment.orderNo();
        if (reversing) requireOne(mapper.markRefunded(tenant, number, payment.amount()));
        else requireOne(mapper.insert(bill(entry, payment, number)));

        if (!Objects.equals(before, after)) {
            if (after == null) requireOne(mapper.clearExpiry(tenant));
            else {
                account.setExpireAt(after);
                requireOne(tenants.getObject().updateById(account));
            }
        }
    }

    private void validate(Payment payment, long tenant, JsonNode node, boolean reversing) {
        if (!node.path("tenantId").isIntegralNumber() || !node.path("tenantId").canConvertToLong()
                || node.path("tenantId").longValue() != tenant
                || !payment.orderNo().equals(node.path("orderNo").textValue())
                || !payment.payTradeNo().equals(node.path("payTradeNo").textValue())
                || !payment.channel().equals(node.path("channel").textValue())
                || !payment.channelTradeNo().equals(node.path("channelTradeNo").textValue())
                || !payment.purpose().equals(node.path("purpose").textValue())
                || !payment.currency().equals(node.path("currency").textValue())
                || !node.path("durationDays").isIntegralNumber() || !node.path("durationDays").canConvertToInt()
                || node.path("durationDays").intValue() != payment.durationDays()
                || !node.path("amount").asText().matches("[0-9]{1,10}(\\.[0-9]{1,2})?")
                || payment.amount().compareTo(new BigDecimal(node.path("amount").asText())) != 0
                || !Set.of("SUCCESS", "REFUNDED").contains(payment.status())) throw conflict();
        if (reversing && (!"REFUNDED".equals(payment.status()) || payment.refundNo() == null
                || !payment.refundNo().equals(node.path("refundNo").textValue()))) throw conflict();
    }

    /** Rebuild only this tenant's subscription history, preserving later renewals and gaps. */
    private LocalDateTime withoutRefundedTerm(PlatTenantBillMapper mapper, long tenant, String trade,
                                               LocalDateTime current) {
        var history = mapper.subscriptionHistory(tenant);
        if (history.isEmpty() || !Objects.equals(history.getLast().afterExpireAt(), current)) throw conflict();
        var reversed = new HashSet<String>();
        reversed.add(trade);
        for (var entry : history) {
            if ("REVERSAL".equals(entry.entryType())) reversed.add(entry.payTradeNo());
        }
        LocalDateTime expiry = history.getFirst().beforeExpireAt();
        LocalDateTime previous = expiry;
        for (var entry : history) {
            // A manual adjustment is a reconciliation boundary, never silently overwrite it.
            if (!Objects.equals(previous, entry.beforeExpireAt())) throw conflict();
            previous = entry.afterExpireAt();
            if ("CREDIT".equals(entry.entryType()) && !reversed.contains(entry.payTradeNo()))
                expiry = extend(expiry, entry.postedAt(), entry.durationDays());
        }
        return expiry;
    }

    private LocalDateTime extend(LocalDateTime expiry, LocalDateTime paidAt, int days) {
        return (expiry != null && expiry.isAfter(paidAt) ? expiry : paidAt).plusDays(days);
    }

    private PlatTenantBillEntity bill(Entry entry, Payment payment, String billNo) throws Exception {
        var bill = new PlatTenantBillEntity();
        bill.setTenantId(entry.tenantId());
        bill.setBillNo(billNo);
        bill.setBillingPeriod(YearMonth.from(payment.paidAt()).toString());
        bill.setTotalAmount(entry.amount());
        bill.setPaidAmount(entry.amount());
        bill.setPaymentStatus("PAID");
        bill.setItemBreakdownJson(json.writeValueAsString(Map.of(
                "orderNo", payment.orderNo(), "payTradeNo", payment.payTradeNo(), "channel", payment.channel(),
                "currency", payment.currency(), "purpose", payment.purpose(), "durationDays", entry.durationDays(),
                "state", entry.state())));
        bill.setRemark("HELD".equals(entry.state()) ? "款项已收，空间状态或席位变更，权益待核" : "订阅支付已核销");
        bill.setCreatedAt(payment.now());
        bill.setUpdatedAt(payment.now());
        return bill;
    }

    private void requireOne(int changed) {
        if (changed != 1) throw conflict();
    }

    private BizException conflict() {
        return new BizException("PAY_POSTING_CONFLICT", "请核对原订单、权益和入账凭据");
    }
}
