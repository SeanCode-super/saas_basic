package com.saasbasics.platform.modules.real_estate.mapper;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReTradeDueMapper {
    record Due(Long tenantId,Long id,String kind,String tenantCode) {}
    List<Due> dueCases();
    List<Due> expiredSwaps();
    int enqueueCase(@Param("tenant") Long tenant,@Param("id") Long id,@Param("kind") String kind);
}
