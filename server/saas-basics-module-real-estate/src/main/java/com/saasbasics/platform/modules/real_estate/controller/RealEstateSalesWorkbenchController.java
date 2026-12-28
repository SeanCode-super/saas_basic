package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateSalesWorkbenchController {

    private final RealEstatePoolAndTransferService poolService;
    private final RealEstateFollowUpAndVisitService visitService;
    private final RealEstateAiRecapService aiRecapService;

    public RealEstateSalesWorkbenchController(
            RealEstatePoolAndTransferService poolService,
            RealEstateFollowUpAndVisitService visitService,
            RealEstateAiRecapService aiRecapService) {
        this.poolService = poolService;
        this.visitService = visitService;
        this.aiRecapService = aiRecapService;
    }

    // ==================== B02 公海、派单与转交 ====================

    @PostMapping("/pools")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<Long> createPool(@Valid @RequestBody PoolCreateRequest req) {
        var actor = com.saasbasics.platform.common.auth.AuthContext.get();
        RealEstateRoleAccess.require(actor,"manage","team");
        if (!RealEstateRoleAccess.has(actor,"manage") && (req.scopeRefId()!=null || !"STORE".equals(req.scopeType()))) {
            throw new com.saasbasics.platform.common.exception.BizException("FORBIDDEN","店长只能建立自己门店的公海");
        }
        return ApiResponse.success(poolService.createPool(req));
    }

    @GetMapping("/pools")
    @RequirePermission("biz_real_estate:pool")
    public ApiResponse<List<com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.PoolChoice>> listPools() {
        return ApiResponse.success(poolService.poolChoices());
    }

    @GetMapping("/pools/opportunities/count")
    @RequirePermission("biz_real_estate:pool")
    public ApiResponse<Long> poolCount() {
        return ApiResponse.success(poolService.countPoolOpportunities());
    }

    @GetMapping("/pools/opportunities")
    @RequirePermission("biz_real_estate:pool")
    public ApiResponse<List<PoolOpportunityCardResponse>> listPoolOpportunities(
            @RequestParam(required = false) Long poolId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(poolService.listPoolOpportunities(poolId, page, size));
    }

    @PostMapping("/opportunities/{id}/assign")
    @RequirePermission("biz_real_estate:assign")
    public ApiResponse<AssignmentResponse> assignOrTransfer(
            @PathVariable Long id,
            @Valid @RequestBody AssignOpportunityRequest req) {
        return ApiResponse.success(poolService.assignOrTransfer(id, req));
    }

    @GetMapping("/assignments/pending")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<AssignmentResponse>> listPendingAssignments() {
        return ApiResponse.success(poolService.listPendingAssignments());
    }

    @PostMapping("/assignments/{assignmentId}/accept")
    @RequirePermission("biz_real_estate:pool")
    public ApiResponse<AssignmentResponse> acceptAssignment(@PathVariable Long assignmentId) {
        return ApiResponse.success(poolService.respondAssignment(assignmentId, true, null, null));
    }

    @PostMapping("/assignments/{assignmentId}/reject")
    @RequirePermission("biz_real_estate:pool")
    public ApiResponse<AssignmentResponse> rejectAssignment(
            @PathVariable Long assignmentId,
            @RequestParam(required = false) String reason) {
        return ApiResponse.success(poolService.respondAssignment(assignmentId, false, reason, null));
    }

    @PostMapping({"/opportunities/{id}/drop-to-pool", "/opportunities/{id}/drop"})
    @RequirePermission("biz_real_estate:pool")
    public ApiResponse<AssignmentResponse> dropToPool(
            @PathVariable Long id,
            @Valid @RequestBody DropToPoolRequest req) {
        return ApiResponse.success(poolService.dropToPool(id, req));
    }

    @PostMapping("/opportunities/{id}/claim")
    @RequirePermission("biz_real_estate:pool")
    public ApiResponse<AssignmentResponse> claimFromPool(@PathVariable Long id) {
        return ApiResponse.success(poolService.claimFromPool(id));
    }

    @GetMapping("/opportunities/{id}/contributions")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<ContributionEventResponse>> listContributions(@PathVariable Long id) {
        return ApiResponse.success(poolService.listContributions(id));
    }

    // ==================== B03/B04/B05 跟进、邀约、日带看、工作计划与代班 ====================

    @PostMapping("/follow-ups")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<FollowUpResponse> addFollowUp(@Valid @RequestBody FollowUpCreateRequest req) {
        return ApiResponse.success(visitService.addFollowUp(req));
    }

    @GetMapping("/opportunities/{id}/follow-ups")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<FollowUpResponse>> listFollowUps(@PathVariable Long id) {
        return ApiResponse.success(visitService.listFollowUps(id));
    }

    @GetMapping("/opportunities/{id}/follow-ups/history")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<FollowUpPage> followUpHistory(@PathVariable Long id,
            @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE_TIME) java.time.LocalDateTime beforeOccurredAt,
            @RequestParam(required=false) Long beforeId,@RequestParam(defaultValue="25") int size) {
        return ApiResponse.success(visitService.followUpPage(id,beforeOccurredAt,beforeId,size));
    }


    @PostMapping("/invitations")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<InvitationResponse> createInvitation(@Valid @RequestBody InvitationCreateRequest req) {
        return ApiResponse.success(visitService.createInvitation(req));
    }

    @PostMapping("/invitations/{invitationId}/respond")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<InvitationResponse> respondInvitation(
            @PathVariable Long invitationId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody InvitationResponseRequest req) {
        return ApiResponse.success(visitService.respondInvitation(invitationId, req, idempotencyKey));
    }

    @PostMapping("/visits/{id}/reschedule")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<VisitAppointmentResponse> rescheduleVisit(
            @PathVariable Long id,
            @Valid @RequestBody RescheduleVisitRequest req) {
        return ApiResponse.success(visitService.rescheduleVisit(id, req));
    }

    @PostMapping("/visits/{id}/complete")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<VisitAppointmentResponse> completeVisit(
            @PathVariable Long id,
            @Valid @RequestBody VisitCompletionRequest req) {
        return ApiResponse.success(visitService.completeVisit(id, req));
    }

    @PostMapping("/visits/walk-in")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<VisitAppointmentResponse> recordWalkInVisit(@Valid @RequestBody WalkInVisitRequest req) {
        return ApiResponse.success(visitService.recordWalkInVisit(req));
    }

    @GetMapping("/home/agenda-counts")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<AgendaCounts> agendaCounts(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return ApiResponse.success(visitService.agendaCounts(date));
    }

    @GetMapping("/visits/daily")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<VisitAppointmentResponse>> listDailyVisits(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return ApiResponse.success(visitService.listDailyVisits(date));
    }

    @GetMapping("/visits/range")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<VisitAppointmentResponse>> listVisitRange(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
            @RequestParam(defaultValue = "MY") String scope) {
        return ApiResponse.success(visitService.listVisitRange(startDate, endDate, scope));
    }

    @PostMapping("/work-plans")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<WorkPlanResponse> createWorkPlan(@Valid @RequestBody WorkPlanCreateRequest req) {
        return ApiResponse.success(visitService.createWorkPlan(req));
    }

    @GetMapping("/work-plans")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<WorkPlanResponse>> listWorkPlans(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate) {
        return ApiResponse.success(visitService.listWorkPlans(date, endDate));
    }

    @PostMapping("/work-plans/{id}/complete")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<WorkPlanResponse> completeWorkPlan(
            @PathVariable Long id,
            @RequestBody(required = false) WorkPlanCompleteRequest req) {
        return ApiResponse.success(visitService.completeWorkPlan(id, req));
    }

    @PostMapping("/work-plans/{id}/reopen")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<WorkPlanResponse> reopenWorkPlan(@PathVariable Long id) {
        return ApiResponse.success(visitService.reopenWorkPlan(id));
    }

    @PostMapping("/work-plans/{id}/carry-over")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<WorkPlanResponse> carryOverWorkPlan(
            @PathVariable Long id,
            @Valid @RequestBody WorkPlanCarryOverRequest req) {
        return ApiResponse.success(visitService.carryOverWorkPlan(id, req));
    }

    @PostMapping("/leave-delegations")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<LeaveDelegationResponse> submitLeaveAndDelegate(@Valid @RequestBody LeaveDelegationRequest req) {
        return ApiResponse.success(visitService.submitLeaveAndApproveDelegation(req));
    }

    @PostMapping("/leave-delegations/{id}/decision")
    @RequirePermission("biz_real_estate:team")
    public ApiResponse<LeaveDelegationResponse> decideLeave(@PathVariable long id,@RequestParam(required=false) Long delegateUserId,@RequestParam boolean approved) {
        return ApiResponse.success(visitService.decideLeave(id,delegateUserId,approved));
    }

    @GetMapping("/leave-delegations")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<LeaveDelegationResponse>> listLeaveDelegations() {
        return ApiResponse.success(visitService.listLeaveDelegations());
    }

    // ==================== B06 AI 口述复盘与草稿 ====================

    @GetMapping("/ai/recaps/availability/{id}")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<Boolean> ability(@PathVariable long id) {
        return ApiResponse.success(aiRecapService.textAvailable(id));
    }

    @PostMapping("/ai/recaps/drafts")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<AiRecapDraftResponse> generateAiRecapDraft(@Valid @RequestBody AiRecapGenerateRequest req) {
        return ApiResponse.success(aiRecapService.generateDraft(req));
    }

    @PostMapping("/ai/recaps/drafts/{draftId}/confirm")
    @RequirePermission("biz_real_estate:ai")
    public ApiResponse<AiRecapDraftResponse> confirmAiRecapDraft(
            @PathVariable Long draftId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody(required = false) AiRecapConfirmRequest req) {
        return ApiResponse.success(aiRecapService.confirmDraft(draftId, req, idempotencyKey));
    }

    @GetMapping("/opportunities/{id}/ai-recaps")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<AiRecapDraftResponse>> listAiRecapDrafts(@PathVariable Long id) {
        return ApiResponse.success(aiRecapService.listDrafts(id));
    }
}
