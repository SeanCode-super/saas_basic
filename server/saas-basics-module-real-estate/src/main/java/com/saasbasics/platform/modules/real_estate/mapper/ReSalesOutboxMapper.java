package com.saasbasics.platform.modules.real_estate.mapper;
import com.baomidou.mybatisplus.annotation.InterceptorIgnore;
import org.apache.ibatis.annotations.*;
@Mapper
@InterceptorIgnore(tenantLine="true")
public interface ReSalesOutboxMapper {
    void customer(@Param("t") Long tenant,@Param("opp") Long opportunity,@Param("claimer") Long claimer,
                  @Param("revision") Integer revision,@Param("type") String type,@Param("title") String title,@Param("body") String body);
    void assignment(@Param("t") Long tenant,@Param("opp") Long opportunity,@Param("assignment") Long assignment);
    void inventory(@Param("t") Long tenant,@Param("unit") Long unit,@Param("revision") Integer revision);
}
