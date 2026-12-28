package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.entity.ReUnitEntity;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReChannelFeedbackMapper {
    record Entry(long tenant, long grantId, long opportunity, int revision, String channel, String messageId,
                 String requestId, String type, String cipher, long advisor, LocalDateTime authorizedAt, long taskId) {}
    record Stored(long taskId, long grantId, String channel, String messageId, String type, String cipher,
                  LocalDateTime createdAt) {}

    record Eligible(long id, BigDecimal ceiling) {}
    List<Eligible> eligible(@Param("tenant") long tenant, @Param("advisor") long advisor,
                            @Param("ids") List<Long> ids, @Param("consent") boolean consent);

    List<ReUnitEntity> liveStock(@Param("tenant") long tenant, @Param("ids") Collection<Long> ids);

    List<Stored> original(@Param("tenant") long tenant, @Param("channel") String channel,
                          @Param("messageId") String messageId, @Param("requestId") String requestId);

    int save(Entry entry);

    List<Stored> history(@Param("tenant") long tenant, @Param("advisor") long advisor,
                         @Param("grantId") long grantId);

    int cancelPending(@Param("tenant") long tenant, @Param("grantId") long grantId);
}
