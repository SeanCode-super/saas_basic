package com.saasbasics.platform.modules.crm.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.modules.crm.dto.*;
import com.saasbasics.platform.modules.crm.service.CrmService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/crm")
@RequireTenantFeature("crm")
public class CrmController {

    private final CrmService crmService;

    public CrmController(CrmService crmService) {
        this.crmService = crmService;
    }

    // 1. 核心看板与数据统计
    @GetMapping("/statistics")
    @RequirePermission("crm:customer:query")
    public ApiResponse<CrmStatisticsResponse> getStatistics() {
        return ApiResponse.success(crmService.getStatistics());
    }

    // 2. 销售线索
    @GetMapping("/clues")
    @RequirePermission("crm:clue:query")
    public ApiResponse<List<CrmClueResponse>> listClues(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size
    ) {
        return ApiResponse.success(crmService.listClues(status, keyword, page, size));
    }

    @PostMapping("/clues")
    @RequirePermission("crm:customer:create")
    public ApiResponse<CrmClueResponse> createClue(@RequestBody CrmClueSaveRequest req) {
        return ApiResponse.success(crmService.createClue(req));
    }

    @PostMapping("/clues/{id}/convert")
    @RequirePermission("crm:customer:create")
    public ApiResponse<CrmCustomerResponse> convertClueToCustomer(@PathVariable Long id) {
        return ApiResponse.success(crmService.convertClueToCustomer(id));
    }

    @DeleteMapping("/clues/{id}")
    @RequirePermission("crm:customer:create")
    public ApiResponse<Boolean> deleteClue(@PathVariable Long id) {
        crmService.deleteClue(id);
        return ApiResponse.success(true);
    }

    // 3. 客户档案与公海池
    @GetMapping("/customers")
    @RequirePermission("crm:customer:query")
    public ApiResponse<List<CrmCustomerResponse>> listCustomers(
            @RequestParam(required = false) Integer isPool,
            @RequestParam(defaultValue = "false") boolean mine,
            @RequestParam(required = false) Long id,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String level,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size
    ) {
        return ApiResponse.success(crmService.listCustomers(isPool, keyword, level, page, size, mine, id));
    }

    @GetMapping("/estate-integration")
    public ApiResponse<Boolean> estateIntegration() {
        return ApiResponse.success(crmService.estateWorkspaceEnabled());
    }

    @GetMapping("/customers/pool-count")
    @RequirePermission("crm:customer:query")
    public ApiResponse<Long> poolCustomerCount() {
        return ApiResponse.success(crmService.poolCustomerCount());
    }

    @PostMapping("/customers")
    @RequirePermission("crm:customer:create")
    public ApiResponse<CrmCustomerResponse> createCustomer(@Valid @RequestBody CrmCustomerSaveRequest req) {
        return ApiResponse.success(crmService.createCustomer(req));
    }

    @PostMapping("/customers/{id}/claim")
    @RequirePermission("crm:customer:claim")
    public ApiResponse<Boolean> claimCustomer(@PathVariable Long id) {
        crmService.claimCustomer(id);
        return ApiResponse.success(true);
    }

    @PostMapping("/customers/{id}/return-to-pool")
    @RequirePermission("crm:customer:return")
    public ApiResponse<Boolean> returnCustomerToPool(@PathVariable Long id, @RequestBody(required=false) Map<String,String> input) {
        crmService.returnCustomerToPool(id, input == null ? null : input.get("reason"));
        return ApiResponse.success(true);
    }

    @PostMapping("/customers/{id}/toggle-lock")
    @RequirePermission("crm:customer:create")
    public ApiResponse<Boolean> toggleCustomerLock(@PathVariable Long id) {
        crmService.toggleCustomerLock(id);
        return ApiResponse.success(true);
    }

    @DeleteMapping("/customers/{id}")
    @RequirePermission("crm:customer:create")
    public ApiResponse<Boolean> deleteCustomer(@PathVariable Long id) {
        crmService.deleteCustomer(id);
        return ApiResponse.success(true);
    }

    // 4. 销售商机漏斗
    @GetMapping("/businesses")
    @RequirePermission("crm:business:query")
    public ApiResponse<List<CrmBusinessResponse>> listBusinesses(
            @RequestParam(required = false) String stage,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size
    ) {
        return ApiResponse.success(crmService.listBusinesses(stage, keyword, page, size));
    }

    @PostMapping("/businesses")
    @RequirePermission("crm:customer:create")
    public ApiResponse<CrmBusinessResponse> createBusiness(@RequestBody CrmBusinessSaveRequest req) {
        return ApiResponse.success(crmService.createBusiness(req));
    }

