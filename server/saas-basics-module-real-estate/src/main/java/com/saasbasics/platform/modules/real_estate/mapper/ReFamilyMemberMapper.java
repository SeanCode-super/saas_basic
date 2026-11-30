package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReFamilyMemberEntity;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReFamilyMemberMapper extends BaseMapper<ReFamilyMemberEntity> {

    List<ReFamilyMemberEntity> forDemand(@Param("tenant") long tenant,@Param("id") long opportunityId);

    List<ReFamilyMemberEntity> findByMobileHash(@Param("tenantId") Long tenantId,
                                                @Param("mobileHashes") List<String> mobileHashes);

    List<ReFamilyMemberEntity> findMembersByFamilyId(@Param("tenantId") Long tenantId,
                                                     @Param("familyId") Long familyId);
}
