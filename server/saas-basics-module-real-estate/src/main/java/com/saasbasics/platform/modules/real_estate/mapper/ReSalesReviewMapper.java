package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService.Scope;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.UnitUpsertItem;
import com.saasbasics.platform.modules.real_estate.entity.ReUnitEntity;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

// SQL binds the authenticated tenant on every base table and join, including MySQL JSON_TABLE.
@com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
@Mapper
public interface ReSalesReviewMapper {
    String timezone(long tenant);
    Map<String,Object> attendance(@Param("tenant")long tenant,@Param("scope")Scope scope,@Param("start")LocalDateTime start,@Param("end")LocalDateTime end,@Param("until")LocalDateTime until,@Param("project")Long project);
    Map<String,Object> transactions(@Param("tenant")long tenant,@Param("scope")Scope scope,@Param("start")LocalDateTime start,@Param("end")LocalDateTime end,@Param("project")Long project);
    List<Map<String,Object>> feedback(@Param("tenant")long tenant,@Param("scope")Scope scope,@Param("start")LocalDateTime start,@Param("end")LocalDateTime end,@Param("project")Long project);
    Long visitUnit(@Param("tenant")long tenant,@Param("visit")long visit,@Param("label")String label);
    int addUnitDecision(@Param("tenant")long tenant,@Param("actor")long actor,@Param("visit")long visit,@Param("unit")long unit,@Param("decision")String decision,@Param("reason")String reason);
    int assignReviewTask(@Param("tenant")long tenant,@Param("scope")Scope scope,@Param("user")long user,@Param("unit")long unit,@Param("title")String title,@Param("due")java.time.LocalDate due);
    Long sameProposal(@Param("tenant")long tenant,@Param("u")ReUnitEntity unit,@Param("p")UnitUpsertItem item);
    int addProposal(@Param("tenant")long tenant,@Param("user")long user,@Param("u")ReUnitEntity unit,@Param("p")UnitUpsertItem item);
    List<Map<String,Object>> proposals(@Param("tenant")long tenant,@Param("project")long project);
    Long lockProposal(@Param("tenant")long tenant,@Param("id")long id);
    int applyProposal(@Param("tenant")long tenant,@Param("id")long id);
    int decideProposal(@Param("tenant")long tenant,@Param("id")long id,@Param("user")long user,@Param("status")String status,@Param("note")String note);
    List<Map<String,Long>> recipients(@Param("tenant")long tenant,@Param("unit")long unit);
}
