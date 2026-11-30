package com.saasbasics.platform.modules.real_estate.dto;

public record RePlainPhoneViewResponse(
        Long memberId,
        String mobile,
        long remainingDailyQuota,
        boolean rateAlertTriggered
) {}
