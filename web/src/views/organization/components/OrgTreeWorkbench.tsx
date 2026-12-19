import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Briefcase,
  Building2,
  Copy,
  Edit3,
  KeyRound,
  Layers,
  Plus,
  Power,
  UserCheck,
  UserPlus,
  Users
} from "lucide-react";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import {
  createIamDepartment,
  createIamEmployee,
  createIamPosition,
  createIamUser,
  fetchIamDepartments,
  fetchIamEmployees,
  fetchIamPositions,
  fetchIamRoles,
  fetchIamUsers,
  saveUserRoleAssignment,
  transferIamEmployee,
  updateIamDepartment,
  updateIamDepartmentStatus,
  updateIamEmployee,
  updateIamEmployeeStatus,
  updateIamPosition,
  updateIamPositionStatus,
  type IamDepartmentRow,
  type IamEmployeeRow,
  type IamPositionRow
} from "@saas-basics/core-sdk/api/iam";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  ProDataTable,
  SegmentedTabs,
  Select,
  StatusBadge,
  SurfaceCard,
  Switch,
  cn
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import {
  buildDeptTree,
  collectSubtreeDeptIds,
  findDeptDepth,
  getEmployeeStatusMeta,
  getEnabledStatusMeta,
  getGenderLabel,
  resolveDeptHierarchy
} from "../organizationMeta";
import { OrgTreeSidebar } from "./OrgTreeSidebar";
import {
  DepartmentFormModal,
  EmployeeDetailDrawer,
  EmployeeFormModal,
  EmployeeTransferModal,
  PositionFormModal,
  ProvisionAccountModal,
  type DepartmentFormValues,
  type EmployeeFormValues,
  type EmployeeTransferValues,
  type PositionFormValues,
  type ProvisionAccountValues
} from "./OrgModals";

type DetailSubTab = "members" | "positions" | "sub-orgs";

interface ConfirmActionState {
  title: string;
  description: string;
  confirmLabel: string;
  danger: boolean;
  onConfirm: () => Promise<void>;
}

