package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.SandtableView;
import com.saasbasics.platform.modules.real_estate.service.RealEstateProjectDossierService;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/real-estate/project-images")
@RequireTenantFeature("real_estate")
public class RealEstateProjectImageController {
    private final RealEstateProjectDossierService service;
    public RealEstateProjectImageController(RealEstateProjectDossierService service) { this.service = service; }

    @PostMapping(consumes = "multipart/form-data")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<SandtableView> prepare(@RequestParam("file") MultipartFile image) {
        return ApiResponse.success(service.prepare(image));
    }

    @GetMapping("/{id}/reference")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<String> reference(@PathVariable Long id) { return ApiResponse.success(service.reference(id)); }
}
