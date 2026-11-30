package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReVisitRecordingEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import java.util.List;

@Mapper
public interface ReVisitRecordingMapper extends BaseMapper<ReVisitRecordingEntity> {
    ReVisitRecordingEntity lockRecording(@Param("tenantId") Long tenantId, @Param("id") Long id);
    List<ReVisitRecordingEntity> queueHeads();
    int claim(@Param("tenantId") Long tenantId, @Param("id") Long id, @Param("token") String token);
    int finish(@Param("tenantId") Long tenantId, @Param("id") Long id, @Param("token") String token,
               @Param("status") String status, @Param("segments") String segments, @Param("error") String error);
    int withdraw(@Param("tenantId") Long tenantId, @Param("id") Long id);
    int clearAudioReference(@Param("tenantId") Long tenantId,@Param("id") Long id);
}
