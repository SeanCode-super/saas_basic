package com.saasbasics.platform.modules.tenant.mapper;

import com.saasbasics.platform.common.tenant.TenantApplication.Endpoint;
import com.saasbasics.platform.common.tenant.TenantApplication.MenuItem;
import com.saasbasics.platform.common.tenant.TenantApplication.RolePreset;
import java.util.List;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.saasbasics.platform.modules.tenant.entity.TenantAppEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface TenantAppMapper extends BaseMapper<TenantAppEntity> {

    int resetInstalledExtensions(@Param("tenantId") Long tenantId);
    void disableExtensionResources(@Param("tenantId") long tenantId, @Param("prefix") String prefix);
    void enableEndpoint(@Param("tenantId") long tenantId, @Param("permission") String permission, @Param("endpoint") Endpoint endpoint);
    void disableEndpoint(@Param("tenantId") long tenantId, @Param("permission") String permission);
    void disableMenu(@Param("tenantId") long tenantId, @Param("menuCode") String menuCode);
    void disableAppMenus(@Param("tenantId") long tenantId, @Param("appCode") String appCode);
    void enableMenu(@Param("tenantId") long tenantId, @Param("appCode") String appCode, @Param("menuCode") String menuCode,
                    @Param("name") String name, @Param("component") String component);
    void enableDirectoryMenu(@Param("tenantId") long tenantId, @Param("appCode") String appCode, @Param("menuCode") String menuCode,
                             @Param("name") String name, @Param("icon") String icon, @Param("metaJson") String metaJson);
    Long findMenuId(@Param("tenantId") long tenantId, @Param("menuCode") String menuCode);
    void enableChildMenu(@Param("tenantId") long tenantId, @Param("appCode") String appCode, @Param("parentId") long parentId,
                         @Param("item") MenuItem item, @Param("component") String component);
    void grantGeneratedMenu(@Param("tenantId") long tenantId, @Param("tenantCode") String tenantCode,
                            @Param("code") String code, @Param("actor") long actor);
    void grantGeneratedActions(@Param("tenantId") long tenantId, @Param("tenantCode") String tenantCode,
                               @Param("code") String code, @Param("actor") long actor);
    Long findPresetRole(@Param("tenantId") long tenantId, @Param("code") String code);
    void createPresetRole(@Param("tenantId") long tenantId, @Param("role") RolePreset role, @Param("actor") long actor);
    void grantWorkflowInbox(@Param("tenantId") long tenantId, @Param("roleId") long roleId,
                            @Param("reviewer") boolean reviewer, @Param("actor") long actor);
    void grantCustomerMenus(@Param("tenantId") long tenantId, @Param("roleId") long roleId, @Param("actor") long actor);
    void grantCustomerAccess(@Param("tenantId") long tenantId, @Param("roleId") long roleId, @Param("actor") long actor);
    void grantPresetMenus(@Param("tenantId") long tenantId, @Param("roleId") long roleId, @Param("appCode") String appCode,
                          @Param("codes") List<String> codes, @Param("actor") long actor);
    void grantPresetActions(@Param("tenantId") long tenantId, @Param("roleId") long roleId, @Param("appCode") String appCode,
                            @Param("codes") List<String> codes, @Param("actor") long actor);
    void migrateLegacyRoleMenu(@Param("tenantId") long tenantId, @Param("previous") String previous, @Param("codes") List<String> codes);
    void migrateLegacySubjectMenu(@Param("tenantId") long tenantId, @Param("previous") String previous, @Param("codes") List<String> codes);
}
