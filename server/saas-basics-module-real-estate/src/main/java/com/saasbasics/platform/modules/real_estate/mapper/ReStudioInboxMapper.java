package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioInbox.Row;
import java.math.BigDecimal;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReStudioInboxMapper {
    record Match(Long id, Long owner) {}
    record Request(long tenant, long owner, long publication, String key, String hash, String cipher, String name,
                   String purpose, String slot, String selection, BigDecimal budget, String question,
                   String consent, String state, String receiptDigest) {}
    record Contact(String hash, String cipher, String name, String purpose, String slot, String selection,
                   String question, BigDecimal budget, String channel, long publication, String state, Long opportunity) {}

    int lockPhone(@Param("tenant") long tenant, @Param("hash") String hash);

    Long lockActiveRecipient(@Param("tenant") long tenant, @Param("advisor") long advisor);

    Match activeMatch(@Param("tenant") long tenant, @Param("family") Long family, @Param("opportunity") long opportunity);

    Integer lockReplay(@Param("tenant") long tenant, @Param("key") String key,
                       @Param("publication") long publication, @Param("hash") String hash,
                       @Param("digest") String digest);

    Long lockFirstAdvisor(@Param("tenant") long tenant, @Param("hash") String hash);

    int submit(Request request);

    int cancel(@Param("tenant") long tenant, @Param("publication") long publication, @Param("key") String key,
               @Param("digest") String digest);

    int cancelSelection(@Param("tenant") long tenant, @Param("publication") long publication, @Param("key") String key);

    int pending(@Param("tenant") long tenant, @Param("advisor") long advisor);

    List<Row> inbox(@Param("tenant") long tenant, @Param("advisor") long advisor,
                    @Param("canSelect") boolean canSelect);

    String requestHash(@Param("tenant") long tenant, @Param("advisor") long advisor, @Param("id") long id);

    Contact lockRequest(@Param("tenant") long tenant, @Param("advisor") long advisor, @Param("id") long id);

    int handle(@Param("tenant") long tenant, @Param("advisor") long advisor, @Param("id") long id,
               @Param("state") String state, @Param("opportunity") Long opportunity, @Param("acquired") boolean acquired);

    int handleRelated(@Param("tenant") long tenant, @Param("advisor") long advisor, @Param("hash") String hash,
                      @Param("state") String state, @Param("opportunity") Long opportunity);
}
