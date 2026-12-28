package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.modules.real_estate.entity.*;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import java.util.List;
import java.time.LocalDateTime;

@Mapper
public interface ReDailyQueueMapper {
    class Row extends ReOpportunityEntity {
        public ReFollowUpEntity latest;
        public ReVisitAppointmentEntity completed;
        public ReVisitAppointmentEntity scheduled;
        public ReQuoteEntity quote;
    }

    class RadarRow extends ReOpportunityEntity {
        public LocalDateTime contactedAt, visitedAt;
        public boolean filed, visited, quoted, ordered, actionable, scheduled, nudgePending, promisePending, quotePending;
    }

    List<RadarRow> radar(@Param("tenant") Long tenant, @Param("viewer") Long viewer,
            @Param("team") boolean team, @Param("departments") List<Long> departments,
            @Param("after") long after, @Param("only") Long only);

    class ReviewRow extends ReOpportunityEntity {
        public LocalDateTime contactedAt, visitedAt, nextVisit;
        public String tomorrowVisits;
        public boolean actionable;
    }

    List<ReviewRow> review(@Param("tenant") Long tenant, @Param("viewer") Long viewer,
            @Param("team") boolean team, @Param("departments") List<Long> departments,
            @Param("now") LocalDateTime now, @Param("tomorrow") LocalDateTime tomorrow,
            @Param("end") LocalDateTime end, @Param("after") long after);

    List<Row> batch(@Param("tenant") Long tenant, @Param("viewer") Long viewer,
                    @Param("team") boolean team, @Param("departments") List<Long> departments,
                    @Param("trade") boolean trade, @Param("after") long after);

    List<ReWorkPlanEntity> promiseEvents(@Param("tenant") Long tenant, @Param("ids") List<Long> ids,
            @Param("today") LocalDateTime today, @Param("now") LocalDateTime now);

    List<ReShareGrantEntity> feedback(@Param("tenant") Long tenant, @Param("ids") List<Long> ids);
}
