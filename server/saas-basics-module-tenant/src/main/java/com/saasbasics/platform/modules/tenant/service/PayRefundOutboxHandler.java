package com.saasbasics.platform.modules.tenant.service;

import com.saasbasics.platform.outbox.OutboxEventHandler;
import com.saasbasics.platform.outbox.OutboxEventPayload;
import org.springframework.stereotype.Component;

@Component
public class PayRefundOutboxHandler implements OutboxEventHandler {
    private final PaySuccessOutboxHandler postings;

    public PayRefundOutboxHandler(PaySuccessOutboxHandler postings) {
        this.postings = postings;
    }

    @Override
    public String supportedEventType() {
        return "PAY_ORDER_REFUNDED";
    }

    @Override
    public void handle(OutboxEventPayload event) throws Exception {
        postings.refund(event);
    }
}
