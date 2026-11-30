package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReCommissionSchemeEntity;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface ReCommissionSchemeMapper extends BaseMapper<ReCommissionSchemeEntity> {
    ReCommissionSchemeEntity forUnit(@org.apache.ibatis.annotations.Param("tenant") Long tenant,
            @org.apache.ibatis.annotations.Param("project") Long project,@org.apache.ibatis.annotations.Param("unit") Long unit);
}
