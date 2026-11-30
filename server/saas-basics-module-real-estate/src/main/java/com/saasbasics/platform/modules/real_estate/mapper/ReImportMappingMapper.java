package com.saasbasics.platform.modules.real_estate.mapper;

import java.math.BigDecimal;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReImportMappingMapper {
    record Row(String inputHash,Long targetId,BigDecimal amount) {}
    record Advisor(Long id,String name,Long dept) {}

    Long serializeTenant(@Param("tenant") Long tenant);
    Row existing(@Param("tenant") Long tenant,@Param("kind") String kind,@Param("ref") String ref);
    void complete(@Param("tenant") Long tenant,@Param("kind") String kind,@Param("ref") String ref,
                  @Param("hash") String hash,@Param("target") Long target,@Param("amount") BigDecimal amount);
    Advisor advisor(@Param("tenant") Long tenant,@Param("user") Long user);
    void assignOpportunity(@Param("tenant") Long tenant,@Param("id") Long id,@Param("advisor") Advisor advisor);
    void assignCustomer(@Param("tenant") Long tenant,@Param("id") Long id,@Param("advisor") Advisor advisor);
    void assignBusiness(@Param("tenant") Long tenant,@Param("id") Long id,@Param("advisor") Advisor advisor);
}
