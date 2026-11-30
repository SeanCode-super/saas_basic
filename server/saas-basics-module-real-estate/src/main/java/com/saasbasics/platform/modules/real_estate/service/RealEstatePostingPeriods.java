package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.mapper.ReAccountingMapper;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import org.springframework.stereotype.Service;

@Service
public class RealEstatePostingPeriods {
    private final ReAccountingMapper mapper;
    public RealEstatePostingPeriods(ReAccountingMapper mapper){this.mapper=mapper;}
    public static YearMonth month(String value) {
        try{return YearMonth.parse(value);}catch(DateTimeParseException|NullPointerException e){throw new BizException("BAD_PERIOD","请选择有效会计月份");}
    }
    public String forPosting(Long tenant,String legal,String requested) {
        if(legal==null || legal.isBlank() || "DEFAULT_CORP".equals(legal)) throw new BizException("LEGAL_ENTITY_REQUIRED","请先确认成交单的收款法人再入账");
        YearMonth candidate=month(requested);
        while(true) {
            mapper.openPeriod(tenant,legal,candidate.toString());
            if("OPEN".equals(mapper.lockPeriod(tenant,legal,candidate.toString()))) return candidate.toString();
            candidate=candidate.isBefore(YearMonth.now())?YearMonth.now():candidate.plusMonths(1);
        }
    }
}
