package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAiConversionService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAiConversionService.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAiEmpowermentService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/real-estate/ai")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateAiEmpowermentController {

    private final RealEstateAiEmpowermentService service;
    private final RealEstateAiConversionService conversionService;

    public RealEstateAiEmpowermentController(
            RealEstateAiEmpowermentService service,
            RealEstateAiConversionService conversionService) {
        this.service = service;
        this.conversionService = conversionService;
    }

    @PostMapping("/executive-brief")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ExecutiveBriefResponse> executiveBrief(@RequestBody(required = false) ExecutiveBriefRequest req) {
        return ApiResponse.success(service.generateExecutiveBrief(req));
    }

    @PostMapping("/opportunities/{opportunityId}/deal-copilot")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<DealCopilotResponse> dealCopilot(@PathVariable Long opportunityId) {
        return ApiResponse.success(service.generateDealCopilot(opportunityId));
    }

    @PostMapping(value = "/projects/parse-materials", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @RequirePermission("biz_real_estate:project")
    public ApiResponse<ProjectMaterialExtractResponse> parseProjectMaterials(
            @RequestParam(required = false) Long projectId,
            @RequestParam(required = false) String rawText,
            @RequestParam(required = false) MultipartFile planImage,
            @RequestParam(defaultValue = "false") boolean autoApplyToProject) {
        return ApiResponse.success(service.parseProjectMaterials(projectId, rawText, planImage, autoApplyToProject));
    }

    @PostMapping("/opportunities/{opportunityId}/proposal")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ProposalResponse> generateBuyerProposal(
            @PathVariable Long opportunityId,
            @RequestBody(required = false) ProposalRequest req) {
        return ApiResponse.success(service.generateBuyerProposal(opportunityId, req));
    }

    @PostMapping("/ask-data")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<AskDataResponse> askBusinessData(@RequestBody AskDataRequest req) {
        return ApiResponse.success(service.askBusinessData(req));
    }

    @PostMapping("/compliance-audit")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ComplianceAuditResponse> auditCompliance(@RequestBody ComplianceAuditRequest req) {
        return ApiResponse.success(service.auditComplianceTranscript(req));
    }

    @PostMapping("/roleplay")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<RoleplayResponse> salesRoleplay(@RequestBody RoleplayRequest req) {
        return ApiResponse.success(service.runSalesRoleplay(req));
    }

    @PostMapping("/extract-lead")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<LeadExtractResponse> extractLead(@RequestBody LeadExtractRequest req) {
        return ApiResponse.success(conversionService.extractLeadFromChat(req));
    }

    @GetMapping("/conversion-radar")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ConversionRadarResponse> conversionRadar(
            @RequestParam(required = false, defaultValue = "ALL") String sourceFilter) {
        return ApiResponse.success(conversionService.getConversionRadar(sourceFilter));
    }

    @PostMapping("/opportunities/{opportunityId}/conversion-nudge")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ConversionNudgeResponse> nudgeConversion(
            @PathVariable Long opportunityId,
            @RequestBody(required = false) ConversionNudgeRequest req) {
        return ApiResponse.success(conversionService.nudgeConversion(opportunityId, req));
    }
}
