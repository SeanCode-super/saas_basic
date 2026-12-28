package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSelection;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSelection.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSelectionResults;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorDesk;
import com.saasbasics.platform.modules.real_estate.service.RealEstatePractice;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate/selection")
@RequireTenantFeature(value=RealEstateApplication.APP_CODE,installedRevision=1,message="房产应用未开通")
public class RealEstateSelectionController {
    private final RealEstateSelection service;
    private final RealEstateSelectionResults results;
    private final RealEstateAdvisorDesk advisor;
    private final RealEstatePractice practice;
    public RealEstateSelectionController(RealEstateSelection service,RealEstateSelectionResults results,RealEstateAdvisorDesk advisor,RealEstatePractice practice) {
        this.practice=practice;
        this.advisor=advisor;
        this.service=service;
        this.results=results;
    }

    @GetMapping("/practice")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<RealEstatePractice.Review> practice() {return ApiResponse.success(practice.review());}

    @GetMapping("/market")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Market> market() {return ApiResponse.success(service.market(null));}

    @PostMapping("/simulate")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Market> simulate(@Valid @RequestBody Simulation draft) {return ApiResponse.success(service.market(draft));}

    @GetMapping("/desk/{id}")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<RealEstateAdvisorDesk.Desk> desk(@PathVariable long id) {
        return ApiResponse.success(advisor.desk(id));
    }
    @PostMapping("/desk/{id}")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Boolean> record(@PathVariable long id,@Valid @RequestBody RealEstateAdvisorDesk.Action action) {
        return ApiResponse.success(advisor.submit(id,action));
    }
    public record Advice(@jakarta.validation.constraints.Pattern(regexp="[a-zA-Z0-9_-]{16,64}") String requestId, boolean deep, boolean approved) {}

    @PostMapping("/desk/{id}/brief")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<RealEstateAdvisorDesk.Brief> brief(@PathVariable long id,
            @Valid @RequestBody(required=false) Advice input) {
        boolean deep=input!=null && input.deep();
        if (deep && (!input.approved() || input.requestId()==null)) {
            throw new com.saasbasics.platform.common.exception.BizException("DEEP_CONSENT","请确认使用本次深度分析额度");
        }
        return ApiResponse.success(advisor.assist(id,deep,
                input==null?null:input.requestId()));
    }

    @GetMapping("/opportunities")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Alerts> opportunities(@RequestParam(defaultValue="0") long after) {
        return ApiResponse.success(service.opportunities(after));
    }

    @PostMapping("/recommendations/{id}")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Boolean> recommend(@PathVariable Long id,@Valid @RequestBody Presented body) {
        return ApiResponse.success(service.present(id,body));
    }

    @PostMapping("/tasks/{id}")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Boolean> schedule(@PathVariable Long id,@Valid @RequestBody Task task) {
        return ApiResponse.success(service.schedule(id,task));
    }

    @GetMapping("/results")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<RealEstateSelectionResults.Report> results(@RequestParam(defaultValue="90") int days,
            @RequestParam(defaultValue="false") boolean team) {
        return ApiResponse.success(results.report(days,team));
    }

    @GetMapping
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Catalog> catalog(@RequestParam(required=false) Long opportunityId,
            @RequestParam(defaultValue="0") long after) {
        return ApiResponse.success(service.catalog(opportunityId,after));
    }

    @PostMapping("/plans/{id}")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Plan> save(@PathVariable Long id,@Valid @RequestBody Plan draft) {
        return ApiResponse.success(service.save(id,draft));
    }

    @GetMapping("/reverse/{id}")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Reverse> reverse(@PathVariable Long id,@RequestParam(required=false) Long unitId) {
        return ApiResponse.success(service.reverse(id,unitId));
    }

    @PostMapping("/interpret")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Interpretation> interpret(@Valid @RequestBody Dictation input) {
        return ApiResponse.success(service.interpret(input));
    }
}
