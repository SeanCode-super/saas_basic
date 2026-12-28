package com.saasbasics.platform.modules.integration.dto;

import java.math.BigDecimal;

public record PaySubscriptionQuote(BigDecimal amount, String currency, int durationDays, int seats, String workspaceType, java.util.List<String> availableChannels) {}
