package com.saasbasics.platform.modules.integration.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.integration.entity.PayOrderEntity;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface PayOrderMapper extends BaseMapper<PayOrderEntity> {

    record Account(String status, String workspaceId, String kind, Integer seats, String rateVersion,
                   String currency, Integer baseSeats, BigDecimal baseAmount, BigDecimal seatAmount,
                   Integer durationDays, boolean expired) {}

    Account lockAccount(@Param("tenant") long tenant);

    Long lockFounder(@Param("tenant") long tenant, @Param("actor") long actor);

    List<PayOrderEntity> lockOrder(@Param("tenant") long tenant, @Param("key") String key,
                                   @Param("allowTradeNo") boolean allowTradeNo);

    int claimChannelTrade(@Param("order") PayOrderEntity order, @Param("reference") String reference);

    int markPaid(@Param("order") PayOrderEntity order, @Param("reference") String reference,
                 @Param("paidAt") LocalDateTime paidAt);

    int markRefunded(@Param("order") PayOrderEntity order);

    LocalDateTime databaseTime();

    BigDecimal prepaidBalance(@Param("tenant") long tenant, @Param("currency") String currency);
}
