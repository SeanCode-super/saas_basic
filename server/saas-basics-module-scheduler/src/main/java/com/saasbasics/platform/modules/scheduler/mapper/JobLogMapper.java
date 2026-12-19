package com.saasbasics.platform.modules.scheduler.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.scheduler.dto.JobLogResponse;
import com.saasbasics.platform.modules.scheduler.entity.JobLogEntity;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface JobLogMapper extends BaseMapper<JobLogEntity> {

    List<JobLogResponse> selectLogList(@Param("limit") int limit);

    List<JobLogResponse> selectLogPage(@Param("jobId") Long jobId, @Param("offset") long offset, @Param("limit") int limit);

    long countLogs(@Param("jobId") Long jobId);

    JobLogResponse selectLogById(@Param("id") Long id);

    Integer selectMaxRetryCountByJobId(@Param("jobId") Long jobId);
}
