import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  KeyRound,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X
} from "lucide-react";
import {
  createIamUser,
  fetchIamDepartments,
  fetchIamEmployees,
  fetchIamRoles,
  fetchIamUsers,
  fetchUserRoleAssignment,
  saveUserRoleAssignment,
  updateIamUser,
  updateIamUserStatus,
  type IamUserRow,
  type IamUserSavePayload
} from "@saas-basics/core-sdk/api/iam";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  Input,
  KpiStrip,
  ModalDialog,
  ProDataTable,
  Select,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  Switch,
  Textarea,
  WorkspaceDrawer,
  gateOpen,
  useManualRefresh,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { useTenantStore } from "@/stores/tenant";
import {
  buildDeptTree,
  collectAllDeptNodeIds,
  collectSubtreeDeptIds,
  filterDeptTree,
  type DeptTreeNode
} from "../../organization/organizationMeta";
import {
  USER_TYPE_OPTIONS,
  generateStrongPassword,
  iamQueryKeys,
  localizeRoleType,
  localizeScopeType,
  localizeUserType,
  userTypeTone
} from "../iamMeta";

interface UserFormState {
  userCode: string;
  username: string;
  nickname: string;
  employeeId: string;
  userType: string;
  status: string;
  mobile: string;
  email: string;
  password: string;
  needResetPassword: boolean;
  remark: string;
}

function emptyUserForm(): UserFormState {
  return {
    userCode: "",
    username: "",
    nickname: "",
    employeeId: "0",
    userType: "EMPLOYEE",
    status: "ENABLED",
    mobile: "",
    email: "",
    password: "",
    needResetPassword: true,
    remark: ""
  };
}

