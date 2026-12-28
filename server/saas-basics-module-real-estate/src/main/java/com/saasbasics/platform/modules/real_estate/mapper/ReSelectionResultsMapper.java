package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.common.auth.DataScope;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.session.ResultHandler;

@Mapper
public interface ReSelectionResultsMapper {
    record ReportScope(long tenant, long viewer, int days, boolean team, boolean full, List<Long> departments,
                       boolean cash, boolean commission) {}

    record Observation(long opportunityId, long advisorId, String advisor, long projectId, String projectName,
                       String layoutName, boolean visited, boolean passed, boolean aged, boolean quoted,
                       boolean subscribed, LocalDateTime signTime, Long cycleHours, BigDecimal net, BigDecimal paid) {}

    @DataScope(resource = "real_estate:opportunity", tableAlias = "op", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    void forEachDelivery(ReportScope scope, ResultHandler<Observation> handler);
}