    @PutMapping("/businesses/{id}/stage")
    @RequirePermission("crm:customer:create")
    public ApiResponse<Boolean> updateBusinessStage(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body
    ) {
        String stage = (String) body.get("stage");
        Integer winRate = body.containsKey("winRate") && body.get("winRate") != null
                ? Integer.parseInt(body.get("winRate").toString())
                : null;
        String lossReason = (String) body.get("lossReason");
        crmService.updateBusinessStage(id, stage, winRate, lossReason);
        return ApiResponse.success(true);
    }

    @DeleteMapping("/businesses/{id}")
    @RequirePermission("crm:customer:create")
    public ApiResponse<Boolean> deleteBusiness(@PathVariable Long id) {
        crmService.deleteBusiness(id);
        return ApiResponse.success(true);
    }

    // 5. 商务合同
    @GetMapping("/contracts")
    @RequirePermission("crm:contract:query")
    public ApiResponse<List<CrmContractResponse>> listContracts(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size
    ) {
        return ApiResponse.success(crmService.listContracts(status, keyword, page, size));
    }

    @PostMapping("/contracts")
    @RequirePermission("crm:customer:create")
    public ApiResponse<CrmContractResponse> createContract(@RequestBody CrmContractSaveRequest req) {
        return ApiResponse.success(crmService.createContract(req));
    }

    @PostMapping("/contracts/{id}/approve")
    @RequirePermission("crm:customer:create")
    public ApiResponse<Boolean> approveContract(
            @PathVariable Long id,
            @RequestBody Map<String, Boolean> body
    ) {
        boolean approve = body.getOrDefault("approve", true);
        crmService.approveContract(id, approve);
        return ApiResponse.success(true);
    }

    @DeleteMapping("/contracts/{id}")
    @RequirePermission("crm:customer:create")
    public ApiResponse<Boolean> deleteContract(@PathVariable Long id) {
        crmService.deleteContract(id);
        return ApiResponse.success(true);
    }

    // 6. 财务回款
    @GetMapping("/receivables")
    @RequirePermission("crm:receivable:query")
    public ApiResponse<List<CrmReceivableResponse>> listReceivables(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size
    ) {
        return ApiResponse.success(crmService.listReceivables(status, page, size));
    }

    @PostMapping("/receivables")
    @RequirePermission("crm:customer:create")
    public ApiResponse<CrmReceivableResponse> createReceivable(@RequestBody CrmReceivableSaveRequest req) {
        return ApiResponse.success(crmService.createReceivable(req));
    }

    @PostMapping("/receivables/{id}/approve")
    @RequirePermission("crm:customer:create")
    public ApiResponse<Boolean> approveReceivable(@PathVariable Long id) {
        crmService.approveReceivable(id);
        return ApiResponse.success(true);
    }

    @DeleteMapping("/receivables/{id}")
    @RequirePermission("crm:customer:create")
    public ApiResponse<Boolean> deleteReceivable(@PathVariable Long id) {
        crmService.deleteReceivable(id);
        return ApiResponse.success(true);
    }

    // 7. 全链路跟进记录
    @GetMapping("/follow-up-records")
    @RequirePermission("crm:customer:query")
    public ApiResponse<List<CrmFollowUpRecordResponse>> listFollowUpRecords(
            @RequestParam(required = false) String bizType,
            @RequestParam(required = false) Long bizId,
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) Long clueId,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size
    ) {
        String finalBizType = bizType;
        Long finalBizId = bizId;
        if (customerId != null) {
            finalBizType = "CUSTOMER";
            finalBizId = customerId;
        } else if (clueId != null) {
            finalBizType = "CLUE";
            finalBizId = clueId;
        }
        return ApiResponse.success(crmService.listFollowUpRecords(finalBizType, finalBizId, page, size));
    }

    @PostMapping("/follow-up-records")
    @RequirePermission("crm:customer:create")
    public ApiResponse<CrmFollowUpRecordResponse> addFollowUpRecord(@RequestBody CrmFollowUpRecordSaveRequest req) {
        return ApiResponse.success(crmService.addFollowUpRecord(req));
    }

    // 8. 快捷常用跟进纪要短语配置 (支持 PC 控制台动态配置)
    @GetMapping("/quick-phrases")
    @RequirePermission("crm:customer:query")
    public ApiResponse<List<String>> getQuickPhrases() {
        return ApiResponse.success(crmService.getQuickPhrases());
    }

    @PutMapping("/quick-phrases")
    @RequirePermission("crm:customer:create")
    public ApiResponse<List<String>> updateQuickPhrases(@RequestBody Map<String, List<String>> payload) {
        List<String> phrases = payload != null ? payload.get("phrases") : null;
        return ApiResponse.success(crmService.updateQuickPhrases(phrases));
    }
}