export function useOrgTreeController(currentTenantId: number) {
  const qc = useQueryClient();

  const departmentsQuery = useQuery({
    queryKey: queryKeys.organization.tree(),
    queryFn: fetchIamDepartments
  });

  const employeesQuery = useQuery({
    queryKey: queryKeys.organization.employees(),
    queryFn: fetchIamEmployees
  });

  const positionsQuery = useQuery({
    queryKey: queryKeys.organization.positions(),
    queryFn: fetchIamPositions
  });

  const usersQuery = useQuery({
    queryKey: queryKeys.iam.users(),
    queryFn: async () => fetchIamUsers().catch(() => [])
  });

  const rolesQuery = useQuery({
    queryKey: queryKeys.iam.roles(),
    queryFn: async () => fetchIamRoles().catch(() => [])
  });

  const departments = useMemo(
    () => (Array.isArray(departmentsQuery.data) ? departmentsQuery.data : []),
    [departmentsQuery.data]
  );
  const employees = useMemo(
    () => (Array.isArray(employeesQuery.data) ? employeesQuery.data : []),
    [employeesQuery.data]
  );
  const positions = useMemo(
    () => (Array.isArray(positionsQuery.data) ? positionsQuery.data : []),
    [positionsQuery.data]
  );
  const users = useMemo(
    () => (Array.isArray(usersQuery.data) ? usersQuery.data : []),
    [usersQuery.data]
  );
  const roles = useMemo(
    () => (Array.isArray(rolesQuery.data) ? rolesQuery.data : []),
    [rolesQuery.data]
  );

  // Modal states
  const [deptModal, setDeptModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    target: IamDepartmentRow | null;
    defaultParentId: number;
  }>({ open: false, mode: "create", target: null, defaultParentId: 0 });

  const [posModal, setPosModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    target: IamPositionRow | null;
  }>({ open: false, mode: "create", target: null });

  const [empModal, setEmpModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    target: IamEmployeeRow | null;
    defaultDeptId: number;
  }>({ open: false, mode: "create", target: null, defaultDeptId: 0 });

  const [transferTarget, setTransferTarget] = useState<IamEmployeeRow | null>(null);
  const [provisionTarget, setProvisionTarget] = useState<IamEmployeeRow | null>(null);
  const [drawerEmployee, setDrawerEmployee] = useState<IamEmployeeRow | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmActionState | null>(null);

  const invalidateOrgQueries = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.organization.all }),
      qc.invalidateQueries({ queryKey: queryKeys.iam.users() })
    ]);
  };

  const deptSaveMut = useMutation({
    mutationFn: async (values: DepartmentFormValues) => {
      const payload = {
        tenantId: currentTenantId,
        parentId: values.parentId,
        deptCode: values.deptCode,
        deptName: values.deptName,
        deptFullName: values.deptFullName,
        leaderUserId: values.leaderUserId,
        status: values.status,
        sortNo: values.sortNo,
        remark: values.remark || undefined
      };
      if (deptModal.mode === "create") {
        return createIamDepartment(payload);
      }
      if (!deptModal.target) {
        throw new Error("未选择要编辑的组织");
      }
      return updateIamDepartment(deptModal.target.id, payload);
    },
    onSuccess: async () => {
      toast.success(deptModal.mode === "create" ? "组织节点已创建" : "组织信息已更新");
      setDeptModal((prev) => ({ ...prev, open: false }));
      await invalidateOrgQueries();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存组织失败"))
  });

  const deptStatusMut = useMutation({
    mutationFn: async (params: { id: number; status: string }) =>
      updateIamDepartmentStatus(params.id, { status: params.status }),
    onSuccess: async (_, vars) => {
      toast.success(vars.status === "ENABLED" ? "组织已启用" : "组织已停用");
      await invalidateOrgQueries();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "切换组织状态失败"))
  });

  const posSaveMut = useMutation({
    mutationFn: async (values: PositionFormValues) => {
      const payload = {
        tenantId: currentTenantId,
        positionCode: values.positionCode,
        positionName: values.positionName,
        positionLevel: values.positionLevel || undefined,
        status: values.status,
        sortNo: values.sortNo,
        remark: values.remark || undefined
      };
      if (posModal.mode === "create") {
        return createIamPosition(payload);
      }
      if (!posModal.target) {
        throw new Error("未选择要编辑的岗位");
      }
      return updateIamPosition(posModal.target.id, payload);
    },
    onSuccess: async () => {
      toast.success(posModal.mode === "create" ? "岗位已创建" : "岗位已更新");
      setPosModal((prev) => ({ ...prev, open: false }));
      await invalidateOrgQueries();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存岗位失败"))
  });

  const posStatusMut = useMutation({
    mutationFn: async (params: { id: number; status: string }) =>
      updateIamPositionStatus(params.id, { status: params.status }),
    onSuccess: async (_, vars) => {
      toast.success(vars.status === "ENABLED" ? "岗位已启用" : "岗位已停用");
      await invalidateOrgQueries();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "切换岗位状态失败"))
  });

  const empSaveMut = useMutation({
    mutationFn: async (values: EmployeeFormValues) => {
      const payload = {
        tenantId: currentTenantId,
        employeeNo: values.employeeNo,
        employeeName: values.employeeName,
        deptId: values.deptId,
        positionId: values.positionId,
        mobile: values.mobile || undefined,
        email: values.email || undefined,
        gender: values.gender,
        hireDate: values.hireDate || undefined,
        employeeStatus: values.employeeStatus,
        remark: values.remark || undefined
      };

      if (empModal.mode === "create") {
        const createdEmp = await createIamEmployee(payload);
        if (values.createAccount) {
          const username = values.accountUsername || values.employeeNo.toLowerCase();
          const createdUser = await createIamUser({
            tenantId: currentTenantId,
            userCode: username,
            username,
            nickname: values.employeeName,
            employeeId: createdEmp.id,
            userType: "EMPLOYEE",
            status: "ENABLED",
            mobile: values.mobile || undefined,
            email: values.email || undefined,
            password: values.accountPassword,
            needResetPassword: true,
            remark: "组织中心员工入职一表通自动开通"
          });
          if (values.accountRoleIds.length > 0) {
            await saveUserRoleAssignment({
              userId: createdUser.id,
              tenantId: currentTenantId,
              roleIds: values.accountRoleIds
            });
          }
          return { emp: createdEmp, provisionedUsername: username };
        }
        return { emp: createdEmp, provisionedUsername: null };
      }

      if (!empModal.target) {
        throw new Error("未选择要编辑的员工");
      }
      const updated = await updateIamEmployee(empModal.target.id, payload);
      return { emp: updated, provisionedUsername: null };
    },
    onSuccess: async (result) => {
      if (empModal.mode === "create") {
        if (result.provisionedUsername) {
          toast.success(`员工已入职，并同步开通登录账号：${result.provisionedUsername}`);
        } else {
          toast.success("员工档案已创建");
        }
      } else {
        toast.success("员工档案已更新");
      }
      setEmpModal((prev) => ({ ...prev, open: false }));
      await invalidateOrgQueries();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存员工信息失败"))
  });

  const empTransferMut = useMutation({
    mutationFn: async (params: { id: number; values: EmployeeTransferValues }) =>
      transferIamEmployee(params.id, {
        deptId: params.values.deptId,
        positionId: params.values.positionId,
        remark: params.values.remark || undefined
      }),
    onSuccess: async () => {
      toast.success("员工组织异动已完成");
      setTransferTarget(null);
      await invalidateOrgQueries();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "提交组织异动失败"))
  });

  const empStatusMut = useMutation({
    mutationFn: async (params: { id: number; status: string }) =>
      updateIamEmployeeStatus(params.id, { status: params.status }),
    onSuccess: async (_, vars) => {
      toast.success(vars.status === "ACTIVE" ? "员工已恢复在职状态" : "员工已停用");
      await invalidateOrgQueries();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "更新员工状态失败"))
  });

  const provisionAccountMut = useMutation({
    mutationFn: async (params: { employee: IamEmployeeRow; values: ProvisionAccountValues }) => {
      const { employee, values } = params;
      const createdUser = await createIamUser({
        tenantId: currentTenantId,
        userCode: values.username,
        username: values.username,
        nickname: employee.employeeName,
        employeeId: employee.id,
        userType: values.userType,
        status: "ENABLED",
        mobile: employee.mobile || undefined,
        email: employee.email || undefined,
        password: values.password,
        needResetPassword: values.needResetPassword,
        remark: "组织中心一键开通绑定账号"
      });
      if (values.roleIds.length > 0) {
        await saveUserRoleAssignment({
          userId: createdUser.id,
          tenantId: currentTenantId,
          roleIds: values.roleIds
        });
      }
      return createdUser;
    },
    onSuccess: async (user) => {
      toast.success(`已成功为员工开通登录账号：${user.username}`);
      setProvisionTarget(null);
      await invalidateOrgQueries();
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "开通登录账号失败"))
  });

  const isLoading =
    departmentsQuery.isLoading || employeesQuery.isLoading || positionsQuery.isLoading;
  const isFetching =
    departmentsQuery.isFetching || employeesQuery.isFetching || positionsQuery.isFetching;
  const loadError =
    departmentsQuery.error || employeesQuery.error || positionsQuery.error;

  const refreshAll = async () => {
    await Promise.all([
      departmentsQuery.refetch(),
      employeesQuery.refetch(),
      positionsQuery.refetch(),
      usersQuery.refetch(),
      rolesQuery.refetch()
    ]);
  };

  return {
    departments,
    employees,
    positions,
    users,
    roles,
    isLoading,
    isFetching,
    loadError,
    refreshAll,
    deptModal,
    setDeptModal,
    posModal,
    setPosModal,
    empModal,
    setEmpModal,
    transferTarget,
    setTransferTarget,
    provisionTarget,
    setProvisionTarget,
    drawerEmployee,
    setDrawerEmployee,
    confirmState,
    setConfirmState,
    deptSaveMut,
    deptStatusMut,
    posSaveMut,
    posStatusMut,
    empSaveMut,
    empTransferMut,
    empStatusMut,
    provisionAccountMut,
    openDeptCreate: (parentId = 0) =>
      setDeptModal({ open: true, mode: "create", target: null, defaultParentId: parentId }),
    openDeptEdit: (dept: IamDepartmentRow) =>
      setDeptModal({ open: true, mode: "edit", target: dept, defaultParentId: dept.parentId }),
    openPositionCreate: () => setPosModal({ open: true, mode: "create", target: null }),
    openPositionEdit: (pos: IamPositionRow) =>
      setPosModal({ open: true, mode: "edit", target: pos }),
    openEmployeeCreate: (deptId = 0) =>
      setEmpModal({ open: true, mode: "create", target: null, defaultDeptId: deptId }),
    openEmployeeEdit: (emp: IamEmployeeRow) =>
      setEmpModal({ open: true, mode: "edit", target: emp, defaultDeptId: emp.deptId })
  };
}

