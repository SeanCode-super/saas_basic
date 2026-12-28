package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.dto.ReWorkphoneDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateWorkphoneService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateWorkphoneService.AudioPayload;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/**
 * EC 开放平台双推同步 & 定制工作机通话录音 / 微信会话监管接口（PC + App 共用）
 */
@RestController
@RequestMapping("/api/real-estate/workphone")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateWorkphoneController {

    private final RealEstateWorkphoneService workphoneService;

    public RealEstateWorkphoneController(RealEstateWorkphoneService workphoneService) {
        this.workphoneService = workphoneService;
    }

    private String resolveOrigin(HttpServletRequest request) {
        String proto = request.getHeader("X-Forwarded-Proto");
        String host = request.getHeader("X-Forwarded-Host");
        if (host == null || host.isBlank()) {
            host = request.getHeader("Host");
        }
        String scheme = (proto != null && !proto.isBlank()) ? proto : request.getScheme();
        return (host != null && !host.isBlank()) ? (scheme + "://" + host) : "";
    }

    @GetMapping("/config")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<WorkphoneConfigDto> getConfig(HttpServletRequest request) {
        return ApiResponse.success(workphoneService.getConfig(resolveOrigin(request)));
    }

    @PutMapping("/config")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<WorkphoneConfigDto> updateConfig(
            @RequestBody WorkphoneConfigUpdateRequest req,
            HttpServletRequest request) {
        return ApiResponse.success(workphoneService.updateConfig(req, resolveOrigin(request)));
    }

    @GetMapping("/devices")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<WorkphoneDeviceDto>> listDevices(
            @RequestParam(required = false) String keyword) {
        return ApiResponse.success(workphoneService.listDevices(keyword));
    }

    @PostMapping("/devices")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<WorkphoneDeviceDto> saveDevice(@RequestBody WorkphoneDeviceSaveRequest req) {
        return ApiResponse.success(workphoneService.saveDevice(req));
    }

    @PostMapping("/devices/{id}/handover")
    @RequirePermission("biz_real_estate:manage")
    public ApiResponse<WorkphoneHandoverReceipt> handoverDevice(
            @PathVariable Long id,
            @RequestBody WorkphoneHandoverRequest req) {
        return ApiResponse.success(workphoneService.handoverDevice(id, req));
    }

    @GetMapping("/calls/paged")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<PagedCallRecordsResponse> listCallsPaged(
            @RequestParam(required = false) Long opportunityId,
            @RequestParam(required = false) Long advisorUserId,
            @RequestParam(defaultValue = "ALL") String filterType,
            @RequestParam(required = false) String sceneType,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(workphoneService.listCallRecordsPaged(
                opportunityId, advisorUserId, filterType, sceneType, keyword, page, size));
    }

    @PostMapping("/calls")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CallRecordDto> recordCall(@RequestBody CallIngestRequest req) {
        return ApiResponse.success(workphoneService.recordCallAuthenticated(req));
    }

    @PostMapping(value = "/calls/upload-audio", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CallRecordDto> uploadCallAudio(
            @RequestParam("file") MultipartFile file,
            @RequestParam(required = false) Long opportunityId,
            @RequestParam(required = false) String customerPhone,
            @RequestParam(required = false) String customerName,
            @RequestParam(required = false) Integer durationSec,
            @RequestParam(defaultValue = "OUTBOUND") String direction,
            @RequestParam(defaultValue = "CALL") String sceneType,
            @RequestParam(required = false) String projectName,
            @RequestParam(required = false) String transcriptText) {
        return ApiResponse.success(workphoneService.uploadCallAudioAuthenticated(
                file, opportunityId, customerPhone, customerName, durationSec, direction, sceneType, projectName, transcriptText));
    }

    @PostMapping("/calls/{callId}/transcribe")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CallRecordDto> transcribeCallAudio(@PathVariable Long callId) {
        return ApiResponse.success(workphoneService.transcribeCallAudio(callId));
    }

    @GetMapping("/calls/{callId}/audio")
    @RequirePermission("biz_real_estate:query")
    public ResponseEntity<byte[]> streamCallAudio(@PathVariable Long callId) {
        AudioPayload audio = workphoneService.loadAudioForCall(callId);
        return ResponseEntity.ok()
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
                .contentLength(audio.bytes().length)
                .contentType(MediaType.parseMediaType(audio.contentType()))
                .body(audio.bytes());
    }

    @GetMapping("/wechat/paged")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<PagedWechatMessagesResponse> listWechatPaged(
            @RequestParam(required = false) Long opportunityId,
            @RequestParam(required = false) Long advisorUserId,
            @RequestParam(defaultValue = "ALL") String filterType,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(workphoneService.listWechatMessagesPaged(
                opportunityId, advisorUserId, filterType, keyword, page, size));
    }

    @PostMapping("/wechat")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<WechatMessageDto> recordWechat(@RequestBody WechatIngestRequest req) {
        return ApiResponse.success(workphoneService.recordWechatAuthenticated(req));
    }

    @PostMapping("/wechat/import-batch")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<WechatMessageDto>> importBatchWechat(@RequestBody BatchWechatImportRequest req) {
        return ApiResponse.success(workphoneService.importBatchWechatAuthenticated(req));
    }

    @PostMapping(value = "/wechat/upload-screenshot", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<WechatMessageDto>> uploadWechatScreenshot(
            @RequestParam("file") MultipartFile file,
            @RequestParam(required = false) Long opportunityId,
            @RequestParam(required = false) String customerName,
            @RequestParam(required = false) String customerPhone) {
        return ApiResponse.success(workphoneService.importWechatFromScreenshot(file, opportunityId, customerName, customerPhone));
    }

    @GetMapping("/stats/advisors")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<AdvisorCommStatDto>> listAdvisorStats() {
        return ApiResponse.success(workphoneService.listAdvisorCommStats());
    }

    @GetMapping("/opportunities/{opportunityId}/timeline")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<CustomerCommTimelineResponse> getCustomerTimeline(@PathVariable Long opportunityId) {
        return ApiResponse.success(workphoneService.getCustomerCommTimeline(opportunityId));
    }

    @PostMapping("/ec/sync")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<EcSyncResult> triggerEcSync(@RequestBody(required = false) Map<String, Object> body) {
        Long oppId = null;
        String scenario = "STANDARD";
        if (body != null) {
            if (body.get("opportunityId") instanceof Number n) oppId = n.longValue();
            if (body.get("scenario") != null) scenario = String.valueOf(body.get("scenario"));
        }
        return ApiResponse.success(workphoneService.triggerEcDualSync(oppId, scenario));
    }
}
