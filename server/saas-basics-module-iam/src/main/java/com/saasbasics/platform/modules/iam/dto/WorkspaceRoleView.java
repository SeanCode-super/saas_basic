package com.saasbasics.platform.modules.iam.dto;

import java.util.List;

public record WorkspaceRoleView(long id, String code, String name, String department, List<String> menus) {
    public record Page(long roleId, String roleCode, String roleName, String department, String menuCode) {}
}
