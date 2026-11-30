package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReOfflineDraftConflictEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReOfflineDraftConflictMapper extends BaseMapper<ReOfflineDraftConflictEntity> {
    java.util.List<ReOfflineDraftConflictEntity> visible(@Param("tenant") Long tenant,@Param("user") Long user);
    int formerAdvisor(@Param("tenant") Long tenant,@Param("opportunity") Long opportunity,@Param("user") Long user);
    ReOfflineDraftConflictEntity lockDraft(@Param("tenant") Long tenant,@Param("id") Long id);

}
