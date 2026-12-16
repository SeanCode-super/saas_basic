package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReSubtreeGovernanceDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSubtreeGovernanceService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate/governance/subtree")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateSubtreeGovernanceController {

    private final RealEstateSubtreeGovernanceService service;

    public RealEstateSubtreeGovernanceController(RealEstateSubtreeGovernanceService service) {
        this.service = service;
    }

    @GetMapping("/dossier")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<PerformanceDossierResponse> performanceDossier(
            @RequestParam(required = false) Long deptId,
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "MONTH") String periodType,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate) {
        return ApiResponse.success(service.getPerformanceDossier(deptId, userId, periodType, startDate, endDate));
    }

    @GetMapping("/opportunities")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<SubordinateOpportunityRow>> opportunities(
            @RequestParam(required = false) Long deptId,
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "false") boolean overdueOnly) {
        return ApiResponse.success(service.listSubordinateOpportunities(deptId, userId, overdueOnly));
    }

    @GetMapping("/activities")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<SubordinateActivityRow>> activities(
            @RequestParam(required = false) Long deptId,
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "MONTH") String periodType,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate) {
        return ApiResponse.success(service.listSubordinateActivities(deptId, userId, periodType, startDate, endDate));
    }

    @GetMapping("/peers")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<PeerUserOption>> peers() {
        return ApiResponse.success(service.listSubtreePeers());
    }

    @PostMapping("/opportunities/reassign")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<ActionReceiptResponse> batchReassign(@Valid @RequestBody BatchReassignRequest req) {
        return ApiResponse.success(service.batchReassign(req));
    }

    @PostMapping("/opportunities/drop-pool")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<ActionReceiptResponse> batchDropPool(@Valid @RequestBody BatchDropPoolRequest req) {
        return ApiResponse.success(service.batchDropToPool(req));
    }

    @PutMapping("/personal-target")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<ActionReceiptResponse> savePersonalTarget(@Valid @RequestBody SavePersonalTargetRequest req) {
        return ApiResponse.success(service.savePersonalTarget(req));
    }

    @PostMapping("/users/transfer-dept")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<ActionReceiptResponse> transferDept(@Valid @RequestBody TransferDeptRequest req) {
        return ApiResponse.success(service.transferEmployeeDept(req));
    }

    @PutMapping("/delegate-scope")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<ActionReceiptResponse> delegateScope(@Valid @RequestBody DelegateScopeRequest req) {
        return ApiResponse.success(service.delegateScopeWithCeiling(req));
    }

    @PostMapping("/departments")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<ActionReceiptResponse> createSubDepartment(@Valid @RequestBody CreateSubDeptRequest req) {
        return ApiResponse.success(service.createSubDepartment(req));
    }

    @GetMapping("/approvals")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<PendingApprovalItem>> pendingApprovals(
            @RequestParam(required = false) Long deptId,
            @RequestParam(required = false) Long userId) {
        return ApiResponse.success(service.listPendingApprovals(deptId, userId));
    }

    @PostMapping("/approvals/decide")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<ActionReceiptResponse> decideApproval(@Valid @RequestBody ApprovalDecisionRequest req) {
        return ApiResponse.success(service.decideApproval(req));
    }

    @PostMapping("/users/offboard-handover")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<OffboardHandoverReceipt> offboardHandover(@Valid @RequestBody OffboardHandoverRequest req) {
        return ApiResponse.success(service.offboardHandover(req));
    }

    @GetMapping("/finance-ledger")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<FinanceLedgerResponse> financeLedger(
            @RequestParam(required = false) Long deptId,
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "MONTH") String periodType,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate) {
        return ApiResponse.success(service.getFinanceLedger(deptId, userId, periodType, startDate, endDate));
    }

    @GetMapping("/risk-audit")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<RiskAuditResponse> riskAudit(
            @RequestParam(required = false) Long deptId,
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "MONTH") String periodType,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate) {
        return ApiResponse.success(service.getRiskAudit(deptId, userId, periodType, startDate, endDate));
    }
}
