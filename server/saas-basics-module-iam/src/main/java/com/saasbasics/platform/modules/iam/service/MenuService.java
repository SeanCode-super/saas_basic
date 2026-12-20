package com.saasbasics.platform.modules.iam.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.modules.iam.dto.MenuResponse;
import com.saasbasics.platform.modules.iam.dto.MenuSaveRequest;
import com.saasbasics.platform.modules.iam.dto.StatusUpdateRequest;
import com.saasbasics.platform.modules.iam.entity.MenuEntity;
import com.saasbasics.platform.modules.iam.mapper.MenuMapper;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service
public class MenuService {

    public static final String CLIENT_TYPE_PC = "PC";
    public static final String CLIENT_TYPE_MOBILE = "MOBILE";
    public static final String CLIENT_TYPE_ALL = "ALL";

    private final ObjectProvider<MenuMapper> menuMapperProvider;
    private final ObjectProvider<TenantFeatureProvider> tenantFeatureProvider;

    @Autowired
    public MenuService(ObjectProvider<MenuMapper> menuMapperProvider,
                       ObjectProvider<TenantFeatureProvider> tenantFeatureProvider) {
        this.menuMapperProvider = menuMapperProvider;
        this.tenantFeatureProvider = tenantFeatureProvider;
    }

    public MenuService(ObjectProvider<MenuMapper> menuMapperProvider) {
        this(menuMapperProvider, null);
    }

    public List<MenuResponse> listMenus() {
        return listMenus(null);
    }

    public List<MenuResponse> listMenus(String clientType) {
        MenuMapper mapper = menuMapperProvider.getIfAvailable();
        if (mapper == null) {
            return List.of();
        }
        String normalizedFilter = normalizeFilterClientType(clientType);
        Long tenantId = requiredTenantId();
        TenantFeatureProvider featureProvider = tenantFeatureProvider != null ? tenantFeatureProvider.getIfAvailable() : null;
        Set<String> effectiveFeatures = (featureProvider != null && tenantId != null)
                ? featureProvider.getEffectiveFeatures(tenantId)
                : Set.of("*");

        return mapper.selectMenuList().stream()
                .filter(menu -> menu.tenantId() == null || Long.valueOf(0L).equals(menu.tenantId()) || tenantId.equals(menu.tenantId()))
                .filter(menu -> isMenuAllowedForTenant(menu, effectiveFeatures, tenantId))
                .filter(menu -> normalizedFilter == null || normalizedFilter.equalsIgnoreCase(resolveClientType(menu.clientType())))
                .toList();
    }

    public static String normalizeClientType(String value) {
        if (value == null || value.isBlank()) {
            return CLIENT_TYPE_PC;
        }
        String upper = value.trim().toUpperCase(Locale.ROOT);
        if (!CLIENT_TYPE_PC.equals(upper) && !CLIENT_TYPE_MOBILE.equals(upper)) {
            throw new BizException("IAM_MENU_CLIENT_TYPE_INVALID", "不支持的菜单终端类型，仅支持 PC 或 MOBILE");
        }
        return upper;
    }

    public static String normalizeFilterClientType(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String upper = value.trim().toUpperCase(Locale.ROOT);
        if (CLIENT_TYPE_ALL.equals(upper)) {
            return null;
        }
        return normalizeClientType(upper);
    }

    public static String resolveClientType(String value) {
        if (value == null || value.isBlank()) {
            return CLIENT_TYPE_PC;
        }
        return value.trim().toUpperCase(Locale.ROOT);
    }

    private boolean isMenuAllowedForTenant(MenuResponse menu, Set<String> effectiveFeatures, Long tenantId) {
        String appCode = menu.appCode();
        if (tenantId != null && tenantId > 1L && "tenant".equalsIgnoreCase(appCode)) {
            return false;
        }
        if (effectiveFeatures.contains("*")) {
            return true;
        }
        if (appCode == null || appCode.isBlank()
                || "dashboard".equalsIgnoreCase(appCode.trim())
                || "platform".equalsIgnoreCase(appCode.trim())) {
            return true;
        }
        String target = appCode.trim().toLowerCase(Locale.ROOT);
        for (String eff : effectiveFeatures) {
            String low = eff.toLowerCase(Locale.ROOT);
            if ("*".equals(low)) {
                return true;
            }
            if (low.equals(target)) {
                return true;
            }
            if (low.startsWith("saas." + target + ".") || low.equals("saas." + target)) {
                return true;
            }
            if (target.startsWith("saas." + low + ".") || target.equals("saas." + low)) {
                return true;
            }
        }
        return false;
    }

    public MenuResponse getMenu(Long id) {
        MenuResponse response = requiredMapper().selectMenuById(id);
        if (response == null || !requiredTenantId().equals(response.tenantId())) {
            throw new BizException("IAM_MENU_NOT_FOUND", "IAM menu not found");
        }
        return response;
    }

