package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.PublicAdvisorRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReAiEmpowermentDtos.PublicAdvisorResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAiEmpowermentService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateChannelFeedback;
import com.saasbasics.platform.modules.real_estate.service.RealEstateV13CompletionService;
import com.saasbasics.platform.ratelimit.RateLimit;
import com.saasbasics.platform.ratelimit.RateLimitType;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/public/real-estate/shares")
public class RealEstatePublicShareController {

    private static final String DEVICE_COOKIE = RealEstateShareBrowser.COOKIE;
    private final RealEstateShareBrowser browsers;
    private final RealEstateV13CompletionService v13Service;
    private final RealEstateAiEmpowermentService aiEmpowermentService;
    private final RealEstateChannelFeedback channelFeedback;

    public RealEstatePublicShareController(
            RealEstateV13CompletionService v13Service,
            RealEstateAiEmpowermentService aiEmpowermentService,
            RealEstateChannelFeedback channelFeedback, RealEstateShareBrowser browsers) {
        this.browsers = browsers;
        this.channelFeedback = channelFeedback;
        this.v13Service = v13Service;
        this.aiEmpowermentService = aiEmpowermentService;
    }

    public ApiResponse<PublicShareGuestViewResponse> viewGuestShare(String token, String phoneLast4) {
        return ApiResponse.success(v13Service.viewGuestShare(token,phoneLast4));
    }

    public ApiResponse<PublicShareGuestViewResponse> viewGuestShare(
            String token, String phoneLast4, String device, HttpServletResponse response) {
        return viewGuestShare(token,phoneLast4,device,null,response);
    }

    @GetMapping("/{token}")
    public ApiResponse<PublicShareGuestViewResponse> viewGuestShare(
            @PathVariable String token, @RequestParam String phoneLast4,
            @CookieValue(name=DEVICE_COOKIE,required=false) String device,
            HttpServletRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL,"no-store");
        var receipt = browsers.read(token,phoneLast4,device,request);
        var result = v13Service.viewGuestShare(token,phoneLast4,receipt.device());
        browsers.write(result.shareToken(),result.channel()!=null,receipt,request,response);
        return ApiResponse.success(result);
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
        if (Boolean.TRUE.equals(req.allowChannelFeedback()) && request.getHeader(HttpHeaders.AUTHORIZATION)!=null)
            throw new com.saasbasics.platform.common.exception.BizException("FORBIDDEN","请受邀客户在原浏览器中自主授权");
        var receipt = browsers.read(token,req.phoneLast4(),device,request);
        if (Boolean.TRUE.equals(req.allowChannelFeedback())) browsers.requireIssued(token,req.phoneLast4(),receipt);
        var result = v13Service.submitGuestFeedback(token,req,receipt.device());
        browsers.write(result.shareToken(),result.channel()!=null,receipt,request,response);
        return ApiResponse.success(result);
    }

    public ApiResponse<RealEstateChannelFeedback.Withdrawn> withdrawChannelConsent(
            String token, RealEstateChannelFeedback.Withdrawal request, String device, HttpServletResponse response) {
        return withdrawChannelConsent(token,request,device,null,response);
    }

    @PostMapping("/{token}/channel-consent/revoke")
    @RateLimit(type=RateLimitType.IP, permits=15, windowSeconds=60, message="操作太频繁，请稍后再试")
    public ApiResponse<RealEstateChannelFeedback.Withdrawn> withdrawChannelConsent(
            @PathVariable String token, @RequestBody RealEstateChannelFeedback.Withdrawal request,
            @CookieValue(name=DEVICE_COOKIE, required=false) String device,
            HttpServletRequest servletRequest, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        var receipt = browsers.read(token,request.phoneLast4(),device,servletRequest);
        return ApiResponse.success(channelFeedback.withdraw(token,request,receipt.device()));
    }

    @PostMapping({"/{token}/faq", "/{token}/ai-advisor"})
    @RateLimit(type=RateLimitType.IP, permits=30, windowSeconds=60, message="操作太频繁，请稍后再试")
    public ApiResponse<PublicAdvisorResponse> askPublicAdvisor(
            @PathVariable String token,
            @RequestBody PublicAdvisorRequest req,
            HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.success(aiEmpowermentService.answerPublicShareQuestion(token, req));
    }
}
