package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.dto.ReAiStandardDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAiStandardService;
import org.springframework.web.bind.annotation.*;

/**
 * 多模型统一 AI 分析标准与底层话术库管控 + 客户完整链路当前情况 AI 全景研判接口（PC + App 共用）
 */
@RestController
@RequestMapping("/api/real-estate/ai/standards")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateAiStandardController {

    private final RealEstateAiStandardService standardService;

    public RealEstateAiStandardController(RealEstateAiStandardService standardService) {
        this.standardService = standardService;
    }

    @GetMapping("/profile")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<AiAnalysisProfileDto> getProfile() {
        return ApiResponse.success(standardService.getProfile());
    }

    @PutMapping("/profile")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<AiAnalysisProfileDto> updateProfile(@RequestBody AiAnalysisProfileUpdateRequest req) {
        return ApiResponse.success(standardService.updateProfile(req));
    }

    @GetMapping("/opportunities/{opportunityId}/full-journey-analysis")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CustomerFullJourneyAnalysisResponse> analyzeCustomerFullJourney(
            @PathVariable Long opportunityId,
            @RequestParam(defaultValue = "false") boolean refresh) {
        return ApiResponse.success(standardService.analyzeCustomerFullJourney(opportunityId, refresh));
    }
}
