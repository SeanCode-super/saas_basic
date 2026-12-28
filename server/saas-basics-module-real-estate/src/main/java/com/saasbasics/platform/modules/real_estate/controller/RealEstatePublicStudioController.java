package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.modules.real_estate.service.RealEstatePublicStudio;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioInbox;
import com.saasbasics.platform.ratelimit.RateLimit;
import com.saasbasics.platform.ratelimit.RateLimitType;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.mapper.ReStudioSelectionMapper.Consent;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioSelection;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/public/real-estate/studio/{token}")
public class RealEstatePublicStudioController {
    private static final String DEVICE = "re_studio_receipt";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final RealEstatePublicStudio studio;
    private final RealEstateStudioSelection plans;
    public record Selection(String choices) {}
    public record Withdrawal(String requestKey) {}

    public RealEstatePublicStudioController(RealEstatePublicStudio studio, RealEstateStudioSelection plans) {
        this.studio=studio;
        this.plans=plans;
    }

    private static String bindBrowser(String device, HttpServletRequest request, HttpServletResponse response) {
        if (device==null || !device.matches("[A-Za-z0-9_-]{43}")) {
            byte[] entropy=new byte[32];
            RANDOM.nextBytes(entropy);
            device=Base64.getUrlEncoder().withoutPadding().encodeToString(entropy);
        }
        var cookie=ResponseCookie.from(DEVICE,device).httpOnly(true).sameSite("Strict").secure(request.isSecure())
                .path("/api/public/real-estate/studio").maxAge(Duration.ofDays(45)).build();
        response.addHeader(HttpHeaders.SET_COOKIE,cookie.toString());
        response.setHeader(HttpHeaders.CACHE_CONTROL,"no-store");
        return device;
    }

    @GetMapping
    public ApiResponse<RealEstatePublicStudio.Page> read(@PathVariable String token,
            @CookieValue(name=DEVICE,required=false) String device, HttpServletRequest request, HttpServletResponse response) {
        bindBrowser(device,request,response);
        return ApiResponse.success(studio.page(token));
    }

    @GetMapping("/selection")
    @RateLimit(type=RateLimitType.IP,permits=45,windowSeconds=60,message="操作太频繁，请稍后再试")
    public ApiResponse<java.util.List<RealEstatePublicStudio.Published>> selection(@PathVariable String token,HttpServletResponse response) {
        response.setHeader("Cache-Control","no-store");
        return ApiResponse.success(studio.selection(token));
    }

    @PostMapping("/events/{event}")
    @RateLimit(type=RateLimitType.IP,permits=90,windowSeconds=60,message="操作太频繁，请稍后再试")
    public ApiResponse<Boolean> event(@PathVariable String token,@PathVariable String event) {
        return ApiResponse.success(studio.count(token,event));
    }

    @PostMapping("/poll")
    @RateLimit(type=RateLimitType.IP,permits=12,windowSeconds=60,message="操作太频繁，请稍后再试")
    public ApiResponse<String> poll(@PathVariable String token,@RequestBody Selection selection) {
        return ApiResponse.success(studio.poll(token,selection.choices()));
    }

    @PostMapping("/vote")
    @RateLimit(type=RateLimitType.IP,permits=30,windowSeconds=60,message="操作太频繁，请稍后再试")
    public ApiResponse<Boolean> vote(@PathVariable String token,@RequestBody RealEstatePublicStudio.Ballot ballot) {
        return ApiResponse.success(studio.vote(token,ballot));
    }

    @PostMapping("/inquire")
    @RateLimit(type=RateLimitType.IP,permits=8,windowSeconds=60,message="操作太频繁，请稍后再试")
    public ApiResponse<Boolean> inquire(@PathVariable String token,@RequestBody RealEstateStudioInbox.Inquiry inquiry,
            @CookieValue(name=DEVICE,required=false) String device, HttpServletRequest request, HttpServletResponse response) {
        return ApiResponse.success(studio.inquire(token,inquiry,bindBrowser(device,request,response)));
    }

    @PostMapping("/selection-consent")
    @RateLimit(type=RateLimitType.IP,permits=20,windowSeconds=60,message="操作太频繁，请稍后再试")
    public ApiResponse<Consent> consent(@PathVariable String token, @RequestBody RealEstateStudioSelection.Decision body,
            @CookieValue(name=DEVICE,required=false) String device, HttpServletRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL,"no-store");
        if (request.getHeader(HttpHeaders.AUTHORIZATION)!=null && "GRANT".equals(body.action())) {
            throw new BizException("FORBIDDEN","请客户在原申请浏览器中自主授权");
        }
        return ApiResponse.success(plans.decide(token,device,body));
    }

    @PostMapping("/cancel")
    @RateLimit(type=RateLimitType.IP,permits=15,windowSeconds=60,message="操作太频繁，请稍后再试")
    public ApiResponse<Boolean> cancel(@PathVariable String token,@RequestBody Withdrawal withdrawal,
            @CookieValue(name=DEVICE,required=false) String device) {
        return ApiResponse.success(studio.cancel(token,withdrawal.requestKey(),device));
    }
}
