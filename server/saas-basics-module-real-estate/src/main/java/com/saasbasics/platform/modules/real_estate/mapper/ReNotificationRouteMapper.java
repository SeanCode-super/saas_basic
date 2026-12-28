package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReNotificationRouteEntity;
import org.apache.ibatis.annotations.*;
import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface ReNotificationRouteMapper extends BaseMapper<ReNotificationRouteEntity> {
    record Target(Long notificationId,String kind,Long recordId,Long projectId,String reference) {}
    List<ReNotificationRouteEntity> inbox(@Param("tenant")long tenant,@Param("actor")long actor,
          @Param("id")Long recordId,@Param("before")Long beforeId,@Param("unread")boolean unreadOnly);
    List<Target> targets(@Param("tenant")long tenant,@Param("actor")long actor,@Param("ids")List<Long> ids,
                         @Param("all")boolean all,@Param("depts")List<Long> departments,
                         @Param("manager")boolean manager,@Param("dispatch")boolean dispatch);
    boolean requiresWorkspaceCheck(@Param("tenant")long tenant);
    int insertOnce(ReNotificationRouteEntity item);
    ReNotificationRouteEntity readIdentity(ReNotificationRouteEntity item);
    List<ReNotificationRouteEntity> due(LocalDateTime now);
    int claim(@Param("tenant")long tenant,@Param("id")long id,@Param("manager")long manager,@Param("now")LocalDateTime now);
    int readOwn(@Param("tenant")long tenant,@Param("id")long id,@Param("actor")long actor);
    boolean recipientExists(@Param("tenant")long tenant,@Param("user")long user);

}