export function IamUsersSection() {
  const qc = useQueryClient();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const currentUser = useAuthStore((s) => s.currentUser);
  const currentTenant = useTenantStore((s) => s.currentTenant);
  const tenantId = currentUser?.tenantId ?? currentTenant.id ?? 1;

  const canWrite = hasPermission("iam:user:write");
  const canAssignRole = hasPermission("iam:user-role:write") || hasPermission("iam:user-role:query");
  const canSaveRole = hasPermission("iam:user-role:write");

  // Org tree filter
  // null = all accounts, -1 = unbound / standalone accounts, > 0 = selected deptId
  const [selectedOrgId, setSelectedOrgId] = useState<number | null>(null);
  const [includeSubDepts, setIncludeSubDepts] = useState(true);
  const [orgSearch, setOrgSearch] = useState("");
  const [collapsedOrgIds, setCollapsedOrgIds] = useState<Set<number>>(() => new Set());

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");

  // Create / Edit User Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<IamUserRow | null>(null);
  const [userForm, setUserForm] = useState<UserFormState>(emptyUserForm);
  const [showCreatePwd, setShowCreatePwd] = useState(false);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<IamUserRow | null>(null);
  const [resetPwd, setResetPwd] = useState("");
  const [resetPwdConfirm, setResetPwdConfirm] = useState("");
  const [resetRequireChange, setResetRequireChange] = useState(true);
  const [showResetPwd, setShowResetPwd] = useState(false);

  // Assign Roles Drawer
  const [assigningUser, setAssigningUser] = useState<IamUserRow | null>(null);
  const [roleSearch, setRoleSearch] = useState("");
  const [draftRoleIds, setDraftRoleIds] = useState<number[] | null>(null);

  // Deactivate / Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<IamUserRow | null>(null);

  // Queries
  const usersQuery = useQuery({
    queryKey: iamQueryKeys.users(),
    queryFn: fetchIamUsers
  });

  const employeesQuery = useQuery({
    queryKey: iamQueryKeys.employees(),
    queryFn: fetchIamEmployees
  });

  const departmentsQuery = useQuery({
    queryKey: iamQueryKeys.departments(),
    queryFn: fetchIamDepartments
  });

  const rolesQuery = useQuery({
    queryKey: iamQueryKeys.roles(),
    queryFn: fetchIamRoles
  });

  const assigningUserId = assigningUser?.id ?? 0;
  const assigningUserTenantId = assigningUser?.tenantId || tenantId;

  const userRoleQuery = useQuery({
    queryKey: iamQueryKeys.userRoles(assigningUserId, assigningUserTenantId),
    queryFn: () => {
      if (!assigningUserId) {
        return Promise.resolve({ userId: 0, tenantId: assigningUserTenantId, roleIds: [] });
      }
      return fetchUserRoleAssignment(assigningUserId, assigningUserTenantId);
    },
    enabled: assigningUserId > 0,
    placeholderData: undefined
  });

  const { refreshing: isManualRefreshing, trigger: handleManualRefresh } = useManualRefresh(() =>
    Promise.all([
      qc.invalidateQueries({ queryKey: iamQueryKeys.users() }),
      qc.invalidateQueries({ queryKey: iamQueryKeys.employees() }),
      qc.invalidateQueries({ queryKey: iamQueryKeys.departments() })
    ])
  );

  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);
  const employees = useMemo(() => employeesQuery.data ?? [], [employeesQuery.data]);
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);

  const employeeMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const departmentMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const deptTree = useMemo(() => buildDeptTree(departments, employees), [departments, employees]);
  const filteredDeptTree = useMemo(() => filterDeptTree(deptTree, orgSearch), [deptTree, orgSearch]);
  const allDeptNodeIds = useMemo(() => collectAllDeptNodeIds(deptTree), [deptTree]);

  // Count bound login user accounts per department (direct and subtree)
  const { directUserCountByDept, subtreeUserCountByDept, unboundUserCount } = useMemo(() => {
    const direct = new Map<number, number>();
    let unbound = 0;
    for (const u of users) {
      const emp = u.employeeId > 0 ? employeeMap.get(u.employeeId) : undefined;
      const deptId = emp?.deptId ?? 0;
      if (deptId > 0 && departmentMap.has(deptId)) {
        direct.set(deptId, (direct.get(deptId) ?? 0) + 1);
      } else {
        unbound += 1;
      }
    }
    const subtree = new Map<number, number>();
    const walk = (node: DeptTreeNode): number => {
      const selfCnt = direct.get(node.id) ?? 0;
      const childSum = node.children.reduce((acc, child) => acc + walk(child), 0);
      const total = selfCnt + childSum;
      subtree.set(node.id, total);
      return total;
    };
    for (const root of deptTree) walk(root);
    return { directUserCountByDept: direct, subtreeUserCountByDept: subtree, unboundUserCount: unbound };
  }, [users, employeeMap, departmentMap, deptTree]);

  const selectedSubtreeDeptIds = useMemo(() => {
    if (selectedOrgId === null || selectedOrgId <= 0) return null;
    return includeSubDepts
      ? collectSubtreeDeptIds(departments, selectedOrgId)
      : new Set<number>([selectedOrgId]);
  }, [departments, selectedOrgId, includeSubDepts]);

  const selectedDeptObj = useMemo(
    () => (selectedOrgId && selectedOrgId > 0 ? departmentMap.get(selectedOrgId) ?? null : null),
    [departmentMap, selectedOrgId]
  );

  const toggleOrgExpand = (id: number) => {
    setCollapsedOrgIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredUsers = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return users.filter((u) => {
      const emp = u.employeeId > 0 ? employeeMap.get(u.employeeId) : undefined;
      const empDeptId = emp?.deptId ?? 0;

      if (selectedOrgId === -1) {
        if (empDeptId > 0 && departmentMap.has(empDeptId)) return false;
      } else if (selectedSubtreeDeptIds) {
        if (!selectedSubtreeDeptIds.has(empDeptId)) return false;
      }

      if (statusFilter !== "ALL" && u.status !== statusFilter) return false;
      if (typeFilter !== "ALL") {
        const normalizedType = u.userType === "STAFF" ? "EMPLOYEE" : u.userType;
        if (normalizedType !== typeFilter && u.userType !== typeFilter) return false;
      }
      if (!kw) return true;
      return (
        (u.username || "").toLowerCase().includes(kw) ||
        (u.nickname || "").toLowerCase().includes(kw) ||
        (u.userCode || "").toLowerCase().includes(kw) ||
        (u.mobile || "").toLowerCase().includes(kw) ||
        (u.email || "").toLowerCase().includes(kw) ||
        (emp?.employeeName || "").toLowerCase().includes(kw) ||
        (emp?.deptName || "").toLowerCase().includes(kw) ||
        (emp?.deptFullName || "").toLowerCase().includes(kw)
      );
    });
  }, [users, employeeMap, departmentMap, selectedOrgId, selectedSubtreeDeptIds, search, statusFilter, typeFilter]);

  const stats = useMemo(() => {
    const total = users.length;
    const enabled = users.filter((u) => u.status === "ENABLED").length;
    const bound = users.filter((u) => Number(u.employeeId) > 0).length;
    const privileged = users.filter((u) => u.userType === "SUPER_ADMIN" || u.userType === "PLATFORM" || u.userType === "SYSTEM").length;
    return { total, enabled, disabled: total - enabled, bound, privileged };
  }, [users]);

  // Mutations
  const saveUserMut = useMutation({
    mutationFn: async () => {
      const username = userForm.username.trim();
      const nickname = userForm.nickname.trim();
      if (!username) throw new Error("请输入登录账号");
      if (!nickname) throw new Error("请输入显示姓名");
      if (!editingUser && userForm.password.trim().length < 6) {
        throw new Error("请为新建用户设置至少 6 位初始密码");
      }

      const basePayload: IamUserSavePayload = {
        tenantId: editingUser?.tenantId || tenantId,
        userCode: userForm.userCode.trim() || username,
        username,
        nickname,
        employeeId: Number(userForm.employeeId) > 0 ? Number(userForm.employeeId) : undefined,
        userType: userForm.userType,
        status: userForm.status,
        mobile: userForm.mobile.trim() || undefined,
        email: userForm.email.trim() || undefined,
        needResetPassword: userForm.needResetPassword,
        remark: userForm.remark.trim() || undefined
      };

      if (editingUser) {
        return updateIamUser(editingUser.id, basePayload);
      }
      return createIamUser({ ...basePayload, password: userForm.password.trim() });
    },
    onSuccess: () => {
      toast.success(editingUser ? "用户信息已更新" : "用户账号已创建");
      setEditorOpen(false);
      setEditingUser(null);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.users() });
      void qc.invalidateQueries({ queryKey: iamQueryKeys.overview() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存用户失败"))
  });

  const toggleStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "ENABLED" | "DISABLED" }) =>
      updateIamUserStatus(id, { status }),
    onSuccess: (_data, vars) => {
      toast.success(vars.status === "ENABLED" ? "账号已启用" : "账号已停用");
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.users() });
      void qc.invalidateQueries({ queryKey: iamQueryKeys.overview() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "更新用户状态失败"))
  });

  const resetPwdMut = useMutation({
    mutationFn: async () => {
      if (!resetTarget) throw new Error("未选中用户");
      if (resetPwd.trim().length < 8) throw new Error("新密码长度不能少于 8 位");
      if (resetPwd !== resetPwdConfirm) throw new Error("两次输入的密码不一致");

      return updateIamUser(resetTarget.id, {
        tenantId: resetTarget.tenantId || tenantId,
        userCode: resetTarget.userCode || resetTarget.username,
        username: resetTarget.username,
        nickname: resetTarget.nickname,
        employeeId: resetTarget.employeeId > 0 ? resetTarget.employeeId : undefined,
        userType: resetTarget.userType,
        status: resetTarget.status,
        mobile: resetTarget.mobile || undefined,
        email: resetTarget.email || undefined,
        password: resetPwd.trim(),
        needResetPassword: resetRequireChange,
        remark: resetTarget.remark || undefined
      });
    },
    onSuccess: () => {
      toast.success(`已重置「${resetTarget?.nickname || resetTarget?.username}」的登录密码`);
      setResetTarget(null);
      setResetPwd("");
      setResetPwdConfirm("");
      void qc.invalidateQueries({ queryKey: iamQueryKeys.users() });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "重置密码失败"))
  });

  const saveRolesMut = useMutation({
    mutationFn: async (nextRoleIds: number[]) => {
      if (!assigningUser) throw new Error("未选中用户");
      return saveUserRoleAssignment({
        userId: assigningUser.id,
        tenantId: assigningUser.tenantId || tenantId,
        roleIds: nextRoleIds
      });
    },
    onSuccess: () => {
      toast.success(`已保存「${assigningUser?.nickname || assigningUser?.username}」的角色授权`);
      if (assigningUser) {
        void qc.invalidateQueries({
          queryKey: iamQueryKeys.userRoles(assigningUser.id, assigningUser.tenantId || tenantId)
        });
      }
      setAssigningUser(null);
      setDraftRoleIds(null);
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存角色分配失败"))
  });

  // Handlers
  const openCreateModal = () => {
    setEditingUser(null);
    setUserForm(emptyUserForm());
    setShowCreatePwd(false);
    setEditorOpen(true);
  };

  const openEditModal = (row: IamUserRow) => {
    setEditingUser(row);
    setUserForm({
      userCode: row.userCode || "",
      username: row.username || "",
      nickname: row.nickname || "",
      employeeId: row.employeeId > 0 ? String(row.employeeId) : "0",
      userType: row.userType || "EMPLOYEE",
      status: row.status || "ENABLED",
      mobile: row.mobile || "",
      email: row.email || "",
      password: "",
      needResetPassword: false,
      remark: row.remark || ""
    });
    setEditorOpen(true);
  };

  const openResetPwdModal = (row: IamUserRow) => {
    setResetTarget(row);
    setResetPwd("");
    setResetPwdConfirm("");
    setResetRequireChange(true);
    setShowResetPwd(false);
  };

  const openAssignRolesDrawer = (row: IamUserRow) => {
    setAssigningUser(row);
    setRoleSearch("");
    setDraftRoleIds(null);
  };

  const effectiveRoleIds = draftRoleIds ?? userRoleQuery.data?.roleIds ?? [];
  const filteredRoles = useMemo(() => {
    const kw = roleSearch.trim().toLowerCase();
    return roles.filter((r) => {
      if (!kw) return true;
      return r.roleName.toLowerCase().includes(kw) || r.roleCode.toLowerCase().includes(kw);
    });
  }, [roles, roleSearch]);

  const toggleRoleChecked = (roleId: number) => {
    const set = new Set(effectiveRoleIds);
    if (set.has(roleId)) set.delete(roleId);
    else set.add(roleId);
    setDraftRoleIds(Array.from(set));
  };

  const employeeSelectOptions = useMemo(
    () => [
      { label: "未绑定（独立账号）", value: "0" },
      ...employees.map((e) => ({
        label: `${e.employeeName} (${e.employeeNo}${e.deptName ? ` · ${e.deptName}` : ""})`,
        value: String(e.id)
      }))
    ],
    [employees]
  );

  const columns = useMemo<ColumnDef<IamUserRow, unknown>[]>(
    () => [
      {
        accessorKey: "username",
        header: "用户账号",
        size: 152,
        meta: { className: "px-2" },
        cell: ({ row }) => {
          const u = row.original;
          const initial = (u.nickname || u.username || "U").slice(0, 1).toUpperCase();
          return (
            <div className="flex items-center gap-1.5 min-w-0 max-w-[144px]">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand-soft text-[11px] font-semibold text-brand-text">
                {initial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="truncate text-xs font-medium text-fg" title={u.nickname || u.username}>{u.nickname || u.username}</span>
                  <span className="truncate text-[10.5px] text-fg-muted" title={`@${u.username}`}>@{u.username}</span>
                </div>
                <div className="truncate font-mono text-[10.5px] text-fg-muted" title={u.userCode || u.publicId}>{u.userCode || u.publicId}</div>
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: "userType",
        header: "身份类型",
        size: 76,
        meta: { className: "px-1.5" },
        cell: ({ row }) => (
          <StatusBadge tone={userTypeTone(row.original.userType)} className="whitespace-nowrap px-1.5 text-[11px]">
            {localizeUserType(row.original.userType)}
          </StatusBadge>
        )
      },
      {
        accessorKey: "employeeId",
        header: "实名员工 / 组织",
        size: 118,
        meta: { className: "px-2" },
        cell: ({ row }) => {
          const emp = row.original.employeeId > 0 ? employeeMap.get(row.original.employeeId) : undefined;
          if (!emp && row.original.employeeId <= 0) {
            return <span className="whitespace-nowrap text-xs text-fg-muted">独立账号</span>;
          }
          const deptDisplay = emp?.deptFullName || emp?.deptName || "";
          return (
            <div className="min-w-0 max-w-[108px]">
              <div className="flex items-center gap-1 truncate text-xs font-medium text-fg">
                <UserCheck className="h-3 w-3 shrink-0 text-success" />
                <span className="truncate">{emp?.employeeName ?? `员工 #${row.original.employeeId}`}</span>
              </div>
              {deptDisplay && (
                <div className="truncate text-[10.5px] text-fg-muted" title={deptDisplay}>
                  {deptDisplay}
                </div>
              )}
            </div>
          );
        }
      },
      {
        id: "contact",
        header: "联系方式",
        size: 110,
        enableSorting: false,
        meta: { className: "px-2" },
        cell: ({ row }) => {
          const { mobile, email } = row.original;
          if (!mobile && !email) return <span className="text-xs text-fg-muted">-</span>;
          return (
            <div className="min-w-0 max-w-[100px] text-xs">
              {mobile && <div className="truncate tabular-nums text-[11.5px] text-fg" title={mobile}>{mobile}</div>}
              {email && <div className="truncate text-[10.5px] text-fg-muted" title={email}>{email}</div>}
            </div>
          );
        }
      },
      {
        accessorKey: "status",
        header: "状态",
        size: 86,
        meta: { align: "center", className: "px-1.5" },
        cell: ({ row }) => {
          const isEnabled = row.original.status === "ENABLED";
          return (
            <div className="inline-flex items-center gap-1 whitespace-nowrap">
              <Switch
                checked={isEnabled}
                disabled={!canWrite || toggleStatusMut.isPending}
                aria-label={`切换 ${row.original.username} 状态`}
                onCheckedChange={(checked) =>
                  toggleStatusMut.mutate({ id: row.original.id, status: checked ? "ENABLED" : "DISABLED" })
                }
              />
              <StatusBadge tone={isEnabled ? "success" : "neutral"} dot className="whitespace-nowrap px-1.5 text-[11px]">
                {isEnabled ? "启用" : "停用"}
              </StatusBadge>
            </div>
          );
        }
      },
      {
        id: "actions",
        header: "操作",
        size: 164,
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right", className: "px-1.5" },
        cell: ({ row }) => {
          const u = row.original;
          return (
            <div className="inline-flex items-center justify-end gap-0 whitespace-nowrap">
              {canAssignRole && (
                <Button
                  variant="ghost"
                  size="xs"
                  className="px-1 gap-0.5 text-[11.5px]"
                  title="分配角色"
                  onMouseEnter={() => {
                    const tid = u.tenantId || tenantId;
                    void qc.prefetchQuery({
                      queryKey: iamQueryKeys.userRoles(u.id, tid),
                      queryFn: () => fetchUserRoleAssignment(u.id, tid)
                    });
                  }}
                  onPointerDown={() => {
                    const tid = u.tenantId || tenantId;
                    void qc.prefetchQuery({
                      queryKey: iamQueryKeys.userRoles(u.id, tid),
                      queryFn: () => fetchUserRoleAssignment(u.id, tid)
                    });
                  }}
                  onClick={() => {
                    const tid = u.tenantId || tenantId;
                    void gateOpen(
                      () =>
                        qc.prefetchQuery({
                          queryKey: iamQueryKeys.userRoles(u.id, tid),
                          queryFn: () => fetchUserRoleAssignment(u.id, tid)
                        }),
                      () => openAssignRolesDrawer(u),
                      150
                    );
                  }}
                >
                  <ShieldCheck className="h-3 w-3 text-brand" />
                  角色
                </Button>
              )}
              {canWrite && (
                <>
                  <Button variant="ghost" size="xs" className="px-1 gap-0.5 text-[11.5px]" title="编辑用户" onClick={() => openEditModal(u)}>
                    <Pencil className="h-3 w-3" />
                    编辑
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="px-1 gap-0.5 text-[11.5px]"
                    title="重置登录密码"
                    onClick={() => openResetPwdModal(u)}
                  >
                    <KeyRound className="h-3 w-3" />
                    改密
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={u.status === "DISABLED"}
                    title={u.status === "DISABLED" ? "账号已停用" : "停用移除账号"}
                    className="px-1 text-danger hover:bg-danger-soft hover:text-danger"
                    onClick={() => setDeleteTarget(u)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </>
              )}
            </div>
          );
        }
      }
    ],
    [canAssignRole, canWrite, employeeMap, qc, tenantId, toggleStatusMut]
  );

  const renderOrgNode = (node: DeptTreeNode) => {
    const hasChildren = node.children.length > 0;
    const isSearching = orgSearch.trim().length > 0;
    const isExpanded = isSearching || !collapsedOrgIds.has(node.id);
    const isSelected = selectedOrgId === node.id;
    const isDisabled = node.raw.status !== "ENABLED";
    const count = includeSubDepts
      ? (subtreeUserCountByDept.get(node.id) ?? 0)
      : (directUserCountByDept.get(node.id) ?? 0);

    const NodeIcon =
      node.hierarchy.type === "GROUP" || node.hierarchy.type === "COMPANY"
        ? Building2
        : hasChildren
          ? isExpanded
            ? FolderOpen
            : Folder
          : Layers;

    return (
      <div key={node.id} role="treeitem" aria-selected={isSelected} aria-expanded={hasChildren ? isExpanded : undefined}>
        <div
          onClick={() => setSelectedOrgId(node.id)}
          style={{ paddingLeft: `${Math.min(node.depth, 5) * 14 + 8}px` }}
          className={cn(
            "group flex items-center gap-1.5 rounded-lg py-1.5 pr-2 text-[12.5px] transition-colors cursor-pointer select-none",
            isSelected
              ? "bg-brand-soft text-brand-text font-medium ring-1 ring-brand-border/80"
              : "text-fg-secondary hover:bg-surface-hover hover:text-fg",
            isDisabled && "opacity-60"
          )}
        >
          <button
            type="button"
            aria-label={isExpanded ? "收起下级组织" : "展开下级组织"}
            disabled={!hasChildren}
            onClick={(e) => {
              e.stopPropagation();
              if (hasChildren) toggleOrgExpand(node.id);
            }}
            className={cn(
              "flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors",
              hasChildren
                ? "text-fg-muted hover:bg-line-subtle hover:text-fg cursor-pointer"
                : "invisible"
            )}
          >
            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>

          <NodeIcon
            className={cn(
              "h-3.5 w-3.5 shrink-0",
              isSelected ? "text-brand" : "text-fg-muted group-hover:text-fg-secondary"
            )}
          />

          <span className="min-w-0 flex-1 truncate" title={node.raw.deptFullName || node.raw.deptName}>
            {node.raw.deptName}
          </span>

          <StatusBadge tone={node.hierarchy.tone} className="shrink-0 px-1.5 py-0 text-[10px]">
            {node.hierarchy.label}
          </StatusBadge>

          {count > 0 && (
            <span
              className={cn(
                "shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] tabular-nums",
                isSelected ? "bg-brand/15 text-brand-text font-medium" : "bg-surface-subtle text-fg-muted"
              )}
              title={`${includeSubDepts ? "含下级共" : "直属"} ${count} 个登录账号`}
            >
              {count}
            </span>
          )}
        </div>

        {hasChildren && isExpanded && (
          <div role="group" className="mt-0.5 space-y-0.5">
            {node.children.map((child) => renderOrgNode(child))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4 min-w-0">
      <KpiStrip
        columns={4}
        items={[
          { label: "用户账号总数", value: stats.total, hint: `已停用 ${stats.disabled} 个` },
          {
            label: "活跃启用账号",
            value: stats.enabled,
            tone: "success",
            hint: stats.total > 0 ? `启用率 ${Math.round((stats.enabled / stats.total) * 100)}%` : "-"
          },
          { label: "管理/特权账号", value: stats.privileged, tone: "brand", hint: "平台与系统管理身份" },
          {
            label: "实名员工绑定",
            value: stats.bound,
            hint: stats.total > 0 ? `绑定率 ${Math.round((stats.bound / stats.total) * 100)}%` : "-"
          }
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[236px_minmax(0,1fr)] items-start">
        {/* Left Organization Architecture Tree */}
        <SurfaceCard padding="none" className="flex flex-col lg:sticky lg:top-0 lg:min-h-[calc(100vh-300px)] lg:max-h-[calc(100vh-140px)]">
          <div className="flex items-center justify-between gap-2 border-b border-line-subtle px-3.5 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="h-4 w-4 text-brand shrink-0" />
              <span className="text-[13.5px] font-semibold text-fg whitespace-nowrap shrink-0">组织架构</span>
              <span className="shrink-0 rounded-full bg-surface-subtle px-1.5 py-0.5 text-[11px] text-fg-muted tabular-nums">
                {departments.length}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="iconSm"
                title="展开全部"
                aria-label="展开全部"
                onClick={() => setCollapsedOrgIds(new Set())}
              >
                <ChevronsUpDown className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="iconSm"
                title="收起全部"
                aria-label="收起全部"
                onClick={() => setCollapsedOrgIds(new Set(allDeptNodeIds))}
              >
                <ChevronsDownUp className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="border-b border-line-subtle px-3 py-2.5">
            <Input
              value={orgSearch}
              onChange={(e) => setOrgSearch(e.target.value)}
              placeholder="搜索部门名称、编码..."
              leadingIcon={<Search className="h-3.5 w-3.5" />}
              className="h-8 text-xs"
            />
          </div>

          <div role="tree" className="flex-1 overflow-y-auto p-2 space-y-0.5 min-h-[280px]">
            {/* All Accounts node */}
            <button
              type="button"
              onClick={() => setSelectedOrgId(null)}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] transition-colors cursor-pointer text-left",
                selectedOrgId === null
                  ? "bg-brand-soft text-brand-text font-medium ring-1 ring-brand-border/80"
                  : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
              )}
            >
              <Users className={cn("h-3.5 w-3.5 shrink-0", selectedOrgId === null ? "text-brand" : "text-fg-muted")} />
              <span className="flex-1 truncate">全部组织账号</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10.5px] tabular-nums",
                  selectedOrgId === null ? "bg-brand/15 text-brand-text font-medium" : "bg-surface-subtle text-fg-muted"
                )}
              >
                {users.length}
              </span>
            </button>

            {unboundUserCount > 0 && (
              <button
                type="button"
                onClick={() => setSelectedOrgId(-1)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] transition-colors cursor-pointer text-left",
                  selectedOrgId === -1
                    ? "bg-brand-soft text-brand-text font-medium ring-1 ring-brand-border/80"
                    : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                )}
              >
                <Layers className={cn("h-3.5 w-3.5 shrink-0", selectedOrgId === -1 ? "text-brand" : "text-fg-muted")} />
                <span className="flex-1 truncate">独立 / 未归属组织</span>
                <span className="rounded-full bg-surface-subtle px-1.5 py-0.5 text-[10.5px] text-fg-muted tabular-nums">
                  {unboundUserCount}
                </span>
              </button>
            )}

            <div className="my-1.5 border-t border-line-subtle" />

            {departmentsQuery.isLoading && filteredDeptTree.length === 0 ? (
              <div className="space-y-2 p-2">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-7 w-full" />
                ))}
              </div>
            ) : filteredDeptTree.length === 0 ? (
              <EmptyState
                title={orgSearch.trim() ? "未找到匹配的组织" : "暂无组织架构数据"}
                className="py-8"
              />
            ) : (
              filteredDeptTree.map((node) => renderOrgNode(node))
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-line-subtle bg-surface-subtle/60 px-3 py-2 text-[11.5px] text-fg-muted">
            <span>包含下级组织账号</span>
            <Switch
              checked={includeSubDepts}
              onCheckedChange={setIncludeSubDepts}
              aria-label="包含下级组织账号"
            />
          </div>
        </SurfaceCard>

        {/* Right User Ledger */}
        <div className="min-w-0">
          <ProDataTable
            tableId="iam-users"
            data={filteredUsers}
            columns={columns}
            loading={usersQuery.isLoading}
            emptyText={
              selectedDeptObj
                ? `「${selectedDeptObj.deptName}」${includeSubDepts ? "及其下级组织" : ""}暂无匹配的用户账号`
                : "未找到匹配的用户账号"
            }
            searchPlaceholder="搜索用户名、姓名、编码、手机或组织..."
            searchValue={search}
            onSearchChange={setSearch}
            toolbarLeft={
              <div className="flex flex-wrap items-center gap-2">
                {(selectedDeptObj || selectedOrgId === -1) && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-border bg-brand-soft px-2 py-1 text-xs font-medium text-brand-text">
                    <Building2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="max-w-[180px] truncate">
                      {selectedDeptObj ? selectedDeptObj.deptName : "独立 / 未归属组织"}
                    </span>
                    <button
                      type="button"
                      title="清除组织筛选"
                      aria-label="清除组织筛选"
                      onClick={() => setSelectedOrgId(null)}
                      className="rounded p-0.5 hover:bg-brand/15 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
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
                <Select
                  size="sm"
                  className="w-32"
                  value={typeFilter}
                  onValueChange={setTypeFilter}
                  options={[{ label: "全部类型", value: "ALL" }, ...USER_TYPE_OPTIONS]}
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
                {canWrite && (
                  <Button variant="primary" size="sm" onClick={openCreateModal}>
                    <Plus className="h-3.5 w-3.5" />
                    新增用户
                  </Button>
                )}
              </div>
            }
          />
        </div>
      </div>

      {/* Create / Edit User Modal */}
      <ModalDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        title={editingUser ? `编辑用户 · ${editingUser.username}` : "新增用户账号"}
        description={
          editingUser
            ? "更新用户基础资料、员工实名绑定与身份类型；修改密码请使用重置密码功能。"
            : "创建新的控制台登录账号，并设置初始登录密码与首次改密要求。"
        }
        maxWidth="620px"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={saveUserMut.isPending}>
              取消
            </Button>
            <Button variant="primary" loading={saveUserMut.isPending} onClick={() => saveUserMut.mutate()}>
              {editingUser ? "保存修改" : "创建账号"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">
                登录账号 <span className="text-danger">*</span>
              </label>
              <Input
                value={userForm.username}
                onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                placeholder="例如 zhangsan"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">
                显示姓名 / 昵称 <span className="text-danger">*</span>
              </label>
              <Input
                value={userForm.nickname}
                onChange={(e) => setUserForm({ ...userForm, nickname: e.target.value })}
                placeholder="例如 张三"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">用户编码</label>
              <Input
                value={userForm.userCode}
                onChange={(e) => setUserForm({ ...userForm, userCode: e.target.value })}
                placeholder="留空默认与登录账号一致"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">身份类型</label>
              <Select
                value={userForm.userType}
                onValueChange={(val) => setUserForm({ ...userForm, userType: val })}
                options={[...USER_TYPE_OPTIONS]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">关联实名员工</label>
              <Select
                value={userForm.employeeId}
                onValueChange={(val) => setUserForm({ ...userForm, employeeId: val })}
                options={employeeSelectOptions}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">账号状态</label>
              <Select
                value={userForm.status}
                onValueChange={(val) => setUserForm({ ...userForm, status: val })}
                options={[
                  { label: "正常启用", value: "ENABLED" },
                  { label: "停用", value: "DISABLED" }
                ]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">手机号码</label>
              <Input
                value={userForm.mobile}
                onChange={(e) => setUserForm({ ...userForm, mobile: e.target.value })}
                placeholder="13800138000"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">电子邮箱</label>
              <Input
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                placeholder="user@company.com"
              />
            </div>
          </div>

          {!editingUser && (
            <div className="rounded-xl border border-line bg-surface-subtle p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-fg-secondary">
                  初始登录密码 <span className="text-danger">*</span>
                </label>
                <Button
                  type="button"
                  variant="soft"
                  size="xs"
                  onClick={() => {
                    const generated = generateStrongPassword(12);
                    setUserForm({ ...userForm, password: generated });
                    setShowCreatePwd(true);
                  }}
                >
                  <Sparkles className="h-3 w-3" />
                  生成强密码
                </Button>
              </div>
              <Input
                type={showCreatePwd ? "text" : "password"}
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                placeholder="需符合当前租户密码复杂度基线（建议 10 位以上含大小写/数字/特殊符号）"
                trailingNode={
                  <button
                    type="button"
                    onClick={() => setShowCreatePwd((v) => !v)}
                    className="text-fg-muted hover:text-fg cursor-pointer"
                    aria-label="切换密码显示"
                  >
                    {showCreatePwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                }
              />
              <Switch
                checked={userForm.needResetPassword}
                onCheckedChange={(checked) => setUserForm({ ...userForm, needResetPassword: checked })}
                label="要求该用户首次登录时强制修改密码"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">备注</label>
            <Textarea
              rows={2}
              value={userForm.remark}
              onChange={(e) => setUserForm({ ...userForm, remark: e.target.value })}
              placeholder="选填，记录岗位或使用用途"
            />
          </div>
        </div>
      </ModalDialog>

      {/* Reset Password Modal */}
      <ModalDialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
        title="重置用户登录密码"
        description={
          resetTarget ? `目标账号：${resetTarget.nickname} (@${resetTarget.username})` : undefined
        }
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" onClick={() => setResetTarget(null)} disabled={resetPwdMut.isPending}>
              取消
            </Button>
            <Button variant="primary" loading={resetPwdMut.isPending} onClick={() => resetPwdMut.mutate()}>
              确认重置密码
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          <InlineAlert tone="warning" title="密码校验遵循当前租户安全策略">
            重置后的密码将由服务端密码策略引擎进行复杂度校验，请妥善通过安全通道通知用户。
          </InlineAlert>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-fg-secondary">
                新密码 <span className="text-danger">*</span>
              </label>
              <Button
                type="button"
                variant="soft"
                size="xs"
                onClick={() => {
                  const pwd = generateStrongPassword(12);
                  setResetPwd(pwd);
                  setResetPwdConfirm(pwd);
                  setShowResetPwd(true);
                }}
              >
                <Sparkles className="h-3 w-3" />
                生成合规强密码
              </Button>
            </div>
            <Input
              type={showResetPwd ? "text" : "password"}
              value={resetPwd}
              onChange={(e) => setResetPwd(e.target.value)}
              placeholder="请输入至少 8 位新密码"
              trailingNode={
                <button
                  type="button"
                  onClick={() => setShowResetPwd((v) => !v)}
                  className="text-fg-muted hover:text-fg cursor-pointer"
                  aria-label="切换密码显示"
                >
                  {showResetPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              }
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">
              确认新密码 <span className="text-danger">*</span>
            </label>
            <Input
              type={showResetPwd ? "text" : "password"}
              value={resetPwdConfirm}
              onChange={(e) => setResetPwdConfirm(e.target.value)}
              placeholder="请再次输入新密码"
            />
          </div>
          <Switch
            checked={resetRequireChange}
            onCheckedChange={setResetRequireChange}
            label="下次登录强制用户修改密码"
          />
        </div>
      </ModalDialog>

      {/* Assign Roles Drawer */}
      <WorkspaceDrawer
        open={Boolean(assigningUser)}
        onOpenChange={(open) => {
          if (!open) {
            setAssigningUser(null);
            setDraftRoleIds(null);
          }
        }}
        title={assigningUser ? `分配角色 · ${assigningUser.nickname || assigningUser.username}` : "分配角色"}
        subtitle={
          assigningUser
            ? `@${assigningUser.username} · 已选 ${effectiveRoleIds.length} 个角色`
            : undefined
        }
        width="540px"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setAssigningUser(null);
                setDraftRoleIds(null);
              }}
              disabled={saveRolesMut.isPending}
            >
              取消
            </Button>
            {canSaveRole && (
              <Button
                variant="primary"
                loading={saveRolesMut.isPending}
                onClick={() => saveRolesMut.mutate(effectiveRoleIds)}
              >
                保存角色授权 ({effectiveRoleIds.length})
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <Input
              value={roleSearch}
              onChange={(e) => setRoleSearch(e.target.value)}
              placeholder="搜索角色名称或编码..."
              leadingIcon={<Search className="h-3.5 w-3.5" />}
              className="flex-1"
            />
            {canSaveRole && (
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => setDraftRoleIds(roles.filter((r) => r.status === "ENABLED").map((r) => r.id))}
                >
                  全选启用
                </Button>
                <Button variant="ghost" size="xs" onClick={() => setDraftRoleIds([])}>
                  清空
                </Button>
              </div>
            )}
          </div>

          {(rolesQuery.isLoading || userRoleQuery.isLoading) && filteredRoles.length === 0 ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl" />
              ))}
            </div>
          ) : filteredRoles.length === 0 ? (
            <EmptyState title="暂无可分配的角色" description="请先在角色与授权页面创建角色" />
          ) : (
            <div className="flex flex-col gap-2">
              {filteredRoles.map((role) => {
                const checked = effectiveRoleIds.includes(role.id);
                const disabled = !canSaveRole || role.status !== "ENABLED";
                return (
                  <label
                    key={role.id}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border p-3 transition-colors",
                      checked ? "border-brand-border bg-brand-soft/60" : "border-line bg-surface hover:bg-surface-subtle",
                      disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleRoleChecked(role.id)}
                      className="mt-0.5 h-4 w-4 accent-brand rounded shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-medium text-fg">{role.roleName}</span>
                        <span className="font-mono text-[11px] text-fg-muted">{role.roleCode}</span>
                        {role.status !== "ENABLED" && <StatusBadge tone="neutral">已停用</StatusBadge>}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusBadge tone="neutral">{localizeRoleType(role.roleType)}</StatusBadge>
                        <StatusBadge tone="primary">{localizeScopeType(role.dataScopeType)}</StatusBadge>
                        {role.remark && (
                          <span className="truncate text-[11.5px] text-fg-muted">{role.remark}</span>
                        )}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </WorkspaceDrawer>

      {/* Delete / Deactivate Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="停用并移除登录权限"
        description={
          deleteTarget
            ? `确认停用账号「${deleteTarget.nickname} (@${deleteTarget.username})」？停用后该账号将无法继续登录系统，历史审计与权限追踪数据按合规策略予以留存。`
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
