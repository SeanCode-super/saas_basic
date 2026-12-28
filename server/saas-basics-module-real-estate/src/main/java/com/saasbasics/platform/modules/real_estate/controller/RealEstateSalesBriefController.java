package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateCustomerPromises;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSalesBriefService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSalesSignals;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.ShareGrantResponse;
import com.saasbasics.platform.modules.real_estate.service.RealEstateComparisonService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateReviewedNoteService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate/opportunities/{id}/sales-brief")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateSalesBriefController {
    private final RealEstateSalesBriefService service;

    private final RealEstateComparisonService comparisons;

    private final RealEstateReviewedNoteService notes;
    private final RealEstateCustomerPromises promises;
    private final RealEstateSalesSignals signals;

    public RealEstateSalesBriefController(RealEstateSalesBriefService service, RealEstateComparisonService comparisons,
            RealEstateReviewedNoteService notes, RealEstateCustomerPromises promises, RealEstateSalesSignals signals) {
        this.signals = signals;
        this.promises = promises;
        this.notes = notes;
        this.service = service;
        this.comparisons = comparisons;
    }

    @PostMapping("/changes/{changeId}/review")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<RealEstateSalesBriefService.Brief> review(@PathVariable Long id, @PathVariable Long changeId) {
        signals.review(id,changeId);
        return ApiResponse.success(service.read(id));
    }

    @PostMapping("/quote-feedback")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<RealEstateSalesBriefService.Brief> feedback(@PathVariable Long id,
            @Valid @RequestBody RealEstateSalesSignals.Request request) {
        signals.record(id,request);
        return ApiResponse.success(service.read(id));
    }

    @PostMapping("/promises")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<RealEstateCustomerPromises.Book> savePromise(@PathVariable Long id,
            @Valid @RequestBody RealEstateCustomerPromises.Request request) {
        return ApiResponse.success(promises.change(id,request));
    }

    @PostMapping("/reviewed-note")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Boolean> saveNote(@PathVariable Long id, @Valid @RequestBody RealEstateReviewedNoteService.Request request) {
        return ApiResponse.success(notes.save(id,request));
    }

    @PostMapping("/comparison")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ShareGrantResponse> comparison(@PathVariable Long id,
            @RequestBody RealEstateComparisonService.Request request) {
        return ApiResponse.success(comparisons.create(id,request));
    }

    @GetMapping
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<RealEstateSalesBriefService.Brief> read(@PathVariable Long id) {
        return ApiResponse.success(service.read(id));
    }

    @PostMapping("/question")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<RealEstateSalesBriefService.Brief> question(@PathVariable Long id) {
        return ApiResponse.success(service.question(id));
    }
}
