package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.dto.TradeUnitChoice;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReUnitEntity;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.InventoryBuilding;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.InventoryContext;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.InventoryRoom;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReUnitMapper extends BaseMapper<ReUnitEntity> {

    InventoryContext inventoryContext(@Param("tenantId") long tenantId, @Param("projectId") long projectId);

    List<InventoryBuilding> inventoryBuildings(@Param("tenantId") long tenantId, @Param("projectId") long projectId,
            @Param("observedAt") LocalDateTime observedAt);

    List<InventoryRoom> browseInventory(@Param("tenantId") long tenantId, @Param("projectId") long projectId,
            @Param("building") String building, @Param("keyword") String keyword,
            @Param("saleableOnly") boolean saleableOnly, @Param("beforeId") Long beforeId, @Param("limit") int limit,
            @Param("observedAt") LocalDateTime observedAt);

    List<TradeUnitChoice> tradeChoices(@Param("tenant")long tenant,@Param("project")long project,@Param("search")String search,
                 @Param("before")Long before,@Param("ids")List<Long> ids,@Param("limit")int limit);

    // The joined update checks both tenant IDs explicitly and validates the project at the same instant as the unit.
    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine = "true")
    int lockUnitAtomic(
            @Param("tenantId") Long tenantId,
            @Param("unitId") Long unitId,
            @Param("expectedVersion") Integer expectedVersion,
            @Param("targetStatus") String targetStatus,
            @Param("now") LocalDateTime now);

    record AffectedVisit(Long id,Long owner,Long opportunity) {}
    List<AffectedVisit> affectedVisits(@Param("tenantId") Long tenant,@Param("projectId") Long project,@Param("label") String label);
    Long lockRecord(@Param("tenantId") Long tenantId,@Param("unitId") Long unitId);
    int resolveConflict(@Param("tenantId") Long tenant,@Param("unitId") Long unit,@Param("version") int version,
                        @Param("status") String status,@Param("note") String note);
    int updateUnitStatusWithVersion(
            @Param("tenantId") Long tenantId,
            @Param("unitId") Long unitId,
            @Param("expectedVersion") Integer expectedVersion,
            @Param("targetStatus") String targetStatus,
            @Param("now") LocalDateTime now);

    List<Long> findVisitRoomIds(@Param("tenantId") Long tenantId, @Param("projectCode") String projectCode, @Param("labels") java.util.Collection<String> labels);

    record RecapRoom(String projectName, String unitLabel, String layoutText, BigDecimal areaSqm,
                     BigDecimal totalPrice, String currency, String decision, Long unitId, Integer priceVersion) {}

    List<RecapRoom> recapChoices(@Param("tenantId") Long tenantId, @Param("opp") Long opportunityId,
            @Param("visit") Long visitId, @Param("criteria") com.saasbasics.platform.modules.real_estate.dto.ReMatchRequirements criteria);

    List<ReUnitEntity> searchCandidateUnits(@Param("tenantId") Long tenantId, @Param("projectId") Long projectId,
            @Param("criteria") com.saasbasics.platform.modules.real_estate.dto.ReMatchRequirements criteria,
            @Param("unitIds") java.util.Collection<Long> unitIds, @Param("limit") int limit);
}