    public MenuResponse createMenu(MenuSaveRequest request) {
        MenuEntity entity = new MenuEntity();
        apply(entity, request);
        requiredMapper().insert(entity);
        return getMenu(entity.getId());
    }

    public MenuResponse updateMenu(Long id, MenuSaveRequest request) {
        MenuMapper mapper = requiredMapper();
        MenuEntity entity = mapper.selectById(id);
        Long tenantId = requiredTenantId();
        if (entity == null
                || entity.getDeleted() != null && entity.getDeleted() == 1
                || !tenantId.equals(entity.getTenantId())) {
            throw new BizException("IAM_MENU_NOT_FOUND", "IAM menu not found");
        }
        apply(entity, request);
        mapper.updateById(entity);
        return getMenu(id);
    }

    public MenuResponse updateStatus(Long id, StatusUpdateRequest request) {
        MenuMapper mapper = requiredMapper();
        MenuEntity entity = mapper.selectById(id);
        Long tenantId = requiredTenantId();
        if (entity == null
                || entity.getDeleted() != null && entity.getDeleted() == 1
                || !tenantId.equals(entity.getTenantId())) {
            throw new BizException("IAM_MENU_NOT_FOUND", "IAM menu not found");
        }
        entity.setStatus(request.status());
        mapper.updateById(entity);
        return getMenu(id);
    }

    public void deleteMenu(Long id) {
        MenuMapper mapper = requiredMapper();
        MenuEntity entity = mapper.selectById(id);
        Long tenantId = requiredTenantId();
        if (entity == null
                || (entity.getDeleted() != null && entity.getDeleted() == 1)
                || !tenantId.equals(entity.getTenantId())) {
            throw new BizException("IAM_MENU_NOT_FOUND", "IAM menu not found");
        }
        List<MenuEntity> children = mapper.selectList(new LambdaQueryWrapper<MenuEntity>()
                .eq(MenuEntity::getTenantId, tenantId)
                .eq(MenuEntity::getParentId, id)
                .eq(MenuEntity::getDeleted, 0));
        if (children != null && !children.isEmpty()) {
            throw new BizException("IAM_MENU_HAS_CHILDREN", "该菜单下仍存在子节点，请先删除或移动子菜单后再删除");
        }
        mapper.update(null, new LambdaUpdateWrapper<MenuEntity>()
                .eq(MenuEntity::getTenantId, tenantId)
                .eq(MenuEntity::getId, id)
                .eq(MenuEntity::getDeleted, 0)
                .set(MenuEntity::getDeleted, 1)
                .set(MenuEntity::getDeletedAt, LocalDateTime.now())
                .set(MenuEntity::getUpdatedBy, AuthContext.getUserId() == null ? 0L : AuthContext.getUserId()));
    }

    private void apply(MenuEntity entity, MenuSaveRequest request) {
        Long tenantId = requiredTenantId();
        String menuType = request.menuType().trim().toUpperCase(Locale.ROOT);
        if (!List.of("DIRECTORY", "MENU", "BUTTON", "LINK").contains(menuType)) {
            throw new BizException("IAM_MENU_TYPE_INVALID", "Unsupported menu resource type");
        }
        String clientType = normalizeClientType(
                request.clientType() != null && !request.clientType().isBlank()
                        ? request.clientType()
                        : entity.getClientType()
        );
        Long parentId = request.parentId() == null ? 0L : request.parentId();
        validateHierarchy(entity, tenantId, parentId, menuType, clientType);
        entity.setTenantId(tenantId);
        entity.setParentId(parentId);
        entity.setMenuType(menuType);
        entity.setClientType(clientType);
        if (request.appCode() != null) {
            String trimmedAppCode = request.appCode().trim();
            entity.setAppCode(trimmedAppCode.isEmpty() ? null : trimmedAppCode);
        }
        entity.setMenuCode(request.menuCode());
        entity.setMenuName(request.menuName());
        entity.setRoutePath(Set.of("MENU", "LINK").contains(menuType) ? request.routePath() : null);
        entity.setActiveMenu(request.activeMenu());
        entity.setRedirect("DIRECTORY".equals(menuType) ? request.redirect() : null);
        entity.setComponentPath("MENU".equals(menuType) ? request.componentPath() : null);
        entity.setComponentName("MENU".equals(menuType) ? request.componentName() : null);
        entity.setPermissionCode(Set.of("MENU", "LINK", "BUTTON").contains(menuType) ? request.permissionCode() : null);
        entity.setIcon(request.icon());
        entity.setVisible("BUTTON".equals(menuType) ? false : request.visible());
        entity.setKeepAlive("MENU".equals(menuType) && Boolean.TRUE.equals(request.keepAlive()));
        entity.setIsFrame(Boolean.TRUE.equals(request.isFrame()));
        entity.setFrameSrc(Boolean.TRUE.equals(request.isFrame()) ? request.frameSrc() : null);
        entity.setIsAffix(Boolean.TRUE.equals(request.isAffix()));
        entity.setSortNo(request.sortNo() == null ? 0 : request.sortNo());
        entity.setStatus(request.status());
        entity.setMetaJson(request.metaJson());
        entity.setRemark(request.remark());
    }

