package com.saasbasics.platform.modules.iam.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.modules.iam.dto.MenuResponse;
import com.saasbasics.platform.modules.iam.dto.MenuSaveRequest;
import com.saasbasics.platform.modules.iam.dto.StatusUpdateRequest;
import com.saasbasics.platform.modules.iam.service.MenuPermissionService;
import com.saasbasics.platform.modules.iam.service.MenuService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/iam/menus")
public class MenuController {

    private final MenuService menuService;
    private final MenuPermissionService menuPermissionService;

    public MenuController(MenuService menuService, MenuPermissionService menuPermissionService) {
        this.menuService = menuService;
        this.menuPermissionService = menuPermissionService;
    }

    @GetMapping("/current")
    public ApiResponse<List<MenuResponse>> currentMenus(
            @RequestParam(required = false) String clientType) {
        if (AuthContext.get() == null) {
            return ApiResponse.success(List.of());
        }
        return ApiResponse.success(menuPermissionService.listCurrentMenus(AuthContext.get(), clientType));
    }

    @GetMapping
    @RequirePermission("iam:menu:query")
    public ApiResponse<List<MenuResponse>> list(
            @RequestParam(required = false) String clientType) {
        return ApiResponse.success(menuService.listMenus(clientType));
    }

    @GetMapping("/{id}")
    @RequirePermission("iam:menu:query")
    public ApiResponse<MenuResponse> detail(@PathVariable Long id) {
        return ApiResponse.success(menuService.getMenu(id));
    }

    @PostMapping
    @RequirePermission("iam:menu:write")
    public ApiResponse<MenuResponse> create(@Valid @RequestBody MenuSaveRequest request) {
        return ApiResponse.success(menuService.createMenu(request));
    }

    @PutMapping("/{id}")
    @RequirePermission("iam:menu:write")
    public ApiResponse<MenuResponse> update(@PathVariable Long id, @Valid @RequestBody MenuSaveRequest request) {
        return ApiResponse.success(menuService.updateMenu(id, request));
    }

    @GetMapping("/role/{roleId}/menu-ids")
    @RequirePermission("iam:menu:query")
    public ApiResponse<List<Long>> getRoleMenuIds(@PathVariable Long roleId) {
        return ApiResponse.success(menuPermissionService.getRoleMenuIds(roleId));
    }

    @PutMapping("/role/{roleId}/menus")
    @RequirePermission("iam:menu:write")
    public ApiResponse<List<Long>> replaceRoleMenus(@PathVariable Long roleId, @RequestBody List<Long> menuIds) {
        return ApiResponse.success(menuPermissionService.replaceRoleMenuGrants(roleId, menuIds));
    }

    @PatchMapping("/{id}/status")
    @RequirePermission("iam:menu:write")
    public ApiResponse<MenuResponse> updateStatus(@PathVariable Long id,
                                                  @Valid @RequestBody StatusUpdateRequest request) {
        return ApiResponse.success(menuService.updateStatus(id, request));
    }

    @DeleteMapping("/{id}")
    @RequirePermission("iam:menu:write")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        menuService.deleteMenu(id);
        return ApiResponse.success(null);
    }
}
