package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReAuditLogEntity;
import java.time.LocalDateTime;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReAuditLogMapper extends BaseMapper<ReAuditLogEntity> {

    Long lockPhoneViewer(@Param("tenantId") Long tenantId,@Param("userId") Long userId);

    @com.baomidou.mybatisplus.annotation.InterceptorIgnore(tenantLine="true")
    int notifyPhoneRisk(@Param("tenantId") Long tenantId,@Param("userId") Long userId);

    long countActionsSince(@Param("tenantId") Long tenantId,
                           @Param("actorUserId") Long actorUserId,
                           @Param("actionType") String actionType,
                           @Param("since") LocalDateTime since);
}
