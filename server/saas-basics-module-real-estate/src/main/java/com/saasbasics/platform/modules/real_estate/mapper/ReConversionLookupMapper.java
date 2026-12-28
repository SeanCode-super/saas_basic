package com.saasbasics.platform.modules.real_estate.mapper;

import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReConversionLookupMapper {
    boolean aiEnabled(@Param("tenant") long tenant, @Param("viewer") long viewer);
    List<Map<String, Object>> candidateProjects(@Param("tenant") long tenant);
    List<Long> alertRecipients(@Param("tenant") long tenant, @Param("opportunity") long opportunity);
    List<Map<String, Object>> unreadAlerts(@Param("tenant") long tenant, @Param("recipient") long recipient);
}
