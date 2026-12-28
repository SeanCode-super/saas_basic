package com.saasbasics.platform.modules.real_estate.mapper;

import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReIntakeMapper {
    record Row(String ref, String kind, String sourceHash, String state, int revision, String content,
               String operationHash, Long projectId, LocalDateTime updatedAt) {}
    record Target(long id, String code, String name, String city, int version, String saleStatus) {}
    record Key(long tenant, long owner, String ref) {}

    List<String> grants(@Param("tenant") long tenant, @Param("owner") long owner);
    Target lookup(@Param("tenant") long tenant, @Param("code") String code, @Param("lock") boolean lock);
    int expire(@Param("key") Key key);
    int claim(@Param("key") Key key, @Param("kind") String kind, @Param("hash") String hash);
    Row load(@Param("key") Key key, @Param("lock") boolean lock);
    List<Row> recent(@Param("tenant") long tenant, @Param("owner") long owner, @Param("before") String before,
                     @Param("limit") int limit);
    int stampVerification(@Param("key") Key key, @Param("project") long project, @Param("ids") List<Long> ids);
    int update(@Param("key") Key key, @Param("revision") int revision, @Param("state") String state,
               @Param("content") String content, @Param("project") Long project, @Param("hash") String hash);
}
