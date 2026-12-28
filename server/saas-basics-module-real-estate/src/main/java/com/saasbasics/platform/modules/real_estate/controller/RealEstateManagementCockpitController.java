package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReCockpitDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateManagementCockpitService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate/cockpit")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateManagementCockpitController {

    private final RealEstateManagementCockpitService service;

    public RealEstateManagementCockpitController(RealEstateManagementCockpitService service) {
        this.service = service;
    }

    @GetMapping("/org-tree")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<OrgTreeResponse> orgTree() {
        return ApiResponse.success(service.orgTree());
    }

    @GetMapping("/overview")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CockpitOverviewResponse> overview(
            @RequestParam(required = false) Long deptId,
            @RequestParam(required = false) String month) {
        return ApiResponse.success(service.overview(deptId, month));
    }

    @GetMapping("/funnel")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<FunnelPage> funnel(@RequestParam(required=false) Long deptId, @RequestParam String month,
            @RequestParam String stage, @RequestParam String status, @RequestParam(required=false) Long ownerId,
            @RequestParam(defaultValue="1") int page) {
        return ApiResponse.success(service.funnel(deptId, month, stage, status, ownerId, page));
    }

    @PostMapping("/org-targets")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<Void> saveOrgTargets(@Valid @RequestBody BatchOrgTargetRequest req) {
        service.saveOrgTargets(req);
        return ApiResponse.success(null);
    }

    @GetMapping("/inventory-diagnostics")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<InventoryDiagnosticsResponse> inventoryDiagnostics() {
        return ApiResponse.success(service.inventoryDiagnostics());
    }

    @GetMapping("/finance-risk")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<FinanceRiskResponse> financeRisk() {
        return ApiResponse.success(service.financeRisk());
    }

    @GetMapping("/security-governance")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<SecurityGovernanceResponse> securityGovernance() {
        return ApiResponse.success(service.securityGovernance());
    }

    @GetMapping("/scope-governance")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<List<ScopeGovernanceRow>> listScopeGovernance() {
        return ApiResponse.success(service.listScopeGovernance());
    }

    @PutMapping("/scope-governance")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<Void> saveScopeGovernance(@Valid @RequestBody ScopeGovernanceSaveRequest req) {
        service.saveScopeGovernance(req);
        return ApiResponse.success(null);
    }

    @GetMapping("/rankings")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<SalesRankingsResponse> rankings(
            @RequestParam(defaultValue = "MONTH") String periodType,
            @RequestParam(required = false) String month,
            @RequestParam(required = false) Long deptId) {
        return ApiResponse.success(service.salesRankings(periodType, month, deptId));
    }
}
