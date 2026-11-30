package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReIdempotencyRecordEntity;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface ReIdempotencyRecordMapper extends BaseMapper<ReIdempotencyRecordEntity> {
}
