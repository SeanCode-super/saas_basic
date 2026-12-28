package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.common.auth.DataScope;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface ReManagementAiMapper {
    record Access(long tenant, long viewer, boolean full, List<Long> depts, boolean filterByDept) {
        public Access(long tenant, long viewer, boolean full, List<Long> depts) {
            this(tenant, viewer, full, depts, false);
        }

        // Unfiltered briefings have no dept_id. Bind those to the original audience.
        public String scopeMarker() {
            return full ? "|company|" : "|departments:" + depts.stream().sorted().distinct()
                    .map(String::valueOf).collect(java.util.stream.Collectors.joining(",")) + "|";
        }
    }

    boolean aiEnabled(@Param("tenant") long tenant, @Param("viewer") long viewer);

    record Briefing(long tenant, Long dept, String deptName, String type, String period, String title,
                    String content, String snapshot, String source, long creator, String creatorName) {}

    final class BriefingInsert {
        private Long id;
        private final Briefing data;

        public BriefingInsert(Briefing data) { this.data = data; }
        public Briefing getData() { return data; }
        public Long getId() { return id; }
        public void setId(Long id) { this.id = id; }
    }

    List<Map<String, Object>> departments(@Param("tenant") long tenant);
    String departmentName(@Param("tenant") long tenant, @Param("dept") long dept);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<Map<String, Object>> monthlyOpportunities(@Param("access") Access access,
            @Param("start") LocalDateTime start, @Param("end") LocalDateTime end);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<Map<String, Object>> stalledVisits(@Param("access") Access access);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<Map<String, Object>> duplicateOwners(@Param("access") Access access);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<Map<String, Object>> shortFollowUps(@Param("access") Access access);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<Map<String, Object>> pendingSignatures(@Param("access") Access access);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    List<Map<String, Object>> overduePayments(@Param("access") Access access);

    @DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
            unitColumn = "dept_id", userColumn = "owner_user_id")
    int recentPings(@Param("access") Access access, @Param("since") LocalDateTime since);
    List<Map<String, Object>> history(@Param("access") Access access, @Param("dept") Long dept);
    List<Map<String, Object>> details(@Param("access") Access access, @Param("id") long id);
    int insertBriefing(BriefingInsert insert);
}
