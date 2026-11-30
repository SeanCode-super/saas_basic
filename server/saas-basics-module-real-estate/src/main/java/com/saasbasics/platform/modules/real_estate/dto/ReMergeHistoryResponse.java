package com.saasbasics.platform.modules.real_estate.dto;

import java.time.LocalDateTime;

public record ReMergeHistoryResponse(
        Long id,
        Long sourceCustomerId,
        Long targetCustomerId,
        String relationChoice,
        String status,
        LocalDateTime createdAt,
        LocalDateTime unmergedAt,
        String reason
) {}
