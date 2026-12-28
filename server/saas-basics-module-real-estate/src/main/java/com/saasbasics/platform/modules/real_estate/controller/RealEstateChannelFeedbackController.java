package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateChannelFeedback;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/real-estate/public-shares/{token}/channel-feedback")
@RequireTenantFeature(value=RealEstateApplication.APP_CODE, installedRevision=1, message="房产应用未开通")
public class RealEstateChannelFeedbackController {
    private final RealEstateChannelFeedback feedback;

    public RealEstateChannelFeedbackController(RealEstateChannelFeedback feedback) {
        this.feedback=feedback;
    }

    @PostMapping
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<RealEstateChannelFeedback.Receipt> record(@PathVariable String token,
            @RequestBody RealEstateChannelFeedback.Input input) {
        return ApiResponse.success(feedback.record(token,input));
    }

    @GetMapping
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<List<RealEstateChannelFeedback.Review>> history(@PathVariable String token,
            HttpServletResponse response) {
        response.setHeader("Cache-Control","no-store");
        return ApiResponse.success(feedback.history(token));
    }
}
