package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOpportunityService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateOpportunityController {

    private final RealEstateOpportunityService opportunityService;

    public RealEstateOpportunityController(RealEstateOpportunityService opportunityService) {
        this.opportunityService = opportunityService;
    }

    @PostMapping("/opportunities")
    @RequirePermission("biz_real_estate:create")
    public ApiResponse<ReOpportunityDetailResponse> createOpportunity(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody ReOpportunityCreateRequest req) {
        return ApiResponse.success(opportunityService.createOpportunity(req, idempotencyKey));
    }

    @GetMapping("/opportunities")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ReOpportunitySummaryResponse>> listOpportunities(
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) String stage,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size) {
        return ApiResponse.success(opportunityService.listOpportunities(stage, keyword, page, size, customerId));
    }

    @GetMapping("/opportunities/paged")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<RealEstateOpportunityService.OpportunityPagedResponse> listOpportunitiesPaged(
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) String stage,
            @RequestParam(required = false) String resourceType,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false, defaultValue = "1") Integer page,
            @RequestParam(required = false, defaultValue = "20") Integer size) {
        return ApiResponse.success(opportunityService.listOpportunitiesPaged(
                stage, resourceType, keyword, page, size, customerId));
    }

    @GetMapping("/opportunities/{id}")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ReOpportunityDetailResponse> getOpportunityDetail(@PathVariable Long id) {
        return ApiResponse.success(opportunityService.getOpportunityDetail(id));
    }

    @PutMapping("/opportunities/{id}")
    @RequirePermission("biz_real_estate:update")
    public ApiResponse<ReOpportunityDetailResponse> updateOpportunity(
            @PathVariable Long id,
            @Valid @RequestBody ReOpportunityUpdateRequest req) {
        return ApiResponse.success(opportunityService.updateOpportunity(id, req));
    }

    @PutMapping("/opportunities/{id}/visibility")
    @RequirePermission("biz_real_estate:update")
    public ApiResponse<ReOpportunityDetailResponse> updateVisibility(
            @PathVariable Long id,
            @Valid @RequestBody ReVisibilityUpdateRequest req) {
        return ApiResponse.success(opportunityService.updateVisibility(id, req));
    }

    public record PhoneVerification(@jakarta.validation.constraints.Pattern(regexp="[0-9]{6}") String totpCode) {}

    @PostMapping("/members/{memberId}/reveal-phone")
    @RequirePermission("biz_real_estate:phone")
    public ApiResponse<RePlainPhoneViewResponse> revealMemberPhone(@PathVariable Long memberId,@Valid @RequestBody(required=false) PhoneVerification verification) {
        return ApiResponse.success(opportunityService.revealMemberPhone(memberId,verification==null?null:verification.totpCode()));
    }

    @PostMapping("/visits/{appointmentId}/delegate-contact")
    @RequirePermission("biz_real_estate:phone")
    public ApiResponse<RePlainPhoneViewResponse> revealVisitContact(@PathVariable long appointmentId) {
        return ApiResponse.success(opportunityService.revealVisitContact(appointmentId));
    }

    @PostMapping("/members/{memberId}/anonymize")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<Boolean> withdrawConsentAndAnonymize(
            @PathVariable Long memberId,
            @Valid @RequestBody ReConsentWithdrawRequest req) {
        opportunityService.withdrawConsentAndAnonymize(memberId, req);
        return ApiResponse.success(true);
    }

    @PostMapping("/opportunities/{id}/members")
    @RequirePermission("biz_real_estate:update")
    public ApiResponse<ReOpportunityDetailResponse> addFamilyMember(
            @PathVariable Long id,
            @Valid @RequestBody ReFamilyMemberSaveRequest req) {
        return ApiResponse.success(opportunityService.addFamilyMember(id, req));
    }

    @PostMapping("/opportunities/{id}/preferences")
    @RequirePermission("biz_real_estate:update")
    public ApiResponse<ReOpportunityDetailResponse> addPreference(
            @PathVariable Long id,
            @Valid @RequestBody RePreferenceSaveRequest req) {
        return ApiResponse.success(opportunityService.addPreference(id, req));
    }

    @GetMapping("/dedup/candidates")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ReDedupCandidateResponse>> findDedupCandidates(@RequestParam String mobile) {
        return ApiResponse.success(opportunityService.findDedupCandidates(mobile));
    }

    @GetMapping("/dedup/merges")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ReMergeHistoryResponse>> listMergeHistories() {
        return ApiResponse.success(opportunityService.listMergeHistories());
    }

    @PostMapping("/dedup/merge")
    @RequirePermission("biz_real_estate:merge")
    public ApiResponse<ReMergeHistoryResponse> mergeCustomers(@Valid @RequestBody ReMergeCustomersRequest req) {
        return ApiResponse.success(opportunityService.mergeCustomers(req));
    }

    @PostMapping("/dedup/merges/{mergeId}/unmerge")
    @RequirePermission("biz_real_estate:merge")
    public ApiResponse<ReMergeHistoryResponse> unmergeHistory(
            @PathVariable Long mergeId,
            @Valid @RequestBody ReUnmergeRequest req) {
        return ApiResponse.success(opportunityService.unmergeHistory(mergeId, req));
    }
}
