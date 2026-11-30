package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;

public record ReUnmergeRequest(
        @NotBlank(message = "拆分原因不能为空") String reason
) {}
