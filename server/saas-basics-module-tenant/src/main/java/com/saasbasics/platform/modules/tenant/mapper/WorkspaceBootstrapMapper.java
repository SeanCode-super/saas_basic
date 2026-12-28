package com.saasbasics.platform.modules.tenant.mapper;

import com.saasbasics.platform.modules.tenant.mapper.TenantBootstrapMapper.GeneratedId;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import java.time.LocalDateTime;

/** Only the narrow pilot installation. Never copy platform administrator grants. */
@Mapper
public interface WorkspaceBootstrapMapper {
    void create(@Param("key") GeneratedId key, @Param("code") String code, @Param("name") String name, @Param("edition") String edition);

    void teamPool(@Param("tenant") long tenant,@Param("dept") long dept);

    void quotas(@Param("tenant") long tenant,@Param("seats") int seats);

    void app(@Param("tenant") long tenant,@Param("app") String app,@Param("name") String name,@Param("revision") Integer revision,@Param("until") LocalDateTime until);

    void department(@Param("key") GeneratedId key,@Param("tenant") long tenant,@Param("name") String name);

    void position(@Param("tenant") long tenant,@Param("code") String code,@Param("name") String name);

    void employee(@Param("key") GeneratedId key,@Param("tenant") long tenant,@Param("identifier") String identifier,@Param("name") String name,@Param("role") String role);

    void user(@Param("key") GeneratedId key,@Param("tenant") long tenant,@Param("publicId") String publicId,@Param("username") String username,@Param("name") String name,@Param("mobile") String mobile,@Param("employee") long employee,@Param("password") String password,@Param("needResetPassword") boolean needResetPassword);

    int seatUsage(@Param("tenant") long tenant, @Param("value") int value);

    void dependencies(@Param("tenant") long tenant);

    void dependencyGrants(@Param("tenant") long tenant,@Param("role") long role,@Param("team") boolean team);

    void upgradeTenantToTeam(@Param("tenant") long tenant, @Param("name") String name);

    void upgradeSeatQuota(@Param("tenant") long tenant, @Param("seats") int seats);

    Long findAdvisorDepartmentId(@Param("tenant") long tenant);

    void ensurePosition(@Param("tenant") long tenant, @Param("code") String code, @Param("name") String name);

    void promoteFounderEmployeePosition(@Param("tenant") long tenant, @Param("userId") long userId, @Param("positionCode") String positionCode);

    void replaceUserRole(@Param("tenant") long tenant, @Param("userId") long userId, @Param("roleId") long roleId);

    void revokeRoleAction(@Param("tenant") long tenant, @Param("roleId") long roleId, @Param("resourceCode") String resourceCode);

    void renameRole(@Param("tenant") long tenant, @Param("roleId") long roleId, @Param("roleName") String roleName);
}
