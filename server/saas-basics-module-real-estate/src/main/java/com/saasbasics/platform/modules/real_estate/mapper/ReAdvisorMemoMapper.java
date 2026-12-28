package com.saasbasics.platform.modules.real_estate.mapper;

import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReAdvisorMemoMapper {
    record Scope(long tenant, long advisor, long opportunity) {}
    record Row(long id, long opportunity, String requestId, String hash, String kind, int seconds,
               String state, String content, String reviewHash, Long followUp, LocalDateTime created,
               String summary, String action, LocalDateTime due) {}

    Row existing(@Param("s") Scope s, @Param("key") String key);
    Row find(@Param("s") Scope s, @Param("id") long id);
    List<Row> recent(@Param("s") Scope s);
    int create(@Param("s") Scope s, @Param("key") String key, @Param("hash") String hash,
               @Param("seconds") int seconds, @Param("cipher") String cipher);
    int finish(@Param("s") Scope s, @Param("id") long id, @Param("from") String from,
               @Param("to") String to, @Param("cipher") String cipher,
               @Param("followUp") Long followUp, @Param("reviewHash") String reviewHash);
    int expire(@Param("s") Scope s);
}
