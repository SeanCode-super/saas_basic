package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReVisitAppointmentEntity;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReVisitAppointmentMapper extends BaseMapper<ReVisitAppointmentEntity> {

    int clearAttendance(@org.apache.ibatis.annotations.Param("tenant")long tenant,@org.apache.ibatis.annotations.Param("id")long id);


    List<ReVisitAppointmentEntity> findUserConflicts(
            @Param("tenantId") Long tenantId,
            @Param("userId") Long userId,
            @Param("windowStart") LocalDateTime windowStart,
            @Param("windowEnd") LocalDateTime windowEnd,
            @Param("excludeAppointmentId") Long excludeAppointmentId
    );

    List<ReVisitAppointmentEntity> findVenueConflicts(
            @Param("tenantId") Long tenantId,
            @Param("venueCode") String venueCode,
            @Param("windowStart") LocalDateTime windowStart,
            @Param("windowEnd") LocalDateTime windowEnd,
            @Param("excludeAppointmentId") Long excludeAppointmentId
    );

    List<ReVisitAppointmentEntity> listDailyVisits(
            @Param("tenantId") Long tenantId,
            @Param("viewerUserId") Long viewerUserId,
            @Param("managerView") boolean managerView,
            @Param("dayStart") LocalDateTime dayStart,
            @Param("dayEnd") LocalDateTime dayEnd
    );
    ReVisitAppointmentEntity lockForWork(@org.apache.ibatis.annotations.Param("tenantId") Long tenantId,@org.apache.ibatis.annotations.Param("id") Long id);
}
