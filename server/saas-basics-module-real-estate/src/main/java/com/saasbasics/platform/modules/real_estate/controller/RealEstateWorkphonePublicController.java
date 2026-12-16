package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.modules.real_estate.service.RealEstateWorkphoneService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateWorkphoneService.AudioPayload;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * 公开免登录回调网关（已纳入 /api/public/real-estate/ 白名单，使用租户专属 webhookSecret 鉴权）：
 * 1. EC 开放平台 (open.workec.com) 双推回调
 * 2. 定制工作手机 (小米/OPPO政企版等) 通话录音与微信消息 Webhook 回调
 * 3. 通话录音在线流式播放端点 (<audio> 原生支持)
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

    @GetMapping("/audio/{callId}.wav")
    public ResponseEntity<byte[]> streamCallAudio(@PathVariable Long callId) {
        AudioPayload audio = workphoneService.loadAudioForCall(callId);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, audio.contentType())
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .header(HttpHeaders.CACHE_CONTROL, "public, max-age=300")
                .contentLength(audio.bytes().length)
                .contentType(MediaType.parseMediaType(audio.contentType()))
                .body(audio.bytes());
    }
}
