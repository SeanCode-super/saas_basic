package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.CommissionLedgerResponse;
import com.saasbasics.platform.modules.real_estate.service.*;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateEnterpriseController {

    private final RealEstateEnterpriseService enterpriseService;

    public RealEstateEnterpriseController(RealEstateEnterpriseService enterpriseService) {
        this.enterpriseService = enterpriseService;
    }

    @GetMapping("/coops")
    @RequirePermission("biz_real_estate:cooperate")
    public ApiResponse<List<CrossStoreCoopResponse>> listCoops() {
        return ApiResponse.success(enterpriseService.listCrossStoreCoops());
    }

    @PostMapping("/coops")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<CrossStoreCoopResponse> createCoop(@Valid @RequestBody CrossStoreCoopRequest req) {
        return ApiResponse.success(enterpriseService.createCoop(req));
    }

    @PostMapping("/coops/{coopId}/decide")
    @RequirePermission("biz_real_estate:cooperate")
    public ApiResponse<CrossStoreCoopResponse> decideCoop(
            @PathVariable Long coopId,
            @Valid @RequestBody CrossStoreCoopDecisionRequest req) {
        return ApiResponse.success(enterpriseService.decideCoop(coopId, req));
    }

    @PostMapping("/commissions/adjust-cross-period")
    @RequirePermission("biz_real_estate:commission_adjust")
    public ApiResponse<CommissionLedgerResponse> adjustCrossPeriod(@Valid @RequestBody CrossPeriodCommissionAdjustRequest req) {
        return ApiResponse.success(enterpriseService.adjustCommissionCrossPeriod(req));
    }

    @GetMapping("/oa-items")
    @RequirePermission("biz_real_estate:oa")
    public ApiResponse<List<StoreOaResponse>> listOaItems() {
        return ApiResponse.success(enterpriseService.listStoreOaItems());
    }

    @PostMapping("/oa-items")
    @RequirePermission("biz_real_estate:oa")
    public ApiResponse<StoreOaResponse> submitOa(@Valid @RequestBody StoreOaCreateRequest req) {
        return ApiResponse.success(enterpriseService.submitOaItem(req));
    }

    @PostMapping("/oa-items/{oaId}/review")
    @RequirePermission("biz_real_estate:oa_review")
    public ApiResponse<StoreOaResponse> reviewOa(
            @PathVariable Long oaId,
            @RequestParam(defaultValue = "true") boolean approved) {
        return ApiResponse.success(enterpriseService.reviewOaItem(oaId, approved));
    }

    @GetMapping("/shares")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ShareGrantResponse>> listShares(@RequestParam(required = false) Long opportunityId) {
        return ApiResponse.success(enterpriseService.listShareGrants(opportunityId));
    }

    @PostMapping("/shares")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<ShareGrantResponse> createShare(@Valid @RequestBody ShareGrantCreateRequest req) {
        return ApiResponse.success(enterpriseService.createShareGrant(req));
    }

    @PostMapping("/shares/{token}/feedback")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ShareGrantResponse> submitShareFeedback(
            @PathVariable String token,
            @RequestBody ShareFeedbackRequest req) {
        return ApiResponse.success(enterpriseService.submitShareFeedback(token, req));
    }

    @PostMapping("/shares/{shareId}/revoke")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<ShareGrantResponse> revokeShare(@PathVariable Long shareId) {
        return ApiResponse.success(enterpriseService.revokeShareGrant(shareId));
    }

    @GetMapping("/quotes/compare")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<QuoteCompareResponse> compareQuotes(
            @RequestParam Long quoteIdA,
            @RequestParam Long quoteIdB) {
        return ApiResponse.success(enterpriseService.compareQuotes(quoteIdA, quoteIdB));
    }

    @PostMapping("/ai/manager-insight")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<AiManagerInsightResponse> managerInsight(@Valid @RequestBody AiManagerInsightRequest req) {
        return ApiResponse.success(enterpriseService.analyzePortfolioWithPrivacy(req));
    }

    @PostMapping("/group/policies")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<GroupPolicyResponse> savePolicy(@Valid @RequestBody GroupPolicyCreateRequest req) {
        return ApiResponse.success(enterpriseService.saveGroupPolicy(req));
    }

    @GetMapping("/group/policies") @RequirePermission("biz_real_estate:governance")
    public ApiResponse<List<GroupPolicyResponse>> policies(@RequestParam(required=false) Long before,
            @RequestParam(defaultValue="50") int size){return ApiResponse.success(enterpriseService.policyHistory(before,size));}
    @GetMapping("/group/policies/scopes") @RequirePermission("biz_real_estate:governance")
    public ApiResponse<List<java.util.Map<String,Object>>> nodes(@RequestParam String scope,@RequestParam(required=false)String search){return ApiResponse.success(enterpriseService.policyNodes(scope,search));}
    @PostMapping("/group/policies/{id}/review") @RequirePermission("biz_real_estate:governance")
    public ApiResponse<GroupPolicyResponse> reviewPolicy(@PathVariable long id,@RequestParam boolean approve){return ApiResponse.success(enterpriseService.reviewPolicy(id,approve));}

    @GetMapping("/group/policies/effective")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<GroupPolicyResponse> resolvePolicy(
            @RequestParam String policyKey,
            @RequestParam(required = false) Long cityRegionNodeId,
            @RequestParam(required = false) Long storeNodeId, @RequestParam(required=false) Long projectId, @RequestParam(required=false) java.time.LocalDate asOf) {
        return ApiResponse.success(enterpriseService.resolveEffectivePolicy(policyKey, cityRegionNodeId, storeNodeId,projectId,asOf));
    }

    @PostMapping("/group/legal-entity-batches")
    @RequirePermission("biz_real_estate:cash_review")
    public ApiResponse<List<LegalEntityLedgerResponse>> generateLegalBatches(@Valid @RequestBody LegalEntityBatchRequest req) {
        return ApiResponse.success(enterpriseService.generateLegalEntityBatches(req));
    }

    @GetMapping("/group/consolidated-report")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<GroupConsolidatedReportResponse> consolidatedReport() {
        return ApiResponse.success(enterpriseService.getGroupConsolidatedReport());
    }
}
