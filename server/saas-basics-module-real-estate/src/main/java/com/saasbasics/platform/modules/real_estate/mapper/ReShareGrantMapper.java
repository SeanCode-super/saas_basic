package com.saasbasics.platform.modules.real_estate.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.real_estate.entity.ReShareGrantEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import java.util.List;
import java.math.BigDecimal;

@Mapper
public interface ReShareGrantMapper extends BaseMapper<ReShareGrantEntity> {
    record Benefit(BigDecimal discountAmount,String benefitsJson) {}
    List<Benefit> approvedBenefits(@Param("tenant") Long tenant,@Param("opportunity") Long opportunity,@Param("unit") Long unit,@Param("version") Integer version);
}
