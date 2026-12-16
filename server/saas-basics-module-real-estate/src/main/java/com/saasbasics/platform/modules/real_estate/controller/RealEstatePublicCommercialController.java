package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReCommercialSuiteDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateCommercialSuiteService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateCommercialSuiteService.ImagePayload;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * 免登录公开商业化端点（/api/public/real-estate/** 白名单）：
 * 1. 户型上传图片流式加载
 * 2. 外客选房单访客雷达实时埋点
 * 3. 抖音/小红书/官网表单线索 Webhook 自动入公海网关
 */
@RestController
@RequestMapping("/api/public/real-estate")
public class RealEstatePublicCommercialController {

    private final RealEstateCommercialSuiteService service;

    public RealEstatePublicCommercialController(RealEstateCommercialSuiteService service) {
        this.service = service;
    }

    @GetMapping("/floor-plans/image/{id}")
    public ResponseEntity<byte[]> streamFloorPlanImage(@PathVariable Long id) {
        ImagePayload payload = service.loadPublicFloorPlanImage(id);
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "public, max-age=3600")
                .contentLength(payload.bytes().length)
                .contentType(MediaType.parseMediaType(payload.contentType()))
                .body(payload.bytes());
    }

    @GetMapping("/floor-plans/{floorPlanId}")
    public ApiResponse<PublicFloorPlanViewResponse> getPublicFloorPlan(
            @PathVariable Long floorPlanId,
            @RequestParam(required = false) Long advisor) {
        return ApiResponse.success(service.getPublicFloorPlan(floorPlanId, advisor));
    }

    @PostMapping("/floor-plans/{floorPlanId}/inquire")
    public ApiResponse<PublicFloorPlanInquiryResponse> submitFloorPlanInquiry(
            @PathVariable Long floorPlanId,
            @Valid @RequestBody PublicFloorPlanInquiryRequest req) {
        return ApiResponse.success(service.submitPublicFloorPlanInquiry(floorPlanId, req));
    }

    @PostMapping("/shares/{token}/radar")
    public ApiResponse<Boolean> pingShareRadar(
            @PathVariable String token,
            @RequestBody ShareRadarPingRequest req,
            HttpServletRequest request) {
        String ip = request.getHeader("X-Forwarded-For");
        if (ip == null || ip.isBlank()) ip = request.getRemoteAddr();
        service.recordShareRadarPing(token, req, ip);
        return ApiResponse.success(true);
    }

    @PostMapping("/leads/webhook/{source}")
    public ApiResponse<Map<String, Object>> receiveLeadWebhook(
            @PathVariable String source,
            @RequestParam(required = false) String secret,
            @RequestHeader(value = "X-Webhook-Secret", required = false) String headerSecret,
            @RequestBody(required = false) Map<String, Object> payload) {
        String token = (secret != null && !secret.isBlank()) ? secret : headerSecret;
        return ApiResponse.success(service.receivePublicLeadWebhook(source, token, payload));
    }
}
