package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.dto.ReManagementAiDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateManagementAiService;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * 管理侧（项目总 / 店长 / 区域总 / 营销总）「AI 经营参谋」控制器。
 * 严格受 biz_real_estate:analytics / biz_real_estate:team 权限与组织子树数据隔离管控。
 */
@RestController
@RequestMapping("/api/real-estate/ai/management")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateManagementAiController {

    private final RealEstateManagementAiService managementAiService;

    public RealEstateManagementAiController(RealEstateManagementAiService managementAiService) {
        this.managementAiService = managementAiService;
    }

    /** 1. 丢单与转化卡点 AI 归因分析 */
    @GetMapping("/loss-attribution")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<LossAttributionResponse> lossAttribution(
            @RequestParam(required = false) Long deptId,
            @RequestParam(required = false) String month) {
        return ApiResponse.success(managementAiService.analyzeLossAttribution(deptId, month));
    }

    /** 2. 异常风控与疑似飞单/撞单/蓄客注水预警雷达 */
    @GetMapping("/risk-radar")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<RiskRadarResponse> riskRadar(@RequestParam(required = false) Long deptId) {
        return ApiResponse.success(managementAiService.scanRiskRadar(deptId));
    }

    /** 3A. 早晚会/周会 1 分钟 AI 经营简报（同步生成并归档） */
    @PostMapping("/briefing/generate")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<ManagementBriefingResponse> generateBriefing(@RequestBody(required = false) BriefingGenerateRequest req) {
        return ApiResponse.success(managementAiService.generateBriefing(req));
    }

    /** 3B. 早晚会/周会 1 分钟 AI 经营简报（SSE 实时流式推送并归档） */
    @PostMapping(value = "/briefing/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @RequirePermission("biz_real_estate:analytics")
    public SseEmitter streamBriefing(@RequestBody(required = false) BriefingGenerateRequest req) {
        return managementAiService.streamBriefing(req);
    }

    /** 3C. 历史经营简报列表 */
    @GetMapping("/briefing/history")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<List<BriefingHistoryItem>> listBriefingHistory(@RequestParam(required = false) Long deptId) {
        return ApiResponse.success(managementAiService.listBriefingHistory(deptId));
    }

    /** 3D. 历史经营简报详情 */
    @GetMapping("/briefing/{id}")
    @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<ManagementBriefingResponse> getBriefingDetail(@PathVariable Long id) {
        return ApiResponse.success(managementAiService.getBriefingDetail(id));
    }
}
