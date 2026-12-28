package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateFinanceAndServiceController {

    @org.springframework.beans.factory.annotation.Autowired private RealEstateTierCommissionService tiers;
    @GetMapping("/commission/tiers")
    public ApiResponse<List<com.saasbasics.platform.modules.real_estate.dto.CommissionTierRule>> tiers(@RequestParam Long projectId) {
        return ApiResponse.success(tiers.list(projectId));
    }
    @PostMapping("/commission/tiers")
    @RequirePermission("biz_real_estate:commission_rules")
    public ApiResponse<Void> tier(@RequestBody com.saasbasics.platform.modules.real_estate.dto.CommissionTierRule rule) {
        tiers.publish(rule);return ApiResponse.success(null);
    }
    private final RealEstateFinanceAndOaService financeService;
    private final RealEstateAfterSalesAndGovernanceService afterSalesService;

    public RealEstateFinanceAndServiceController(
            RealEstateFinanceAndOaService financeService,
            RealEstateAfterSalesAndGovernanceService afterSalesService) {
        this.financeService = financeService;
        this.afterSalesService = afterSalesService;
    }

    // ==================== D01–D02 实收、分佣与经营账 ====================

    @PostMapping("/commission-schemes")
    @RequirePermission("biz_real_estate:commission_rules")
    public ApiResponse<CommissionSchemeResponse> saveScheme(@Valid @RequestBody CommissionSchemeCreateRequest req) {
        return ApiResponse.success(financeService.saveScheme(req));
    }

    public record LedgerExport(@jakarta.validation.constraints.NotEmpty @jakarta.validation.constraints.Size(max=150) List<Long> ledgerIds) {}
    @PostMapping("/commissions/ledgers/export")
    public void exportLedgers(@Valid @RequestBody LedgerExport selection,jakarta.servlet.http.HttpServletResponse response) throws java.io.IOException {
        String csv=financeService.commissionCsv(selection.ledgerIds());
        response.setContentType("text/csv; charset=UTF-8");
        response.setHeader("Content-Disposition","attachment; filename=\"commission-ledgers.csv\"");
        response.getWriter().write(csv);
    }

    @PostMapping("/receipts")
    @RequirePermission("biz_real_estate:cashier")
    public ApiResponse<ReceiptRecordResponse> recordReceipt(
            @Valid @RequestBody ReceiptRecordRequest req,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        return ApiResponse.success(financeService.recordReceipt(req, idempotencyKey));
    }

    @PostMapping("/commissions/clawback")
    @RequirePermission("biz_real_estate:commission_adjust")
    public ApiResponse<List<CommissionLedgerResponse>> clawback(@Valid @RequestBody CommissionClawbackRequest req) {
        return ApiResponse.success(financeService.clawbackOrderCommissions(req));
    }

    @GetMapping("/commissions/ledgers")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<CommissionLedgerResponse>> listLedgers(
            @RequestParam(required = false) Long orderId,
            @RequestParam(required = false) Long beneficiaryUserId, @RequestParam(required = false) Long recordId,
            @RequestParam(required = false) Long projectId, @RequestParam(required = false) Long beforeId,
            @RequestParam(defaultValue="false") boolean adjustmentsOnly, @RequestParam(defaultValue="150") int size) {
        return ApiResponse.success(financeService.listLedgers(orderId,beneficiaryUserId,recordId,projectId,beforeId,adjustmentsOnly,size));
    }

    @PostMapping("/expenses")
    @RequirePermission("biz_real_estate:oa")
    public ApiResponse<DirectExpenseResponse> submitExpense(@Valid @RequestBody DirectExpenseRequest req) {
        return ApiResponse.success(financeService.submitDirectExpense(req));
    }

    @GetMapping("/expenses")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<DirectExpenseResponse>> listExpenses(@RequestParam(required = false) Long projectId) {
        return ApiResponse.success(financeService.listDirectExpenses(projectId));
    }

    @PostMapping("/expenses/{expenseId}/approve")
    @RequirePermission("biz_real_estate:cash_review")
    public ApiResponse<DirectExpenseResponse> approveExpense(
            @PathVariable Long expenseId,
            @RequestParam(defaultValue = "true") boolean approved) {
        return ApiResponse.success(financeService.approveDirectExpense(expenseId, approved));
    }

    @GetMapping("/finance/overview")
    @RequirePermission("biz_real_estate:cashier")
    public ApiResponse<FinanceOverviewResponse> getFinanceOverview(
            @RequestParam(required = false) Long projectId,@RequestParam(defaultValue="CNY") String currency) {
        return ApiResponse.success(financeService.getFinanceOverview(projectId,currency));
    }

    // ==================== D03–D06 售后办证、导入、离线冲突与预警 ====================

    @PostMapping("/after-sales/tickets")
    @RequirePermission("biz_real_estate:service")
    public ApiResponse<AfterSalesTicketResponse> createTicket(@Valid @RequestBody AfterSalesTicketCreateRequest req) {
        return ApiResponse.success(afterSalesService.createTicket(req));
    }

    @PutMapping("/after-sales/tickets/{ticketId}")
    @RequirePermission("biz_real_estate:service")
    public ApiResponse<AfterSalesTicketResponse> updateTicket(
            @PathVariable Long ticketId,
            @RequestBody AfterSalesTicketUpdateRequest req) {
        return ApiResponse.success(afterSalesService.updateTicket(ticketId, req));
    }

    @PostMapping("/after-sales/reassign-departed")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<Integer> reassignDeparted(
            @RequestParam Long fromUserId,
            @RequestParam Long toUserId) {
        return ApiResponse.success(afterSalesService.reassignDepartedTickets(fromUserId, toUserId));
    }

    @GetMapping("/after-sales/tickets")
    @RequirePermission("biz_real_estate:service")
    public ApiResponse<List<AfterSalesTicketResponse>> listTickets(@RequestParam(required = false) Long orderId, @RequestParam(required = false) Long recordId, @RequestParam(required = false) String ticketType) {
        return ApiResponse.success(afterSalesService.listTickets(orderId, recordId, ticketType));
    }

    @PostMapping("/import/legacy")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<LegacyImportResponse> importLegacy(@Valid @RequestBody LegacyImportRequest req) {
        return ApiResponse.success(afterSalesService.importLegacyData(req));
    }

    @org.springframework.beans.factory.annotation.Autowired
    private com.saasbasics.platform.common.auth.OfflineWorkspaceGuard offlineGuard;

    private void requireOfflineScope() {
        var attrs = org.springframework.web.context.request.RequestContextHolder.currentRequestAttributes();
        var http = ((org.springframework.web.context.request.ServletRequestAttributes) attrs).getRequest();
        offlineGuard.requireOffline(com.saasbasics.platform.common.auth.AuthContext.requirePrincipal(),
                http.getHeader("X-Workspace-Id"), http.getHeader("X-Workspace-Version"));
    }

    @PostMapping("/offline/sync-draft")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<OfflineConflictResponse> syncOfflineDraft(
            @Valid @RequestBody OfflineSyncRequest req) {
        requireOfflineScope();
        return ApiResponse.success(afterSalesService.syncOfflineDraft(req, null));
    }

    @GetMapping("/offline/conflicts")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<OfflineConflictResponse>> listOfflineConflicts() {
        requireOfflineScope();
        return ApiResponse.success(afterSalesService.listOfflineConflicts());
    }

    @PostMapping("/offline/conflicts/{conflictId}/resolve")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<OfflineConflictResponse> resolveOfflineConflict(
            @PathVariable Long conflictId,
            @RequestParam(defaultValue = "false") boolean acceptLocal) {
        requireOfflineScope();
        return ApiResponse.success(afterSalesService.resolveOfflineConflict(conflictId, acceptLocal));
    }

    @GetMapping("/alerts")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<AlertItemResponse>> listAlerts() {
        return ApiResponse.success(afterSalesService.listUnifiedAlerts());
    }
}
