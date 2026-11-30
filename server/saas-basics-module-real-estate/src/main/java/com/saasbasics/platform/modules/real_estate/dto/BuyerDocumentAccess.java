package com.saasbasics.platform.modules.real_estate.dto;

import java.time.LocalDateTime;

public record BuyerDocumentAccess(Long orderId,String orderNo,String purpose,LocalDateTime expires) {}
