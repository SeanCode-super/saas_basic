package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorMemoDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorMemo;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate/advisor-memos/{opportunity}")
@RequireTenantFeature(value=RealEstateApplication.APP_CODE, installedRevision=1)
public class RealEstateAdvisorMemoController {
    private final RealEstateAdvisorMemo service;

    public RealEstateAdvisorMemoController(RealEstateAdvisorMemo service) { this.service=service; }

    @GetMapping
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Context> read(@PathVariable long opportunity) {
        return ApiResponse.success(service.read(opportunity));
    }

    @PostMapping
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Memo> submit(@PathVariable long opportunity,@Valid @RequestBody Submit request) {
        return ApiResponse.success(service.submit(opportunity,request));
    }

    @PostMapping("/{id}/confirm")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Memo> confirm(@PathVariable long opportunity,@PathVariable long id,@Valid @RequestBody Review review) {
        return ApiResponse.success(service.confirm(opportunity,id,review));
    }

    @PostMapping("/{id}/discard")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Boolean> discard(@PathVariable long opportunity,@PathVariable long id) {
        return ApiResponse.success(service.discard(opportunity,id));
    }
}
