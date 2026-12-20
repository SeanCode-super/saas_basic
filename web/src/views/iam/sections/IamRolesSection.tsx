import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronRight,
  Database,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2
} from "lucide-react";
import {
  createIamDataPermissionRule,
  createIamRole,
  fetchIamApiResources,
  fetchIamDataPermissionRules,
  fetchIamDepartments,
  fetchIamMenus,
  fetchIamRoles,
  fetchIamUsers,
  fetchRoleApiAssignment,
  fetchRoleMenuIds,
  replaceRoleMenus,
  saveRoleApiAssignment,
  updateIamDataPermissionRule,
  updateIamRole,
  updateIamRoleStatus,
  type IamApiResourceRow,
  type IamMenuRow,
  type IamRoleRow
} from "@saas-basics/core-sdk/api/iam";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  Input,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  Select,
  Skeleton,
  StatusBadge,
  Switch,
  Textarea,
  WorkspaceDrawer,
  gateOpen,
  useManualRefresh,
  cn
} from "@saas-basics/ui";
import { MenuIcon } from "@/layouts/menuIcons";
import { useAuthStore } from "@/stores/auth";
import { useMenuStore } from "@/stores/menu";
import { useTenantStore } from "@/stores/tenant";
import { RoleMobileAppAuthPanel } from "../components/RoleMobileAppAuthPanel";
import { resolveClientType } from "../components/mobileMenuMeta";
import {
  CANONICAL_DATA_RESOURCES,
  MENU_TYPE_LABELS,
  ROLE_TYPE_OPTIONS,
  SCOPE_TYPE_OPTIONS,
  httpMethodTone,
  iamQueryKeys,
  localizeRoleType,
  localizeScopeType,
  menuTypeTone,
  scopeTypeTone,
  type CustomScopeConfig
} from "../iamMeta";

type RoleDrawerTab = "menus" | "mobileApp" | "apis" | "dataScope";

interface RoleFormState {
  roleCode: string;
  roleName: string;
  roleType: string;
  dataScopeType: string;
  sortNo: number;
  status: string;
  remark: string;
}

interface MenuTreeNode extends IamMenuRow {
  children: MenuTreeNode[];
}

interface RoleScopeDraft {
  resourceCode: string;
  scopeType: string;
  departmentIds: number[];
  userIds: number[];
  remark: string;
}

function emptyRoleForm(nextSortNo: number): RoleFormState {
  return {
    roleCode: "",
    roleName: "",
    roleType: "TENANT",
    dataScopeType: "DEPT_AND_CHILDREN",
    sortNo: nextSortNo,
    status: "ENABLED",
    remark: ""
  };
}

function collectSubtreeIds(node: MenuTreeNode): number[] {
  const result = [node.id];
  for (const child of node.children) {
    result.push(...collectSubtreeIds(child));
  }
  return result;
}

function collectAncestorIds(menuId: number, byId: Map<number, IamMenuRow>): number[] {
  const result: number[] = [];
  let curr = byId.get(menuId);
  const visited = new Set<number>();
  while (curr && curr.parentId > 0 && !visited.has(curr.parentId)) {
    visited.add(curr.parentId);
    result.push(curr.parentId);
    curr = byId.get(curr.parentId);
  }
  return result;
}

function parseCustomScope(configJson?: string): { departmentIds: number[]; userIds: number[] } {
  if (!configJson) return { departmentIds: [], userIds: [] };
  try {
    const parsed = JSON.parse(configJson) as CustomScopeConfig;
    return {
      departmentIds: parsed.departmentIds ?? parsed.orgUnitIds ?? [],
      userIds: parsed.userIds ?? parsed.employeeIds ?? []
    };
  } catch {
    return { departmentIds: [], userIds: [] };
  }
}

