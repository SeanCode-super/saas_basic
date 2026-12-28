package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.entity.ReProjectEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReUnitEntity;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.session.ResultHandler;

@Mapper
public interface ReSelectionMapper {
    record FeedbackAction(String requestRef, String kind) {}
    record Rejection(long opportunityId, long unitId) {}
    record SavedPlan(long opportunityId, String payload, LocalDateTime updatedAt) {}
    final class LockedUnit extends ReUnitEntity {
        public ReProjectEntity project;
        public boolean live;
    }
    record Delivery(long tenant, long opportunity, long advisor, Long dept, long project,
                    long unit, int revision, int position, String layout, BigDecimal price) {}
    record LastDelivery(long opportunityId, LocalDateTime lastShown) {}
    record Change(long unitId, BigDecimal previousPrice, BigDecimal currentPrice,
                  boolean reopened, LocalDateTime changedAt) {}

    List<ReUnitEntity> liveUnits(@Param("tenant") long tenant, @Param("ids") List<Long> projects,
                                 @Param("unit") Long unit, @Param("recent") boolean recent);

    List<FeedbackAction> completedActions(@Param("tenant") long tenant, @Param("ids") List<Long> opportunities);

    List<Rejection> rejectedUnits(@Param("tenant") long tenant, @Param("ids") List<Long> opportunities);

    List<SavedPlan> plans(@Param("tenant") long tenant, @Param("ids") List<Long> opportunities);

    int insertPlan(@Param("tenant") long tenant, @Param("opportunity") long opportunity,
                   @Param("payload") String payload, @Param("editor") long editor);

    int revisePlan(@Param("tenant") long tenant, @Param("opportunity") long opportunity,
                   @Param("revision") int revision, @Param("payload") String payload, @Param("editor") long editor);

    int recordNeeds(@Param("tenant") long tenant, @Param("opportunity") long opportunity,
                    @Param("actor") long actor, @Param("facts") String facts,
                    @Param("actionKey") String actionKey, @Param("createdAt") LocalDateTime createdAt);

    int deliveryCount(@Param("tenant") long tenant, @Param("opportunity") long opportunity,
                      @Param("revision") int revision);

    LockedUnit lockUnit(@Param("tenant") long tenant, @Param("unit") long unit);

    int insertDelivery(Delivery delivery);

    List<Long> pendingTasks(@Param("tenant") long tenant, @Param("viewer") long viewer,
                            @Param("ids") List<Long> opportunities);

    List<LastDelivery> stalledDeliveries(@Param("tenant") long tenant, @Param("viewer") long viewer,
                                         @Param("ids") Collection<Long> opportunities);

    void recentChanges(@Param("tenant") long tenant, ResultHandler<Change> handler);

    LocalDateTime databaseTime();
}
