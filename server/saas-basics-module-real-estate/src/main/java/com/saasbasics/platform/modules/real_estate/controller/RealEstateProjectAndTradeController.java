package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateProjectAndTradeController {

    private final RealEstateProjectAndInventoryService projectService;
    private final RealEstateTradeAndMatchService tradeService;
    private final RealEstatePublicCatalogService publicCatalogService;

    public RealEstateProjectAndTradeController(
            RealEstateProjectAndInventoryService projectService,
            RealEstateTradeAndMatchService tradeService,
            RealEstatePublicCatalogService publicCatalogService) {
        this.projectService = projectService;
        this.tradeService = tradeService;
        this.publicCatalogService = publicCatalogService;
    }

    @GetMapping("/access")
    public ApiResponse<Boolean> access() {
        return ApiResponse.success(true);
    }

    // ==================== C01–C04 项目、3D 与销控 ====================

    @PostMapping("/projects")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<ProjectResponse> createOrUpdateProject(@Valid @RequestBody ProjectCreateRequest req) {
        return ApiResponse.success(projectService.createOrUpdateProject(req));
    }

    @GetMapping("/projects")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ProjectResponse>> listProjects(
            @RequestParam(defaultValue = "false") boolean includeInternalContacts,
            @RequestParam(required = false) Long beforeId, @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "100") int size) {
        return ApiResponse.success(projectService.listProjects(includeInternalContacts, beforeId, keyword, size));
    }

    @GetMapping("/catalog/projects")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<RealEstatePublicCatalogService.CatalogProjectItem>> listPublicCatalogProjects(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String city) {
        return ApiResponse.success(publicCatalogService.listCatalogProjects(keyword, city));
    }

    @PostMapping("/catalog/projects/{sourceProjectId}/import")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<RealEstatePublicCatalogService.CatalogImportResult> importPublicCatalogProject(
            @PathVariable Long sourceProjectId) {
        return ApiResponse.success(publicCatalogService.importCatalogProject(sourceProjectId));
    }

    @GetMapping("/inventory-summaries")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<InventorySummary>> inventorySummaries(@RequestParam List<Long> projectIds) {
        return ApiResponse.success(projectService.inventorySummaries(projectIds));
    }

    @GetMapping("/projects/{projectId}")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ProjectResponse> getProjectDetail(
            @PathVariable Long projectId,
            @RequestParam(defaultValue = "true") boolean externalView) {
        return ApiResponse.success(projectService.getProjectDetail(projectId, externalView));
    }

    @PostMapping("/projects/{projectId}/info-layers")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<ProjectInfoLayerResponse> upsertInfoLayer(
            @PathVariable Long projectId,
            @Valid @RequestBody ProjectInfoLayerRequest req) {
        return ApiResponse.success(projectService.upsertInfoLayer(projectId, req));
    }

    @GetMapping("/projects/{projectId}/effective-info")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ProjectEffectiveInfoResponse> resolveEffectiveInfo(
            @PathVariable Long projectId,
            @RequestParam(required = false) String phaseCode,
            @RequestParam(required = false) String buildingCode,
            @RequestParam(required = false) String unitLabel) {
        return ApiResponse.success(projectService.resolveEffectiveInfo(projectId, phaseCode, buildingCode, unitLabel));
    }

    @GetMapping("/projects/{projectId}/info-layers")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ProjectInfoLayerResponse>> listInfoLayers(@PathVariable Long projectId) {
        return ApiResponse.success(projectService.listInfoLayers(projectId));
    }

    @GetMapping("/filings")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<FilingResponse>> listFilings(@RequestParam(required = false) Long projectId, @RequestParam(required = false) Long recordId) {
        return ApiResponse.success(projectService.listFilings(projectId, recordId));
    }

    @PostMapping("/projects/{projectId}/model-bindings")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<ModelBindingResponse> saveModelBinding(
            @PathVariable Long projectId,
            @Valid @RequestBody ModelBindingRequest req) {
        return ApiResponse.success(projectService.saveModelBinding(projectId, req));
    }

    @GetMapping("/projects/{projectId}/model-nodes/{nodeId}/units")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<UnitResponse>> listUnitsByModelNode(
            @PathVariable Long projectId,
            @PathVariable String nodeId) {
        return ApiResponse.success(projectService.listUnitsByModelNode(projectId, nodeId));
    }

    @PostMapping("/projects/{projectId}/buildings")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<ProjectResponse> createBuilding(@PathVariable Long projectId, @Valid @RequestBody BuildingProfile building) {
        return ApiResponse.success(projectService.createBuilding(projectId, building));
    }

    @PostMapping("/projects/{projectId}/units")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<UnitResponse> createUnit(@PathVariable Long projectId, @Valid @RequestBody UnitUpsertItem unit) {
        return ApiResponse.success(projectService.createUnit(projectId, unit));
    }

    @PostMapping("/projects/{projectId}/units/batch")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<UnitBatchPreviewResponse> upsertUnits(
            @PathVariable Long projectId,
            @Valid @RequestBody UnitBatchUpsertRequest req) {
        return ApiResponse.success(projectService.upsertUnits(projectId, req));
    }

    @GetMapping("/projects/{projectId}/trade-room-options")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<com.saasbasics.platform.modules.real_estate.dto.TradeUnitChoice>> tradeRoomOptions(
            @PathVariable long projectId,@RequestParam(required=false) String keyword,@RequestParam(required=false) Long beforeId,
            @RequestParam(required=false) List<Long> ids,@RequestParam(defaultValue="50") int size) {
        return ApiResponse.success(projectService.tradeUnitChoices(projectId,keyword,beforeId,ids,size));
    }

    @GetMapping("/projects/{projectId}/inventory-page")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<InventoryPage> inventoryPage(
            @PathVariable long projectId, @RequestParam(required = false) String buildingCode,
            @RequestParam(required = false) String keyword, @RequestParam(defaultValue = "false") boolean saleableOnly,
            @RequestParam(required = false) Long beforeId, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(projectService.inventoryPage(projectId, buildingCode, keyword, saleableOnly, beforeId, size));
    }

    @GetMapping("/projects/{projectId}/units")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<UnitResponse>> listUnits(
            @PathVariable Long projectId,
            @RequestParam(required = false) String buildingCode,
            @RequestParam(required = false) String unitStatus,
            @RequestParam(required = false) Long unitId) {
        return ApiResponse.success(projectService.listUnits(projectId, buildingCode, unitStatus,unitId));
    }

    @PostMapping("/units/{unitId}/status")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<UnitResponse> changeUnitStatus(
            @PathVariable Long unitId,
            @Valid @RequestBody UnitStatusChangeRequest req) {
        return ApiResponse.success(projectService.changeUnitStatus(unitId, req));
    }

    @PostMapping("/units/{unitId}/external-conflict")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<UnitResponse> reportExternalConflict(
            @PathVariable Long unitId,
            @Valid @RequestBody ExternalConflictSyncRequest req) {
        return ApiResponse.success(projectService.reportExternalConflict(unitId, req));
    }

    // ==================== C03 报备与锁房 ====================

    @PostMapping("/units/{unitId}/resolve-conflict")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<UnitResponse> resolveConflict(@PathVariable Long unitId,@Valid @RequestBody ConflictResolution request) {
        return ApiResponse.success(projectService.resolveConflict(unitId,request));
    }

    @PostMapping("/filings")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<FilingResponse> submitFiling(@Valid @RequestBody FilingSubmitRequest req) {
        return ApiResponse.success(projectService.submitFiling(req));
    }

    @PostMapping("/filings/{filingId}/verify")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<FilingResponse> verifyFiling(
            @PathVariable Long filingId,
            @RequestBody FilingVerifyRequest req) {
        return ApiResponse.success(projectService.verifyFiling(filingId, req));
    }

    @PostMapping("/filings/{filingId}/adjudicate")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<FilingResponse> adjudicateFiling(
            @PathVariable Long filingId,
            @Valid @RequestBody FilingAdjudicateRequest req) {
        return ApiResponse.success(projectService.adjudicateFiling(filingId, req));
    }

    @PostMapping("/holds")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<UnitHoldResponse> requestHold(@Valid @RequestBody UnitHoldRequest req) {
        return ApiResponse.success(projectService.requestHold(req));
    }

    @PostMapping("/holds/{holdId}/confirm")
    @RequirePermission("biz_real_estate:unit")
    public ApiResponse<UnitHoldResponse> confirmAgencyHold(
            @PathVariable Long holdId,
            @RequestBody UnitHoldConfirmRequest req) {
        return ApiResponse.success(projectService.confirmAgencyHold(holdId, req));
    }

    @GetMapping("/holds")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<UnitHoldResponse>> listHolds(
            @RequestParam(required = false) Long projectId,
            @RequestParam(required = false) Long opportunityId, @RequestParam(required = false) Long recordId) {
        return ApiResponse.success(projectService.listHolds(projectId, opportunityId, recordId));
    }

    // ==================== C07 认筹排号与集中开盘 ====================

    @PostMapping("/lottery/chips")
    @RequirePermission("biz_real_estate:lottery")
    public ApiResponse<LotteryChipResponse> registerLotteryChip(@Valid @RequestBody LotteryChipCreateRequest req) {
        return ApiResponse.success(tradeService.registerLotteryChip(req));
    }

    @PostMapping("/lottery/{projectId}/{batchCode}/publish")
    @RequirePermission("biz_real_estate:lottery")
    public ApiResponse<List<LotteryChipResponse>> publishLotteryOrder(
            @PathVariable Long projectId,
            @PathVariable String batchCode) {
        return ApiResponse.success(tradeService.publishLotteryOrder(projectId, batchCode));
    }

    @PostMapping("/lottery/chips/{chipId}/select-unit")
    @RequirePermission("biz_real_estate:lottery")
    public ApiResponse<LotteryChipResponse> selectLotteryUnit(
            @PathVariable Long chipId,
            @Valid @RequestBody LotterySelectUnitRequest req) {
        return ApiResponse.success(tradeService.selectLotteryUnit(chipId, req));
    }

    // ==================== C05 & C08 报价与成交单 ====================

    @GetMapping("/lottery/chips")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<LotteryChipResponse>> listLotteryChips(
            @RequestParam(required = false) Long projectId,
            @RequestParam(required = false) String batchCode, @RequestParam(required = false) Long recordId) {
        return ApiResponse.success(tradeService.listLotteryChips(projectId, batchCode, recordId));
    }

    @PostMapping("/quotes")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<QuoteResponse> createQuote(@Valid @RequestBody QuoteCreateRequest req) {
        return ApiResponse.success(tradeService.createQuote(req));
    }

    @GetMapping("/quotes")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<QuoteResponse>> listQuotes(
            @RequestParam(required = false) Long projectId,
            @RequestParam(required = false) Long opportunityId, @RequestParam(required = false) Long recordId,
            @RequestParam(defaultValue = "false") boolean subscribable,@RequestParam(required = false) Long beforeId,
            @RequestParam(defaultValue = "150") int size) {
        return ApiResponse.success(tradeService.listQuotes(projectId, opportunityId, recordId,subscribable,beforeId,size));
    }

    @PostMapping("/quotes/{quoteId}/approve")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<QuoteResponse> approveQuote(
            @PathVariable Long quoteId,
            @RequestParam(defaultValue = "true") boolean approved) {
        return ApiResponse.success(tradeService.approveQuote(quoteId, approved));
    }

    @PostMapping("/orders/bundle")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<SaleBundleResponse> subscribeBundle(@Valid @RequestBody SaleBundleRequest req) {
        return ApiResponse.success(tradeService.subscribeBundle(req));
    }
    @GetMapping("/orders/{id}/bundle")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<SaleBundleResponse> saleBundle(@PathVariable Long id) {
        return ApiResponse.success(tradeService.saleBundle(id));
    }

    @PostMapping("/orders/subscribe")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<OrderResponse> subscribeOrder(@Valid @RequestBody OrderSubscribeRequest req) {
        return ApiResponse.success(tradeService.subscribeOrder(req));
    }

    public record SigningReview(List<String> verifiedMaterials) {}

    @PostMapping("/orders/{orderId}/sign")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<OrderResponse> confirmSigning(@PathVariable Long orderId,
            @RequestBody(required = false) SigningReview review) {
        return ApiResponse.success(tradeService.confirmSigning(orderId, review == null ? null : review.verifiedMaterials()));
    }

    @PostMapping("/orders/{orderId}/swap/initiate")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<OrderResponse> initiateSwap(
            @PathVariable Long orderId,
            @Valid @RequestBody OrderSwapRequest req) {
        return ApiResponse.success(tradeService.initiateSwap(orderId, req));
    }

    @PostMapping("/orders/{orderId}/swap/decide")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<OrderResponse> decideSwap(
            @PathVariable Long orderId,
            @RequestBody OrderSwapDecisionRequest req) {
        return ApiResponse.success(tradeService.decideSwap(orderId, req));
    }

    @PostMapping("/orders/{orderId}/modify")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<OrderResponse> modifyBuyerOrPayment(
            @PathVariable Long orderId,
            @RequestBody OrderModifyRequest req) {
        return ApiResponse.success(tradeService.modifyBuyerOrPayment(orderId, req));
    }

    @GetMapping("/orders/{orderId}/amendment")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<AmendmentDetails> pendingAmendment(@PathVariable Long orderId) {
        return ApiResponse.success(tradeService.pendingAmendment(orderId));
    }

    @PostMapping("/orders/{orderId}/amendments/{id}/review")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<OrderResponse> reviewAmendment(@PathVariable Long orderId,@PathVariable Long id,@Valid @RequestBody AmendmentDecision req) {
        return ApiResponse.success(tradeService.reviewAmendment(orderId,id,req));
    }

    @PostMapping("/orders/{orderId}/breach")
    @RequirePermission("biz_real_estate:trade")
    public ApiResponse<OrderResponse> handleBreach(
            @PathVariable Long orderId,
            @Valid @RequestBody OrderBreachRequest req) {
        return ApiResponse.success(tradeService.handleBreach(orderId, req));
    }

    @PostMapping("/orders/{orderId}/mortgage")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<OrderResponse> updateMortgageStage(
            @PathVariable Long orderId,
            @Valid @RequestBody OrderMortgageRequest req) {
        return ApiResponse.success(tradeService.updateMortgageStage(orderId, req));
    }

    @GetMapping("/orders")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<OrderResponse>> listOrders(
            @RequestParam(required = false) Long projectId,
            @RequestParam(required = false) String orderStatus, @RequestParam(required = false) Long recordId,
            @RequestParam(required = false) Long opportunityId,@RequestParam(required = false) Long beforeId,@RequestParam(defaultValue = "100") int size,
            @RequestParam(required = false) String orderNo) {
        return ApiResponse.success(tradeService.listOrders(projectId,orderStatus,recordId,opportunityId,beforeId,size,orderNo));
    }

    // ==================== C06 AI 选房匹配 ====================

    @PostMapping("/ai/match-units")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<AiMatchUnitResponse> matchUnits(@Valid @RequestBody AiMatchUnitRequest req) {
        return ApiResponse.success(tradeService.matchUnitsForOpportunity(req));
    }

    @PostMapping("/opportunities/{opportunityId}/match-rejections")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<MatchRejectionResponse> rejectMatchedUnit(
            @PathVariable Long opportunityId,
            @Valid @RequestBody MatchRejectionRequest req) {
        return ApiResponse.success(tradeService.rejectMatchedUnit(opportunityId, req));
    }

    @GetMapping("/opportunities/{opportunityId}/match-rejections")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<MatchRejectionResponse>> listMatchRejections(@PathVariable Long opportunityId) {
        return ApiResponse.success(tradeService.listMatchRejections(opportunityId));
    }

    @DeleteMapping("/opportunities/{opportunityId}/match-rejections/{unitId}")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Void> restoreMatchRejection(@PathVariable Long opportunityId, @PathVariable Long unitId) {
        tradeService.restoreMatchRejection(opportunityId, unitId);
        return ApiResponse.success(null);
    }
}
