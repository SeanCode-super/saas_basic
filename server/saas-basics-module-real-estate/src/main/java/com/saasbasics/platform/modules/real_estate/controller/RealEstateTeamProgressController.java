package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateTeamProgress;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate/selection/team-progress")
@RequireTenantFeature(value=RealEstateApplication.APP_CODE,installedRevision=1,message="房产应用未开通")
public class RealEstateTeamProgressController {
    private final RealEstateTeamProgress progress;

    public RealEstateTeamProgressController(RealEstateTeamProgress progress) { this.progress=progress; }

    @GetMapping
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<RealEstateTeamProgress.Board> board(@RequestParam(defaultValue="OPEN") String view,
                                                          @RequestParam(defaultValue="1") int page,
                                                          @RequestParam(required=false) Long opportunity) {
        return ApiResponse.success(progress.board(view,page,opportunity));
    }

    @PostMapping("/evidence")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<String> record(@Valid @RequestBody RealEstateTeamProgress.Evidence request) {
        return ApiResponse.success(progress.evidence(request));
    }

    @PostMapping
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<RealEstateTeamProgress.Receipt> submit(@Valid @RequestBody RealEstateTeamProgress.Action request) {
        return ApiResponse.success(progress.submit(request));
    }
}
