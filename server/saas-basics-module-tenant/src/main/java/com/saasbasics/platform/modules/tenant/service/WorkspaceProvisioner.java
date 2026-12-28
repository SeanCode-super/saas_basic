package com.saasbasics.platform.modules.tenant.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.id.UuidV7Generator;
import com.saasbasics.platform.common.tenant.TenantAccessContext.BypassOperation;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.common.tenant.TenantApplication;
import com.saasbasics.platform.common.tenant.TenantApplication.*;
import com.saasbasics.platform.common.tenant.TenantMembershipCapacity;
import com.saasbasics.platform.modules.tenant.mapper.*;
import com.saasbasics.platform.modules.tenant.mapper.TenantBootstrapMapper.GeneratedId;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** No public CRUD or arbitrary role templates. All operations join the caller's
 * single transaction with its invitation, member record and issuance receipt. */
@Service
@Transactional(propagation = Propagation.MANDATORY)
public class WorkspaceProvisioner {
    private static final String APP = "real_estate";
    public static final String ADVISOR = "re_advisor";
    public static final String LEADER = "re_store_manager";
    private static final List<String> PERSONAL_PAGES = List.of(
            "work_today", "work_calendar",
            "customers_families", "customers_opportunities",
            "visits_followups", "visits_schedule", "visits_recordings",
            "projects_list", "projects_inventory", "projects_materials",
            "matching_selection", "matching_recommendations", "matching_compare", "matching_shares",
            "onsite_filings", "contracts_orders", "commissions_mine");
    private static final List<String> BASE = List.of("query","create","update","phone","followup",
            "visit","ai","share","map","notif","trade","commission_self");
    private final WorkspaceBootstrapMapper rows;
    private final TenantBootstrapService bootstrap;
    private final TenantBootstrapMapper iam;
    private final TenantMembershipCapacity capacity;
    private final TenantAppMapper apps;
    private final ExtensionInstallations installations;
    private final TenantFeatureService features;
    private final UuidV7Generator ids = new UuidV7Generator();

    public WorkspaceProvisioner(WorkspaceBootstrapMapper rows, TenantBootstrapService bootstrap,
            TenantBootstrapMapper iam, TenantMembershipCapacity capacity, TenantAppMapper apps,
            ExtensionInstallations installations, TenantFeatureService features) {
        this.rows=rows;
        this.bootstrap=bootstrap;
        this.iam=iam;
        this.capacity=capacity;
        this.apps=apps;
        this.installations=installations;
        this.features=features;
    }

    public record Opened(long tenantId, String tenantCode, long userId) {}

    public Opened create(String name, boolean team, String username, String nickname, String passwordHash) {
        return create(name, team, username, nickname, passwordHash, false);
    }

    public Opened create(String name, boolean team, String username, String nickname, String passwordHash,
                         boolean needResetPassword) {
        var app=installations.find(APP);
        if (app==null) throw new BizException("WORKSPACE_APP_MISSING","当前环境未安装房产模块");
        String code="re"+UUID.randomUUID().toString().replace("-","").substring(0,20);
        var key=new GeneratedId();
        rows.create(key,code,name,team?"team":"personal");
        long tenant=key.require("未能分配空间编号");
        // Only this fresh tenant, trusted catalog and approved templates can be
        // read here. The caller cannot supply an existing tenant or any grants.
        try (var scope=TenantAccessContextHolder.openSystemBypass(BypassOperation.TENANT_BOOTSTRAP,
                "Provision approved portal and CRM templates for newly allocated estate workspace")) {
            bootstrap.initializeWorkspacePortal(tenant,code,name);
            rows.dependencies(tenant);
        }
        try (var scope=TenantAccessContextHolder.openTenant(tenant,code,null)) {
            rows.quotas(tenant,team?5:1);
            capacity.requireDepartment(tenant);
            var dept=new GeneratedId();
            rows.department(dept,tenant,name);
            iam.updateDepartmentPath(tenant,dept.require("顾问部门创建失败"));
            rows.app(tenant,"console","工作台",null,null);
            rows.app(tenant,"iam","身份",null,null);
            rows.app(tenant,"crm","客户",null,null);
            rows.app(tenant,"file","资料",null,null);
            rows.app(tenant,"ai","顾问助手",null,null);
            rows.app(tenant,APP,app.name(),app.latestRevision(),null);
            // migrate() reads the feature catalog. Do not cache a half-installed
            // tenant that hides all native pages until the catalog expires.
            try {
                for (int version=1;version<=app.latestRevision();version++) app.migrate(tenant,version);
            } finally {
                features.invalidateCache(tenant);
            }
            install(tenant,code,app,team);
            if (team) rows.teamPool(tenant,dept.require("团队公海缺少所属部门"));
            long user=add(tenant,username,nickname,passwordHash,team?LEADER:ADVISOR,needResetPassword);
            return new Opened(tenant,code,user);
        }
    }

