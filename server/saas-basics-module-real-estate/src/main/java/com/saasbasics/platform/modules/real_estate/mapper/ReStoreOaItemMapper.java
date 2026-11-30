package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReStoreOaItemEntity;
import org.apache.ibatis.annotations.Mapper;

import java.util.List;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReStoreOaItemMapper extends BaseMapper<ReStoreOaItemEntity> {
    record Outcome(Long id, Long tenantId, String status,String tenantCode) {}
    List<Outcome> completedWorkflowItems();
    ReStoreOaItemEntity lockItem(@Param("tenantId") Long tenantId, @Param("id") Long id);
}

