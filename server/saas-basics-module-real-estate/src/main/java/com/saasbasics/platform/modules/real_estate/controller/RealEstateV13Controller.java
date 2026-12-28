package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.ShareGrantResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateV13Controller {

    private final RealEstateV13CompletionService v13Service;

    public RealEstateV13Controller(RealEstateV13CompletionService v13Service) {
        this.v13Service = v13Service;
    }

    @PostMapping("/visit-recordings")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<VisitRecordingResponse> saveRecording(@Valid @RequestBody VisitRecordingCreateRequest req) {
        return ApiResponse.success(v13Service.saveVisitRecording(req));
    }

    @PostMapping("/visit-recordings/{recordingId}/withdraw-consent")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<VisitRecordingResponse> withdrawRecordingConsent(@PathVariable Long recordingId) {
        return ApiResponse.success(v13Service.withdrawRecordingConsent(recordingId));
    }

    @GetMapping("/opportunities/{opportunityId}/visit-recordings")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<VisitRecordingResponse>> listRecordings(@PathVariable Long opportunityId) {
        return ApiResponse.success(v13Service.listVisitRecordings(opportunityId));
    }

    @GetMapping("/opportunities/{opportunityId}/purchase-situation")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<PurchaseSituationResponse> getPurchaseSituation(@PathVariable Long opportunityId) {
        return ApiResponse.success(v13Service.buildPurchaseSituation(opportunityId));
    }

    @PostMapping("/opportunities/{opportunityId}/auto-recommend")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<AutoRecommendationResponse> autoRecommend(
            @PathVariable Long opportunityId,
            @RequestParam(defaultValue = "MANUAL_RECALC") String triggerSource) {
        return ApiResponse.success(v13Service.autoRecommendTop3(opportunityId, triggerSource));
    }

    @GetMapping("/opportunities/{opportunityId}/recommendations")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<AutoRecommendationResponse>> listRecommendations(@PathVariable Long opportunityId) {
        return ApiResponse.success(v13Service.listRecommendations(opportunityId));
    }

    public ApiResponse<ShareGrantResponse> createPublicShare(PublicShareCreateRequest req) {
        return createPublicShare(req, null);
    }

    @PostMapping("/public-shares")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ShareGrantResponse> createPublicShare(@Valid @RequestBody PublicShareCreateRequest req,
            @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        if (key != null && req.requestId() != null && !key.equals(req.requestId())) {
            throw new BizException("IDEMPOTENCY_CONFLICT", "请使用同一个发卡请求编号");
        }
        return ApiResponse.success(v13Service.createPublicShare(key == null ? req : req.withRequestId(key)));
    }

    @PostMapping("/orphan-deals")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<OrphanDealResponse> importOrphanDeal(@Valid @RequestBody OrphanDealImportRequest req) {
        return ApiResponse.success(v13Service.importOrphanDeal(req));
    }

    @PostMapping("/orphan-deals/{orphanDealId}/claim")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<OrphanDealResponse> claimOrphanDeal(
            @PathVariable Long orphanDealId,
            @Valid @RequestBody OrphanDealClaimRequest req) {
        return ApiResponse.success(v13Service.claimOrphanDeal(orphanDealId, req));
    }

    @PostMapping("/orphan-deals/{orphanDealId}/approve")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<OrphanDealResponse> approveOrphanDeal(
            @PathVariable Long orphanDealId,
            @RequestParam(defaultValue = "true") boolean approved) {
        return ApiResponse.success(v13Service.approveOrphanClaim(orphanDealId, approved));
    }

    @GetMapping("/orphan-deals")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<OrphanDealResponse>> listOrphanDeals(@RequestParam(required = false) Long projectId, @RequestParam(required = false) Long recordId) {
        return ApiResponse.success(v13Service.listOrphanDeals(projectId, recordId));
    }

    @PostMapping("/commission-disputes")
    @RequirePermission("biz_real_estate:commission_self")
    public ApiResponse<CommissionDisputeResponse> createDispute(@Valid @RequestBody CommissionDisputeCreateRequest req) {
        return ApiResponse.success(v13Service.createCommissionDispute(req));
    }

    @PostMapping("/commission-disputes/{disputeId}/resolve")
    @RequirePermission("biz_real_estate:commission_review")
    public ApiResponse<CommissionDisputeResponse> resolveDispute(
            @PathVariable Long disputeId,
            @Valid @RequestBody CommissionDisputeResolveRequest req) {
        return ApiResponse.success(v13Service.resolveCommissionDispute(disputeId, req));
    }

    @GetMapping("/commission-disputes")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<CommissionDisputeResponse>> listDisputes() {
        return ApiResponse.success(v13Service.listMyCommissionDisputes());
    }

    @PostMapping("/commissions/tier-rollback-deficit")
    @RequirePermission("biz_real_estate:commission_adjust")
    public ApiResponse<PersonalDeficitLedgerResponse> tierRollbackDeficit(@Valid @RequestBody TierRollbackRecalcRequest req) {
        return ApiResponse.success(v13Service.recalculateTierAndCreateDeficit(req));
    }

    @GetMapping("/commissions/personal-deficits")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<PersonalDeficitLedgerResponse>> listDeficits(
            @RequestParam(required = false) Long beneficiaryUserId) {
        return ApiResponse.success(v13Service.listPersonalDeficits(beneficiaryUserId));
    }

    @PostMapping("/notifications/dispatch")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<NotificationRouteResponse> dispatchNotification(@Valid @RequestBody NotificationDispatchRequest req) {
        return ApiResponse.success(v13Service.dispatchNotification(req));
    }

    @GetMapping("/notifications")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<NotificationRouteResponse>> listMyNotifications(@RequestParam(required=false) Long recordId,
            @RequestParam(required=false) Long beforeId,@RequestParam(defaultValue="false") boolean unreadOnly) {
        return ApiResponse.success(v13Service.listMyNotifications(recordId,beforeId,unreadOnly));
    }

    @PostMapping("/notifications/{notifId}/read")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<NotificationRouteResponse> markRead(@PathVariable Long notifId) {
        return ApiResponse.success(v13Service.markNotificationRead(notifId));
    }

    @GetMapping("/notifications/unread-count")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<Long> unreadCount() { return ApiResponse.success(v13Service.unreadNotifications()); }

    @PostMapping("/notifications/read-all")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<Void> readAll() { v13Service.readAllNotifications(); return ApiResponse.success(null); }

    @PutMapping("/notifications/preferences")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<NotificationPrefRequest> updatePrefs(@RequestBody NotificationPrefRequest req) {
        return ApiResponse.success(v13Service.updateNotificationPref(req));
    }
}
