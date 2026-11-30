package com.saasbasics.platform.modules.real_estate.dto;

import java.math.BigDecimal;

public record CommissionTierRule(Long id,Long projectId,String effectiveMonth,int qualifyingUnits,BigDecimal bonusPct,String awardMode) {}
