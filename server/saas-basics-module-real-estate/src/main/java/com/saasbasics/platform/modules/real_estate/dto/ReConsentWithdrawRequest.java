package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;

public record ReConsentWithdrawRequest(
        @NotBlank(message = "撤回原因不能为空") String reason
) {}
