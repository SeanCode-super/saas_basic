package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.Studio;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface RePublicStudioMapper {
    record Scope(long tenant, long advisor, long work, String choices) {}
    record Publication(String title, String body, String rooms) {}
    record Snapshot(long id, String token, String title, String published, String rooms) {}
    record VoteCount(String choice, int votes) {}

    List<Scope> resolve(@Param("token") String token);

    Scope resolveCancellation(@Param("token") String token);

    List<String> advisorPermissions(@Param("tenant") long tenant, @Param("advisor") long advisor);

    Studio lockActiveProfile(@Param("tenant") long tenant, @Param("advisor") long advisor);

    Publication lockPublication(@Param("tenant") long tenant, @Param("advisor") long advisor, @Param("work") long work);

    List<Snapshot> lockSnapshots(@Param("tenant") long tenant, @Param("advisor") long advisor);

    String lockPollExpiry(@Param("tenant") long tenant, @Param("work") long work, @Param("token") String token);

    List<VoteCount> votes(@Param("tenant") long tenant, @Param("token") String token);

    int countEvent(@Param("tenant") long tenant, @Param("work") long work,
                   @Param("opens") int opens, @Param("comparisons") int comparisons);

    int createPoll(@Param("tenant") long tenant, @Param("work") long work,
                   @Param("token") String token, @Param("choices") String choices);

    int vote(@Param("tenant") long tenant, @Param("token") String token,
             @Param("ballot") String ballot, @Param("choice") String choice);
}
