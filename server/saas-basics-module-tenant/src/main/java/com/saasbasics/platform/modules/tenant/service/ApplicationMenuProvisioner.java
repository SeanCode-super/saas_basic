package com.saasbasics.platform.modules.tenant.service;

import com.saasbasics.platform.common.tenant.TenantApplication.MenuRoot;
import com.saasbasics.platform.modules.tenant.mapper.TenantAppMapper;
import java.util.HashMap;

/** Runs under the installation tenant lock, or inside an existing Flyway migration transaction. */
public final class ApplicationMenuProvisioner {
    private ApplicationMenuProvisioner() {}

    public static void enable(TenantAppMapper mapper, long tenantId, String tenantCode, long actor, MenuRoot root) {
        String rootCode = "ext_" + root.code();
        String meta = root.standalone()
                ? "{\"cluster\":\"" + root.code() + "\",\"standalone\":true}" : "{\"cluster\":\"runtime\"}";
        mapper.enableDirectoryMenu(tenantId, root.code(), rootCode, root.name(), "OfficeBuilding", meta);
        var ids = new HashMap<String, Long>();
        ids.put(rootCode, mapper.findMenuId(tenantId, rootCode));
        for (var item : root.items()) {
            String parentCode = item.parentCode() == null ? rootCode : item.parentCode();
            Long parentId = ids.get(parentCode);
            if (parentId == null) throw new IllegalStateException("Missing application menu parent: " + parentCode);
            mapper.enableChildMenu(tenantId, root.code(), parentId, item, root.component());
            if ("DIRECTORY".equals(item.type())) ids.put(item.code(), mapper.findMenuId(tenantId, item.code()));
        }
        for (String retired : root.retiredCodes()) mapper.disableMenu(tenantId, retired);
        mapper.grantGeneratedMenu(tenantId, tenantCode, root.code(), actor);
        mapper.grantGeneratedActions(tenantId, tenantCode, root.code(), actor);
        for (var role : root.roles()) {
            // An installation retry must not restore permissions removed by a tenant administrator.
            if (mapper.findPresetRole(tenantId, role.code()) != null) continue;
            mapper.createPresetRole(tenantId, role, actor);
            long roleId = mapper.findPresetRole(tenantId, role.code());
            if (!role.menuCodes().isEmpty()) mapper.grantPresetMenus(tenantId, roleId, root.code(), role.menuCodes(), actor);
            if ("real_estate".equals(root.code()) && role.actions().contains("create") && role.actions().contains("pool")) {
                mapper.grantCustomerMenus(tenantId, roleId, actor);
                mapper.grantCustomerAccess(tenantId, roleId, actor);
            }
            if ("real_estate".equals(root.code()) && role.actions().contains("oa")) {
                mapper.grantWorkflowInbox(tenantId, roleId, role.actions().contains("oa_review"), actor);
            }
            if (!role.actions().isEmpty()) mapper.grantPresetActions(tenantId, roleId, root.code(), role.actions(), actor);
        }
    }
}