    private void install(long tenant, String code, TenantApplication app, boolean team) {
        var lines=new ArrayList<RolePreset>();
        lines.add(preset(team,false));
        if (team) lines.add(preset(true,true));
        var allowed=new LinkedHashSet<String>();
        var permissions=new LinkedHashSet<String>();
        for (var role:lines) {
            allowed.addAll(role.menuCodes());
            permissions.addAll(role.actions());
            rows.ensurePosition(tenant,role.code(),role.name());
        }
        var root=app.menuRoot();
        var parents=new HashSet<String>();
        for (var node:root.items()) if (allowed.contains(node.code())) parents.add(node.parentCode());
        var nodes=root.items().stream().filter(n -> allowed.contains(n.code())||parents.contains(n.code())).toList();
        if (nodes.size()!=allowed.size()+parents.size()) throw new BizException("WORKSPACE_MENU","房产菜单与岗位配置不匹配");
        for (var endpoint:app.endpoints()) {
            if (permissions.remove(endpoint.action())) apps.enableEndpoint(tenant,"biz_real_estate:"+endpoint.action(),endpoint);
        }
        if (!permissions.isEmpty()) throw new BizException("WORKSPACE_API","房产接口与岗位配置不匹配");
        ApplicationMenuProvisioner.enable(apps,tenant,code,0,
                new MenuRoot(APP,root.name(),root.component(),true,nodes,lines,List.of()));
        for (var role:lines) {
            long id=apps.findPresetRole(tenant,role.code());
            if (!team) rows.dependencyGrants(tenant,id,false);
        }
    }

    /**
     * 原地将个人空间升级为 5 席团队空间（保留原 tenant_id 下的全部客户、楼盘、选房单与成交历史）。
     */
    public void upgradePersonalToTeam(long tenant, String code, long founderUserId, String teamName) {
        if (TenantAccessContextHolder.requiredTenantId() != tenant) {
            throw new BizException("WORKSPACE_UPGRADE_SCOPE", "升级空间上下文不匹配");
        }
        var app = installations.find(APP);
        if (app == null) {
            throw new BizException("WORKSPACE_APP_MISSING", "当前环境未安装房产模块");
        }
        rows.upgradeTenantToTeam(tenant, teamName);
        rows.upgradeSeatQuota(tenant, 5);
        Long deptId = rows.findAdvisorDepartmentId(tenant);
        if (deptId == null) {
            throw new BizException("WORKSPACE_DEPT_MISSING", "空间缺少默认业务部门，无法初始化团队公海");
        }
        rows.teamPool(tenant, deptId);
        install(tenant, code, app, true);

        // Ensure existing re_advisor role (used for invited team advisors) receives pool grants
        // and revokes personal-only unit management privilege
        Long advisorRoleId = apps.findPresetRole(tenant, ADVISOR);
        if (advisorRoleId != null) {
            rows.revokeRoleAction(tenant, advisorRoleId, "biz_real_estate:unit");
            rows.renameRole(tenant, advisorRoleId, "团队顾问");
            apps.grantPresetMenus(tenant, advisorRoleId, APP, List.of("re_customers_pool"), 0L);
            apps.grantPresetActions(tenant, advisorRoleId, APP, List.of("pool"), 0L);
            apps.grantCustomerMenus(tenant, advisorRoleId, 0L);
            apps.grantCustomerAccess(tenant, advisorRoleId, 0L);
        }

        Long leaderRoleId = apps.findPresetRole(tenant, LEADER);
        if (leaderRoleId == null) {
            throw new BizException("WORKSPACE_ROLE", "团队负责人岗位初始化失败");
        }
        rows.promoteFounderEmployeePosition(tenant, founderUserId, LEADER);
        rows.replaceUserRole(tenant, founderUserId, leaderRoleId);
        features.invalidateCache(tenant);
    }

    private static RolePreset preset(boolean team,boolean owner) {
        var menus=new ArrayList<>(PERSONAL_PAGES);
        var actions=new ArrayList<>(BASE);
        if (!team || owner) {
            actions.add("unit");
        }
        if (team) {
            menus.add("customers_pool");
            actions.add("pool");
        }
        if (owner) {
            menus.addAll(List.of("analytics_rankings","analytics_inventory","analytics_conversion","customers_dispatch"));
            actions.addAll(List.of("assign","lead_dispatch","team","analytics"));
        }
        return new RolePreset(owner?LEADER:ADVISOR,owner?"团队负责人":team?"团队顾问":"独立顾问",
                owner?"DEPT_AND_CHILDREN":"SELF",menus.stream().map(n->"re_"+n).toList(),List.copyOf(actions));
    }

    public long add(long tenant,String username,String name,String passwordHash,String role) {
        return add(tenant,username,name,passwordHash,role,false);
    }

    public long add(long tenant,String username,String name,String passwordHash,String role,boolean needResetPassword) {
        if (TenantAccessContextHolder.requiredTenantId()!=tenant || !(LEADER.equals(role)||ADVISOR.equals(role)))
            throw new BizException("WORKSPACE_ROLE","请先核对目标岗位");
        capacity.requireSeat(tenant);
        Long roleId=apps.findPresetRole(tenant,role);
        if (roleId==null) throw new BizException("WORKSPACE_ROLE","目标岗位尚未启用");
        String publicId=ids.generate().toString();
        var employee=new GeneratedId();
        rows.employee(employee,tenant,publicId,name,role);
        String mobile = (username != null && username.matches("^1[3-9]\\d{9}$")) ? username : null;
        var user=new GeneratedId();
        rows.user(user,tenant,publicId,username,name,mobile,employee.require("员工档案创建失败"),passwordHash,needResetPassword);
        long id=user.require("账号创建失败");
        iam.bindUserRole(tenant,id,roleId);
        return id;
    }
}
