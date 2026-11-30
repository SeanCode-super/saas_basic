package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.mapper.ReShareGrantMapper.Benefit;
import java.math.BigDecimal;
import java.util.ArrayList;

/** Only the customer-facing allowance amount and the approved selling-price reduction may leave the quotation. */
final class RealEstateCustomerBenefits {
    private RealEstateCustomerBenefits() {}
    static BigDecimal parking(ObjectMapper json,String raw) {
        if (raw==null || raw.isBlank()) return BigDecimal.ZERO;
        try {
            var node=json.readTree(raw).path("publicParkingAllowance");
            return node.isNumber() && node.decimalValue().signum()>0 && node.decimalValue().scale()<=2 ? node.decimalValue() : BigDecimal.ZERO;
        } catch (com.fasterxml.jackson.core.JsonProcessingException invalid) {return BigDecimal.ZERO;}
    }
    static void validate(ObjectMapper json,String raw) {
        if (raw==null || raw.isBlank()) return;
        try {
            var node=json.readTree(raw);
            if (node.has("publicParkingAllowance") && parking(json,raw).signum()<=0)
                throw new BizException("INVALID_PUBLIC_BENEFIT","对客车位补贴须为正数，最多保留两位小数");
        } catch (com.fasterxml.jackson.core.JsonProcessingException invalid) {throw new BizException("INVALID_PUBLIC_BENEFIT","报价权益格式有误");}
    }
    static String label(ObjectMapper json,Benefit q) {
        var items=new ArrayList<String>();
        if (q.discountAmount()!=null && q.discountAmount().signum()>0) items.add("房价减免 "+q.discountAmount().stripTrailingZeros().toPlainString()+" 元");
        BigDecimal parking=parking(json,q.benefitsJson());
        if (parking.signum()>0) items.add("车位补贴 "+parking.stripTrailingZeros().toPlainString()+" 元");
        return String.join("，",items);
    }
}
