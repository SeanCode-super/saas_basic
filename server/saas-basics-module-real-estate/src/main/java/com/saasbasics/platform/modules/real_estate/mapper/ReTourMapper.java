package com.saasbasics.platform.modules.real_estate.mapper;

import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReTourMapper {
    String profile(@Param("tenant") long tenant, @Param("project") long project);

    int create(@Param("tenant") long tenant, @Param("project") long project, @Param("json") String json, @Param("actor") long actor);

    int update(@Param("tenant") long tenant, @Param("project") long project, @Param("json") String json,
               @Param("actor") long actor, @Param("revision") int revision);

    int present(@Param("tenant") long tenant, @Param("project") long project, @Param("opportunity") long opportunity,
                @Param("actor") long actor, @Param("unit") Long unit, @Param("rival") Long rival, @Param("concern") String concern);

    record Outcome(long sessionId, long opportunityId, String advisor, String building, String room, String rival,
                   String concern, String rejection, int scheduled, int visits, int signed) {}
    List<Outcome> outcomes(@Param("tenant") long tenant, @Param("project") long project,
        @Param("departments") List<Long> departments, @Param("since") LocalDateTime since);
}
