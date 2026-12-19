import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Briefcase,
  Building2,
  Calendar,
  Check,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
  UserPlus
} from "lucide-react";
import type {
  IamDepartmentRow,
  IamEmployeeRow,
  IamPositionRow,
  IamRoleRow,
  IamUserRow
} from "@saas-basics/core-sdk/api/iam";
import {
  Button,
  InlineAlert,
  Input,
  ModalDialog,
  Select,
  StatusBadge,
  Switch,
  Textarea,
  WorkspaceDrawer,
  cn,
  type SelectOption
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import {
  collectSubtreeDeptIds,
  getEmployeeStatusMeta,
  getEnabledStatusMeta,
  getGenderLabel
} from "../organizationMeta";

export interface DepartmentFormValues {
  parentId: number;
  deptCode: string;
  deptName: string;
  deptFullName: string;
  leaderUserId: number;
  status: string;
  sortNo: number;
  remark: string;
}

export interface PositionFormValues {
  positionCode: string;
  positionName: string;
  positionLevel: string;
  status: string;
  sortNo: number;
  remark: string;
}

export interface EmployeeFormValues {
  employeeNo: string;
  employeeName: string;
  deptId: number;
  positionId: number;
  mobile: string;
  email: string;
  gender: string;
  hireDate: string;
  employeeStatus: string;
  remark: string;
  createAccount: boolean;
  accountUsername: string;
  accountPassword: string;
  accountRoleIds: number[];
}

export interface EmployeeTransferValues {
  deptId: number;
  positionId: number;
  remark: string;
}

export interface ProvisionAccountValues {
  username: string;
  password: string;
  userType: string;
  needResetPassword: boolean;
  roleIds: number[];
}

function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <label className="mb-1.5 block text-xs font-medium text-fg-secondary">
      {label}
      {required && <span className="ml-0.5 text-danger">*</span>}
    </label>
  );
}

/* ==================== 1. Department Create / Edit Modal ==================== */

export interface DepartmentFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  initialDept: IamDepartmentRow | null;
  defaultParentId: number;
  departments: IamDepartmentRow[];
  users: IamUserRow[];
  nextSortNo: number;
  submitting: boolean;
  onSubmit: (values: DepartmentFormValues) => void | Promise<void>;
}

