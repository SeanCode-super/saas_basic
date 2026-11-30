package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.mapper.ReTradeDueMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReLotteryChipMapper;
import java.util.List;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class RealEstateTradeDeadlines {
    private final ReTradeDueMapper tasks;
    private final ReLotteryChipMapper chips;
    private final RealEstateTradeAndMatchService trade;
    public RealEstateTradeDeadlines(ReTradeDueMapper tasks,ReLotteryChipMapper chips,RealEstateTradeAndMatchService trade) {
        this.tasks=tasks;this.chips=chips;this.trade=trade;
    }
    @Scheduled(fixedDelayString="${saas.real-estate.trade-deadlines-ms:30000}",initialDelayString="${saas.real-estate.trade-deadlines-ms:30000}")
    public void runOnce() {
        List<ReTradeDueMapper.Due> cases,swaps;
        List<ReLotteryChipMapper.ExpiredCall> calls;
        try(var system=TenantAccessContextHolder.openSystemBypass(TenantAccessContext.BypassOperation.SYSTEM_TASK_OR_ANNOTATION_IGNORE,"scan due real estate case IDs")) {
            cases=tasks.dueCases();calls=chips.dueCalls(java.time.LocalDateTime.now());swaps=tasks.expiredSwaps();
        }
        for(var found:cases) try(var tenant=TenantAccessContextHolder.openTenant(found.tenantId(),found.tenantCode(),null)) {
            tasks.enqueueCase(found.tenantId(),found.id(),found.kind());
        }
        for(var found:swaps) try(var tenant=TenantAccessContextHolder.openTenant(found.tenantId(),found.tenantCode(),null)) {
            trade.expireSwap(found.tenantId(),found.id());
        }
        for(var call:calls) try(var tenant=TenantAccessContextHolder.openTenant(call.tenantId(),call.tenantCode(),null)) {
            trade.expireCall(call.tenantId(),call.id());
        }
    }
}
