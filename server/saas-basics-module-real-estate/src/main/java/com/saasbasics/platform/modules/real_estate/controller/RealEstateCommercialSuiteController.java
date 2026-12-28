package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReCommercialSuiteDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateCommercialSuiteService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateCommercialSuiteController {

    private final RealEstateCommercialSuiteService service;

    public RealEstateCommercialSuiteController(RealEstateCommercialSuiteService service) {
        this.service = service;
    }

    // ==================== 1. 在售项目户型图库 ====================

    @GetMapping("/projects/{projectId}/floor-plans")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<FloorPlanResponse>> listFloorPlans(@PathVariable Long projectId) {
        return ApiResponse.success(service.listProjectFloorPlans(projectId));
    }

    @PostMapping("/projects/{projectId}/floor-plans/{id}/poster")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<FloorPlanPoster> issueFloorPlanPoster(@PathVariable Long projectId, @PathVariable Long id) {
        return ApiResponse.success(service.issueFloorPlanPoster(projectId, id));
    }

    @PostMapping("/projects/{projectId}/floor-plans")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<FloorPlanResponse> createFloorPlan(
            @PathVariable Long projectId,
            @Valid @RequestBody FloorPlanSaveRequest req) {
        return ApiResponse.success(service.createFloorPlan(projectId, req));
    }

    @PutMapping("/projects/{projectId}/floor-plans/{id}")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<FloorPlanResponse> updateFloorPlan(
            @PathVariable Long projectId,
            @PathVariable Long id,
            @Valid @RequestBody FloorPlanSaveRequest req) {
        return ApiResponse.success(service.updateFloorPlan(projectId, id, req));
    }

    @DeleteMapping("/projects/{projectId}/floor-plans/{id}")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<Boolean> deleteFloorPlan(@PathVariable Long projectId, @PathVariable Long id) {
        service.deleteFloorPlan(projectId, id);
        return ApiResponse.success(true);
    }

    @PostMapping(value = "/projects/{projectId}/floor-plans/{id}/upload-image", consumes = "multipart/form-data")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<FloorPlanResponse> uploadFloorPlanImage(
            @PathVariable Long projectId,
            @PathVariable Long id,
            @RequestParam("file") MultipartFile file) {
        return ApiResponse.success(service.uploadFloorPlanImage(projectId, id, file));
    }

    @PostMapping(value = "/projects/{projectId}/floor-plans/ai-parse", consumes = "multipart/form-data")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<FloorPlanAiParseResponse> aiParseFloorPlan(
            @PathVariable Long projectId,
            @RequestParam("file") MultipartFile file) {
        return ApiResponse.success(service.aiParseFloorPlanImage(projectId, file));
    }

    // ==================== 2. 客户访客雷达 ====================

    @GetMapping("/radar/recent")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ShareRadarItemResponse>> listRecentRadar(
            @RequestParam(required = false) Long opportunityId,
            @RequestParam(required = false, defaultValue = "15") int limit) {
        return ApiResponse.success(service.listRecentRadar(opportunityId, limit));
    }

    @GetMapping("/opportunities/{opportunityId}/latest-share")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<LatestShareLinkResponse> getLatestShare(@PathVariable Long opportunityId,
            jakarta.servlet.http.HttpServletResponse response) {
        response.setHeader(org.springframework.http.HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.success(service.getLatestActiveShare(opportunityId));
    }

    // ==================== 3. 批量客户导入 & 离职一键交接 ====================

    @PostMapping("/opportunities/batch-import")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<OpportunityBatchImportResponse> batchImportOpportunities(
            @Valid @RequestBody OpportunityBatchImportRequest req) {
        return ApiResponse.success(service.batchImportOpportunities(req));
    }

    @PostMapping("/opportunities/batch-handover")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<HandoverLogResponse> batchHandover(@Valid @RequestBody BatchHandoverRequest req) {
        return ApiResponse.success(service.batchHandover(req));
    }

    @GetMapping("/opportunities/handover-logs")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<HandoverLogResponse>> listHandoverLogs() {
        return ApiResponse.success(service.listHandoverLogs());
    }

    // ==================== 4. 外部线索 Webhook 与企微/钉钉推送 ====================

    @GetMapping("/integrations/channels")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<IntegrationChannelResponse>> listChannels() {
        return ApiResponse.success(service.listIntegrationChannels());
    }

    @PutMapping("/integrations/channels/{channelType}")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<IntegrationChannelResponse> updateChannel(
            @PathVariable String channelType,
            @RequestBody IntegrationChannelUpdateRequest req) {
        return ApiResponse.success(service.updateIntegrationChannel(channelType, req));
    }

    @PostMapping("/integrations/channels/{channelType}/test")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<IntegrationTestResult> testChannel(@PathVariable String channelType) {
        return ApiResponse.success(service.testIntegrationChannel(channelType));
    }
}