export type OrgTreeController = ReturnType<typeof useOrgTreeController>;

export interface OrgTreeWorkbenchProps {
  controller: OrgTreeController;
}

function copyToClipboard(text: string, label: string) {
  if (!text) return;
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    void navigator.clipboard.writeText(text).then(() => {
      toast.success(`已复制${label}：${text}`);
    });
  }
}

export function OrgTreeWorkbench({ controller }: OrgTreeWorkbenchProps) {
  const canWrite = useAuthStore(
    (s) => s.hasPermission("organization:write") || s.hasPermission("iam:user:write")
  );
  const canLifecycle = useAuthStore(
    (s) =>
      s.hasPermission("organization:lifecycle") ||
      s.hasPermission("organization:write") ||
      s.hasPermission("iam:user:write")
  );
  const canProvisionAccount = useAuthStore(
    (s) => s.hasPermission("iam:user:write") || s.hasPermission("organization:write")
  );
  const {
    departments,
    employees,
    positions,
    users,
    roles,
    isLoading,
    loadError,
    refreshAll,
    deptModal,
    setDeptModal,
    posModal,
    setPosModal,
    empModal,
    setEmpModal,
    transferTarget,
    setTransferTarget,
    provisionTarget,
    setProvisionTarget,
    drawerEmployee,
    setDrawerEmployee,
    confirmState,
    setConfirmState,
    deptSaveMut,
    deptStatusMut,
    posSaveMut,
    posStatusMut,
    empSaveMut,
    empTransferMut,
    empStatusMut,
    provisionAccountMut,
    openDeptCreate,
    openDeptEdit,
    openPositionCreate,
    openPositionEdit,
    openEmployeeCreate,
    openEmployeeEdit
  } = controller;

  const [selectedDeptId, setSelectedDeptId] = useState<number | null>(null);
  const [detailTab, setDetailTab] = useState<DetailSubTab>("members");

  // Members filters
  const [includeSubDepts, setIncludeSubDepts] = useState(true);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberStatusFilter, setMemberStatusFilter] = useState("ALL");
  const [memberAccountFilter, setMemberAccountFilter] = useState("ALL");

  // Positions filters
  const [posSearch, setPosSearch] = useState("");
  const [posStatusFilter, setPosStatusFilter] = useState("ALL");

  // Sub-orgs search
  const [subOrgSearch, setSubOrgSearch] = useState("");

  const deptTree = useMemo(
    () => buildDeptTree(departments, employees),
    [departments, employees]
  );

  // Derived active department without useEffect
  const activeDept = useMemo<IamDepartmentRow | null>(() => {
    if (selectedDeptId !== null) {
      const found = departments.find((d) => d.id === selectedDeptId);
      if (found) return found;
    }
    return deptTree[0]?.raw ?? departments[0] ?? null;
  }, [selectedDeptId, departments, deptTree]);

  const activeDeptDepth = useMemo(
    () => (activeDept ? findDeptDepth(deptTree, activeDept.id) : 0),
    [activeDept, deptTree]
  );

  const activeDeptHierarchy = useMemo(
    () => (activeDept ? resolveDeptHierarchy(activeDept, activeDeptDepth) : null),
    [activeDept, activeDeptDepth]
  );

  const userMapById = useMemo(() => {
    const map = new Map<number, string>();
    for (const u of users) {
      map.set(u.id, u.nickname ? `${u.nickname} (${u.username})` : u.username);
    }
    return map;
  }, [users]);

  const boundUsersByEmpId = useMemo(() => {
    const map = new Map<number, typeof users>();
    for (const u of users) {
      if (!u.employeeId) continue;
      const list = map.get(u.employeeId) ?? [];
      list.push(u);
      map.set(u.employeeId, list);
    }
    return map;
  }, [users]);

  const positionEmployeeCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const emp of employees) {
      map.set(emp.positionId, (map.get(emp.positionId) ?? 0) + 1);
    }
    return map;
  }, [employees]);

  const directMemberCountMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const emp of employees) {
      map.set(emp.deptId, (map.get(emp.deptId) ?? 0) + 1);
    }
    return map;
  }, [employees]);

  const scopedEmployees = useMemo(() => {
    if (!activeDept) return employees;
    if (includeSubDepts) {
      const allowedIds = collectSubtreeDeptIds(departments, activeDept.id);
      return employees.filter((e) => allowedIds.has(e.deptId));
    }
    return employees.filter((e) => e.deptId === activeDept.id);
  }, [activeDept, includeSubDepts, departments, employees]);

  const filteredMembers = useMemo(() => {
    const kw = memberSearch.trim().toLowerCase();
    return scopedEmployees.filter((emp) => {
      if (kw) {
        const hit =
          emp.employeeName.toLowerCase().includes(kw) ||
          emp.employeeNo.toLowerCase().includes(kw) ||
          (emp.mobile ?? "").toLowerCase().includes(kw) ||
          (emp.email ?? "").toLowerCase().includes(kw) ||
          (emp.positionName ?? "").toLowerCase().includes(kw);
        if (!hit) return false;
      }
      if (memberStatusFilter !== "ALL" && emp.employeeStatus !== memberStatusFilter) {
        return false;
      }
      const isBound = (emp.boundUserCount ?? 0) > 0 || (boundUsersByEmpId.get(emp.id)?.length ?? 0) > 0;
      if (memberAccountFilter === "BOUND" && !isBound) return false;
      if (memberAccountFilter === "UNBOUND" && isBound) return false;
      return true;
    });
  }, [scopedEmployees, memberSearch, memberStatusFilter, memberAccountFilter, boundUsersByEmpId]);

  const filteredPositions = useMemo(() => {
    const kw = posSearch.trim().toLowerCase();
    return positions.filter((pos) => {
      if (kw) {
        const hit =
          pos.positionName.toLowerCase().includes(kw) ||
          pos.positionCode.toLowerCase().includes(kw) ||
          (pos.positionLevel ?? "").toLowerCase().includes(kw);
        if (!hit) return false;
      }
      if (posStatusFilter !== "ALL" && pos.status !== posStatusFilter) {
        return false;
      }
      return true;
    });
  }, [positions, posSearch, posStatusFilter]);

  const directChildDepts = useMemo(() => {
    if (!activeDept) return [];
    const children = departments
      .filter((d) => Number(d.parentId ?? 0) === activeDept.id)
      .sort((a, b) => (a.sortNo ?? 0) - (b.sortNo ?? 0));
    const kw = subOrgSearch.trim().toLowerCase();
    if (!kw) return children;
    return children.filter(
      (d) =>
        d.deptName.toLowerCase().includes(kw) ||
        d.deptCode.toLowerCase().includes(kw) ||
        (d.leaderName ?? "").toLowerCase().includes(kw)
    );
  }, [activeDept, departments, subOrgSearch]);

  const allDirectChildCount = useMemo(() => {
    if (!activeDept) return 0;
    return departments.filter((d) => Number(d.parentId ?? 0) === activeDept.id).length;
  }, [activeDept, departments]);

  const activeSubtreeTotalMembers = useMemo(() => {
    if (!activeDept) return 0;
    const ids = collectSubtreeDeptIds(departments, activeDept.id);
    return employees.filter((e) => ids.has(e.deptId)).length;
  }, [activeDept, departments, employees]);

  const nextEmployeeNo = useMemo(
    () => `EMP-${String(employees.length + 1).padStart(4, "0")}`,
    [employees.length]
  );

  // Latest snapshot for drawer employee so edits/provisioning reflect immediately
  const syncedDrawerEmployee = useMemo(() => {
    if (!drawerEmployee) return null;
    return employees.find((e) => e.id === drawerEmployee.id) ?? drawerEmployee;
  }, [drawerEmployee, employees]);

  const requestToggleDeptStatus = useCallback((dept: IamDepartmentRow) => {
    const nextStatus = dept.status === "ENABLED" ? "DISABLED" : "ENABLED";
    if (nextStatus === "DISABLED") {
      setConfirmState({
        title: `停用组织「${dept.deptName}」`,
        description:
          "停用后该组织节点将被标记为不可用状态，并影响新员工入职归属与组织树数据权限范围。确认继续停用？",
        confirmLabel: "确认停用",
        danger: true,
        onConfirm: async () => {
          await deptStatusMut.mutateAsync({ id: dept.id, status: "DISABLED" });
          setConfirmState(null);
        }
      });
    } else {
      deptStatusMut.mutate({ id: dept.id, status: "ENABLED" });
    }
  }, [deptStatusMut, setConfirmState]);

  const requestTogglePositionStatus = useCallback((pos: IamPositionRow) => {
    const nextStatus = pos.status === "ENABLED" ? "DISABLED" : "ENABLED";
    if (nextStatus === "DISABLED") {
      setConfirmState({
        title: `停用岗位「${pos.positionName}」`,
        description: "停用后该岗位将不再推荐用于新员工入职分配，已有在岗人员档案不受破坏。确认停用？",
        confirmLabel: "确认停用",
        danger: true,
        onConfirm: async () => {
          await posStatusMut.mutateAsync({ id: pos.id, status: "DISABLED" });
          setConfirmState(null);
        }
      });
    } else {
      posStatusMut.mutate({ id: pos.id, status: "ENABLED" });
    }
  }, [posStatusMut, setConfirmState]);

  const requestToggleEmployeeStatus = useCallback((emp: IamEmployeeRow) => {
    const nextStatus = emp.employeeStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    if (nextStatus === "INACTIVE") {
      setConfirmState({
        title: `停用员工档案「${emp.employeeName}」`,
        description: `工号 ${emp.employeeNo} 的在职状态将变更为「已停用」。如关联了系统账号，请同步核查 IAM 用户会话。确认继续？`,
        confirmLabel: "确认停用",
        danger: true,
        onConfirm: async () => {
          await empStatusMut.mutateAsync({ id: emp.id, status: "INACTIVE" });
          setConfirmState(null);
        }
      });
    } else {
      empStatusMut.mutate({ id: emp.id, status: "ACTIVE" });
    }
  }, [empStatusMut, setConfirmState]);

  const memberColumns = useMemo<ColumnDef<IamEmployeeRow, unknown>[]>(
    () => [
      {
        accessorKey: "employeeName",
        header: "员工 / 工号",
        size: 132,
        meta: { className: "px-2" },
        cell: ({ row }) => {
          const emp = row.original;
          const code = emp.employeeNo;
          return (
            <div className="flex items-center gap-1.5 min-w-0 max-w-[122px]">
              <button
                type="button"
                onClick={() => setDrawerEmployee(emp)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand-soft text-[11px] font-semibold text-brand-text ring-1 ring-brand-border/60 cursor-pointer"
                title={`查看 ${emp.employeeName} 档案`}
              >
                {emp.employeeName.slice(0, 1)}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => setDrawerEmployee(emp)}
                    className="truncate text-xs font-medium text-fg hover:text-brand-text cursor-pointer"
                    title={emp.employeeName}
                  >
                    {emp.employeeName}
                  </button>
                  <span className="shrink-0 text-[10px] text-fg-muted">
                    {getGenderLabel(emp.gender)}
                  </span>
                </div>
                <button
                  type="button"
                  title="点击复制工号"
                  onClick={() => copyToClipboard(code, "工号")}
                  className="mt-0.5 inline-flex max-w-full items-center gap-0.5 font-mono text-[10.5px] text-fg-muted transition-colors hover:text-brand-text cursor-pointer"
                >
                  <span className="truncate">{code}</span>
                  <Copy className="h-2.5 w-2.5 shrink-0 opacity-60" />
                </button>
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: "deptName",
        header: "部门 / 岗位",
        size: 112,
        meta: { className: "px-2" },
        cell: ({ row }) => {
          const dept = row.original.deptName || "未分配部门";
          const pos = row.original.positionName || "未定岗";
          return (
            <div className="min-w-0 max-w-[100px] space-y-0.5 text-xs">
              <div className="flex items-center gap-1 text-fg-secondary" title={row.original.deptFullName || dept}>
                <Building2 className="h-3 w-3 text-fg-muted shrink-0" />
                <span className="truncate">{dept}</span>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-fg-muted" title={pos}>
                <Briefcase className="h-3 w-3 shrink-0 opacity-75" />
                <span className="truncate">{pos}</span>
              </div>
            </div>
          );
        }
      },
      {
        id: "contact",
        header: "联系方式",
        size: 112,
        enableSorting: false,
        meta: { className: "px-2" },
        cell: ({ row }) => {
          const { mobile, email } = row.original;
          if (!mobile && !email) {
            return <span className="whitespace-nowrap text-xs text-fg-muted">未登记</span>;
          }
          return (
            <div className="min-w-0 max-w-[100px] space-y-0.5 text-xs">
              {mobile && <div className="truncate font-mono text-[11.5px] text-fg-secondary" title={mobile}>{mobile}</div>}
              {email && (
                <div className="truncate font-mono text-[10.5px] text-fg-muted" title={email}>
                  {email}
                </div>
              )}
            </div>
          );
        }
      },
      {
        id: "accountBinding",
        header: "系统账号",
        size: 96,
        enableSorting: false,
        meta: { className: "px-1.5" },
        cell: ({ row }) => {
          const emp = row.original;
          const count = Math.max(emp.boundUserCount ?? 0, boundUsersByEmpId.get(emp.id)?.length ?? 0);
          if (count > 0) {
            return (
              <StatusBadge tone="success" className="whitespace-nowrap px-1.5 text-[11px]">
                <UserCheck className="h-3 w-3" />
                已开通({count})
              </StatusBadge>
            );
          }
          return (
            <div className="inline-flex items-center gap-1 whitespace-nowrap">
              <StatusBadge tone="warning" className="whitespace-nowrap px-1.5 text-[11px]">未开通</StatusBadge>
              {canProvisionAccount && (
                <Button
                  variant="soft"
                  size="xs"
                  className="h-5 px-1.5 text-[11px] gap-0.5"
                  onClick={() => setProvisionTarget(emp)}
                >
                  <KeyRound className="h-2.5 w-2.5" />
                  开通
                </Button>
              )}
            </div>
          );
        }
      },
      {
        accessorKey: "hireDate",
        header: "入职日期",
        size: 84,
        meta: { className: "px-1.5" },
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-[11.5px] tabular-nums text-fg-muted">
            {row.original.hireDate || "-"}
          </span>
        )
      },
      {
        accessorKey: "employeeStatus",
        header: "状态",
        size: 60,
        meta: { align: "center", className: "px-1.5" },
        cell: ({ row }) => {
          const meta = getEmployeeStatusMeta(row.original.employeeStatus);
          return (
            <StatusBadge tone={meta.tone} dot className="whitespace-nowrap px-1.5 text-[11px]">
              {meta.label}
            </StatusBadge>
          );
        }
      },
      {
        id: "actions",
        header: "操作",
        size: 132,
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right", className: "px-1.5" },
        cell: ({ row }) => {
          const emp = row.original;
          const isActive = emp.employeeStatus === "ACTIVE";
          return (
            <div className="inline-flex items-center justify-end gap-0 whitespace-nowrap">
              <Button variant="ghost" size="xs" className="px-1 text-[11.5px]" onClick={() => setDrawerEmployee(emp)}>
                档案
              </Button>
              {canWrite && (
                <Button variant="ghost" size="xs" className="px-1 text-[11.5px]" onClick={() => openEmployeeEdit(emp)}>
                  编辑
                </Button>
              )}
              {canLifecycle && (
                <>
                  <Button variant="ghost" size="xs" className="px-1 text-[11.5px]" onClick={() => setTransferTarget(emp)}>
                    异动
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    className={cn("px-1 text-[11.5px]", isActive ? "text-danger hover:text-danger" : "text-success hover:text-success")}
                    onClick={() => requestToggleEmployeeStatus(emp)}
                  >
                    {isActive ? "停用" : "启用"}
                  </Button>
                </>
              )}
            </div>
          );
        }
      }
    ],
    [boundUsersByEmpId, canLifecycle, canProvisionAccount, canWrite, openEmployeeEdit, requestToggleEmployeeStatus, setDrawerEmployee, setProvisionTarget, setTransferTarget]
  );

  const positionColumns = useMemo<ColumnDef<IamPositionRow, unknown>[]>(
    () => [
      {
        accessorKey: "positionName",
        header: "岗位名称",
        size: 132,
        meta: { className: "px-2" },
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 min-w-0 max-w-[122px]">
            <Briefcase className="h-3.5 w-3.5 text-brand shrink-0" />
            <span className="truncate font-medium text-fg" title={row.original.positionName}>
              {row.original.positionName}
            </span>
          </div>
        )
      },
      {
        accessorKey: "positionCode",
        header: "岗位编码",
        size: 124,
        meta: { className: "px-2" },
        cell: ({ row }) => {
          const code = row.original.positionCode;
          return (
            <button
              type="button"
              title="点击复制岗位编码"
              onClick={() => copyToClipboard(code, "岗位编码")}
              className="inline-flex max-w-[116px] items-center gap-1 rounded-md border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-fg-secondary hover:border-brand-border hover:text-brand-text cursor-pointer"
            >
              <span className="truncate">{code}</span>
              <Copy className="h-2.5 w-2.5 shrink-0 opacity-60" />
            </button>
          );
        }
      },
      {
        accessorKey: "positionLevel",
        header: "职级",
        size: 74,
        meta: { className: "px-1.5" },
        cell: ({ row }) =>
          row.original.positionLevel ? (
            <StatusBadge tone="primary" className="whitespace-nowrap px-1.5 text-[11px]">{row.original.positionLevel}</StatusBadge>
          ) : (
            <span className="text-xs text-fg-muted">-</span>
          )
      },
      {
        id: "headcount",
        header: "在岗",
        size: 72,
        meta: { align: "center", className: "px-1.5" },
        cell: ({ row }) => {
          const count = positionEmployeeCounts.get(row.original.id) ?? row.original.employeeCount ?? 0;
          return (
            <StatusBadge tone={count > 0 ? "success" : "neutral"} className="whitespace-nowrap px-1.5 text-[11px]">
              {count} 人
            </StatusBadge>
          );
        }
      },
      {
        accessorKey: "sortNo",
        header: "排序",
        size: 52,
        meta: { align: "center", className: "px-1.5" },
        cell: ({ row }) => <span className="tabular-nums text-xs text-fg-muted">{row.original.sortNo}</span>
      },
      {
        accessorKey: "status",
        header: "状态",
        size: 66,
        meta: { align: "center", className: "px-1.5" },
        cell: ({ row }) => {
          const meta = getEnabledStatusMeta(row.original.status);
          return (
            <StatusBadge tone={meta.tone} dot className="whitespace-nowrap px-1.5 text-[11px]">
              {meta.label}
            </StatusBadge>
          );
        }
      },
      {
        accessorKey: "remark",
        header: "职责备注",
        size: 132,
        meta: { className: "px-2" },
        cell: ({ row }) => (
          <span className="block max-w-[122px] truncate text-xs text-fg-muted" title={row.original.remark}>
            {row.original.remark || "-"}
          </span>
        )
      },
      {
        id: "actions",
        header: "操作",
        size: 92,
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right", className: "px-1.5" },
        cell: ({ row }) => {
          const pos = row.original;
          const enabled = pos.status === "ENABLED";
          return (
            <div className="inline-flex items-center justify-end gap-0.5 whitespace-nowrap">
              {canWrite && (
                <Button variant="ghost" size="xs" className="px-1.5 text-[11.5px]" onClick={() => openPositionEdit(pos)}>
                  编辑
                </Button>
              )}
              {canLifecycle && (
                <Button
                  variant="ghost"
                  size="xs"
                  className={cn("px-1.5 text-[11.5px]", enabled ? "text-danger hover:text-danger" : "text-success hover:text-success")}
                  onClick={() => requestTogglePositionStatus(pos)}
                >
                  {enabled ? "停用" : "启用"}
                </Button>
              )}
              {!canWrite && !canLifecycle && <span className="text-xs text-fg-muted">只读</span>}
            </div>
          );
        }
      }
    ],
    [canLifecycle, canWrite, positionEmployeeCounts, openPositionEdit, requestTogglePositionStatus]
  );

  const subOrgColumns = useMemo<ColumnDef<IamDepartmentRow, unknown>[]>(
    () => [
      {
        accessorKey: "deptName",
        header: "下级组织名称",
        size: 152,
        meta: { className: "px-2" },
        cell: ({ row }) => {
          const dept = row.original;
          const depth = findDeptDepth(deptTree, dept.id);
          const hierarchy = resolveDeptHierarchy(dept, depth);
          return (
            <button
              type="button"
              onClick={() => setSelectedDeptId(dept.id)}
              className="inline-flex max-w-[144px] items-center gap-1.5 text-left group cursor-pointer"
              title={dept.deptName}
            >
              <Layers className="h-3.5 w-3.5 text-brand shrink-0" />
              <span className="truncate font-medium text-fg group-hover:text-brand-text">
                {dept.deptName}
              </span>
              <StatusBadge tone={hierarchy.tone} className="shrink-0 px-1 py-0 text-[10px]">
                {hierarchy.label}
              </StatusBadge>
            </button>
          );
        }
      },
      {
        accessorKey: "deptCode",
        header: "组织编码",
        size: 112,
        meta: { className: "px-2" },
        cell: ({ row }) => (
          <span
            className="block max-w-[100px] truncate font-mono text-[11.5px] text-fg-secondary"
            title={row.original.deptCode}
          >
            {row.original.deptCode}
          </span>
        )
      },
      {
        id: "leader",
        header: "负责人",
        size: 92,
        meta: { className: "px-2" },
        cell: ({ row }) => {
          const dept = row.original;
          const label =
            dept.leaderName ||
            (dept.leaderUserId ? userMapById.get(dept.leaderUserId) : undefined) ||
            "未指定";
          return (
            <span className="block max-w-[82px] truncate text-xs text-fg-secondary" title={label}>
              {label}
            </span>
          );
        }
      },
      {
        id: "headcount",
        header: "编制人数",
        size: 98,
        meta: { align: "center", className: "px-1.5" },
        cell: ({ row }) => {
          const direct = directMemberCountMap.get(row.original.id) ?? 0;
          const subIds = collectSubtreeDeptIds(departments, row.original.id);
          const total = employees.filter((e) => subIds.has(e.deptId)).length;
          return (
            <span className="whitespace-nowrap text-[11.5px] tabular-nums text-fg-secondary">
              {direct}直属/{total}总
            </span>
          );
        }
      },
      {
        accessorKey: "sortNo",
        header: "排序",
        size: 50,
        meta: { align: "center", className: "px-1.5" },
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-fg-muted">{row.original.sortNo}</span>
        )
      },
      {
        accessorKey: "status",
        header: "状态",
        size: 64,
        meta: { align: "center", className: "px-1.5" },
        cell: ({ row }) => {
          const meta = getEnabledStatusMeta(row.original.status);
          return (
            <StatusBadge tone={meta.tone} dot className="whitespace-nowrap px-1.5 text-[11px]">
              {meta.label}
            </StatusBadge>
          );
        }
      },
      {
        id: "actions",
        header: "操作",
        size: 154,
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right", className: "px-1.5" },
        cell: ({ row }) => {
          const dept = row.original;
          const enabled = dept.status === "ENABLED";
          return (
            <div className="inline-flex items-center justify-end gap-0 whitespace-nowrap">
              <Button variant="ghost" size="xs" className="px-1 text-[11.5px]" onClick={() => setSelectedDeptId(dept.id)}>
                进入
              </Button>
              {canWrite && (
                <>
                  <Button variant="ghost" size="xs" className="px-1 text-[11.5px]" onClick={() => openDeptCreate(dept.id)}>
                    加下级
                  </Button>
                  <Button variant="ghost" size="xs" className="px-1 text-[11.5px]" onClick={() => openDeptEdit(dept)}>
                    编辑
                  </Button>
                </>
              )}
              {canLifecycle && (
                <Button
                  variant="ghost"
                  size="xs"
                  className={cn("px-1 text-[11.5px]", enabled ? "text-danger hover:text-danger" : "text-success hover:text-success")}
                  onClick={() => requestToggleDeptStatus(dept)}
                >
                  {enabled ? "停用" : "启用"}
                </Button>
              )}
            </div>
          );
        }
      }
    ],
    [canLifecycle, canWrite, deptTree, userMapById, directMemberCountMap, departments, employees, openDeptCreate, openDeptEdit, requestToggleDeptStatus]
  );

  const activeLeaderLabel = useMemo(() => {
    if (!activeDept) return "未指定";
    if (activeDept.leaderName) return activeDept.leaderName;
    if (activeDept.leaderUserId) {
      return userMapById.get(activeDept.leaderUserId) ?? `用户 #${activeDept.leaderUserId}`;
    }
    return "暂未指定";
  }, [activeDept, userMapById]);

  return (
    <div className="space-y-4">
      {loadError && (
        <InlineAlert tone="danger" title="加载组织与人员主数据失败">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{extractApiErrorMessage(loadError, "请检查网络连接或账号权限后重试")}</span>
            <Button variant="outline" size="xs" onClick={() => void refreshAll()}>
              重新加载
            </Button>
          </div>
        </InlineAlert>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)] items-start">
        {/* Left Interactive Multi-Level Org Tree */}
        <OrgTreeSidebar
          tree={deptTree}
          totalCount={departments.length}
          selectedDeptId={activeDept?.id ?? null}
          loading={isLoading}
          onSelectDept={setSelectedDeptId}
          onCreateDept={openDeptCreate}
        />

        {/* Right Detail Card + 3 Sub-Tabs */}
        <div className="min-w-0 space-y-4">
          {activeDept ? (
            <SurfaceCard padding="md" className="space-y-4">
              {/* Top Metadata Header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="text-xs text-fg-muted truncate">
                    {activeDept.deptFullName || activeDept.deptName}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold tracking-tight text-fg">
                      {activeDept.deptName}
                    </h2>
                    {activeDeptHierarchy && (
                      <StatusBadge tone={activeDeptHierarchy.tone}>
                        {activeDeptHierarchy.label}
                      </StatusBadge>
                    )}
                    <button
                      type="button"
                      title="点击复制组织编码"
                      onClick={() => copyToClipboard(activeDept.deptCode, "组织编码")}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-line bg-surface-subtle px-2 py-0.5 font-mono text-xs text-fg-secondary hover:border-brand-border hover:text-brand-text cursor-pointer"
                    >
                      <span className="whitespace-nowrap">{activeDept.deptCode}</span>
                      <Copy className="h-3 w-3 shrink-0 opacity-60" />
                    </button>
                    <StatusBadge
                      tone={getEnabledStatusMeta(activeDept.status).tone}
                      dot
                    >
                      {getEnabledStatusMeta(activeDept.status).label}
                    </StatusBadge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canWrite && (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => openEmployeeCreate(activeDept.id)}
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        员工入职
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openDeptCreate(activeDept.id)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        新增子部门
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openDeptEdit(activeDept)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        编辑
                      </Button>
                    </>
                  )}
                  {canLifecycle && (
                    <Button
                      variant={activeDept.status === "ENABLED" ? "dangerOutline" : "soft"}
                      size="sm"
                      loading={deptStatusMut.isPending}
                      onClick={() => requestToggleDeptStatus(activeDept)}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {activeDept.status === "ENABLED" ? "停用" : "启用"}
                    </Button>
                  )}
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-line-subtle bg-surface-subtle/75 p-3 sm:grid-cols-4">
                <div>
                  <div className="text-[11.5px] text-fg-muted">部门负责人</div>
                  <div className="mt-0.5 text-[13px] font-medium text-fg truncate">
                    {activeLeaderLabel}
                  </div>
                </div>
                <div>
                  <div className="text-[11.5px] text-fg-muted">直属在岗成员</div>
                  <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-fg">
                    {directMemberCountMap.get(activeDept.id) ?? 0} 人
                    <span className="ml-1 text-xs font-normal text-fg-muted">
                      (含下级 {activeSubtreeTotalMembers} 人)
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[11.5px] text-fg-muted">直接下级组织</div>
                  <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-fg">
                    {allDirectChildCount} 个
                  </div>
                </div>
                <div>
                  <div className="text-[11.5px] text-fg-muted">排序与备注</div>
                  <div className="mt-0.5 text-[13px] text-fg-secondary truncate" title={activeDept.remark}>
                    #{activeDept.sortNo} · {activeDept.remark || "无备注"}
                  </div>
                </div>
              </div>
            </SurfaceCard>
          ) : (
            <SurfaceCard padding="lg">
              <EmptyState
                title="尚未选择或创建组织"
                description="请从左侧组织树选择一个节点，或直接新建集团 / 公司根组织开始维护人岗编制。"
                icon={<Building2 className="h-5 w-5" />}
                action={
                  canWrite ? (
                    <Button variant="primary" size="sm" onClick={() => openDeptCreate(0)}>
                      <Plus className="h-3.5 w-3.5" />
                      新建根组织
                    </Button>
                  ) : undefined
                }
              />
            </SurfaceCard>
          )}

          {/* 3 Sub-Tabs Workspace Card */}
          <SurfaceCard padding="md" className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-3">
              <SegmentedTabs<DetailSubTab>
                size="sm"
                value={detailTab}
                onChange={setDetailTab}
                options={[
                  { value: "members", label: "在岗成员", badge: scopedEmployees.length },
                  { value: "positions", label: "岗位体系", badge: positions.length },
                  { value: "sub-orgs", label: "下级组织", badge: allDirectChildCount }
                ]}
              />

              {detailTab === "members" && (
                <Switch
                  checked={includeSubDepts}
                  onCheckedChange={setIncludeSubDepts}
                  label="包含下级部门成员"
                />
              )}
            </div>

            {detailTab === "members" && (
              <ProDataTable<IamEmployeeRow>
                tableId="org-center-members"
                data={filteredMembers}
                columns={memberColumns}
                loading={isLoading}
                emptyText={
                  activeDept
                    ? `「${activeDept.deptName}」${includeSubDepts ? "及下级部门" : ""}暂无匹配成员`
                    : "暂无员工记录"
                }
                searchValue={memberSearch}
                onSearchChange={setMemberSearch}
                searchPlaceholder="搜索姓名、工号、手机或邮箱..."
                toolbarLeft={
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      size="sm"
                      className="w-32"
                      value={memberStatusFilter}
                      onValueChange={setMemberStatusFilter}
                      options={[
                        { label: "全部在职状态", value: "ALL" },
                        { label: "在职", value: "ACTIVE" },
                        { label: "待入职", value: "ONBOARDING" },
                        { label: "离职流程中", value: "OFFBOARDING" },
                        { label: "已停用", value: "INACTIVE" }
                      ]}
                    />
                    <Select
                      size="sm"
                      className="w-32"
                      value={memberAccountFilter}
                      onValueChange={setMemberAccountFilter}
                      options={[
                        { label: "全部账号状态", value: "ALL" },
                        { label: "已开通账号", value: "BOUND" },
                        { label: "未开通账号", value: "UNBOUND" }
                      ]}
                    />
                  </div>
                }
                toolbarRight={
                  canWrite ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openEmployeeCreate(activeDept?.id ?? 0)}
                    >
                      <Users className="h-3.5 w-3.5" />
                      新增成员
                    </Button>
                  ) : undefined
                }
              />
            )}

            {detailTab === "positions" && (
              <ProDataTable<IamPositionRow>
                tableId="org-center-positions"
                data={filteredPositions}
                columns={positionColumns}
                loading={isLoading}
                emptyText="暂无岗位体系记录"
                searchValue={posSearch}
                onSearchChange={setPosSearch}
                searchPlaceholder="搜索岗位名称、编码或职级..."
                toolbarLeft={
                  <Select
                    size="sm"
                    className="w-28"
                    value={posStatusFilter}
                    onValueChange={setPosStatusFilter}
                    options={[
                      { label: "全部状态", value: "ALL" },
                      { label: "启用", value: "ENABLED" },
                      { label: "停用", value: "DISABLED" }
                    ]}
                  />
                }
                toolbarRight={
                  canWrite ? (
                    <Button variant="primary" size="sm" onClick={openPositionCreate}>
                      <Plus className="h-3.5 w-3.5" />
                      新建岗位
                    </Button>
                  ) : undefined
                }
              />
            )}

            {detailTab === "sub-orgs" && (
              <ProDataTable<IamDepartmentRow>
                tableId="org-center-sub-orgs"
                data={directChildDepts}
                columns={subOrgColumns}
                loading={isLoading}
                emptyText={
                  activeDept
                    ? `「${activeDept.deptName}」下暂无直接下级组织`
                    : "请先在左侧选择组织节点"
                }
                searchValue={subOrgSearch}
                onSearchChange={setSubOrgSearch}
                searchPlaceholder="搜索直接下级组织名称或编码..."
                toolbarRight={
                  activeDept && canWrite ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openDeptCreate(activeDept.id)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新增直接下级
                    </Button>
                  ) : undefined
                }
              />
            )}
          </SurfaceCard>
        </div>
      </div>

      {/* Modals & Drawers */}
      <DepartmentFormModal
        open={deptModal.open}
        onOpenChange={(open) => setDeptModal((prev) => ({ ...prev, open }))}
        mode={deptModal.mode}
        initialDept={deptModal.target}
        defaultParentId={deptModal.defaultParentId}
        departments={departments}
        users={users}
        nextSortNo={(departments.length + 1) * 10}
        submitting={deptSaveMut.isPending}
        onSubmit={(values) => deptSaveMut.mutate(values)}
      />

      <PositionFormModal
        open={posModal.open}
        onOpenChange={(open) => setPosModal((prev) => ({ ...prev, open }))}
        mode={posModal.mode}
        initialPosition={posModal.target}
        nextSortNo={(positions.length + 1) * 10}
        submitting={posSaveMut.isPending}
        onSubmit={(values) => posSaveMut.mutate(values)}
      />

      <EmployeeFormModal
        open={empModal.open}
        onOpenChange={(open) => setEmpModal((prev) => ({ ...prev, open }))}
        mode={empModal.mode}
        initialEmployee={empModal.target}
        defaultDeptId={empModal.defaultDeptId || activeDept?.id || 0}
        departments={departments}
        positions={positions}
        roles={roles}
        nextEmployeeNo={nextEmployeeNo}
        submitting={empSaveMut.isPending}
        onSubmit={(values) => empSaveMut.mutate(values)}
      />

      <EmployeeTransferModal
        open={Boolean(transferTarget)}
        onOpenChange={(open) => {
          if (!open) setTransferTarget(null);
        }}
        employee={transferTarget}
        departments={departments}
        positions={positions}
        submitting={empTransferMut.isPending}
        onSubmit={(values) => {
          if (!transferTarget) return;
          empTransferMut.mutate({ id: transferTarget.id, values });
        }}
      />

      <ProvisionAccountModal
        open={Boolean(provisionTarget)}
        onOpenChange={(open) => {
          if (!open) setProvisionTarget(null);
        }}
        employee={provisionTarget}
        roles={roles}
        submitting={provisionAccountMut.isPending}
        onSubmit={(values) => {
          if (!provisionTarget) return;
          provisionAccountMut.mutate({ employee: provisionTarget, values });
        }}
      />

      <EmployeeDetailDrawer
        open={Boolean(syncedDrawerEmployee)}
        onOpenChange={(open) => {
          if (!open) setDrawerEmployee(null);
        }}
        employee={syncedDrawerEmployee}
        boundUsers={
          syncedDrawerEmployee ? (boundUsersByEmpId.get(syncedDrawerEmployee.id) ?? []) : []
        }
        onEdit={(emp) => {
          setDrawerEmployee(null);
          openEmployeeEdit(emp);
        }}
        onTransfer={(emp) => {
          setDrawerEmployee(null);
          setTransferTarget(emp);
        }}
        onProvisionAccount={(emp) => {
          setDrawerEmployee(null);
          setProvisionTarget(emp);
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
        }}
        title={confirmState?.title ?? ""}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        loading={
          deptStatusMut.isPending || posStatusMut.isPending || empStatusMut.isPending
        }
        onConfirm={async () => {
          if (confirmState) {
            await confirmState.onConfirm();
          }
        }}
      />
    </div>
  );
}
