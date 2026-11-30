package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.NotBlank;

public record ReCandidateProjectSaveRequest(
        @NotBlank(message = "项目编码不能为空") String projectCode,
        @NotBlank(message = "项目名称不能为空") String projectName,
        String status,
        String notes
) {}
