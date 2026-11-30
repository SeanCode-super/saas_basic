package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReProjectEntity;
import com.saasbasics.platform.modules.real_estate.dto.ReMapDtos.DirectoryProjectRow;
import com.saasbasics.platform.modules.real_estate.dto.ReMapDtos.ProjectCity;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReProjectMapper extends BaseMapper<ReProjectEntity> {
    List<ProjectCity> onSaleCities(@Param("tenantId") long tenantId);

    List<DirectoryProjectRow> onSaleDirectory(@Param("tenantId") long tenantId, @Param("city") String city,
            @Param("keyword") String keyword, @Param("beforeId") Long beforeId, @Param("limit") int limit);

    java.util.List<ReProjectEntity> searchPlaces(@org.apache.ibatis.annotations.Param("tenantId") Long tenantId,
            @org.apache.ibatis.annotations.Param("keyword") String keyword, @org.apache.ibatis.annotations.Param("city") String city);
    java.util.List<com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.InventorySummary> inventorySummaries(
        @org.apache.ibatis.annotations.Param("tenantId") Long tenantId,
        @org.apache.ibatis.annotations.Param("ids") java.util.List<Long> projectIds);

}
