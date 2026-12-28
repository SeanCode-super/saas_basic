package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReTourDtos.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate/projects/{projectId}/tour")
@RequireTenantFeature(value=RealEstateApplication.APP_CODE, installedRevision=1, message="当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateTourController {
    private final RealEstateTourService service;
    public RealEstateTourController(RealEstateTourService service) { this.service=service; }
    @GetMapping
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<Profile> profile(@PathVariable Long projectId) {
        return ApiResponse.success(service.profile(projectId));
    }
    @PutMapping
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<Profile> save(@PathVariable Long projectId,@Valid @RequestBody Profile profile) {
        return ApiResponse.success(service.save(projectId,profile));
    }
    @PostMapping("/sessions")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Boolean> present(@PathVariable Long projectId,@Valid @RequestBody Presentation presentation) {
        service.present(projectId,presentation);
        return ApiResponse.success(true);
    }
    @GetMapping("/report")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<Report> report(@PathVariable Long projectId) {
        return ApiResponse.success(service.report(projectId));
    }
}
