package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.PublicAdvisorRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.PublicAdvisorResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAiEmpowermentService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateV13CompletionService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/public/real-estate/shares")
public class RealEstatePublicShareController {

    private static final String DEVICE_COOKIE = "re_family_feedback";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final RealEstateV13CompletionService v13Service;
    private final RealEstateAiEmpowermentService aiEmpowermentService;

    public RealEstatePublicShareController(
            RealEstateV13CompletionService v13Service,
            RealEstateAiEmpowermentService aiEmpowermentService) {
        this.v13Service = v13Service;
        this.aiEmpowermentService = aiEmpowermentService;
    }

    public ApiResponse<PublicShareGuestViewResponse> viewGuestShare(String token, String phoneLast4) {
        return ApiResponse.success(v13Service.viewGuestShare(token,phoneLast4));
    }

    @GetMapping("/{token}")
    public ApiResponse<PublicShareGuestViewResponse> viewGuestShare(
            @PathVariable String token, @RequestParam String phoneLast4,
            @CookieValue(name=DEVICE_COOKIE,required=false) String device,
            HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL,"no-store");
        return ApiResponse.success(v13Service.viewGuestShare(token,phoneLast4,device));
    }

    public ApiResponse<PublicShareGuestViewResponse> submitGuestFeedback(String token, PublicShareGuestFeedbackRequest req) {
        return ApiResponse.success(v13Service.submitGuestFeedback(token, req));
    }

    @PostMapping("/{token}/feedback")
    public ApiResponse<PublicShareGuestViewResponse> submitGuestFeedback(
            @PathVariable String token, @Valid @RequestBody PublicShareGuestFeedbackRequest req,
            @CookieValue(name=DEVICE_COOKIE,required=false) String device,
            HttpServletRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL,"no-store");
        if (device == null || !device.matches("[A-Za-z0-9_-]{43}")) {
            byte[] entropy = new byte[32];
            RANDOM.nextBytes(entropy);
            device = Base64.getUrlEncoder().withoutPadding().encodeToString(entropy);
        }
        var result = v13Service.submitGuestFeedback(token,req,device);
        var cookie = ResponseCookie.from(DEVICE_COOKIE,device).httpOnly(true).secure(request.isSecure())
                .path("/api/public/real-estate/shares").sameSite("Strict").maxAge(Duration.ofDays(30)).build();
        response.addHeader(HttpHeaders.SET_COOKIE,cookie.toString());
        return ApiResponse.success(result);
    }

    @PostMapping("/{token}/ai-advisor")
    public ApiResponse<PublicAdvisorResponse> askPublicAdvisor(
            @PathVariable String token,
            @RequestBody PublicAdvisorRequest req,
            HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.success(aiEmpowermentService.answerPublicShareQuestion(token, req));
    }
}
