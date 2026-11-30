package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReInvitationEntity;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface ReInvitationMapper extends BaseMapper<ReInvitationEntity> {
    ReInvitationEntity lockForWork(@org.apache.ibatis.annotations.Param("tenantId") Long tenantId,@org.apache.ibatis.annotations.Param("id") Long id);
}