function DepartmentFormBody({
  mode,
  initialDept,
  defaultParentId,
  departments,
  users,
  nextSortNo,
  submitting,
  onClose,
  onSubmit
}: Omit<DepartmentFormModalProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const [parentId, setParentId] = useState<number>(
    mode === "edit" && initialDept ? Number(initialDept.parentId ?? 0) : defaultParentId
  );
  const [deptCode, setDeptCode] = useState<string>(
    mode === "edit" && initialDept ? initialDept.deptCode : ""
  );
  const [deptName, setDeptName] = useState<string>(
    mode === "edit" && initialDept ? initialDept.deptName : ""
  );
  const [leaderUserId, setLeaderUserId] = useState<number>(
    mode === "edit" && initialDept ? Number(initialDept.leaderUserId ?? 0) : 0
  );
  const [status, setStatus] = useState<string>(
    mode === "edit" && initialDept ? initialDept.status : "ENABLED"
  );
  const [sortNo, setSortNo] = useState<string>(
    String(mode === "edit" && initialDept ? initialDept.sortNo : nextSortNo)
  );
  const [remark, setRemark] = useState<string>(
    mode === "edit" && initialDept ? (initialDept.remark ?? "") : ""
  );

  const forbiddenParentIds = useMemo(() => {
    if (mode !== "edit" || !initialDept) return new Set<number>();
    return collectSubtreeDeptIds(departments, initialDept.id);
  }, [mode, initialDept, departments]);

  const parentOptions = useMemo<SelectOption[]>(() => {
    const base: SelectOption[] = [{ label: "顶级根组织（集团 / 公司）", value: "0" }];
    for (const d of departments) {
      if (forbiddenParentIds.has(d.id)) continue;
      base.push({
        label: `${d.deptFullName || d.deptName} (${d.deptCode})`,
        value: String(d.id)
      });
    }
    return base;
  }, [departments, forbiddenParentIds]);

  const leaderOptions = useMemo<SelectOption[]>(() => {
    const base: SelectOption[] = [{ label: "暂未指定负责人", value: "0" }];
    for (const u of users) {
      base.push({
        label: `${u.nickname || u.username} (${u.username})`,
        value: String(u.id)
      });
    }
    return base;
  }, [users]);

  const computedFullName = useMemo(() => {
    const cleanName = deptName.trim();
    if (!cleanName) return mode === "edit" && initialDept ? initialDept.deptFullName : "";
    if (parentId <= 0) return cleanName;
    const parent = departments.find((d) => d.id === parentId);
    if (!parent) return cleanName;
    return `${parent.deptFullName || parent.deptName} / ${cleanName}`;
  }, [deptName, parentId, departments, mode, initialDept]);

  const handleSave = () => {
    const cleanCode = deptCode.trim();
    const cleanName = deptName.trim();
    if (!cleanCode) {
      toast.warning("请输入组织编码");
      return;
    }
    if (!cleanName) {
      toast.warning("请输入组织名称");
      return;
    }
    const parsedSort = Number.parseInt(sortNo, 10);
    void onSubmit({
      parentId,
      deptCode: cleanCode,
      deptName: cleanName,
      deptFullName: computedFullName || cleanName,
      leaderUserId,
      status,
      sortNo: Number.isFinite(parsedSort) && parsedSort >= 0 ? parsedSort : 0,
      remark: remark.trim()
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <FieldLabel label="上级组织" />
          <Select
            value={String(parentId)}
            onValueChange={(v) => setParentId(Number(v))}
            options={parentOptions}
            placeholder="选择上级组织"
          />
        </div>
        <div>
          <FieldLabel label="组织负责人" />
          <Select
            value={String(leaderUserId)}
            onValueChange={(v) => setLeaderUserId(Number(v))}
            options={leaderOptions}
            placeholder="选择负责人"
          />
        </div>
        <div>
          <FieldLabel label="组织编码" required />
          <Input
            value={deptCode}
            onChange={(e) => setDeptCode(e.target.value)}
            placeholder="例如：DEPT_RD 或 CORP_SH"
          />
        </div>
        <div>
          <FieldLabel label="组织名称" required />
          <Input
            value={deptName}
            onChange={(e) => setDeptName(e.target.value)}
            placeholder="例如：技术研发中心 / 华东分公司"
          />
        </div>
        <div>
          <FieldLabel label="排序号" />
          <Input
            type="number"
            min={0}
            value={sortNo}
            onChange={(e) => setSortNo(e.target.value)}
            placeholder="数值越小越靠前"
          />
        </div>
        <div>
          <FieldLabel label="运行状态" />
          <Select
            value={status}
            onValueChange={setStatus}
            options={[
              { label: "启用 (ENABLED)", value: "ENABLED" },
              { label: "停用 (DISABLED)", value: "DISABLED" }
            ]}
          />
        </div>
      </div>

      <div>
        <FieldLabel label="组织全路径预览" />
        <Input
          value={computedFullName || "将根据上级组织与当前名称自动生成"}
          disabled
          className="text-fg-muted"
        />
      </div>

      <div>
        <FieldLabel label="职责说明 / 备注" />
        <Textarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          placeholder="可选：补充该组织单元的职能定位、成本中心或治理说明"
          rows={3}
        />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button variant="primary" loading={submitting} onClick={handleSave}>
          {mode === "create" ? "创建组织" : "保存更改"}
        </Button>
      </div>
    </div>
  );
}

export function DepartmentFormModal(props: DepartmentFormModalProps) {
  const formKey = `${props.mode}-${props.initialDept?.id ?? "new"}-${props.defaultParentId}-${props.open ? "open" : "closed"}`;
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.mode === "create" ? (props.defaultParentId > 0 ? "新建下级子部门" : "新建根组织") : "编辑组织信息"}
      description="维护企业多级组织架构树节点、负责人与状态控制"
      maxWidth="620px"
    >
      {props.open && (
        <DepartmentFormBody
          key={formKey}
          mode={props.mode}
          initialDept={props.initialDept}
          defaultParentId={props.defaultParentId}
          departments={props.departments}
          users={props.users}
          nextSortNo={props.nextSortNo}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}

/* ==================== 2. Position Create / Edit Modal ==================== */

export interface PositionFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  initialPosition: IamPositionRow | null;
  nextSortNo: number;
  submitting: boolean;
  onSubmit: (values: PositionFormValues) => void | Promise<void>;
}

function PositionFormBody({
  mode,
  initialPosition,
  nextSortNo,
  submitting,
  onClose,
  onSubmit
}: Omit<PositionFormModalProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const [positionCode, setPositionCode] = useState(
    mode === "edit" && initialPosition ? initialPosition.positionCode : ""
  );
  const [positionName, setPositionName] = useState(
    mode === "edit" && initialPosition ? initialPosition.positionName : ""
  );
  const [positionLevel, setPositionLevel] = useState(
    mode === "edit" && initialPosition ? (initialPosition.positionLevel ?? "") : ""
  );
  const [status, setStatus] = useState(
    mode === "edit" && initialPosition ? initialPosition.status : "ENABLED"
  );
  const [sortNo, setSortNo] = useState(
    String(mode === "edit" && initialPosition ? initialPosition.sortNo : nextSortNo)
  );
  const [remark, setRemark] = useState(
    mode === "edit" && initialPosition ? (initialPosition.remark ?? "") : ""
  );

  const handleSave = () => {
    const cleanCode = positionCode.trim();
    const cleanName = positionName.trim();
    if (!cleanCode) {
      toast.warning("请输入岗位编码");
      return;
    }
    if (!cleanName) {
      toast.warning("请输入岗位名称");
      return;
    }
    const parsedSort = Number.parseInt(sortNo, 10);
    void onSubmit({
      positionCode: cleanCode,
      positionName: cleanName,
      positionLevel: positionLevel.trim(),
      status,
      sortNo: Number.isFinite(parsedSort) && parsedSort >= 0 ? parsedSort : 0,
      remark: remark.trim()
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <FieldLabel label="岗位编码" required />
          <Input
            value={positionCode}
            onChange={(e) => setPositionCode(e.target.value)}
            placeholder="例如：POS_ARCH 或 POS_PM"
          />
        </div>
        <div>
          <FieldLabel label="岗位名称" required />
          <Input
            value={positionName}
            onChange={(e) => setPositionName(e.target.value)}
            placeholder="例如：首席架构师 / 产品经理"
          />
        </div>
        <div>
          <FieldLabel label="岗位职级" />
          <Input
            value={positionLevel}
            onChange={(e) => setPositionLevel(e.target.value)}
            placeholder="例如：P7 / M3 / L5"
          />
        </div>
        <div>
          <FieldLabel label="排序号" />
          <Input
            type="number"
            min={0}
            value={sortNo}
            onChange={(e) => setSortNo(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <FieldLabel label="岗位状态" />
          <Select
            value={status}
            onValueChange={setStatus}
            options={[
              { label: "启用 (ENABLED)", value: "ENABLED" },
              { label: "停用 (DISABLED)", value: "DISABLED" }
            ]}
          />
        </div>
      </div>

      <div>
        <FieldLabel label="岗位职责与备注" />
        <Textarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          placeholder="可选：填写岗位说明书、任职资格或编制备注"
          rows={3}
        />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button variant="primary" loading={submitting} onClick={handleSave}>
          {mode === "create" ? "创建岗位" : "保存岗位"}
        </Button>
      </div>
    </div>
  );
}

export function PositionFormModal(props: PositionFormModalProps) {
  const formKey = `${props.mode}-${props.initialPosition?.id ?? "new"}-${props.open ? "open" : "closed"}`;
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.mode === "create" ? "新建岗位体系条目" : "编辑岗位信息"}
      description="统一维护企业标准岗位序列与职级体系，用于员工入职与调岗分配"
      maxWidth="540px"
    >
      {props.open && (
        <PositionFormBody
          key={formKey}
          mode={props.mode}
          initialPosition={props.initialPosition}
          nextSortNo={props.nextSortNo}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}

/* ==================== 3. Employee Create (Onboarding) / Edit Modal ==================== */

export interface EmployeeFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  initialEmployee: IamEmployeeRow | null;
  defaultDeptId: number;
  departments: IamDepartmentRow[];
  positions: IamPositionRow[];
  roles: IamRoleRow[];
  nextEmployeeNo: string;
  submitting: boolean;
  onSubmit: (values: EmployeeFormValues) => void | Promise<void>;
}

function EmployeeFormBody({
  mode,
  initialEmployee,
  defaultDeptId,
  departments,
  positions,
  roles,
  nextEmployeeNo,
  submitting,
  onClose,
  onSubmit
}: Omit<EmployeeFormModalProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const fallbackDeptId = defaultDeptId || departments[0]?.id || 0;
  const fallbackPosId = positions[0]?.id || 0;

  const [employeeNo, setEmployeeNo] = useState(
    mode === "edit" && initialEmployee ? initialEmployee.employeeNo : nextEmployeeNo
  );
  const [employeeName, setEmployeeName] = useState(
    mode === "edit" && initialEmployee ? initialEmployee.employeeName : ""
  );
  const [deptId, setDeptId] = useState<number>(
    mode === "edit" && initialEmployee ? initialEmployee.deptId : fallbackDeptId
  );
  const [positionId, setPositionId] = useState<number>(
    mode === "edit" && initialEmployee ? initialEmployee.positionId : fallbackPosId
  );
  const [mobile, setMobile] = useState(
    mode === "edit" && initialEmployee ? (initialEmployee.mobile ?? "") : ""
  );
  const [email, setEmail] = useState(
    mode === "edit" && initialEmployee ? (initialEmployee.email ?? "") : ""
  );
  const [gender, setGender] = useState(
    mode === "edit" && initialEmployee ? (initialEmployee.gender ?? "MALE") : "MALE"
  );
  const [hireDate, setHireDate] = useState(
    mode === "edit" && initialEmployee
      ? (initialEmployee.hireDate ?? "")
      : new Date().toISOString().slice(0, 10)
  );
  const [employeeStatus, setEmployeeStatus] = useState(
    mode === "edit" && initialEmployee ? initialEmployee.employeeStatus : "ACTIVE"
  );
  const [remark, setRemark] = useState(
    mode === "edit" && initialEmployee ? (initialEmployee.remark ?? "") : ""
  );

  // One-click account provisioning fields (create mode)
  const [createAccount, setCreateAccount] = useState(true);
  const [accountUsername, setAccountUsername] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [accountRoleIds, setAccountRoleIds] = useState<number[]>([]);

  const deptOptions = useMemo<SelectOption[]>(
    () =>
      departments.map((d) => ({
        label: `${d.deptFullName || d.deptName} (${d.deptCode})`,
        value: String(d.id)
      })),
    [departments]
  );

  const posOptions = useMemo<SelectOption[]>(
    () =>
      positions.map((p) => ({
        label: `${p.positionName}${p.positionLevel ? ` · ${p.positionLevel}` : ""} (${p.positionCode})`,
        value: String(p.id)
      })),
    [positions]
  );

  const toggleRole = (roleId: number) => {
    setAccountRoleIds((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId]
    );
  };

  const handleSave = () => {
    const cleanNo = employeeNo.trim();
    const cleanName = employeeName.trim();
    if (!cleanNo) {
      toast.warning("请输入员工工号");
      return;
    }
    if (!cleanName) {
      toast.warning("请输入员工姓名");
      return;
    }
    if (!deptId) {
      toast.warning("请选择所属组织部门");
      return;
    }
    if (!positionId) {
      toast.warning("请选择任职岗位");
      return;
    }
    if (mode === "create" && createAccount && !accountPassword.trim()) {
      toast.warning("开启同步开通账号时，请输入初始登录密码");
      return;
    }

    void onSubmit({
      employeeNo: cleanNo,
      employeeName: cleanName,
      deptId,
      positionId,
      mobile: mobile.trim(),
      email: email.trim(),
      gender,
      hireDate: hireDate.trim(),
      employeeStatus,
      remark: remark.trim(),
      createAccount: mode === "create" && createAccount,
      accountUsername: accountUsername.trim() || cleanNo.toLowerCase(),
      accountPassword: accountPassword.trim(),
      accountRoleIds
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <FieldLabel label="员工工号" required />
          <Input
            value={employeeNo}
            onChange={(e) => setEmployeeNo(e.target.value)}
            placeholder="例如：EMP-0001"
          />
        </div>
        <div>
          <FieldLabel label="员工姓名" required />
          <Input
            value={employeeName}
            onChange={(e) => setEmployeeName(e.target.value)}
            placeholder="例如：张明"
          />
        </div>
        <div>
          <FieldLabel label="所属部门" required />
          <Select
            value={deptId ? String(deptId) : undefined}
            onValueChange={(v) => setDeptId(Number(v))}
            options={deptOptions}
            placeholder="选择所属部门"
          />
        </div>
        <div>
          <FieldLabel label="任职岗位" required />
          <Select
            value={positionId ? String(positionId) : undefined}
            onValueChange={(v) => setPositionId(Number(v))}
            options={posOptions}
            placeholder="选择任职岗位"
          />
        </div>
        <div>
          <FieldLabel label="手机号码" />
          <Input
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="例如：13800138000"
          />
        </div>
        <div>
          <FieldLabel label="企业邮箱" />
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="例如：name@company.com"
          />
        </div>
        <div>
          <FieldLabel label="性别" />
          <Select
            value={gender}
            onValueChange={setGender}
            options={[
              { label: "男", value: "MALE" },
              { label: "女", value: "FEMALE" }
            ]}
          />
        </div>
        <div>
          <FieldLabel label="入职日期" />
          <Input
            type="date"
            value={hireDate}
            onChange={(e) => setHireDate(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <FieldLabel label="在职状态" />
          <Select
            value={employeeStatus}
            onValueChange={setEmployeeStatus}
            options={[
              { label: "在职 (ACTIVE)", value: "ACTIVE" },
              { label: "待入职 (ONBOARDING)", value: "ONBOARDING" },
              { label: "离职流程中 (OFFBOARDING)", value: "OFFBOARDING" },
              { label: "停用 (INACTIVE)", value: "INACTIVE" }
            ]}
          />
        </div>
      </div>

      <div>
        <FieldLabel label="档案备注" />
        <Textarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          placeholder="可选：合同性质、汇报线或补充说明"
          rows={2}
        />
      </div>

      {mode === "create" && (
        <div className="rounded-xl border border-brand-border/70 bg-brand-soft/45 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Switch
              checked={createAccount}
              onCheckedChange={setCreateAccount}
              label="入职一表通：同步开通系统登录账号"
            />
            <span className="text-[11.5px] text-fg-muted">
              建档同时完成账号开通与初始角色授权
            </span>
          </div>

          {createAccount && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <FieldLabel label="登录用户名" />
                  <Input
                    value={accountUsername}
                    onChange={(e) => setAccountUsername(e.target.value)}
                    placeholder={`留空默认使用 ${employeeNo.trim().toLowerCase() || "工号小写"}`}
                    autoComplete="off"
                  />
                </div>
                <div>
                  <FieldLabel label="初始登录密码" required />
                  <Input
                    type="password"
                    value={accountPassword}
                    onChange={(e) => setAccountPassword(e.target.value)}
                    placeholder="首次登录将提示重置密码"
                    autoComplete="new-password"
                  />
                </div>
              </div>

              {roles.length > 0 && (
                <div>
                  <FieldLabel label="分配初始业务角色（可多选）" />
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto rounded-lg border border-line bg-surface p-2">
                    {roles.map((role) => {
                      const active = accountRoleIds.includes(role.id);
                      return (
                        <button
                          key={role.id}
                          type="button"
                          onClick={() => toggleRole(role.id)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors cursor-pointer",
                            active
                              ? "border-brand-border bg-brand-soft text-brand-text font-medium"
                              : "border-line bg-surface-subtle text-fg-secondary hover:bg-surface-hover"
                          )}
                        >
                          {active && <Check className="h-3 w-3" />}
                          <span>{role.roleName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button variant="primary" loading={submitting} onClick={handleSave}>
          {mode === "create"
            ? createAccount
              ? "完成入职并开通账号"
              : "保存员工档案"
            : "保存修改"}
        </Button>
      </div>
    </div>
  );
}

export function EmployeeFormModal(props: EmployeeFormModalProps) {
  const formKey = `${props.mode}-${props.initialEmployee?.id ?? "new"}-${props.defaultDeptId}-${props.open ? "open" : "closed"}`;
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.mode === "create" ? "员工入职一表通" : "编辑员工档案"}
      description="维护员工组织归属、任职岗位及系统登录账号开通"
      maxWidth="660px"
    >
      {props.open && (
        <EmployeeFormBody
          key={formKey}
          mode={props.mode}
          initialEmployee={props.initialEmployee}
          defaultDeptId={props.defaultDeptId}
          departments={props.departments}
          positions={props.positions}
          roles={props.roles}
          nextEmployeeNo={props.nextEmployeeNo}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}

/* ==================== 4. Employee Transfer Modal ==================== */

export interface EmployeeTransferModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: IamEmployeeRow | null;
  departments: IamDepartmentRow[];
  positions: IamPositionRow[];
  submitting: boolean;
  onSubmit: (values: EmployeeTransferValues) => void | Promise<void>;
}

function EmployeeTransferBody({
  employee,
  departments,
  positions,
  submitting,
  onClose,
  onSubmit
}: Omit<EmployeeTransferModalProps, "open" | "onOpenChange"> & {
  employee: IamEmployeeRow;
  onClose: () => void;
}) {
  const [deptId, setDeptId] = useState<number>(employee.deptId);
  const [positionId, setPositionId] = useState<number>(employee.positionId);
  const [remark, setRemark] = useState<string>("");

  const deptOptions = useMemo<SelectOption[]>(
    () =>
      departments.map((d) => ({
        label: `${d.deptFullName || d.deptName} (${d.deptCode})`,
        value: String(d.id)
      })),
    [departments]
  );

  const posOptions = useMemo<SelectOption[]>(
    () =>
      positions.map((p) => ({
        label: `${p.positionName}${p.positionLevel ? ` · ${p.positionLevel}` : ""}`,
        value: String(p.id)
      })),
    [positions]
  );

  const handleSave = () => {
    if (!deptId || !positionId) {
      toast.warning("请选择调动后的目标部门与岗位");
      return;
    }
    void onSubmit({ deptId, positionId, remark: remark.trim() });
  };

  return (
    <div className="space-y-4">
      <InlineAlert tone="info" title={`正在办理「${employee.employeeName} (${employee.employeeNo})」的组织异动`}>
        当前归属：{employee.deptFullName || employee.deptName} · {employee.positionName}
      </InlineAlert>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <FieldLabel label="调入目标部门" required />
          <Select
            value={String(deptId)}
            onValueChange={(v) => setDeptId(Number(v))}
            options={deptOptions}
          />
        </div>
        <div>
          <FieldLabel label="调整目标岗位" required />
          <Select
            value={String(positionId)}
            onValueChange={(v) => setPositionId(Number(v))}
            options={posOptions}
          />
        </div>
      </div>

      <div>
        <FieldLabel label="异动原因 / 审批单号" />
        <Textarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          placeholder="例如：Q4 架构调整、晋升转岗或内部活水调动"
          rows={3}
        />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button variant="primary" loading={submitting} onClick={handleSave}>
          确认组织异动
        </Button>
      </div>
    </div>
  );
}

export function EmployeeTransferModal(props: EmployeeTransferModalProps) {
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="员工调岗与组织异动"
      description="调整员工所属部门或任职岗位，同步刷新组织数据权限范围"
      maxWidth="540px"
    >
      {props.open && props.employee && (
        <EmployeeTransferBody
          key={`${props.employee.id}-${props.open ? "open" : "closed"}`}
          employee={props.employee}
          departments={props.departments}
          positions={props.positions}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}

/* ==================== 5. One-Click Account Provisioning Modal ==================== */

export interface ProvisionAccountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: IamEmployeeRow | null;
  roles: IamRoleRow[];
  submitting: boolean;
  onSubmit: (values: ProvisionAccountValues) => void | Promise<void>;
}

function ProvisionAccountBody({
  employee,
  roles,
  submitting,
  onClose,
  onSubmit
}: Omit<ProvisionAccountModalProps, "open" | "onOpenChange"> & {
  employee: IamEmployeeRow;
  onClose: () => void;
}) {
  const defaultUsername = useMemo(() => {
    if (employee.email && employee.email.includes("@")) {
      return employee.email.split("@")[0].toLowerCase();
    }
    return employee.employeeNo.toLowerCase().replace(/[^a-z0-9_.-]/g, "");
  }, [employee]);

  const [username, setUsername] = useState(defaultUsername);
  const [password, setPassword] = useState("");
  const [userType, setUserType] = useState("EMPLOYEE");
  const [needResetPassword, setNeedResetPassword] = useState(true);
  const [roleIds, setRoleIds] = useState<number[]>([]);

  const toggleRole = (id: number) => {
    setRoleIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleSave = () => {
    const cleanUser = username.trim();
    if (!cleanUser) {
      toast.warning("请输入登录用户名");
      return;
    }
    if (!password.trim()) {
      toast.warning("请输入初始登录密码");
      return;
    }
    void onSubmit({
      username: cleanUser,
      password: password.trim(),
      userType,
      needResetPassword,
      roleIds
    });
  };

  return (
    <div className="space-y-4">
      <InlineAlert
        tone="info"
        title={`为员工「${employee.employeeName}」一键开通系统登录账号`}
      >
        工号：{employee.employeeNo} · 部门：{employee.deptFullName || employee.deptName} · 岗位：{employee.positionName}
      </InlineAlert>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <FieldLabel label="登录账号 (username)" required />
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="例如：zhangsan 或 emp_001"
            autoComplete="off"
          />
        </div>
        <div>
          <FieldLabel label="初始登录密码" required />
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="请输入符合密码策略的初始密码"
            autoComplete="new-password"
          />
        </div>
        <div>
          <FieldLabel label="账号类型" />
          <Select
            value={userType}
            onValueChange={setUserType}
            options={[
              { label: "员工账号 (EMPLOYEE)", value: "EMPLOYEE" },
              { label: "租户账号 (TENANT)", value: "TENANT" },
              { label: "外部协作 (EXTERNAL)", value: "EXTERNAL" }
            ]}
          />
        </div>
        <div className="flex items-end pb-1.5">
          <Switch
            checked={needResetPassword}
            onCheckedChange={setNeedResetPassword}
            label="首次登录强制修改密码"
          />
        </div>
      </div>

      {roles.length > 0 && (
        <div>
          <FieldLabel label="同步授予初始角色（可选）" />
          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto rounded-lg border border-line bg-surface-subtle p-2.5">
            {roles.map((role) => {
              const active = roleIds.includes(role.id);
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => toggleRole(role.id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer",
                    active
                      ? "border-brand-border bg-brand-soft text-brand-text font-medium"
                      : "border-line bg-surface text-fg-secondary hover:bg-surface-hover"
                  )}
                >
                  {active && <Check className="h-3 w-3" />}
                  <span>{role.roleName}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button variant="primary" loading={submitting} onClick={handleSave}>
          <KeyRound className="h-3.5 w-3.5" />
          立即开通并绑定
        </Button>
      </div>
    </div>
  );
}

export function ProvisionAccountModal(props: ProvisionAccountModalProps) {
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="一键开通登录账号"
      description="创建 IAM 用户账号、绑定当前员工档案并按需分配业务角色"
      maxWidth="560px"
    >
      {props.open && props.employee && (
        <ProvisionAccountBody
          key={`${props.employee.id}-${props.open ? "open" : "closed"}`}
          employee={props.employee}
          roles={props.roles}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}

/* ==================== 6. Employee 360 Profile Drawer ==================== */

export interface EmployeeDetailDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: IamEmployeeRow | null;
  boundUsers: IamUserRow[];
  onEdit: (emp: IamEmployeeRow) => void;
  onTransfer: (emp: IamEmployeeRow) => void;
  onProvisionAccount: (emp: IamEmployeeRow) => void;
}

export function EmployeeDetailDrawer({
  open,
  onOpenChange,
  employee,
  boundUsers,
  onEdit,
  onTransfer,
  onProvisionAccount
}: EmployeeDetailDrawerProps) {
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
  if (!employee) {
    return (
      <WorkspaceDrawer open={open} onOpenChange={onOpenChange} title="员工档案详情">
        <div />
      </WorkspaceDrawer>
    );
  }

  const statusMeta = getEmployeeStatusMeta(employee.employeeStatus);
  const hasBoundAccount = (employee.boundUserCount ?? 0) > 0 || boundUsers.length > 0;

  return (
    <WorkspaceDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={`${employee.employeeName} · 员工全景档案`}
      subtitle={`${employee.employeeNo} · ${employee.deptFullName || employee.deptName}`}
      width="560px"
      footer={
        canLifecycle || canProvisionAccount || canWrite ? (
          <>
            {canLifecycle && (
              <Button variant="outline" size="sm" onClick={() => onTransfer(employee)}>
                调岗异动
              </Button>
            )}
            {!hasBoundAccount && canProvisionAccount && (
              <Button variant="soft" size="sm" onClick={() => onProvisionAccount(employee)}>
                <UserPlus className="h-3.5 w-3.5" />
                一键开通账号
              </Button>
            )}
            {canWrite && (
              <Button variant="primary" size="sm" onClick={() => onEdit(employee)}>
                编辑档案
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      <div className="space-y-5">
        {/* Hero Card */}
        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-surface-subtle p-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-base font-semibold text-brand-text ring-1 ring-brand-border">
            {employee.employeeName.slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-semibold text-fg">{employee.employeeName}</h3>
              <StatusBadge tone={statusMeta.tone} dot>
                {statusMeta.label}
              </StatusBadge>
              <span className="font-mono text-xs text-fg-muted">{employee.employeeNo}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-secondary">
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-fg-muted" />
                {employee.deptFullName || employee.deptName}
              </span>
              <span className="inline-flex items-center gap-1">
                <Briefcase className="h-3.5 w-3.5 text-fg-muted" />
                {employee.positionName}
              </span>
            </div>
          </div>
        </div>

        {/* Basic Info */}
        <div>
          <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-fg-muted">
            基本档案信息
          </h4>
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface p-3.5 text-[13px]">
            <div>
              <div className="text-[11.5px] text-fg-muted">员工工号</div>
              <div className="mt-0.5 font-mono font-medium text-fg">{employee.employeeNo}</div>
            </div>
            <div>
              <div className="text-[11.5px] text-fg-muted">性别</div>
              <div className="mt-0.5 text-fg">{getGenderLabel(employee.gender)}</div>
            </div>
            <div>
              <div className="flex items-center gap-1 text-[11.5px] text-fg-muted">
                <Phone className="h-3 w-3" />
                联系电话
              </div>
              <div className="mt-0.5 font-mono text-fg">{employee.mobile || "未登记"}</div>
            </div>
            <div>
              <div className="flex items-center gap-1 text-[11.5px] text-fg-muted">
                <Mail className="h-3 w-3" />
                企业邮箱
              </div>
              <div className="mt-0.5 font-mono text-fg truncate">{employee.email || "未登记"}</div>
            </div>
            <div>
              <div className="flex items-center gap-1 text-[11.5px] text-fg-muted">
                <Calendar className="h-3 w-3" />
                入职日期
              </div>
              <div className="mt-0.5 tabular-nums text-fg">{employee.hireDate || "-"}</div>
            </div>
            <div>
              <div className="text-[11.5px] text-fg-muted">归属部门 ID</div>
              <div className="mt-0.5 font-mono text-fg">#{employee.deptId}</div>
            </div>
            <div className="col-span-2">
              <div className="text-[11.5px] text-fg-muted">档案备注</div>
              <div className="mt-0.5 text-fg-secondary">{employee.remark || "暂无备注"}</div>
            </div>
          </div>
        </div>

        {/* Bound System Accounts */}
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-fg-muted">
              关联系统登录账号
            </h4>
            <StatusBadge tone={hasBoundAccount ? "success" : "warning"}>
              {hasBoundAccount
                ? `已绑定 ${Math.max(boundUsers.length, employee.boundUserCount ?? 0)} 个账号`
                : "未开通账号"}
            </StatusBadge>
          </div>

          {boundUsers.length > 0 ? (
            <div className="space-y-2">
              {boundUsers.map((user) => {
                const userStatus = getEnabledStatusMeta(user.status);
                return (
                  <div
                    key={user.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success">
                        <UserCheck className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[13px] font-medium text-fg">
                            {user.username}
                          </span>
                          <span className="text-xs text-fg-muted">{user.nickname}</span>
                        </div>
                        <div className="text-[11.5px] text-fg-muted">
                          编码：{user.userCode} · 类型：{user.userType}
                        </div>
                      </div>
                    </div>
                    <StatusBadge tone={userStatus.tone} dot>
                      {userStatus.label}
                    </StatusBadge>
                  </div>
                );
              })}
            </div>
          ) : hasBoundAccount ? (
            <InlineAlert tone="success" title="该员工已关联系统登录账号">
              当前绑定账号数：{employee.boundUserCount}，可在 IAM 用户中心查看细粒度角色与会话记录。
            </InlineAlert>
          ) : (
            <div className="rounded-xl border border-dashed border-line-strong bg-surface-subtle p-4 text-center">
              <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-fg-muted" />
              <div className="text-[13px] font-medium text-fg">尚未开通系统登录账号</div>
              <p className="mt-1 text-xs text-fg-muted">
                点击下方按钮可直接创建 IAM 登录账号并绑定至该员工档案。
              </p>
              {canProvisionAccount && (
                <Button
                  variant="primary"
                  size="xs"
                  className="mt-3"
                  onClick={() => onProvisionAccount(employee)}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  一键开通账号
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </WorkspaceDrawer>
  );
}