    private void validateHierarchy(MenuEntity entity, Long tenantId, Long parentId, String menuType, String clientType) {
        MenuMapper mapper = requiredMapper();
        if (entity.getId() != null && entity.getId().equals(parentId)) {
            throw new BizException("IAM_MENU_PARENT_INVALID", "资源不能选择自身作为上级");
        }

        if (parentId <= 0) {
            if ("BUTTON".equals(menuType)) {
                throw new BizException("IAM_MENU_PARENT_REQUIRED", "页面操作必须归属具体页面");
            }
        } else {
            MenuEntity parent = mapper.selectById(parentId);
            if (parent == null
                    || (parent.getDeleted() != null && parent.getDeleted() == 1)
                    || !tenantId.equals(parent.getTenantId())) {
                throw new BizException("IAM_MENU_PARENT_NOT_FOUND", "上级资源不存在");
            }
            String parentClientType = resolveClientType(parent.getClientType());
            if (!clientType.equalsIgnoreCase(parentClientType)) {
                throw new BizException("IAM_MENU_CLIENT_TYPE_MISMATCH", "上下级菜单必须属于同一终端类型（PC 或移动端）");
            }
            String requiredParentType = "BUTTON".equals(menuType) ? "MENU" : "DIRECTORY";
            if (!requiredParentType.equalsIgnoreCase(parent.getMenuType())) {
                throw new BizException(
                        "IAM_MENU_PARENT_TYPE_INVALID",
                        "BUTTON".equals(menuType) ? "页面操作只能挂在页面下" : "目录、页面和链接只能挂在目录下"
                );
            }
            ensureParentIsNotDescendant(mapper, entity.getId(), parent);
        }

        if (entity.getId() == null) {
            return;
        }
        List<MenuEntity> children = mapper.selectList(new LambdaQueryWrapper<MenuEntity>()
                .eq(MenuEntity::getParentId, entity.getId())
                .eq(MenuEntity::getDeleted, 0));
        boolean hasCrossClientChildren = children.stream()
                .anyMatch(child -> !clientType.equalsIgnoreCase(resolveClientType(child.getClientType())));
        if (hasCrossClientChildren) {
            throw new BizException("IAM_MENU_CLIENT_TYPE_MISMATCH", "当前节点存在其他终端类型的子菜单，无法切换终端类型");
        }
        boolean hasActions = children.stream().anyMatch(child -> "BUTTON".equalsIgnoreCase(child.getMenuType()));
        boolean hasNavigationChildren = children.stream().anyMatch(child -> !"BUTTON".equalsIgnoreCase(child.getMenuType()));
        if (("BUTTON".equals(menuType) || "LINK".equals(menuType)) && !children.isEmpty()) {
            throw new BizException("IAM_MENU_CHILD_INVALID", "操作和外部链接不能包含子资源");
        }
        if ("DIRECTORY".equals(menuType) && hasActions) {
            throw new BizException("IAM_MENU_CHILD_INVALID", "目录不能直接包含页面操作");
        }
        if ("MENU".equals(menuType) && hasNavigationChildren) {
            throw new BizException("IAM_MENU_CHILD_INVALID", "页面只能包含页面操作");
        }
    }

    private void ensureParentIsNotDescendant(MenuMapper mapper, Long resourceId, MenuEntity parent) {
        if (resourceId == null) {
            return;
        }
        MenuEntity current = parent;
        while (current != null) {
            if (resourceId.equals(current.getId())) {
                throw new BizException("IAM_MENU_CYCLE", "上级资源不能选择当前资源的下级");
            }
            if (current.getParentId() == null || current.getParentId() <= 0) {
                break;
            }
            current = mapper.selectById(current.getParentId());
        }
    }

    private MenuMapper requiredMapper() {
        MenuMapper mapper = menuMapperProvider.getIfAvailable();
        if (mapper == null) {
            throw new BizException("DB_PROFILE_REQUIRED", "Menu write operations require the db profile and MySQL connection");
        }
        return mapper;
    }

    private Long requiredTenantId() {
        AuthPrincipal principal = AuthContext.get();
        if (principal == null || principal.tenantId() == null) {
            throw new BizException("AUTH_UNAUTHORIZED", "Authentication is required");
        }
        return principal.tenantId();
    }
}
