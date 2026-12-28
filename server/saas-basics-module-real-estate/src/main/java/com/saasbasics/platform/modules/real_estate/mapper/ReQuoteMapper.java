package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReQuoteEntity;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReQuoteMapper extends BaseMapper<ReQuoteEntity> {
    ReQuoteEntity latestForBrief(@Param("tenant") Long tenant, @Param("opp") Long opportunity);

    List<ReQuoteEntity> visible(@Param("tenant") Long tenant, @Param("project") Long project,
            @Param("opp") Long opportunity, @Param("id") Long quote, @Param("scope") Scope scope,
            @Param("departmental") boolean departmental, @Param("eligible") boolean subscribable,
            @Param("beforeId") Long beforeId, @Param("limit") int limit);
}
