package com.saasbasics.platform.modules.integration.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.modules.integration.dto.PaySubscriptionQuote;
import java.math.BigDecimal;
import org.springframework.web.bind.annotation.RequestParam;
import com.saasbasics.platform.modules.integration.dto.PayOrderCreateRequest;
import com.saasbasics.platform.modules.integration.dto.PayOrderResponse;
import com.saasbasics.platform.modules.integration.service.PayCenterService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/pay")
public class PayCenterController {

    private final PayCenterService payCenterService;

    public PayCenterController(PayCenterService payCenterService) {
        this.payCenterService = payCenterService;
    }

    @GetMapping("/subscription-quote")
    public ApiResponse<PaySubscriptionQuote> subscriptionQuote() {
        return ApiResponse.success(payCenterService.subscriptionQuote(AuthContext.requirePrincipal().tenantId()));
    }

    @GetMapping("/prepaid-balance")
    public ApiResponse<BigDecimal> prepaidBalance(@RequestParam String currency) {
        return ApiResponse.success(payCenterService.prepaidBalance(AuthContext.requirePrincipal().tenantId(), currency));
    }

    @PostMapping({"/create-order", "/orders"})
    public ApiResponse<PayOrderResponse> createOrder(@Valid @RequestBody PayOrderCreateRequest request) {
        Long tenantId = AuthContext.requirePrincipal().tenantId();
        PayOrderResponse response = payCenterService.createPayOrder(tenantId, request);
        return ApiResponse.success(response);
    }

    @GetMapping("/orders")
    public ApiResponse<java.util.List<PayOrderResponse>> listOrders() {
        Long tenantId = AuthContext.requirePrincipal().tenantId();
        return ApiResponse.success(payCenterService.listRecentOrders(tenantId));
    }

    @GetMapping("/order-status/{orderNo}")
    public ApiResponse<PayOrderResponse> getOrderStatus(@PathVariable String orderNo) {
        AuthContext.requirePrincipal();
        return ApiResponse.success(payCenterService.getOrderStatus(orderNo));
    }

    @PostMapping("/mock-success/{orderNo}")
    public ApiResponse<PayOrderResponse> mockSuccess(@PathVariable String orderNo) {
        AuthContext.requirePrincipal();
        PayOrderResponse response = payCenterService.mockPaySuccess(orderNo);
        if (response == null) {
            return ApiResponse.failure("ORDER_NOT_FOUND", "订单未找到");
        }
        return ApiResponse.success(response);
    }

    @PostMapping("/notify/{channel}")
    public ApiResponse<PayOrderResponse> payNotifyWebhook(
            @PathVariable String channel,
            @RequestBody String rawBody,
            @RequestHeader(value = "X-Pay-Signature", required = false) String signature,
            @RequestHeader(value = "Wechatpay-Signature", required = false) String wechatSig,
            @RequestHeader(value = "X-Pay-Timestamp", required = false) String timestamp) {
        String effectiveSig = (signature != null && !signature.isBlank()) ? signature : wechatSig;
        PayOrderResponse response = payCenterService.handleVerifiedWebhook(channel, rawBody, effectiveSig, timestamp);
        if (response == null) {
            return ApiResponse.failure("ORDER_NOT_FOUND", "回调关联订单不存在");
        }
        return ApiResponse.success(response);
    }

    @PostMapping("/refund/{orderNo}")
    public ApiResponse<PayOrderResponse> refund(@PathVariable String orderNo) {
        AuthContext.requirePrincipal();
        PayOrderResponse response = payCenterService.refundOrder(orderNo, null, "用户申请正常退款");
        return ApiResponse.success(response);
    }
}
