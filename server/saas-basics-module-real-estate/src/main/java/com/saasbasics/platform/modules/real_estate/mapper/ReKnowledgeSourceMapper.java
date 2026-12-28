package com.saasbasics.platform.modules.real_estate.mapper;

import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReKnowledgeSourceMapper {
    List<Map<String, Object>> projects(@Param("tenant") long tenant);
    List<Map<String, Object>> plans(@Param("tenant") long tenant);
    List<Map<String, Object>> schemes(@Param("tenant") long tenant);
}
