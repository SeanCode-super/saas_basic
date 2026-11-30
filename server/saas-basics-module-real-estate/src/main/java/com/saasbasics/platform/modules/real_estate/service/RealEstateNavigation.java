package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.tenant.TenantApplication.Endpoint;
import com.saasbasics.platform.common.tenant.TenantApplication.MenuItem;
import com.saasbasics.platform.common.tenant.TenantApplication.MenuRoot;
import com.saasbasics.platform.common.tenant.TenantApplication.RolePreset;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/** Versioned application navigation shared by the installer, Flyway, PC and the mobile directory. */
public final class RealEstateNavigation {
    private record Page(String key, String label, String action) {}
    private record Domain(String key, String label, String icon, List<Page> pages) {}
    private record Role(String code, String name, String scope, Set<String> domains, Set<String> actions) {}
    private record Catalog(int version, List<Domain> domains, List<Role> roles, List<Endpoint> actions, List<String> retiredMenus) {}

    private static final Catalog V2 = readCatalog("/real-estate-navigation-v2.json");
    public static final List<Endpoint> V2_ENDPOINTS = List.copyOf(V2.actions());
    public static final MenuRoot V2_ROOT = buildRoot(V2);
    private static final Catalog CATALOG = readCatalog("/real-estate-navigation.json");
    public static final List<Endpoint> ENDPOINTS = List.copyOf(CATALOG.actions());
    public static final MenuRoot ROOT = buildRoot(CATALOG);

    private RealEstateNavigation() {}

    private static Catalog readCatalog(String resource) {
        try (var stream = Objects.requireNonNull(RealEstateNavigation.class.getResourceAsStream(resource))) {
            return new ObjectMapper().readValue(stream, Catalog.class);
        } catch (IOException error) {
            throw new IllegalStateException("Unable to read the real estate application catalog", error);
        }
    }

    private static MenuRoot buildRoot(Catalog catalog) {
        var nodes = new ArrayList<MenuItem>();
        var roles = new ArrayList<RolePreset>();
        var codes = new HashSet<String>();
        var actions = catalog.actions().stream().map(Endpoint::action).collect(Collectors.toSet());
        int domainOrder = 0;
        for (Domain domain : catalog.domains()) {
            String parent = "re_dir_" + domain.key();
            if (!codes.add(parent)) throw new IllegalStateException("Duplicate menu " + parent);
            nodes.add(new MenuItem(parent, domain.label(), null, domain.icon(), ++domainOrder, null, "DIRECTORY", "query"));
            int pageOrder = 0;
            for (Page page : domain.pages()) {
                String code = "re_" + domain.key() + "_" + page.key();
                if (!codes.add(code) || !actions.contains(page.action())) throw new IllegalStateException("Invalid menu " + code);
                nodes.add(new MenuItem(code, page.label(), "/apps/real_estate/" + domain.key() + "/" + page.key(),
                        null, ++pageOrder, parent, "MENU", page.action()));
            }
        }
        for (Role role : catalog.roles()) {
            if (!actions.containsAll(role.actions())) throw new IllegalStateException("Unknown permission in role " + role.code());
            var pages = nodes.stream().filter(n -> n.parentCode() != null)
                    .filter(n -> role.domains().contains(n.parentCode().substring("re_dir_".length())))
                    .filter(n -> role.actions().contains(n.action())).map(MenuItem::code).toList();
            roles.add(new RolePreset(role.code(), role.name(), role.scope(), pages, List.copyOf(role.actions())));
        }
        var retired = new ArrayList<>(List.of("re_opportunities", "re_workbench", "re_projects",
                "re_match", "re_trade", "re_opening", "re_finance", "re_after_sales", "re_group"));
        if (catalog.retiredMenus() != null) retired.addAll(catalog.retiredMenus());
        return new MenuRoot("real_estate", "房地产销售平台", "@/views/real_estate/RealEstateView.vue", true,
                List.copyOf(nodes), List.copyOf(roles), List.copyOf(retired));
    }
}
