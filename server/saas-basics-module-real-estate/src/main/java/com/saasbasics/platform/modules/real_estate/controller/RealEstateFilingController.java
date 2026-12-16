package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateFilingService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateFilingService.FilingCreateRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateFilingService.FilingRenewRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateFilingService.FilingResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateFilingController {

    private final RealEstateFilingService filingService;

    public RealEstateFilingController(RealEstateFilingService filingService) {
        this.filingService = filingService;
    }

    @GetMapping("/filings/ledger")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<FilingResponse>> listAllFilings(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String status) {
        return ApiResponse.success(filingService.listAll(keyword, status));
    }

    @GetMapping("/filings/ledger/paged")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<RealEstateFilingService.FilingLedgerPagedResponse> listAllFilingsPaged(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Long projectId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(filingService.listAllPaged(keyword, status, projectId, page, size));
    }

    @GetMapping("/opportunities/{opportunityId}/filings")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<FilingResponse>> listFilings(@PathVariable Long opportunityId) {
        return ApiResponse.success(filingService.listByOpportunity(opportunityId));
    }

    @PostMapping("/opportunities/{opportunityId}/filings")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<FilingResponse> createFiling(
            @PathVariable Long opportunityId,
            @Valid @RequestBody FilingCreateRequest request) {
        return ApiResponse.success(filingService.createFiling(opportunityId, request));
    }

    @PostMapping("/filings/{filingId}/renew")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<FilingResponse> renewFiling(
            @PathVariable Long filingId,
            @RequestBody(required = false) FilingRenewRequest request) {
        return ApiResponse.success(filingService.renewFiling(filingId, request));
    }

    @PostMapping("/filings/{filingId}/mark-visited")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<FilingResponse> markVisited(@PathVariable Long filingId) {
        return ApiResponse.success(filingService.markVisited(filingId));
    }
}
