package com.saasbasics.platform.modules.system.dto;

import java.util.List;

public record NotifyMessagePageResponse(
        List<NotifyMessageResponse> records,
        long total,
        long page,
        long size,
        boolean hasMore,
        long unreadCount
) {
}
