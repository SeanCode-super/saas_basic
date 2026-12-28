package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.Room;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.Studio;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReAcquisitionMapper {
    record Publication(long tenant, long advisor, String token, String channel, String topic, String title,
                       String body, String rooms) {}

    record WorkRow(long id, String token, String title, String body, String channel, String topic, String rooms,
                   String published, boolean active, int opens, int comparisons, int requests,
                   int acquired, int contacted, int visited, int signed) {}

    boolean aiEnabled(@Param("tenant") long tenant, @Param("viewer") long viewer);

    Studio profile(@Param("tenant") long tenant, @Param("advisor") long advisor);

    int saveProfile(@Param("tenant") long tenant, @Param("advisor") long advisor, @Param("profile") Studio profile);

    List<Room> searchInventory(@Param("tenant") long tenant, @Param("term") String term);

    List<Room> publishedInventory(@Param("tenant") long tenant, @Param("ids") List<Long> ids, @Param("lock") boolean lock);

    int publish(Publication publication);

    int withdraw(@Param("tenant") long tenant, @Param("advisor") long advisor, @Param("id") long id);

    List<WorkRow> works(@Param("tenant") long tenant, @Param("advisor") long advisor);
}
