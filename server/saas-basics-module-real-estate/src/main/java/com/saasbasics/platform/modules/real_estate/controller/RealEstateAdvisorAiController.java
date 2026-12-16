package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorAiService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/real-estate/ai/advisor")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateAdvisorAiController {

    private final RealEstateAdvisorAiService advisorAiService;

    public RealEstateAdvisorAiController(RealEstateAdvisorAiService advisorAiService) {
        this.advisorAiService = advisorAiService;
    }

    /** 1A. 事中·微信/谈单秒回外挂（文字输入） */
    @PostMapping("/reply-copilot")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ReplyCopilotResponse> replyCopilot(@RequestBody ReplyCopilotRequest req) {
        return ApiResponse.success(advisorAiService.replyCopilot(req));
    }

    /** 1B. 事中·微信秒回外挂（上传客户微信截图 → 视觉识图 + 3版即发回复） */
    @PostMapping(value = "/reply-copilot/screenshot", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ReplyCopilotResponse> replyCopilotFromScreenshot(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "opportunityId", required = false) Long opportunityId,
            @RequestParam(value = "scene", required = false, defaultValue = "WECHAT") String scene) {
        return ApiResponse.success(advisorAiService.replyCopilotFromScreenshot(file, opportunityId, scene));
    }

    /** 2A. 事后·零打字自动回写 CRM 档案预览 */
    @GetMapping("/opportunities/{opportunityId}/crm-sync-preview")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CrmSyncPreviewResponse> previewCrmAutoSync(@PathVariable Long opportunityId) {
        return ApiResponse.success(advisorAiService.previewCrmAutoSync(opportunityId));
    }

    /** 2B. 事后·零打字一键回写 CRM 档案、偏好、待办计划与跟进记录 */
    @PostMapping("/opportunities/{opportunityId}/crm-sync-apply")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<CrmSyncApplyResponse> applyCrmAutoSync(
            @PathVariable Long opportunityId,
            @RequestBody CrmSyncApplyRequest req) {
        return ApiResponse.success(advisorAiService.applyCrmAutoSync(opportunityId, req));
    }

    /** 3. 事前·30 秒拨前/带看前极速战前简报 */
    @GetMapping("/opportunities/{opportunityId}/battle-card")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<BattleCardResponse> getBattleCard(
            @PathVariable Long opportunityId,
            @RequestParam(value = "refresh", required = false, defaultValue = "false") boolean refresh) {
        return ApiResponse.success(advisorAiService.getBattleCard(opportunityId, refresh));
    }

    /** 4. 首页·今日 AI 赚钱行动队列 */
    @GetMapping("/daily-actions")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<DailyActionQueueResponse> getDailyActionQueue() {
        return ApiResponse.success(advisorAiService.getDailyActionQueue());
    }

    /** 5. 成交助攻·客户专属《置业算价对比方案卡》 */
    @PostMapping("/opportunities/{opportunityId}/proposal-card")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<AdvisorProposalCardResponse> generateProposalCard(
            @PathVariable Long opportunityId,
            @RequestBody(required = false) AdvisorProposalCardRequest req) {
        return ApiResponse.success(advisorAiService.generateProposalCard(opportunityId, req));
    }

    /** 6. 实战陪练·基于真实丢分录音的 AI 刁钻客户多轮对练 */
    @PostMapping("/call-roleplay")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CallRoleplayResponse> runRealCallRoleplay(@RequestBody CallRoleplayRequest req) {
        return ApiResponse.success(advisorAiService.runRealCallRoleplay(req));
    }
}
