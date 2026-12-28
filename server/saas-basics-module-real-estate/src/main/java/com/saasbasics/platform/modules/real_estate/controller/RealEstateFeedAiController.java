package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.dto.ReFeedAiDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateFeedAiService;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

/**
 * 信息流 AI 提转化闭环四大引擎接口（PC + App 共用）
 */
@RestController
@RequestMapping("/api/real-estate/ai/feed")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateFeedAiController {

    private final RealEstateFeedAiService feedAiService;

    public RealEstateFeedAiController(RealEstateFeedAiService feedAiService) {
        this.feedAiService = feedAiService;
    }

    @GetMapping("/roi")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<FeedRoiDashboardResponse> getFeedRoi(
            @RequestParam(required = false) String month) {
        return ApiResponse.success(feedAiService.getFeedRoiDashboard(month));
    }

    @PostMapping("/roi/budgets")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<FeedRoiDashboardResponse> saveChannelBudget(
            @RequestBody AdChannelBudgetSaveRequest req) {
        return ApiResponse.success(feedAiService.saveChannelBudget(req));
    }

    @GetMapping("/golden-rescue")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<GoldenRescueResponse> getGoldenRescue() {
        return ApiResponse.success(feedAiService.getGoldenRescueRadar());
    }

    @PostMapping("/golden-rescue/{opportunityId}/reassign")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<RescueReassignReceipt> rescueReassign(
            @PathVariable Long opportunityId,
            @RequestBody Map<String, Object> body) {
        Long targetUserId = body != null && body.get("targetUserId") instanceof Number n ? n.longValue() : null;
        return ApiResponse.success(feedAiService.rescueReassign(opportunityId, targetUserId));
    }

    @GetMapping("/intent-grading")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<AiIntentGradingResponse> getIntentGrading() {
        return ApiResponse.success(feedAiService.getAiIntentGrading());
    }

    @GetMapping("/dormant-wakeup")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<DormantWakeupResponse> getDormantWakeup(
            @RequestParam(defaultValue = "DISCOUNT_SPECIAL") String triggerType,
            @RequestParam(required = false) String projectName,
            @RequestParam(required = false) String hookDetail) {
        return ApiResponse.success(feedAiService.getDormantWakeupCandidates(triggerType, projectName, hookDetail));
    }

    @PostMapping("/dormant-wakeup/dispatch")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<DormantWakeupDispatchReceipt> dispatchDormantWakeup(
            @RequestBody DormantWakeupDispatchRequest req) {
        return ApiResponse.success(feedAiService.dispatchWakeupTasks(req));
    }

    @GetMapping("/calls/{callId}/deep-analysis")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CallDeepAnalysisResponse> analyzeCallDeep(
            @PathVariable Long callId,
            @RequestParam(defaultValue = "false") boolean refresh) {
        return ApiResponse.success(feedAiService.analyzeCallDeep(callId, refresh));
    }

    @GetMapping("/calls/team-playbook")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<TeamCallPlaybookResponse> getTeamCallPlaybook() {
        return ApiResponse.success(feedAiService.getTeamCallPlaybook());
    }

    @GetMapping("/visit-conversion")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<VisitConversionResponse> getVisitConversion() {
        return ApiResponse.success(feedAiService.getVisitConversionRadar());
    }

    @GetMapping("/customers/audio-groups")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<java.util.List<CustomerAudioGroupSummaryItem>> listCustomerAudioGroups() {
        return ApiResponse.success(feedAiService.listCustomerAudioGroups());
    }

    @GetMapping("/opportunities/{opportunityId}/audio-synthesis")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CustomerAudioSynthesisResponse> analyzeCustomerAudioSynthesis(
            @PathVariable Long opportunityId,
            @RequestParam(defaultValue = "false") boolean refresh) {
        return ApiResponse.success(feedAiService.analyzeCustomerAudioSynthesis(opportunityId, refresh));
    }
}
