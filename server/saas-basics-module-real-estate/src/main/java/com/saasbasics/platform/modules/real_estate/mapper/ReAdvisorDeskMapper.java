package com.saasbasics.platform.modules.real_estate.mapper;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReAdvisorDeskMapper {
    record Event(long tenant, long opportunity, long actor, String kind, String topic, String detail, String facts,
                 Long unit, Long parent, LocalDateTime deadline, Long grantId, String member, String ref,
                 Long appointment, String actionKey, LocalDateTime createdAt) {}
    record ActiveVisit(long appt, long unit, String status, LocalDateTime startAt) {}

    List<Map<String,Object>> history(@Param("tenant") long tenant,
                                     @Param("opportunity") long opportunity);

    List<Map<String,Object>> events(@Param("tenant") long tenant,
                                    @Param("opportunity") long opportunity,
                                    @Param("managerHelp") boolean managerHelp);

    List<Map<String,Object>> appointments(@Param("tenant") long tenant,
                                          @Param("opportunity") long opportunity);

    List<Map<String,Object>> quotes(@Param("tenant") long tenant,
                                    @Param("opportunity") long opportunity);

    List<Map<String,Object>> commitments(@Param("tenant") long tenant,
                                         @Param("opportunity") long opportunity,
                                         @Param("owner") Long owner);

    List<Map<String,Object>> answers(@Param("tenant") long tenant,
                                     @Param("opportunity") long opportunity);

    int countAction(@Param("tenant") long tenant,
                    @Param("actor") long actor,
                    @Param("actionKey") String actionKey);

    int countPendingHelp(@Param("tenant") long tenant,
                         @Param("opportunity") long opportunity,
                         @Param("topic") String topic);

    int countHelpThread(@Param("tenant") long tenant,
                        @Param("opportunity") long opportunity,
                        @Param("parent") long parent);

    int countHelpRequest(@Param("tenant") long tenant,
                         @Param("opportunity") long opportunity,
                         @Param("parent") long parent);

    int countFeedbackAction(@Param("tenant") long tenant,
                            @Param("grantId") long grantId,
                            @Param("ref") String ref,
                            @Param("kind") String kind);

    int insertEvent(Event event);

    List<Map<String,Object>> lockLiveUnit(@Param("tenant") long tenant,
                                          @Param("unit") long unit);

    List<ActiveVisit> lockActiveVisit(@Param("tenant") long tenant,
                                      @Param("opportunity") long opportunity,
                                      @Param("grantId") long grantId,
                                      @Param("member") String member);
}
