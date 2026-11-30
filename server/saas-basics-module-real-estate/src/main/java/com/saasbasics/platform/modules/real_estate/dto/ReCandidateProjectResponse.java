package com.saasbasics.platform.modules.real_estate.dto;

public record ReCandidateProjectResponse(
        Long id,
        String projectCode,
        String projectName,
        String status,
        String notes
) {}
