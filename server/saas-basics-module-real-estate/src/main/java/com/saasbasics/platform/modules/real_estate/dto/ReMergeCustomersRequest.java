package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record ReMergeCustomersRequest(
        @NotNull(message = "源客户不能为空") Long sourceCustomerId,
        @NotNull(message = "目标客户不能为空") Long targetCustomerId,
        @NotBlank(message = "查重关系判定不能为空") String relationChoice,
        String reason
) {}
