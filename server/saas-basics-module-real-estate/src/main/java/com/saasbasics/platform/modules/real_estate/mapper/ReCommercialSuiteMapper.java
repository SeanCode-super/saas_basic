package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.common.auth.DataScope;
import com.saasbasics.platform.modules.real_estate.entity.ReShareGrantEntity;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReCommercialSuiteMapper {
    @DataScope(resource = "real_estate:opportunity", tableAlias = "op", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<ReShareGrantEntity> ownedFeedback(@Param("tenant") long tenant, @Param("owner") long owner,
                                           @Param("opportunity") Long opportunity, @Param("now") LocalDateTime now);

    List<Long> leadNotificationUsers(@Param("tenant") long tenant, @Param("opportunity") long opportunity);

    String userDisplayName(@Param("tenant") long tenant, @Param("user") Long user);

    Long activeAdvisorId(@Param("tenant") long tenant, @Param("user") long user);

    Long firstPoolId(@Param("tenant") long tenant);

    Long firstUserId(@Param("tenant") long tenant);
}
