package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReFollowUpEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.FollowUpParticipant;
import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface ReFollowUpMapper extends BaseMapper<ReFollowUpEntity> {
    List<ReFollowUpEntity> history(@Param("tenant") Long tenant,@Param("opportunity") Long opportunity,
            @Param("beforeTime") LocalDateTime before,@Param("beforeId") Long beforeId,@Param("limit") int limit);
    List<FollowUpParticipant> participants(@Param("tenant") Long tenant,@Param("opportunity") Long opportunity,@Param("ids") List<Long> ids);
}
