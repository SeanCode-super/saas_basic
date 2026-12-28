package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioInbox;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioSelection;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/real-estate/studio")
@RequireTenantFeature(value=RealEstateApplication.APP_CODE,installedRevision=1,message="房产应用未开通")
public class RealEstateStudioController {
    private final RealEstateAcquisition studio;
    private final RealEstateStudioInbox inbox;

    private final RealEstateStudioSelection plans;

    public RealEstateStudioController(RealEstateAcquisition studio, RealEstateStudioInbox inbox,
                                    RealEstateStudioSelection plans) {
        this.plans=plans;
        this.studio=studio;
        this.inbox=inbox;
    }

    @GetMapping("/selection/{ref}")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<RealEstateStudioSelection.Options> selection(@PathVariable String ref,
            @RequestParam(defaultValue="0") long after,HttpServletResponse response) {
        response.setHeader("Cache-Control","no-store");
        return ApiResponse.success(plans.open(ref,after));
    }

    @GetMapping("/selection/{ref}/revision")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Integer> revision(@PathVariable String ref,HttpServletResponse response) {
        response.setHeader("Cache-Control","no-store");
        return ApiResponse.success(plans.revision(ref));
    }

    @PostMapping("/selection/{ref}")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<RealEstateStudioSelection.Draft> saveSelection(@PathVariable String ref,
            @Valid @RequestBody RealEstateStudioSelection.Draft body) {
        return ApiResponse.success(plans.save(ref,body));
    }

    @GetMapping("/profile")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<Studio> profile() { return ApiResponse.success(studio.studio()); }

    @PostMapping("/profile")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<Studio> save(@RequestBody Profile profile) { return ApiResponse.success(studio.save(profile)); }

    @GetMapping("/inventory")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<List<Room>> inventory(@RequestParam(defaultValue="") String q) {
        return ApiResponse.success(studio.inventory(q));
    }

    @PostMapping("/compose")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Copy> compose(@RequestBody Prompt prompt) { return ApiResponse.success(studio.compose(prompt)); }

    @PostMapping("/publish")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<String> publish(@RequestBody Publish work) { return ApiResponse.success(studio.publish(work)); }

    @PostMapping("/works/{id}/withdraw")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<Boolean> withdraw(@PathVariable long id) {
        studio.withdraw(id);
        return ApiResponse.success(true);
    }

    @GetMapping("/works")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<List<Work>> works() { return ApiResponse.success(studio.works()); }

    @GetMapping("/pending")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<Integer> pending() { return ApiResponse.success(inbox.pending()); }

    @GetMapping("/inbox")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<List<RealEstateStudioInbox.Row>> requests() { return ApiResponse.success(inbox.inbox()); }

    @PostMapping("/inbox/{id}/claim")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<RealEstateStudioInbox.Receipt> claim(@PathVariable long id) {
        return ApiResponse.success(inbox.claim(id));
    }
}
