package com.saasbasics.platform.modules.real_estate.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;

public record TradeUnitChoice(long id,String unitLabel,String productType,String layoutText,BigDecimal totalPrice,String currency,
                  String unitStatus,boolean externalConflictFlag,LocalDateTime lastVerifiedAt,int priceVersion) {}
