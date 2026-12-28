package com.saasbasics.platform.modules.real_estate.mapper;

import java.math.BigDecimal;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReStudioSelectionMapper {
    record Receipt(long id, String purpose, String digest, String mobileHash, boolean recent) {}
    record Consent(String state, String expiresAt) {}
    record Session(long opportunity, BigDecimal ceiling, int revision, String payload, String expiresAt) {}

    Receipt lockReceipt(@Param("tenant") long tenant, @Param("publication") long publication,
                        @Param("key") String key);

    int bindReceipt(@Param("tenant") long tenant, @Param("id") long id, @Param("digest") String digest);

    Consent consent(@Param("tenant") long tenant, @Param("id") long id);

    int grant(@Param("tenant") long tenant, @Param("id") long id, @Param("publication") long publication,
              @Param("publisher") long publisher, @Param("ref") String ref, @Param("version") String version);

    int revoke(@Param("tenant") long tenant, @Param("id") long id);

    Session lockSession(@Param("tenant") long tenant, @Param("publisher") long publisher, @Param("ref") String ref);

    int save(@Param("tenant") long tenant, @Param("publisher") long publisher, @Param("ref") String ref,
             @Param("revision") int revision, @Param("payload") String payload);
}
