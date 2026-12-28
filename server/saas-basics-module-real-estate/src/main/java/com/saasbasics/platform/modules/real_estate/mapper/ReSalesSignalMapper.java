package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.entity.RePreferenceEntity;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReSalesSignalMapper {
    record Favorite(Long opportunityId, Long unitId, LocalDateTime since) {}

    class Change {
        public Long id, opportunityId, unitId;
        public String projectName, unitLabel, currency, productType, layoutText;
        public BigDecimal areaSqm, beforePrice, price;
        public boolean reopened;
        public int source;
        public LocalDateTime changeTime;
    }
    class Quote {
        public Long id, opportunityId, unitId, eventId;
        public String projectName, unitLabel, currency, responseCode, note;
        public Integer priceVersion;
        public boolean valid, latest;
        public BigDecimal amount;
        public LocalDateTime validUntil, recordedAt, nextAt;
    }

    List<Change> changes(@Param("tenant") Long tenant, @Param("owner") Long owner, @Param("ids") List<Long> ids,
                         @Param("favorites") List<Favorite> favorites);
    List<RePreferenceEntity> requirements(@Param("tenant") Long tenant, @Param("ids") List<Long> ids);
    List<Quote> quotes(@Param("tenant") Long tenant, @Param("ids") List<Long> ids,
                       @Param("history") boolean history);
    Long lockQuoteUnit(@Param("tenant") Long tenant, @Param("opp") Long opp, @Param("id") Long id);
    int review(@Param("tenant") Long tenant, @Param("opp") Long opp, @Param("id") Long id,
               @Param("actor") Long actor);
    int append(@Param("tenant") Long tenant, @Param("opp") Long opp, @Param("id") Long id,
               @Param("actor") Long actor, @Param("previous") Long previous,
               @Param("code") String code, @Param("note") String note, @Param("next") LocalDateTime next);
}
