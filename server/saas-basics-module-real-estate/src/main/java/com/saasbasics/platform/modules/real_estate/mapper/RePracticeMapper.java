package com.saasbasics.platform.modules.real_estate.mapper;

import com.saasbasics.platform.common.auth.DataScope;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;

@Mapper
@DataScope(resource = "real_estate:opportunity", tableAlias = "o", orgColumn = "dept_id",
        unitColumn = "dept_id", userColumn = "owner_user_id")
public interface RePracticeMapper {
    record ReviewScope(long tenant, long viewer, boolean full, boolean team, List<Long> depts,
                       boolean requestHelp, boolean resolveHelp, boolean teamProgress) {
        public ReviewScope(long tenant,long viewer,boolean full,boolean team,List<Long> depts,boolean requestHelp,boolean resolveHelp) {
            this(tenant,viewer,full,team,depts,requestHelp,resolveHelp,false);
        }
    }

    List<Map<String,Object>> pendingHelp(ReviewScope scope);

    List<Map<String,Object>> advisors(ReviewScope scope);

    List<Map<String,Object>> methods(ReviewScope scope);

    List<Map<String,Object>> losses(ReviewScope scope);

    List<Map<String,Object>> pipeline(ReviewScope scope);
}
