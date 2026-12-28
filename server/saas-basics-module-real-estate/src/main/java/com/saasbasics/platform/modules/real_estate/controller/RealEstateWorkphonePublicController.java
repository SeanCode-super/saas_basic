package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.modules.real_estate.service.RealEstateWorkphoneService;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

/**
 * 公开免登录回调网关（已纳入 /api/public/real-estate/ 白名单，使用租户专属 webhookSecret 鉴权）：
 * 1. EC 开放平台 (open.workec.com) 双推回调
 * 2. 定制工作手机 (小米/OPPO政企版等) 通话录音与微信消息 Webhook 回调
 * 注：通话录音播放已迁至鉴权接口 /api/real-estate/workphone/calls/{callId}/audio，严禁匿名访问。
 */
@RestController
@RequestMapping("/api/public/real-estate/workphone")
public class RealEstateWorkphonePublicController {

    private final RealEstateWorkphoneService workphoneService;

    public RealEstateWorkphonePublicController(RealEstateWorkphoneService workphoneService) {
        this.workphoneService = workphoneService;
    }

    @PostMapping("/webhook/ec")
    public ApiResponse<Map<String, Object>> receiveEcWebhook(
            @RequestParam(required = false) String secret,
            @RequestHeader(value = "X-Webhook-Secret", required = false) String headerSecret,
            @RequestBody(required = false) Map<String, Object> payload) {
        String token = (secret != null && !secret.isBlank()) ? secret : headerSecret;
        return ApiResponse.success(workphoneService.handlePublicWebhook(token, "AUTO", payload));
    }

    @PostMapping("/webhook/call")
    public ApiResponse<Map<String, Object>> receiveCallWebhook(
            @RequestParam(required = false) String secret,
            @RequestHeader(value = "X-Webhook-Secret", required = false) String headerSecret,
            @RequestBody(required = false) Map<String, Object> payload) {
        String token = (secret != null && !secret.isBlank()) ? secret : headerSecret;
        return ApiResponse.success(workphoneService.handlePublicWebhook(token, "CALL", payload));
    }

    @PostMapping("/webhook/wechat")
    public ApiResponse<Map<String, Object>> receiveWechatWebhook(
            @RequestParam(required = false) String secret,
            @RequestHeader(value = "X-Webhook-Secret", required = false) String headerSecret,
            @RequestBody(required = false) Map<String, Object> payload) {
        String token = (secret != null && !secret.isBlank()) ? secret : headerSecret;
        return ApiResponse.success(workphoneService.handlePublicWebhook(token, "WECHAT", payload));
    }
}
