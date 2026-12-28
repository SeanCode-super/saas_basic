package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateUsage;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class RealEstateUsageController {
    private final RealEstateUsage usage;
    public RealEstateUsageController(RealEstateUsage usage) {this.usage=usage;}

    @GetMapping("/real-estate/usage")
    @RequirePermission("biz_real_estate:ai")
    @RequireTenantFeature(value=RealEstateApplication.APP_CODE,installedRevision=1,message="房产应用未开通")
    public ApiResponse<RealEstateUsage.Summary> summary(@RequestParam(required=false) String period) {
        return ApiResponse.success(usage.summary(period));
    }

    @GetMapping("/workspaces/{workspace}/ai-receipts")
    @RequirePermission("tenant:write")
    public ApiResponse<List<RealEstateUsage.Evidence>> pending(@PathVariable String workspace,
            @RequestParam(required=false) String jobId) {
        return ApiResponse.success(usage.pending(workspace,jobId));
    }

    @PostMapping("/workspaces/{workspace}/ai-receipts")
    @RequirePermission("tenant:write")
    public ApiResponse<Boolean> receipt(@PathVariable String workspace,@RequestBody RealEstateUsage.Receipt receipt) {
        return ApiResponse.success(usage.reconcile(workspace,receipt));
    }
}
