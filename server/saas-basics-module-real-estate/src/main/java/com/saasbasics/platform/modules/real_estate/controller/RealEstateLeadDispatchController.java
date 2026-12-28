package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.dto.ReSubtreeGovernanceDtos.PeerUserOption;
import com.saasbasics.platform.modules.real_estate.service.RealEstateLeadDispatchService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateLeadDispatchService.LeadDispatchHistoryItem;
import com.saasbasics.platform.modules.real_estate.service.RealEstateLeadDispatchService.LeadDispatchLedgerResponse;
import com.saasbasics.platform.modules.real_estate.service.RealEstateLeadDispatchService.LeadDispatchReceipt;
import com.saasbasics.platform.modules.real_estate.service.RealEstateLeadDispatchService.LeadDispatchRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateLeadDispatchService.LeadNudgeRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateLeadDispatchService.LeadReassignRequest;
import com.saasbasics.platform.modules.real_estate.service.RealEstateLeadDispatchService.OpportunityTimelineEvent;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 独立「客资管理」接口：由独立权限 biz_real_estate:lead_dispatch 控制，
 * 支持下发、全链路进度台账、改派与催办。
 */
@RestController
@RequestMapping("/api/real-estate/opportunities")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateLeadDispatchController {

    private final RealEstateLeadDispatchService leadDispatchService;

    public RealEstateLeadDispatchController(RealEstateLeadDispatchService leadDispatchService) {
        this.leadDispatchService = leadDispatchService;
    }

    @GetMapping("/{opportunityId}/timeline")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<OpportunityTimelineEvent>> getTimeline(@PathVariable Long opportunityId) {
        return ApiResponse.success(leadDispatchService.getOpportunityTimeline(opportunityId));
    }

    @GetMapping("/dispatch-targets")
    @RequirePermission("biz_real_estate:lead_dispatch")
    public ApiResponse<List<PeerUserOption>> listTargets() {
        return ApiResponse.success(leadDispatchService.listDispatchTargets());
    }

    @GetMapping("/dispatch-ledger")
    @RequirePermission("biz_real_estate:lead_dispatch")
    public ApiResponse<LeadDispatchLedgerResponse> getLedger() {
        return ApiResponse.success(leadDispatchService.getDispatchLedger());
    }

    @GetMapping("/dispatch-ledger/paged")
    @RequirePermission("biz_real_estate:lead_dispatch")
    public ApiResponse<RealEstateLeadDispatchService.LeadDispatchPagedResponse> getLedgerPaged(
            @RequestParam(required = false, defaultValue = "ALL") String statusFilter,
            @RequestParam(required = false) Long ownerUserId,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(leadDispatchService.getDispatchLedgerPaged(statusFilter, ownerUserId, keyword, page, size));
    }

    @GetMapping("/dispatch/{opportunityId}/history")
    @RequirePermission("biz_real_estate:lead_dispatch")
    public ApiResponse<List<LeadDispatchHistoryItem>> listHistory(@PathVariable Long opportunityId) {
        return ApiResponse.success(leadDispatchService.listDispatchHistory(opportunityId));
    }

    @PostMapping("/dispatch")
    @RequirePermission("biz_real_estate:lead_dispatch")
    public ApiResponse<LeadDispatchReceipt> dispatch(@Valid @RequestBody LeadDispatchRequest request) {
        return ApiResponse.success(leadDispatchService.dispatchCompanyLead(request));
    }

    @PostMapping("/dispatch/{opportunityId}/reassign")
    @RequirePermission("biz_real_estate:lead_dispatch")
    public ApiResponse<LeadDispatchReceipt> reassign(
            @PathVariable Long opportunityId,
            @Valid @RequestBody LeadReassignRequest request) {
        return ApiResponse.success(leadDispatchService.reassignDispatchedLead(opportunityId, request));
    }

    @PostMapping("/dispatch/{opportunityId}/nudge")
    @RequirePermission("biz_real_estate:lead_dispatch")
    public ApiResponse<LeadDispatchReceipt> nudge(
            @PathVariable Long opportunityId,
            @RequestBody(required = false) LeadNudgeRequest request) {
        return ApiResponse.success(leadDispatchService.nudgeDispatchedLead(opportunityId, request));
    }
}