export function IamRolesSection() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const currentUser = useAuthStore((s) => s.currentUser);
  const currentTenant = useTenantStore((s) => s.currentTenant);
  const tenantId = currentUser?.tenantId ?? currentTenant.id ?? 1;

  const canWriteRole = hasPermission("iam:role:write");
  const canWriteMenu = hasPermission("iam:menu:write");
  const canWriteApi = hasPermission("iam:role-api:write");
  const canWriteScope = hasPermission("iam:data-scope:write");

  // Table filters
  const [search, setSearch] = useState("");
  const [roleTypeFilter, setRoleTypeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Create / Edit Role Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<IamRoleRow | null>(null);
  const [roleForm, setRoleForm] = useState<RoleFormState>(() => emptyRoleForm(1));

  // Disable Confirmation
  const [deleteTarget, setDeleteTarget] = useState<IamRoleRow | null>(null);

  // Role Authorization Drawer state
  const [authRole, setAuthRole] = useState<IamRoleRow | null>(null);
  const [drawerTab, setDrawerTab] = useState<RoleDrawerTab>("menus");
  const [menuSearch, setMenuSearch] = useState("");
  const [expandedMenuIds, setExpandedMenuIds] = useState<Set<number>>(() => new Set());
  const [menuDraftIds, setMenuDraftIds] = useState<number[] | null>(null);

  const [apiSearch, setApiSearch] = useState("");
  const [apiDraftIds, setApiDraftIds] = useState<number[] | null>(null);

  const [selectedResourceCode, setSelectedResourceCode] = useState("*");
  const [scopeDraft, setScopeDraft] = useState<RoleScopeDraft | null>(null);

  // Queries
  const rolesQuery = useQuery({
    queryKey: iamQueryKeys.roles(),
    queryFn: fetchIamRoles
  });

  const menusQuery = useQuery({
    queryKey: iamQueryKeys.menus(),
    queryFn: () => fetchIamMenus()
  });

  const apiResourcesQuery = useQuery({
    queryKey: iamQueryKeys.apiResources(),
    queryFn: fetchIamApiResources
  });

  const rulesQuery = useQuery({
    queryKey: iamQueryKeys.dataPermissionRules(),
    queryFn: fetchIamDataPermissionRules
  });

  const departmentsQuery = useQuery({
    queryKey: iamQueryKeys.departments(),
    queryFn: fetchIamDepartments
  });

  const usersQuery = useQuery({
    queryKey: iamQueryKeys.users(),
    queryFn: fetchIamUsers
  });

  const authRoleId = authRole?.id ?? 0;
  const authRoleTenantId = authRole?.tenantId || tenantId;

  const roleMenuIdsQuery = useQuery({
    queryKey: iamQueryKeys.roleMenuIds(authRoleId),
    queryFn: () => (authRoleId ? fetchRoleMenuIds(authRoleId) : Promise.resolve([])),
    enabled: authRoleId > 0,
    placeholderData: undefined
  });

  const roleApisQuery = useQuery({
    queryKey: iamQueryKeys.roleApis(authRoleId, authRoleTenantId),
    queryFn: () =>
      authRoleId
        ? fetchRoleApiAssignment(authRoleId, authRoleTenantId)
        : Promise.resolve({ roleId: 0, tenantId: authRoleTenantId, apiResourceIds: [] }),
    enabled: authRoleId > 0,
    placeholderData: undefined
  });

  const { refreshing: isManualRefreshing, trigger: handleManualRefresh } = useManualRefresh(() =>
    qc.invalidateQueries({ queryKey: iamQueryKeys.roles() })
  );

  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const menus = useMemo(() => menusQuery.data ?? [], [menusQuery.data]);
  const pcMenus = useMemo(() => menus.filter((m) => resolveClientType(m) === "PC"), [menus]);
  const mobileMenus = useMemo(() => menus.filter((m) => resolveClientType(m) === "MOBILE"), [menus]);
  const apiResources = useMemo(() => apiResourcesQuery.data ?? [], [apiResourcesQuery.data]);
  const rules = useMemo(() => rulesQuery.data ?? [], [rulesQuery.data]);
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);

  const filteredRoles = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return roles.filter((r) => {
      if (roleTypeFilter !== "ALL" && r.roleType !== roleTypeFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!kw) return true;
      return (
        r.roleName.toLowerCase().includes(kw) ||
        r.roleCode.toLowerCase().includes(kw) ||
        (r.remark || "").toLowerCase().includes(kw)
      );
    });
  }, [roles, search, roleTypeFilter, statusFilter]);

  // Menu Tree for Drawer (PC menus)
  const menuById = useMemo(() => new Map(menus.map((m) => [m.id, m])), [menus]);

  const menuTree = useMemo<MenuTreeNode[]>(() => {
    const kw = menuSearch.trim().toLowerCase();
    const map = new Map<number, MenuTreeNode>();
    for (const m of pcMenus) {
      map.set(m.id, { ...m, children: [] });
    }
    const roots: MenuTreeNode[] = [];
    for (const node of map.values()) {
      if (node.parentId > 0 && map.has(node.parentId)) {
        map.get(node.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    const sortAndFilter = (list: MenuTreeNode[]): MenuTreeNode[] => {
      return [...list]
        .sort((a, b) => a.sortNo - b.sortNo || a.id - b.id)
        .flatMap((node) => {
          const children = sortAndFilter(node.children);
          const selfMatch =
            !kw ||
            node.menuName.toLowerCase().includes(kw) ||
            node.menuCode.toLowerCase().includes(kw) ||
            (node.permissionCode || "").toLowerCase().includes(kw);
          if (selfMatch || children.length > 0) {
            return [{ ...node, children }];
          }
          return [];
        });
    };
    return sortAndFilter(roots);
  }, [pcMenus, menuSearch]);

  const effectiveMenuIds = useMemo(
    () => menuDraftIds ?? roleMenuIdsQuery.data ?? [],
    [menuDraftIds, roleMenuIdsQuery.data]
  );
  const effectiveMenuIdSet = useMemo(() => new Set(effectiveMenuIds), [effectiveMenuIds]);
  const selectedPcCount = useMemo(
    () => pcMenus.filter((m) => effectiveMenuIdSet.has(m.id)).length,
    [pcMenus, effectiveMenuIdSet]
  );
  const selectedMobileCount = useMemo(
    () => mobileMenus.filter((m) => effectiveMenuIdSet.has(m.id)).length,
    [mobileMenus, effectiveMenuIdSet]
  );

  const effectiveApiIds = useMemo(
    () => apiDraftIds ?? roleApisQuery.data?.apiResourceIds ?? [],
    [apiDraftIds, roleApisQuery.data]
  );
  const effectiveApiIdSet = useMemo(() => new Set(effectiveApiIds), [effectiveApiIds]);

  const groupedApis = useMemo(() => {
    const kw = apiSearch.trim().toLowerCase();
    const groups = new Map<string, IamApiResourceRow[]>();
    for (const api of apiResources) {
      if (
        kw &&
        !api.resourceName.toLowerCase().includes(kw) &&
        !api.resourceCode.toLowerCase().includes(kw) &&
        !api.urlPattern.toLowerCase().includes(kw)
      ) {
        continue;
      }
      const prefix = api.resourceCode.split(":")[0] || "other";
      const list = groups.get(prefix) ?? [];
      list.push(api);
      groups.set(prefix, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [apiResources, apiSearch]);

  // Role Data Scope Rules
  const roleRules = useMemo(() => {
    if (!authRole) return [];
    return rules.filter((r) => r.subjectType === "ROLE" && r.subjectValue === String(authRole.id));
  }, [rules, authRole]);

  const dataResourceOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of CANONICAL_DATA_RESOURCES) {
      map.set(item.value, `${item.name} (${item.value})`);
    }
    for (const r of rules) {
      if (r.resourceCode && !map.has(r.resourceCode)) {
        map.set(r.resourceCode, `${r.resourceName || r.resourceCode} (${r.resourceCode})`);
      }
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [rules]);

  const activeRuleForResource = useMemo(
    () => roleRules.find((r) => r.resourceCode === selectedResourceCode) ?? null,
    [roleRules, selectedResourceCode]
  );

  const effectiveScope = useMemo<RoleScopeDraft>(() => {
    if (scopeDraft && scopeDraft.resourceCode === selectedResourceCode) {
      return scopeDraft;
    }
    if (activeRuleForResource) {
      const parsed = parseCustomScope(activeRuleForResource.configJson);
      return {
        resourceCode: selectedResourceCode,
        scopeType: activeRuleForResource.scopeType || "DEPT_AND_CHILDREN",
        departmentIds: parsed.departmentIds,
        userIds: parsed.userIds,
        remark: activeRuleForResource.remark || ""
      };
    }
    return {
      resourceCode: selectedResourceCode,
      scopeType: selectedResourceCode === "*" ? authRole?.dataScopeType || "DEPT_AND_CHILDREN" : "DEPT_AND_CHILDREN",
      departmentIds: [],
      userIds: [],
      remark: ""
    };
  }, [scopeDraft, selectedResourceCode, activeRuleForResource, authRole]);

  // Mutations
  const saveRoleMut = useMutation({
    mutationFn: async () => {
      if (!roleForm.roleName.trim()) throw new Error("请输入角色名称");
      if (!roleForm.roleCode.trim()) throw new Error("请输入角色编码");
      const payload = {
        tenantId: editingRole?.tenantId || tenantId,
        roleGroupId: editingRole?.roleGroupId || 1,
        roleCode: roleForm.roleCode.trim(),
        roleName: roleForm.roleName.trim(),
        roleType: roleForm.roleType,
        dataScopeType: roleForm.dataScopeType,
        status: roleForm.status,
        system: editingRole?.system ?? false,
        sortNo: Number(roleForm.sortNo) || 1,
        remark: roleForm.remark.trim() || undefined
      };
      if (editingRole) return updateIamRole(editingRole.id, payload);
      return createIamRole(payload);
    },
    onSuccess: () => {
      toast.success(editingRole ? "角色已更新" : "角色已创建");
      setEditorOpen(false);
      setEditingRole(null);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.roles() });
      void qc.invalidateQueries({ queryKey: iamQueryKeys.overview() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存角色失败"))
  });

  const toggleStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "ENABLED" | "DISABLED" }) =>
      updateIamRoleStatus(id, { status }),
    onSuccess: (_data, vars) => {
      toast.success(vars.status === "ENABLED" ? "角色已启用" : "角色已停用");
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.roles() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "更新角色状态失败"))
  });

  const saveRoleMenusMut = useMutation({
    mutationFn: async () => {
      if (!authRole) throw new Error("未选中角色");
      return replaceRoleMenus(authRole.id, effectiveMenuIds);
    },
    onSuccess: () => {
      toast.success(`已更新角色「${authRole?.roleName}」的菜单与操作权限`);
      if (authRole) {
        void qc.invalidateQueries({ queryKey: iamQueryKeys.roleMenuIds(authRole.id) });
      }
      setMenuDraftIds(null);
      void useMenuStore.getState().bootstrap(true);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存菜单权限失败"))
  });

  const saveRoleApisMut = useMutation({
    mutationFn: async () => {
      if (!authRole) throw new Error("未选中角色");
      return saveRoleApiAssignment({
        roleId: authRole.id,
        tenantId: authRole.tenantId || tenantId,
        apiResourceIds: effectiveApiIds
      });
    },
    onSuccess: () => {
      toast.success(`已更新角色「${authRole?.roleName}」的接口权限资源`);
      if (authRole) {
        void qc.invalidateQueries({
          queryKey: iamQueryKeys.roleApis(authRole.id, authRole.tenantId || tenantId)
        });
      }
      setApiDraftIds(null);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存接口权限失败"))
  });

  const saveRoleScopeMut = useMutation({
    mutationFn: async () => {
      if (!authRole) throw new Error("未选中角色");
      const draft = effectiveScope;
      if (
        draft.scopeType === "CUSTOM" &&
        draft.departmentIds.length === 0 &&
        draft.userIds.length === 0
      ) {
        throw new Error("自定义范围下请至少勾选一个部门或人员");
      }

      const resourceMeta = CANONICAL_DATA_RESOURCES.find((r) => r.value === draft.resourceCode);
      const configJson =
        draft.scopeType === "CUSTOM"
          ? JSON.stringify({
              departmentIds: draft.departmentIds,
              userIds: draft.userIds
            })
          : undefined;

      const payload = {
        tenantId: authRole.tenantId || tenantId,
        resourceCode: draft.resourceCode,
        resourceName: resourceMeta?.name ?? draft.resourceCode,
        subjectType: "ROLE",
        subjectValue: String(authRole.id),
        scopeType: draft.scopeType,
        configJson,
        status: "ENABLED",
        remark: draft.remark.trim() || `角色「${authRole.roleName}」数据范围`
      };

      if (activeRuleForResource) {
        await updateIamDataPermissionRule(activeRuleForResource.id, payload);
      } else {
        await createIamDataPermissionRule(payload);
      }

      if (draft.resourceCode === "*" && authRole.dataScopeType !== draft.scopeType) {
        await updateIamRole(authRole.id, {
          tenantId: authRole.tenantId || tenantId,
          roleGroupId: authRole.roleGroupId || 1,
          roleCode: authRole.roleCode,
          roleName: authRole.roleName,
          roleType: authRole.roleType,
          dataScopeType: draft.scopeType,
          status: authRole.status,
          system: authRole.system,
          sortNo: authRole.sortNo,
          remark: authRole.remark
        });
      }
    },
    onSuccess: () => {
      toast.success(`已保存角色「${authRole?.roleName}」的数据范围规则`);
      setScopeDraft(null);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.dataPermissionRules() });
      void qc.invalidateQueries({ queryKey: iamQueryKeys.roles() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存数据范围规则失败"))
  });

  // Tree Checkbox helpers
  const toggleMenuTreeNode = (node: MenuTreeNode, nextChecked: boolean) => {
    const next = new Set(effectiveMenuIds);
    const subtree = collectSubtreeIds(node);
    if (nextChecked) {
      subtree.forEach((id) => next.add(id));
      collectAncestorIds(node.id, menuById).forEach((id) => next.add(id));
    } else {
      subtree.forEach((id) => next.delete(id));
    }
    setMenuDraftIds(Array.from(next));
  };

  const toggleMenuCollapse = (id: number) => {
    setExpandedMenuIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleMenuBatchIds = (ids: number[], checked: boolean) => {
    if (!canWriteMenu || ids.length === 0) return;
    const byId = new Map<number, IamMenuRow>(menus.map((m) => [m.id, m]));
    const next = new Set(effectiveMenuIds);
    if (checked) {
      for (const id of ids) {
        next.add(id);
        let parentId = byId.get(id)?.parentId ?? 0;
        let guard = 0;
        while (parentId > 0 && guard < 12) {
          next.add(parentId);
          parentId = byId.get(parentId)?.parentId ?? 0;
          guard++;
        }
      }
    } else {
      for (const id of ids) next.delete(id);
    }
    setMenuDraftIds(Array.from(next));
  };

  const toggleApiChecked = (id: number) => {
    const next = new Set(effectiveApiIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setApiDraftIds(Array.from(next));
  };

  const toggleApiGroup = (items: IamApiResourceRow[], selectAll: boolean) => {
    const next = new Set(effectiveApiIds);
    for (const item of items) {
      if (selectAll) next.add(item.id);
      else next.delete(item.id);
    }
    setApiDraftIds(Array.from(next));
  };

  const openRoleDrawer = (role: IamRoleRow, tab: RoleDrawerTab = "menus") => {
    setAuthRole(role);
    setDrawerTab(tab);
    setMenuSearch("");
    setApiSearch("");
    setMenuDraftIds(null);
    setApiDraftIds(null);
    setSelectedResourceCode("*");
    setScopeDraft(null);
    setExpandedMenuIds(new Set());
  };

  const openCreateModal = () => {
    setEditingRole(null);
    setRoleForm(emptyRoleForm(roles.length + 1));
    setEditorOpen(true);
  };

  const openEditModal = (row: IamRoleRow) => {
    setEditingRole(row);
    setRoleForm({
      roleCode: row.roleCode,
      roleName: row.roleName,
      roleType: row.roleType || "TENANT",
      dataScopeType: row.dataScopeType || "DEPT_AND_CHILDREN",
      sortNo: row.sortNo || 1,
      status: row.status || "ENABLED",
      remark: row.remark || ""
    });
    setEditorOpen(true);
  };

  const columns = useMemo<ColumnDef<IamRoleRow, unknown>[]>(
    () => [
      {
        accessorKey: "roleName",
        header: "角色名称 / 编码",
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 max-w-[240px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="truncate font-medium text-fg">{r.roleName}</span>
                {r.system && <StatusBadge tone="primary">内置</StatusBadge>}
              </div>
              <div className="truncate font-mono text-[11px] text-fg-muted">{r.roleCode}</div>
            </div>
          );
        }
      },
      {
        accessorKey: "roleType",
        header: "角色类型",
        cell: ({ row }) => <StatusBadge tone="neutral">{localizeRoleType(row.original.roleType)}</StatusBadge>
      },
      {
        accessorKey: "dataScopeType",
        header: "默认数据范围",
        cell: ({ row }) => (
          <StatusBadge tone={scopeTypeTone(row.original.dataScopeType)}>
            {localizeScopeType(row.original.dataScopeType)}
          </StatusBadge>
        )
      },
      {
        accessorKey: "sortNo",
        header: "排序",
        meta: { align: "center" },
        cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{row.original.sortNo}</span>
      },
      {
        accessorKey: "status",
        header: "状态",
        meta: { align: "center" },
        cell: ({ row }) => {
          const isEnabled = row.original.status === "ENABLED";
          return (
            <div className="inline-flex items-center gap-2">
              <Switch
                checked={isEnabled}
                disabled={!canWriteRole || row.original.system || toggleStatusMut.isPending}
                aria-label={`切换角色 ${row.original.roleName} 状态`}
                onCheckedChange={(checked) =>
                  toggleStatusMut.mutate({ id: row.original.id, status: checked ? "ENABLED" : "DISABLED" })
                }
              />
              <StatusBadge tone={isEnabled ? "success" : "neutral"} dot>
                {isEnabled ? "启用" : "停用"}
              </StatusBadge>
            </div>
          );
        }
      },
      {
        id: "actions",
        header: "操作",
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right" },
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <Button
                variant="soft"
                size="xs"
                onMouseEnter={() => {
                  const tid = r.tenantId || tenantId;
                  void qc.prefetchQuery({
                    queryKey: iamQueryKeys.roleMenuIds(r.id),
                    queryFn: () => fetchRoleMenuIds(r.id)
                  });
                  void qc.prefetchQuery({
                    queryKey: iamQueryKeys.roleApis(r.id, tid),
                    queryFn: () => fetchRoleApiAssignment(r.id, tid)
                  });
                }}
                onPointerDown={() => {
                  const tid = r.tenantId || tenantId;
                  void qc.prefetchQuery({
                    queryKey: iamQueryKeys.roleMenuIds(r.id),
                    queryFn: () => fetchRoleMenuIds(r.id)
                  });
                  void qc.prefetchQuery({
                    queryKey: iamQueryKeys.roleApis(r.id, tid),
                    queryFn: () => fetchRoleApiAssignment(r.id, tid)
                  });
                }}
                onClick={() => {
                  const tid = r.tenantId || tenantId;
                  void gateOpen(
                    () =>
                      Promise.all([
                        qc.prefetchQuery({
                          queryKey: iamQueryKeys.roleMenuIds(r.id),
                          queryFn: () => fetchRoleMenuIds(r.id)
                        }),
                        qc.prefetchQuery({
                          queryKey: iamQueryKeys.roleApis(r.id, tid),
                          queryFn: () => fetchRoleApiAssignment(r.id, tid)
                        })
                      ]),
                    () => openRoleDrawer(r, "menus"),
                    150
                  );
                }}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                授权配置
              </Button>
              {canWriteRole && (
                <>
                  <Button variant="ghost" size="xs" onClick={() => openEditModal(r)}>
                    <Pencil className="h-3.5 w-3.5" />
                    编辑
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={r.system || r.status === "DISABLED"}
                    title={r.system ? "系统内置角色不可停用" : "停用角色"}
                    className="text-danger hover:bg-danger-soft hover:text-danger"
                    onClick={() => setDeleteTarget(r)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </div>
          );
        }
      }
    ],
    [canWriteRole, qc, tenantId, toggleStatusMut]
  );

  const renderMenuNode = (node: MenuTreeNode, depth: number) => {
    const hasChildren = node.children.length > 0;
    const collapsed = !menuSearch.trim() && !expandedMenuIds.has(node.id);
    const subtreeIds = collectSubtreeIds(node);
    const checkedCount = subtreeIds.filter((id) => effectiveMenuIdSet.has(id)).length;
    const isChecked = effectiveMenuIdSet.has(node.id) && checkedCount === subtreeIds.length;
    const isIndeterminate = checkedCount > 0 && checkedCount < subtreeIds.length;

    return (
      <div key={node.id}>
        <div
          className={cn(
            "flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[13px] transition-colors hover:bg-surface-hover/70",
            isChecked && "bg-brand-soft/35"
          )}
          style={{ paddingLeft: `${depth * 20 + 8}px` }}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleMenuCollapse(node.id)}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
                aria-label={collapsed ? "展开节点" : "折叠节点"}
              >
                {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            ) : (
              <span className="h-5 w-5 shrink-0" />
            )}
            <input
              type="checkbox"
              checked={isChecked}
              disabled={!canWriteMenu}
              ref={(el) => {
                if (el) el.indeterminate = isIndeterminate;
              }}
              onChange={(e) => toggleMenuTreeNode(node, e.target.checked)}
              className="h-4 w-4 accent-brand rounded shrink-0 cursor-pointer disabled:cursor-not-allowed"
            />
            {node.menuType !== "BUTTON" && (
              <MenuIcon name={node.icon} code={node.menuCode} title={node.menuName} className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
            )}
            <span className="truncate font-medium text-fg">{node.menuName}</span>
            <StatusBadge tone={menuTypeTone(node.menuType)}>
              {MENU_TYPE_LABELS[node.menuType] ?? node.menuType}
            </StatusBadge>
          </div>
          {node.permissionCode && (
            <span className="hidden sm:inline-block max-w-[200px] truncate font-mono text-[11px] text-fg-muted">
              {node.permissionCode}
            </span>
          )}
        </div>
        {hasChildren && !collapsed && (
          <div>{node.children.map((child) => renderMenuNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  const drawerFooter = (() => {
    if (!authRole) return null;
    if (drawerTab === "menus" || drawerTab === "mobileApp") {
      return (
        <>
          <span className="mr-auto text-xs text-fg-muted tabular-nums">
            已勾选 PC {selectedPcCount} 项 · 移动端 App {selectedMobileCount} 项
          </span>
          <Button variant="outline" onClick={() => setAuthRole(null)}>
            关闭
          </Button>
          {canWriteMenu && (
            <Button
              variant="primary"
              loading={saveRoleMenusMut.isPending}
              onClick={() => saveRoleMenusMut.mutate()}
            >
              {drawerTab === "mobileApp" ? "保存 App 与菜单权限" : "保存菜单权限"}
            </Button>
          )}
        </>
      );
    }
    if (drawerTab === "apis") {
      return (
        <>
          <span className="mr-auto text-xs text-fg-muted tabular-nums">
            已勾选 {effectiveApiIds.length} / {apiResources.length} 个接口资源
          </span>
          <Button variant="outline" onClick={() => setAuthRole(null)}>
            关闭
          </Button>
          {canWriteApi && (
            <Button
              variant="primary"
              loading={saveRoleApisMut.isPending}
              onClick={() => saveRoleApisMut.mutate()}
            >
              保存接口权限
            </Button>
          )}
        </>
      );
    }
    return (
      <>
        <span className="mr-auto text-xs text-fg-muted">
          资源域：{effectiveScope.resourceCode}
        </span>
        <Button variant="outline" onClick={() => setAuthRole(null)}>
          关闭
        </Button>
        {canWriteScope && (
          <Button
            variant="primary"
            loading={saveRoleScopeMut.isPending}
            onClick={() => saveRoleScopeMut.mutate()}
          >
            保存数据范围规则
          </Button>
        )}
      </>
    );
  })();

  return (
    <div className="flex flex-col gap-4 min-w-0">
      <ProDataTable
        tableId="iam-roles"
        data={filteredRoles}
        columns={columns}
        loading={rolesQuery.isLoading}
        emptyText="暂无符合条件的角色"
        searchPlaceholder="搜索角色名称、编码或备注..."
        searchValue={search}
        onSearchChange={setSearch}
        toolbarLeft={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              size="sm"
              className="w-32"
              value={roleTypeFilter}
              onValueChange={setRoleTypeFilter}
              options={[{ label: "全部类型", value: "ALL" }, ...ROLE_TYPE_OPTIONS]}
            />
            <Select
              size="sm"
              className="w-28"
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={[
                { label: "全部状态", value: "ALL" },
                { label: "已启用", value: "ENABLED" },
                { label: "已停用", value: "DISABLED" }
              ]}
            />
          </div>
        }
        toolbarRight={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={isManualRefreshing}
              onClick={() => void handleManualRefresh()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </Button>
            {canWriteRole && (
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" />
                新增角色
              </Button>
            )}
          </div>
        }
      />

      {/* Create / Edit Role Modal */}
      <ModalDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        title={editingRole ? `编辑角色 · ${editingRole.roleName}` : "新增角色"}
        description="定义角色标识、分类与默认行级数据访问范围，保存后可在授权抽屉配置具体菜单与接口权限。"
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={saveRoleMut.isPending}>
              取消
            </Button>
            <Button variant="primary" loading={saveRoleMut.isPending} onClick={() => saveRoleMut.mutate()}>
              {editingRole ? "保存角色" : "创建角色"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">
                角色名称 <span className="text-danger">*</span>
              </label>
              <Input
                value={roleForm.roleName}
                onChange={(e) => setRoleForm({ ...roleForm, roleName: e.target.value })}
                placeholder="例如 华东区域总监"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">
                角色编码 <span className="text-danger">*</span>
              </label>
              <Input
                value={roleForm.roleCode}
                onChange={(e) => setRoleForm({ ...roleForm, roleCode: e.target.value })}
                placeholder="例如 region_director"
                disabled={Boolean(editingRole?.system)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">角色类型</label>
              <Select
                value={roleForm.roleType}
                onValueChange={(val) => setRoleForm({ ...roleForm, roleType: val })}
                options={[...ROLE_TYPE_OPTIONS]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">默认数据范围</label>
              <Select
                value={roleForm.dataScopeType}
                onValueChange={(val) => setRoleForm({ ...roleForm, dataScopeType: val })}
                options={SCOPE_TYPE_OPTIONS.map((s) => ({ label: s.shortLabel, value: s.value }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">排序序号</label>
              <Input
                type="number"
                min={1}
                value={roleForm.sortNo}
                onChange={(e) => setRoleForm({ ...roleForm, sortNo: Number(e.target.value) || 1 })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">状态</label>
              <Select
                value={roleForm.status}
                onValueChange={(val) => setRoleForm({ ...roleForm, status: val })}
                disabled={Boolean(editingRole?.system)}
                options={[
                  { label: "正常启用", value: "ENABLED" },
                  { label: "停用", value: "DISABLED" }
                ]}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">角色说明</label>
            <Textarea
              rows={2}
              value={roleForm.remark}
              onChange={(e) => setRoleForm({ ...roleForm, remark: e.target.value })}
              placeholder="描述该角色的业务职责与授权边界"
            />
          </div>
        </div>
      </ModalDialog>

      {/* Role Authorization Drawer (Menus Tree + API Resources + Data Scope Rules) */}
      <WorkspaceDrawer
        open={Boolean(authRole)}
        onOpenChange={(open) => {
          if (!open) setAuthRole(null);
        }}
        title={authRole ? `角色授权中心 · ${authRole.roleName}` : "角色授权中心"}
        subtitle={
          authRole
            ? `${authRole.roleCode} · ${localizeRoleType(authRole.roleType)} · 默认范围 ${localizeScopeType(authRole.dataScopeType)}`
            : undefined
        }
        width="760px"
        footer={drawerFooter}
      >
        <div className="flex flex-col gap-4">
          <SegmentedTabs
            value={drawerTab}
            onChange={setDrawerTab}
            options={[
              {
                value: "menus",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" />
                    PC 菜单权限
                  </span>
                ),
                badge: selectedPcCount
              },
              {
                value: "mobileApp",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Smartphone className="h-3.5 w-3.5" />
                    移动端 App 权限
                  </span>
                ),
                badge: selectedMobileCount
              },
              {
                value: "apis",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5" />
                    API 接口资源
                  </span>
                ),
                badge: effectiveApiIds.length
              },
              {
                value: "dataScope",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Database className="h-3.5 w-3.5" />
                    数据范围规则
                  </span>
                ),
                badge: roleRules.length
              }
            ]}
          />

          {/* Drawer Tab 1: Menus & Action Tree */}
          {drawerTab === "menus" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Input
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="搜索菜单名称、编码或权限码..."
                  leadingIcon={<Search className="h-3.5 w-3.5" />}
                  className="w-64 flex-1 min-w-[200px]"
                />
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => setExpandedMenuIds(new Set(pcMenus.map((m) => m.id)))}
                  >
                    全部展开
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => setExpandedMenuIds(new Set())}
                  >
                    全部折叠
                  </Button>
                  {canWriteMenu && (
                    <>
                      <Button
                        variant="soft"
                        size="xs"
                        onClick={() => toggleMenuBatchIds(pcMenus.map((m) => m.id), true)}
                      >
                        全选 PC
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => toggleMenuBatchIds(pcMenus.map((m) => m.id), false)}
                      >
                        清空 PC
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {(menusQuery.isLoading || roleMenuIdsQuery.isLoading) && menuTree.length === 0 ? (
                <div className="flex flex-col gap-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} className="h-9 w-full rounded-lg" />
                  ))}
                </div>
              ) : menuTree.length === 0 ? (
                <EmptyState title="未匹配到菜单节点" />
              ) : (
                <div className="rounded-xl border border-line bg-surface p-2 max-h-[540px] overflow-y-auto">
                  {menuTree.map((root) => renderMenuNode(root, 0))}
                </div>
              )}
            </div>
          )}

          {/* Drawer Tab 2: Mobile App Permissions */}
          {drawerTab === "mobileApp" && (
            <RoleMobileAppAuthPanel
              menus={mobileMenus}
              effectiveMenuIdSet={effectiveMenuIdSet}
              canWrite={canWriteMenu}
              onToggleIds={toggleMenuBatchIds}
              onOpenMobileMenuCenter={() => {
                setAuthRole(null);
                navigate("/iam/menu?clientType=MOBILE");
              }}
              onOpenTenantApps={() => {
                setAuthRole(null);
                navigate("/tenant/apps");
              }}
            />
          )}

          {/* Drawer Tab 3: API Resources */}
          {drawerTab === "apis" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Input
                  value={apiSearch}
                  onChange={(e) => setApiSearch(e.target.value)}
                  placeholder="搜索接口名称、权限编码或 URL 路径..."
                  leadingIcon={<Search className="h-3.5 w-3.5" />}
                  className="w-64 flex-1 min-w-[200px]"
                />
                {canWriteApi && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="soft"
                      size="xs"
                      onClick={() =>
                        setApiDraftIds(
                          apiResources.filter((a) => a.status === "ENABLED").map((a) => a.id)
                        )
                      }
                    >
                      全选启用
                    </Button>
                    <Button variant="ghost" size="xs" onClick={() => setApiDraftIds([])}>
                      清空
                    </Button>
                  </div>
                )}
              </div>

              {(apiResourcesQuery.isLoading || roleApisQuery.isLoading) && groupedApis.length === 0 ? (
                <div className="flex flex-col gap-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-14 w-full rounded-xl" />
                  ))}
                </div>
              ) : groupedApis.length === 0 ? (
                <EmptyState title="暂无匹配的接口权限资源" />
              ) : (
                <div className="flex flex-col gap-3 max-h-[540px] overflow-y-auto pr-0.5">
                  {groupedApis.map(([groupName, items]) => {
                    const checkedInGroup = items.filter((a) => effectiveApiIdSet.has(a.id)).length;
                    const allChecked = checkedInGroup === items.length && items.length > 0;
                    const indeterminate = checkedInGroup > 0 && checkedInGroup < items.length;
                    return (
                      <div key={groupName} className="rounded-xl border border-line bg-surface overflow-hidden">
                        <div className="flex items-center justify-between border-b border-line-subtle bg-surface-subtle px-3 py-2">
                          <label className="flex items-center gap-2 text-xs font-semibold text-fg cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allChecked}
                              disabled={!canWriteApi}
                              ref={(el) => {
                                if (el) el.indeterminate = indeterminate;
                              }}
                              onChange={(e) => toggleApiGroup(items, e.target.checked)}
                              className="h-3.5 w-3.5 accent-brand rounded"
                            />
                            <span className="uppercase tracking-wide">{groupName}</span>
                          </label>
                          <span className="text-[11px] text-fg-muted tabular-nums">
                            {checkedInGroup} / {items.length}
                          </span>
                        </div>
                        <div className="divide-y divide-line-subtle">
                          {items.map((api) => {
                            const checked = effectiveApiIdSet.has(api.id);
                            return (
                              <label
                                key={api.id}
                                className={cn(
                                  "flex items-center justify-between gap-3 px-3 py-2 text-xs transition-colors hover:bg-surface-hover/60",
                                  canWriteApi ? "cursor-pointer" : "cursor-default"
                                )}
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!canWriteApi}
                                    onChange={() => toggleApiChecked(api.id)}
                                    className="h-3.5 w-3.5 accent-brand rounded shrink-0"
                                  />
                                  <StatusBadge tone={httpMethodTone(api.httpMethod)}>
                                    {api.httpMethod}
                                  </StatusBadge>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate font-medium text-fg">{api.resourceName}</div>
                                    <div className="truncate font-mono text-[11px] text-fg-muted">
                                      {api.resourceCode} · {api.urlPattern}
                                    </div>
                                  </div>
                                </div>
                                {api.status !== "ENABLED" && <StatusBadge tone="neutral">停用</StatusBadge>}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Drawer Tab 3: Data Scope Rules */}
          {drawerTab === "dataScope" && (
            <div className="flex flex-col gap-4">
              <InlineAlert tone="info" title="角色数据权限与资源规则联动">
                选择受控数据资源（默认「*」表示全局通配），配置行级过滤范围策略。保存全局通配规则时将同步更新角色默认数据范围。
              </InlineAlert>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-fg-secondary">受控数据资源域</label>
                <Select
                  value={selectedResourceCode}
                  onValueChange={(val) => {
                    setSelectedResourceCode(val);
                    setScopeDraft(null);
                  }}
                  options={dataResourceOptions}
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SCOPE_TYPE_OPTIONS.map((opt) => {
                  const active = effectiveScope.scopeType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!canWriteScope}
                      onClick={() =>
                        setScopeDraft({
                          ...effectiveScope,
                          scopeType: opt.value
                        })
                      }
                      className={cn(
                        "flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
                        active
                          ? "border-brand bg-brand-soft/65 ring-1 ring-brand/25"
                          : "border-line bg-surface hover:bg-surface-subtle"
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-fg">{opt.shortLabel}</span>
                        <StatusBadge tone={scopeTypeTone(opt.value)}>{opt.value}</StatusBadge>
                      </div>
                      <p className="text-[11.5px] text-fg-muted leading-snug">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {effectiveScope.scopeType === "CUSTOM" && (
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface-subtle p-3.5 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs font-medium text-fg">
                      <span>指定部门 ({effectiveScope.departmentIds.length})</span>
                      {effectiveScope.departmentIds.length > 0 && (
                        <button
                          type="button"
                          className="text-[11px] text-brand-text hover:underline cursor-pointer"
                          onClick={() => setScopeDraft({ ...effectiveScope, departmentIds: [] })}
                        >
                          清空
                        </button>
                      )}
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-lg border border-line bg-surface p-1.5 flex flex-col gap-0.5">
                      {departments.length === 0 ? (
                        <span className="p-2 text-xs text-fg-muted">暂无部门数据</span>
                      ) : (
                        departments.map((d) => {
                          const checked = effectiveScope.departmentIds.includes(d.id);
                          return (
                            <label
                              key={d.id}
                              className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-fg hover:bg-surface-hover cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!canWriteScope}
                                onChange={() => {
                                  const next = checked
                                    ? effectiveScope.departmentIds.filter((id) => id !== d.id)
                                    : [...effectiveScope.departmentIds, d.id];
                                  setScopeDraft({ ...effectiveScope, departmentIds: next });
                                }}
                                className="h-3.5 w-3.5 accent-brand rounded shrink-0"
                              />
                              <span className="truncate">{d.deptFullName || d.deptName}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs font-medium text-fg">
                      <span>指定成员 ({effectiveScope.userIds.length})</span>
                      {effectiveScope.userIds.length > 0 && (
                        <button
                          type="button"
                          className="text-[11px] text-brand-text hover:underline cursor-pointer"
                          onClick={() => setScopeDraft({ ...effectiveScope, userIds: [] })}
                        >
                          清空
                        </button>
                      )}
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-lg border border-line bg-surface p-1.5 flex flex-col gap-0.5">
                      {users.length === 0 ? (
                        <span className="p-2 text-xs text-fg-muted">暂无用户数据</span>
                      ) : (
                        users.map((u) => {
                          const checked = effectiveScope.userIds.includes(u.id);
                          return (
                            <label
                              key={u.id}
                              className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-fg hover:bg-surface-hover cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!canWriteScope}
                                onChange={() => {
                                  const next = checked
                                    ? effectiveScope.userIds.filter((id) => id !== u.id)
                                    : [...effectiveScope.userIds, u.id];
                                  setScopeDraft({ ...effectiveScope, userIds: next });
                                }}
                                className="h-3.5 w-3.5 accent-brand rounded shrink-0"
                              />
                              <span className="truncate">
                                {u.nickname} (@{u.username})
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-fg-secondary">规则说明</label>
                <Input
                  value={effectiveScope.remark}
                  disabled={!canWriteScope}
                  onChange={(e) => setScopeDraft({ ...effectiveScope, remark: e.target.value })}
                  placeholder="说明此角色的数据范围边界依据"
                />
              </div>

              {roleRules.length > 0 && (
                <div className="flex flex-col gap-2 border-t border-line-subtle pt-3">
                  <span className="text-xs font-medium text-fg-muted">
                    该角色已配置的数据权限规则 ({roleRules.length})
                  </span>
                  <div className="flex flex-col gap-1.5">
                    {roleRules.map((rule) => (
                      <button
                        key={rule.id}
                        type="button"
                        onClick={() => {
                          setSelectedResourceCode(rule.resourceCode);
                          setScopeDraft(null);
                        }}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs text-left transition-colors cursor-pointer",
                          selectedResourceCode === rule.resourceCode
                            ? "border-brand-border bg-brand-soft/45"
                            : "border-line bg-surface hover:bg-surface-subtle"
                        )}
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-fg">{rule.resourceName}</span>
                          <span className="ml-2 font-mono text-[11px] text-fg-muted">{rule.resourceCode}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <StatusBadge tone={scopeTypeTone(rule.scopeType)}>
                            {localizeScopeType(rule.scopeType)}
                          </StatusBadge>
                          <StatusBadge tone={rule.status === "ENABLED" ? "success" : "neutral"}>
                            {rule.status === "ENABLED" ? "启用" : "停用"}
                          </StatusBadge>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </WorkspaceDrawer>

      {/* Disable Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="停用角色确认"
        description={
          deleteTarget
            ? `确认停用角色「${deleteTarget.roleName} (${deleteTarget.roleCode})」？停用后已绑定该角色的用户将不再继承其菜单与接口权限。`
            : undefined
        }
        confirmLabel="确认停用"
        danger
        loading={toggleStatusMut.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          toggleStatusMut.mutate({ id: deleteTarget.id, status: "DISABLED" });
        }}
      />
    </div>
  );
}
