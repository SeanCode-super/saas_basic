package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReIntakeDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateIntake;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate/intake")
@RequireTenantFeature(value=RealEstateApplication.APP_CODE,installedRevision=1)
public class RealEstateIntakeController {
    private final RealEstateIntake intake;
    public RealEstateIntakeController(RealEstateIntake intake) { this.intake=intake; }

    @GetMapping
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<List<Entry>> drafts(@RequestParam(required=false) String before) {
        return ApiResponse.success(intake.recent(before));
    }

    @GetMapping("/{ref}")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<Draft> get(@PathVariable String ref) { return ApiResponse.success(intake.get(ref)); }

    @PostMapping
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<Draft> parse(@Valid @RequestBody Parse request) { return ApiResponse.success(intake.parse(request)); }

    @PostMapping("/{ref}")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<Draft> change(@PathVariable String ref,@Valid @RequestBody Change request) {
        return ApiResponse.success(intake.change(ref,request));
    }
}
