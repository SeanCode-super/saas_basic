package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorAgentService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAdvisorAiService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateDailyQueueService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateKnowledgeRagBridge;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/real-estate/ai/advisor")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateAdvisorAiController {

    private final RealEstateDailyQueueService queue;
    private final RealEstateAdvisorAiService advisorAiService;
    private final RealEstateAdvisorAgentService advisorAgentService;
    private final RealEstateKnowledgeRagBridge knowledgeRagBridge;

    public RealEstateAdvisorAiController(
            RealEstateDailyQueueService queue,
            RealEstateAdvisorAiService advisorAiService,
            RealEstateAdvisorAgentService advisorAgentService,
            RealEstateKnowledgeRagBridge knowledgeRagBridge) {
        this.queue = queue;
        this.advisorAiService = advisorAiService;
        this.advisorAgentService = advisorAgentService;
        this.knowledgeRagBridge = knowledgeRagBridge;
    }

    /** 1A. 事中·微信/谈单秒回外挂（文字输入） */
    @PostMapping("/reply-copilot")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ReplyCopilotResponse> replyCopilot(@RequestBody ReplyCopilotRequest req) {
        return ApiResponse.success(advisorAiService.replyCopilot(req));
    }

    /** 1C. 事中·微信/谈单秒回外挂（SSE 实时流式推送 + RAG 知识库出处） */
    @PostMapping(value = "/reply-copilot/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @RequirePermission("biz_real_estate:query")
    public SseEmitter streamReplyCopilot(@RequestBody ReplyCopilotRequest req) {
        return advisorAiService.streamReplyCopilot(req);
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

    @GetMapping("/daily-actions")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<DailyActionQueueResponse> getDailyActionQueue(
            @RequestParam(defaultValue = "false") boolean team,
            @RequestParam(required = false) Long deptId,
            @RequestParam(required = false) Long ownerId,
            @RequestParam(required = false) Integer review,
            @RequestParam(defaultValue = "1") int page) {
        return ApiResponse.success(review == null ? queue.load(team, deptId, ownerId, page)
                : queue.review(team, deptId, ownerId, page, review));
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

    /** 7A. 顾问一句话 Tool-Calling 自主执行 Agent：解析指令并生成可勾选动作草案 */
    @PostMapping("/agent/plan")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<AgentPlanResponse> planAgentActions(@RequestBody AgentPlanRequest req) {
        return ApiResponse.success(advisorAgentService.plan(req));
    }

    /** 7B. 顾问一句话 Agent：一键事务确认执行并落库 */
    @PostMapping("/agent/execute")
    @RequirePermission("biz_real_estate:followup")
    public ApiResponse<AgentExecuteResponse> executeAgentActions(@RequestBody AgentExecuteRequest req) {
        return ApiResponse.success(advisorAgentService.execute(req));
    }

    /** 7C. 顾问 AI 指令代办历史回执 */
    @GetMapping("/agent/history")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<AgentHistoryItem>> listAgentHistory() {
        return ApiResponse.success(advisorAgentService.listHistory());
    }

    /** 8A. 房产企业 RAG 知识库状态查询（自动幂等挂载） */
    @GetMapping("/knowledge/status")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<KnowledgeStatusResponse> getKnowledgeStatus() {
        AuthPrincipal p = AuthContext.get();
        return ApiResponse.success(knowledgeRagBridge.ensureDefaultKnowledgeBase(
                p != null ? p.tenantId() : 1L, p != null ? p.userId() : 1L, false));
    }

    /** 8B. 手动同步/刷新房产政策与销冠话术 RAG 知识库 */
    @PostMapping("/knowledge/sync")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<KnowledgeStatusResponse> syncKnowledgeBase() {
        AuthPrincipal p = AuthContext.get();
        return ApiResponse.success(knowledgeRagBridge.ensureDefaultKnowledgeBase(
                p != null ? p.tenantId() : 1L, p != null ? p.userId() : 1L, true));
    }

    /** 8C. 房产政策、竞品与话术 RAG 检索 */
    @GetMapping("/knowledge/search")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<RagCitationItem>> searchKnowledge(
            @RequestParam("q") String q,
            @RequestParam(value = "topK", defaultValue = "4") int topK) {
        AuthPrincipal p = AuthContext.get();
        return ApiResponse.success(knowledgeRagBridge.retrieve(
                p != null ? p.tenantId() : 1L, p != null ? p.userId() : 1L, q, topK));
    }
}
