package com.saasbasics.platform.modules.tenant.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.tenant.entity.PlatTenantBillEntity;
import com.saasbasics.platform.modules.tenant.entity.TenantEntity;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface PlatTenantBillMapper extends BaseMapper<PlatTenantBillEntity> {
    record Payment(String orderNo, String payTradeNo, BigDecimal amount, String currency, String channel,
                   String channelTradeNo, String purpose, int durationDays, String status, LocalDateTime paidAt,
                   String refundNo, String workspaceId, Integer quotedSeats, String currentWorkspaceId,
                   Integer currentSeats, LocalDateTime now) {}

    record Entry(long tenantId, String payTradeNo, String orderNo, String purpose, String entryType, BigDecimal amount,
                 String currency, int durationDays, String eventId, String state,
                 LocalDateTime beforeExpireAt, LocalDateTime afterExpireAt, LocalDateTime postedAt) {}

    TenantEntity lockTenant(@Param("tenant") long tenant);

    Payment lockPayment(@Param("tenant") long tenant, @Param("order") String order, @Param("event") String event,
                        @Param("eventType") String eventType);

    Entry findEntry(@Param("tenant") long tenant, @Param("trade") String trade, @Param("type") String type);

    List<Entry> subscriptionHistory(@Param("tenant") long tenant);

    int append(@Param("entry") Entry entry);

    int clearExpiry(@Param("tenant") long tenant);

    int markRefunded(@Param("tenant") long tenant, @Param("bill") String bill, @Param("amount") BigDecimal amount);
}
