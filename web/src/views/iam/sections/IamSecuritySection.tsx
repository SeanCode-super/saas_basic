import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { KeyRound, Lock, Pencil, Plus, Save, ShieldCheck } from "lucide-react";
import {
  createIamLoginPolicy,
  createIamPasswordPolicy,
  fetchIamLoginPolicies,
  fetchIamPasswordPolicies,
  fetchSecurityBaseline,
  saveSecurityBaseline,
  updateIamLoginPolicy,
  updateIamLoginPolicyStatus,
  updateIamPasswordPolicy,
  updateIamPasswordPolicyStatus,
  type IamLoginPolicyRow,
  type IamPasswordPolicyRow
} from "@saas-basics/core-sdk/api/iam";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  Input,
  ModalDialog,
  ProDataTable,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard,
  Switch
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { useTenantStore } from "@/stores/tenant";
import {
  iamQueryKeys,
  summarizeLoginChannels,
  summarizePasswordRules,
  type SecuritySubTab
} from "../iamMeta";

export function IamSecuritySection({ defaultSubTab = "baseline" }: { defaultSubTab?: SecuritySubTab }) {
  const qc = useQueryClient();
  const tenantId = useTenantStore((s) => s.currentTenant.id) || 1;
  const canWrite = useAuthStore((s) => s.hasPermission("iam:login-policy:write"));

  const [subTab, setSubTab] = useState<SecuritySubTab>(defaultSubTab);

  useEffect(() => {
    setSubTab(defaultSubTab);
  }, [defaultSubTab]);

  // Baseline query & state
  const baselineQuery = useQuery({
    queryKey: iamQueryKeys.securityBaseline(),
    queryFn: fetchSecurityBaseline
  });

  const [baseline, setBaseline] = useState({
    minLength: 8,
    maxLength: 32,
    requireUppercase: true,
    requireLowercase: true,
    requireNumber: true,
    requireSpecial: false,
    passwordHistory: 3,
    sessionTimeoutMinutes: 480,
    forceMfa: false,
    maxFailedCount: 5,
    lockMinutes: 15
  });

  useEffect(() => {
    if (baselineQuery.data) {
      setBaseline(baselineQuery.data);
    }
  }, [baselineQuery.data]);

  const loginPoliciesQuery = useQuery({
    queryKey: iamQueryKeys.loginPolicies(),
    queryFn: fetchIamLoginPolicies
  });
  const passwordPoliciesQuery = useQuery({
    queryKey: iamQueryKeys.passwordPolicies(),
    queryFn: fetchIamPasswordPolicies
  });

  // Login policy modal
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [editingLogin, setEditingLogin] = useState<IamLoginPolicyRow | null>(null);
  const [loginForm, setLoginForm] = useState({
    policyCode: "",
    policyName: "",
    allowPasswordLogin: true,
    allowSmsLogin: false,
    allowEmailLogin: false,
    allowSocialLogin: false,
    forceMfa: false,
    sessionTimeoutMinutes: 480,
    maxFailedCount: 5,
    lockMinutes: 15,
    deviceTrustDays: 7,
    status: "ENABLED",
    remark: ""
  });

  // Password policy modal
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [editingPwd, setEditingPwd] = useState<IamPasswordPolicyRow | null>(null);
  const [pwdForm, setPwdForm] = useState({
    policyCode: "",
    policyName: "",
    minLength: 8,
    maxLength: 32,
    requireUppercase: true,
    requireLowercase: true,
    requireNumber: true,
    requireSpecial: false,
    passwordHistoryLimit: 3,
    passwordExpireDays: 90,
    tempPasswordExpireHours: 24,
    status: "ENABLED",
    remark: ""
  });

  const saveBaselineMut = useMutation({
    mutationFn: () => saveSecurityBaseline(baseline),
    onSuccess: () => {
      toast.success("企业安全基线已保存并生效");
      void qc.invalidateQueries({ queryKey: iamQueryKeys.securityBaseline() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存安全基线失败"))
  });

  const saveLoginMut = useMutation({
    mutationFn: () => {
      const payload = { tenantId, ...loginForm };
      return editingLogin ? updateIamLoginPolicy(editingLogin.id, payload) : createIamLoginPolicy(payload);
    },
    onSuccess: () => {
      toast.success(editingLogin ? "登录策略已更新" : "登录策略已创建");
      setLoginModalOpen(false);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.loginPolicies() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存登录策略失败"))
  });

  const toggleLoginMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      updateIamLoginPolicyStatus(id, { status }),
    onSuccess: () => {
      toast.success("登录策略状态已切换");
      void qc.invalidateQueries({ queryKey: iamQueryKeys.loginPolicies() });
    }
  });

  const savePwdMut = useMutation({
    mutationFn: () => {
      const payload = { tenantId, ...pwdForm };
      return editingPwd ? updateIamPasswordPolicy(editingPwd.id, payload) : createIamPasswordPolicy(payload);
    },
    onSuccess: () => {
      toast.success(editingPwd ? "密码策略已更新" : "密码策略已创建");
      setPwdModalOpen(false);
      void qc.invalidateQueries({ queryKey: iamQueryKeys.passwordPolicies() });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存密码策略失败"))
  });

  const togglePwdMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      updateIamPasswordPolicyStatus(id, { status }),
    onSuccess: () => {
      toast.success("密码策略状态已切换");
      void qc.invalidateQueries({ queryKey: iamQueryKeys.passwordPolicies() });
    }
  });

  const loginCols: ColumnDef<IamLoginPolicyRow, unknown>[] = [
    {
      accessorKey: "policyName",
      header: "策略名称",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.policyName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.policyCode}</div>
        </div>
      )
    },
    {
      id: "channels",
      header: "允许登录方式",
      size: 160,
      cell: ({ row }) => <span className="text-xs text-fg-secondary">{summarizeLoginChannels(row.original)}</span>
    },
    {
      id: "mfa",
      header: "强制 MFA",
      size: 96,
      meta: { align: "center" },
      cell: ({ row }) => (
        <StatusBadge tone={row.original.forceMfa ? "warning" : "neutral"}>
          {row.original.forceMfa ? "强制开启" : "可选"}
        </StatusBadge>
      )
    },
    {
      id: "lockout",
      header: "防爆破 / 会话",
      size: 170,
      cell: ({ row }) => (
        <span className="text-xs tabular-nums text-fg-secondary">
          失败 {row.original.maxFailedCount} 次锁 {row.original.lockMinutes}m · {row.original.sessionTimeoutMinutes}m
        </span>
      )
    },
    {
      id: "status",
      header: "状态",
      size: 80,
      meta: { align: "center" },
      cell: ({ row }) => (
        <Switch
          checked={row.original.status === "ENABLED"}
          disabled={!canWrite || toggleLoginMut.isPending}
          onCheckedChange={(v) =>
            toggleLoginMut.mutate({ id: row.original.id, status: v ? "ENABLED" : "DISABLED" })
          }
        />
      )
    },
    {
      id: "actions",
      header: "操作",
      size: 80,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setEditingLogin(row.original);
              setLoginForm({
                policyCode: row.original.policyCode,
                policyName: row.original.policyName,
                allowPasswordLogin: row.original.allowPasswordLogin,
                allowSmsLogin: row.original.allowSmsLogin,
                allowEmailLogin: row.original.allowEmailLogin,
                allowSocialLogin: row.original.allowSocialLogin,
                forceMfa: row.original.forceMfa,
                sessionTimeoutMinutes: row.original.sessionTimeoutMinutes,
                maxFailedCount: row.original.maxFailedCount,
                lockMinutes: row.original.lockMinutes,
                deviceTrustDays: row.original.deviceTrustDays,
                status: row.original.status,
                remark: row.original.remark || ""
              });
              setLoginModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
        ) : null
    }
  ];

  const pwdCols: ColumnDef<IamPasswordPolicyRow, unknown>[] = [
    {
      accessorKey: "policyName",
      header: "策略名称",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.policyName}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.policyCode}</div>
        </div>
      )
    },
    {
      id: "rules",
      header: "复杂度规则",
      cell: ({ row }) => <span className="text-xs text-fg-secondary">{summarizePasswordRules(row.original)}</span>
    },
    {
      id: "lifecycle",
      header: "有效期 / 历史防重",
      size: 160,
      cell: ({ row }) => (
        <span className="text-xs tabular-nums text-fg-secondary">
          {row.original.passwordExpireDays} 天过期 · 禁复用前 {row.original.passwordHistoryLimit} 次
        </span>
      )
    },
    {
      id: "status",
      header: "状态",
      size: 80,
      meta: { align: "center" },
      cell: ({ row }) => (
        <Switch
          checked={row.original.status === "ENABLED"}
          disabled={!canWrite || togglePwdMut.isPending}
          onCheckedChange={(v) =>
            togglePwdMut.mutate({ id: row.original.id, status: v ? "ENABLED" : "DISABLED" })
          }
        />
      )
    },
    {
      id: "actions",
      header: "操作",
      size: 80,
      meta: { align: "right" },
      cell: ({ row }) =>
        canWrite ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setEditingPwd(row.original);
              setPwdForm({
                policyCode: row.original.policyCode,
                policyName: row.original.policyName,
                minLength: row.original.minLength,
                maxLength: row.original.maxLength,
                requireUppercase: row.original.requireUppercase,
                requireLowercase: row.original.requireLowercase,
                requireNumber: row.original.requireNumber,
                requireSpecial: row.original.requireSpecial,
                passwordHistoryLimit: row.original.passwordHistoryLimit,
                passwordExpireDays: row.original.passwordExpireDays,
                tempPasswordExpireHours: row.original.tempPasswordExpireHours,
                status: row.original.status,
                remark: row.original.remark || ""
              });
              setPwdModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
        ) : null
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: "baseline", label: "安全基线总控" },
            { value: "login", label: "登录风控策略", badge: loginPoliciesQuery.data?.length ?? 0 },
            { value: "password", label: "密码强度策略", badge: passwordPoliciesQuery.data?.length ?? 0 }
          ]}
        />
        {canWrite && subTab === "login" && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setEditingLogin(null);
              setLoginForm({
                policyCode: "",
                policyName: "",
                allowPasswordLogin: true,
                allowSmsLogin: false,
                allowEmailLogin: false,
                allowSocialLogin: false,
                forceMfa: false,
                sessionTimeoutMinutes: 480,
                maxFailedCount: 5,
                lockMinutes: 15,
                deviceTrustDays: 7,
                status: "ENABLED",
                remark: ""
              });
              setLoginModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            新建登录策略
          </Button>
        )}
        {canWrite && subTab === "password" && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setEditingPwd(null);
              setPwdForm({
                policyCode: "",
                policyName: "",
                minLength: 8,
                maxLength: 32,
                requireUppercase: true,
                requireLowercase: true,
                requireNumber: true,
                requireSpecial: false,
                passwordHistoryLimit: 3,
                passwordExpireDays: 90,
                tempPasswordExpireHours: 24,
                status: "ENABLED",
                remark: ""
              });
              setPwdModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            新建密码策略
          </Button>
        )}
      </div>

      {subTab === "baseline" && (
        <SurfaceCard className="flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <ShieldCheck className="h-4 w-4 text-brand" />
              租户全局账号与登录安全基线
            </div>
            {canWrite && (
              <Button variant="primary" size="sm" loading={saveBaselineMut.isPending} onClick={() => saveBaselineMut.mutate()}>
                <Save className="h-3.5 w-3.5" />
                保存安全基线
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">密码最小长度</label>
              <Input
                type="number"
                min={6}
                max={32}
                value={baseline.minLength}
                onChange={(e) => setBaseline({ ...baseline, minLength: Number(e.target.value) || 8 })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">历史防复用次数</label>
              <Input
                type="number"
                min={0}
                max={20}
                value={baseline.passwordHistory}
                onChange={(e) => setBaseline({ ...baseline, passwordHistory: Number(e.target.value) || 0 })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">会话超时（分钟）</label>
              <Input
                type="number"
                min={15}
                max={43200}
                value={baseline.sessionTimeoutMinutes}
                onChange={(e) => setBaseline({ ...baseline, sessionTimeoutMinutes: Number(e.target.value) || 480 })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">连续失败锁定阈值（次）</label>
              <Input
                type="number"
                min={3}
                max={20}
                value={baseline.maxFailedCount}
                onChange={(e) => setBaseline({ ...baseline, maxFailedCount: Number(e.target.value) || 5 })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">账号锁定时长（分钟）</label>
              <Input
                type="number"
                min={5}
                max={1440}
                value={baseline.lockMinutes}
                onChange={(e) => setBaseline({ ...baseline, lockMinutes: Number(e.target.value) || 15 })}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 border-t border-line-subtle pt-4">
            <Switch
              checked={baseline.requireUppercase}
              onCheckedChange={(v) => setBaseline({ ...baseline, requireUppercase: v })}
              label="必须包含大写字母"
            />
            <Switch
              checked={baseline.requireLowercase}
              onCheckedChange={(v) => setBaseline({ ...baseline, requireLowercase: v })}
              label="必须包含小写字母"
            />
            <Switch
              checked={baseline.requireNumber}
              onCheckedChange={(v) => setBaseline({ ...baseline, requireNumber: v })}
              label="必须包含数字"
            />
            <Switch
              checked={baseline.requireSpecial}
              onCheckedChange={(v) => setBaseline({ ...baseline, requireSpecial: v })}
              label="必须包含特殊字符"
            />
            <Switch
              checked={baseline.forceMfa}
              onCheckedChange={(v) => setBaseline({ ...baseline, forceMfa: v })}
              label="全员强制开启 TOTP MFA"
            />
          </div>
        </SurfaceCard>
      )}

      {subTab === "login" && (
        <ProDataTable
          tableId="iam-login-policies"
          data={loginPoliciesQuery.data ?? []}
          columns={loginCols}
          loading={loginPoliciesQuery.isLoading}
          enableColumnToggle={false}
          emptyText="暂无登录安全策略"
        />
      )}

      {subTab === "password" && (
        <ProDataTable
          tableId="iam-password-policies"
          data={passwordPoliciesQuery.data ?? []}
          columns={pwdCols}
          loading={passwordPoliciesQuery.isLoading}
          enableColumnToggle={false}
          emptyText="暂无密码规则策略"
        />
      )}

      {/* Login Policy Modal */}
      <ModalDialog
        open={loginModalOpen}
        onOpenChange={setLoginModalOpen}
        title={
          <span className="inline-flex items-center gap-2">
            <Lock className="h-4 w-4 text-brand" />
            {editingLogin ? "编辑登录风控策略" : "新建登录风控策略"}
          </span>
        }
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setLoginModalOpen(false)}>取消</Button>
            <Button
              variant="primary"
              loading={saveLoginMut.isPending}
              onClick={() => {
                if (!loginForm.policyCode.trim() || !loginForm.policyName.trim()) {
                  toast.warning("请填写策略编码与名称");
                  return;
                }
                saveLoginMut.mutate();
              }}
            >
              保存策略
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="策略编码（如 LOGIN_STRICT）"
              value={loginForm.policyCode}
              onChange={(e) => setLoginForm({ ...loginForm, policyCode: e.target.value })}
            />
            <Input
              placeholder="策略名称"
              value={loginForm.policyName}
              onChange={(e) => setLoginForm({ ...loginForm, policyName: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-fg-muted">会话超时(分)</label>
              <Input
                type="number"
                value={loginForm.sessionTimeoutMinutes}
                onChange={(e) => setLoginForm({ ...loginForm, sessionTimeoutMinutes: Number(e.target.value) || 480 })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-fg-muted">失败阈值(次)</label>
              <Input
                type="number"
                value={loginForm.maxFailedCount}
                onChange={(e) => setLoginForm({ ...loginForm, maxFailedCount: Number(e.target.value) || 5 })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-fg-muted">锁定时长(分)</label>
              <Input
                type="number"
                value={loginForm.lockMinutes}
                onChange={(e) => setLoginForm({ ...loginForm, lockMinutes: Number(e.target.value) || 15 })}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-5 pt-2">
            <Switch
              checked={loginForm.allowPasswordLogin}
              onCheckedChange={(v) => setLoginForm({ ...loginForm, allowPasswordLogin: v })}
              label="密码登录"
            />
            <Switch
              checked={loginForm.allowSmsLogin}
              onCheckedChange={(v) => setLoginForm({ ...loginForm, allowSmsLogin: v })}
              label="短信登录"
            />
            <Switch
              checked={loginForm.allowEmailLogin}
              onCheckedChange={(v) => setLoginForm({ ...loginForm, allowEmailLogin: v })}
              label="邮箱登录"
            />
            <Switch
              checked={loginForm.forceMfa}
              onCheckedChange={(v) => setLoginForm({ ...loginForm, forceMfa: v })}
              label="强制 MFA"
            />
          </div>
        </div>
      </ModalDialog>

      {/* Password Policy Modal */}
      <ModalDialog
        open={pwdModalOpen}
        onOpenChange={setPwdModalOpen}
        title={
          <span className="inline-flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-brand" />
            {editingPwd ? "编辑密码规则策略" : "新建密码规则策略"}
          </span>
        }
        maxWidth="540px"
        footer={
          <>
            <Button variant="outline" onClick={() => setPwdModalOpen(false)}>取消</Button>
            <Button
              variant="primary"
              loading={savePwdMut.isPending}
              onClick={() => {
                if (!pwdForm.policyCode.trim() || !pwdForm.policyName.trim()) {
                  toast.warning("请填写策略编码与名称");
                  return;
                }
                savePwdMut.mutate();
              }}
            >
              保存策略
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="策略编码（如 PWD_ENTERPRISE）"
              value={pwdForm.policyCode}
              onChange={(e) => setPwdForm({ ...pwdForm, policyCode: e.target.value })}
            />
            <Input
              placeholder="策略名称"
              value={pwdForm.policyName}
              onChange={(e) => setPwdForm({ ...pwdForm, policyName: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-fg-muted">最小长度</label>
              <Input
                type="number"
                value={pwdForm.minLength}
                onChange={(e) => setPwdForm({ ...pwdForm, minLength: Number(e.target.value) || 8 })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-fg-muted">有效期(天)</label>
              <Input
                type="number"
                value={pwdForm.passwordExpireDays}
                onChange={(e) => setPwdForm({ ...pwdForm, passwordExpireDays: Number(e.target.value) || 90 })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-fg-muted">历史防重(次)</label>
              <Input
                type="number"
                value={pwdForm.passwordHistoryLimit}
                onChange={(e) => setPwdForm({ ...pwdForm, passwordHistoryLimit: Number(e.target.value) || 3 })}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-5 pt-2">
            <Switch
              checked={pwdForm.requireUppercase}
              onCheckedChange={(v) => setPwdForm({ ...pwdForm, requireUppercase: v })}
              label="大写字母"
            />
            <Switch
              checked={pwdForm.requireLowercase}
              onCheckedChange={(v) => setPwdForm({ ...pwdForm, requireLowercase: v })}
              label="小写字母"
            />
            <Switch
              checked={pwdForm.requireNumber}
              onCheckedChange={(v) => setPwdForm({ ...pwdForm, requireNumber: v })}
              label="数字"
            />
            <Switch
              checked={pwdForm.requireSpecial}
              onCheckedChange={(v) => setPwdForm({ ...pwdForm, requireSpecial: v })}
              label="特殊字符"
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
