package com.saasbasics.platform.modules.scheduler.dto;

import java.util.List;

public record JobLogPageResponse(
        List<JobLogResponse> records,
        long total,
        long page,
        long size,
        boolean hasMore
) {
}
