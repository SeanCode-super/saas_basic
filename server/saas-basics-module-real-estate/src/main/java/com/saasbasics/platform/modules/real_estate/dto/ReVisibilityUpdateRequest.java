package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record ReVisibilityUpdateRequest(
        @NotBlank(message = "可见范围不能为空") String visibilityScope,
        @NotNull(message = "版本号不能为空") Integer expectedVersion
) {}
