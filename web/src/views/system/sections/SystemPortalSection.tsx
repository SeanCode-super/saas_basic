import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Globe, MonitorSmartphone, Plus, Save, ShieldCheck } from "lucide-react";
import {
  createPortalClient,
  fetchPortalClients,
  fetchPortalTerminals,
  updatePortalClient,
  type PortalClientRow
} from "@saas-basics/core-sdk/api/portal";
import {
  fetchSecurityBaseline,
  saveSecurityBaseline,
  type SecurityBaselineSavePayload
} from "@saas-basics/core-sdk/api/iam";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  Input,
  ModalDialog,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard,
  Switch
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";

export function SystemPortalSection() {
  const qc = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission("system:config:write"));
  const canWriteBaseline = useAuthStore(
    (s) =>
      s.hasPermission("system:config:write") ||
      s.hasPermission("iam:password-policy:write") ||
      s.hasPermission("iam:login-policy:write")
  );
  const [subTab, setSubTab] = useState<"clients" | "terminals" | "baseline">("clients");
  const [clientDialogOpen, setClientDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<PortalClientRow | null>(null);
  const [clientForm, setClientForm] = useState({
    clientId: "",
    clientName: "",
    portalTitle: "天枢协同云平台",
    welcomeTitle: "欢迎登录天枢协同云平台",
    welcomeText: "企业级多租户数字化中台底座",
    themeCode: "standard",
    backgroundColor: "#0b1220",
    filingInfo: "",
    captchaMode: "SMART",
    status: "ENABLED"
  });

  const [baseline, setBaseline] = useState<SecurityBaselineSavePayload>({
    minLength: 8,
    maxLength: 32,
    requireUppercase: true,
    requireLowercase: true,
    requireNumber: true,
    requireSpecial: false,
    passwordHistory: 3,
    sessionTimeoutMinutes: 120,
    forceMfa: false,
    maxFailedCount: 5,
    lockMinutes: 15
  });

  const clientsQ = useQuery({ queryKey: ["system", "portal-clients"], queryFn: fetchPortalClients });
  const terminalsQ = useQuery({
    queryKey: ["system", "portal-terminals"],
    queryFn: () => fetchPortalTerminals()
  });
  const baselineQ = useQuery({
    queryKey: ["iam", "security-baseline"],
    queryFn: fetchSecurityBaseline
  });

  useEffect(() => {
    const b = baselineQ.data;
    if (!b) return;
    setBaseline({
      minLength: b.minLength,
      maxLength: b.maxLength,
      requireUppercase: b.requireUppercase,
      requireLowercase: b.requireLowercase,
      requireNumber: b.requireNumber,
      requireSpecial: b.requireSpecial,
      passwordHistory: b.passwordHistory,
      sessionTimeoutMinutes: b.sessionTimeoutMinutes,
      forceMfa: b.forceMfa,
      maxFailedCount: b.maxFailedCount,
      lockMinutes: b.lockMinutes
    });
  }, [baselineQ.data]);

  const saveClientMut = useMutation({
    mutationFn: async () => {
      const payload = {
        tenantId: editingClient?.tenantId ?? 1,
        tenantCode: editingClient?.tenantCode ?? "platform",
        clientId: clientForm.clientId.trim(),
        clientName: clientForm.clientName.trim(),
        portalTitle: clientForm.portalTitle.trim(),
        welcomeTitle: clientForm.welcomeTitle.trim(),
        welcomeText: clientForm.welcomeText.trim(),
        themeCode: clientForm.themeCode,
        backgroundColor: clientForm.backgroundColor,
        filingInfo: clientForm.filingInfo.trim(),
        loginPolicyId: editingClient?.loginPolicyId ?? 0,
        passwordPolicyId: editingClient?.passwordPolicyId ?? 0,
        captchaMode: clientForm.captchaMode,
        sliderReserved: false,
        isDefault: editingClient?.isDefault ?? false,
        status: clientForm.status
      };
      if (editingClient) {
        return updatePortalClient(editingClient.id, payload);
      }
      return createPortalClient(payload);
    },
    onSuccess: () => {
      toast.success(editingClient ? "门户客户端配置已更新" : "门户客户端已创建");
      setClientDialogOpen(false);
      void qc.invalidateQueries({ queryKey: ["system", "portal-clients"] });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存门户客户端失败"))
  });

  const saveBaselineMut = useMutation({
    mutationFn: () => saveSecurityBaseline(baseline),
    onSuccess: () => {
      toast.success("全局安全基线策略已更新生效");
      void qc.invalidateQueries({ queryKey: ["iam", "security-baseline"] });
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "保存安全基线失败"))
  });

  const openCreateClient = () => {
    setEditingClient(null);
    setClientForm({
      clientId: "",
      clientName: "",
      portalTitle: "天枢协同云平台",
      welcomeTitle: "欢迎登录天枢协同云平台",
      welcomeText: "企业级多租户数字化中台底座",
      themeCode: "standard",
      backgroundColor: "#0b1220",
      filingInfo: "",
      captchaMode: "SMART",
      status: "ENABLED"
    });
    setClientDialogOpen(true);
  };

  const openEditClient = (row: PortalClientRow) => {
    setEditingClient(row);
    setClientForm({
      clientId: row.clientId,
      clientName: row.clientName,
      portalTitle: row.portalTitle,
      welcomeTitle: row.welcomeTitle,
      welcomeText: row.welcomeText,
      themeCode: row.themeCode || "standard",
      backgroundColor: row.backgroundColor || "#0b1220",
      filingInfo: row.filingInfo || "",
      captchaMode: row.captchaMode || "SMART",
      status: row.status || "ENABLED"
    });
    setClientDialogOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: "clients", label: `门户客户端 (${clientsQ.data?.length ?? 0})` },
            { value: "terminals", label: `终端入口策略 (${terminalsQ.data?.length ?? 0})` },
            { value: "baseline", label: "全局安全基线" }
          ]}
        />
        {subTab === "clients" && canWrite && (
          <Button variant="primary" size="xs" onClick={openCreateClient}>
            <Plus className="h-3.5 w-3.5" />
            新增门户客户端
          </Button>
        )}
      </div>

      {subTab === "clients" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(clientsQ.data ?? []).map((client) => (
            <SurfaceCard key={client.id} className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand-text">
                    <Globe className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-fg">{client.clientName}</div>
                    <div className="font-mono text-[11px] text-fg-muted">
                      clientId: {client.clientId} · tenant: {client.tenantCode}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {client.isDefault && <StatusBadge tone="primary">默认</StatusBadge>}
                  <StatusBadge tone={client.status === "ENABLED" ? "success" : "danger"}>
                    {client.status}
                  </StatusBadge>
                </div>
              </div>
              <div className="text-xs text-fg-secondary">
                标题：{client.portalTitle} · 验证码模式：{client.captchaMode || "SMART"} · 主题：{client.themeCode}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-fg-muted">{client.filingInfo || "未配置备案号"}</span>
                {canWrite && (
                  <Button variant="outline" size="xs" onClick={() => openEditClient(client)}>
                    编辑品牌与门户
                  </Button>
                )}
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      {subTab === "terminals" && (
        <SurfaceCard className="overflow-auto p-0">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-surface-subtle">
              <tr>
                <th className="border-b border-line-subtle px-4 py-2.5 font-medium text-fg-secondary">终端编码</th>
                <th className="border-b border-line-subtle px-4 py-2.5 font-medium text-fg-secondary">终端名称</th>
                <th className="border-b border-line-subtle px-4 py-2.5 font-medium text-fg-secondary">类型</th>
                <th className="border-b border-line-subtle px-4 py-2.5 font-medium text-fg-secondary">门户标题</th>
                <th className="border-b border-line-subtle px-4 py-2.5 font-medium text-fg-secondary">验证码</th>
                <th className="border-b border-line-subtle px-4 py-2.5 font-medium text-fg-secondary">状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {(terminalsQ.data ?? []).map((t) => (
                <tr key={t.id} className="hover:bg-surface-hover/50">
                  <td className="px-4 py-2.5 font-mono font-medium text-fg">
                    <span className="inline-flex items-center gap-1.5">
                      <MonitorSmartphone className="h-3.5 w-3.5 text-brand" />
                      {t.terminalCode}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-fg">{t.terminalName}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge tone="primary">{t.terminalType}</StatusBadge>
                  </td>
                  <td className="px-4 py-2.5 text-fg-secondary">{t.portalTitle}</td>
                  <td className="px-4 py-2.5 font-mono text-fg-muted">{t.captchaMode}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge tone={t.status === "ENABLED" ? "success" : "danger"}>{t.status}</StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SurfaceCard>
      )}

      {subTab === "baseline" && (
        <SurfaceCard className="space-y-4">
          <div className="flex items-center justify-between border-b border-line-subtle pb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <ShieldCheck className="h-4 w-4 text-brand" />
              租户认证与口令安全基线
            </div>
            {canWriteBaseline && (
              <Button
                variant="primary"
                size="xs"
                loading={saveBaselineMut.isPending}
                onClick={() => saveBaselineMut.mutate()}
              >
                <Save className="h-3.5 w-3.5" />
                保存安全基线
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-fg-secondary">最小口令长度</span>
              <Input
                type="number"
                value={baseline.minLength}
                onChange={(e) => setBaseline({ ...baseline, minLength: Number(e.target.value) || 8 })}
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-fg-secondary">会话超时时长（分钟）</span>
              <Input
                type="number"
                value={baseline.sessionTimeoutMinutes}
                onChange={(e) => setBaseline({ ...baseline, sessionTimeoutMinutes: Number(e.target.value) || 60 })}
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-fg-secondary">历史口令防复用次数</span>
              <Input
                type="number"
                value={baseline.passwordHistory}
                onChange={(e) => setBaseline({ ...baseline, passwordHistory: Number(e.target.value) || 3 })}
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-fg-secondary">最大连续输错锁定次数</span>
              <Input
                type="number"
                value={baseline.maxFailedCount ?? 5}
                onChange={(e) => setBaseline({ ...baseline, maxFailedCount: Number(e.target.value) || 5 })}
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-fg-secondary">账号自动锁定时长（分钟）</span>
              <Input
                type="number"
                value={baseline.lockMinutes ?? 15}
                onChange={(e) => setBaseline({ ...baseline, lockMinutes: Number(e.target.value) || 15 })}
              />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-line-subtle bg-surface-subtle px-3 py-2">
              <span>强制包含特殊字符</span>
              <Switch
                checked={baseline.requireSpecial}
                disabled={!canWriteBaseline}
                onCheckedChange={(v) => setBaseline({ ...baseline, requireSpecial: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line-subtle bg-surface-subtle px-3 py-2">
              <span>强制全员启用 MFA 多因子认证</span>
              <Switch
                checked={baseline.forceMfa}
                disabled={!canWriteBaseline}
                onCheckedChange={(v) => setBaseline({ ...baseline, forceMfa: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-line-subtle bg-surface-subtle px-3 py-2">
              <span>强制区分大小写与数字</span>
              <Switch
                checked={Boolean(baseline.requireUppercase && baseline.requireNumber)}
                disabled={!canWriteBaseline}
                onCheckedChange={(v) =>
                  setBaseline({ ...baseline, requireUppercase: v, requireLowercase: v, requireNumber: v })
                }
              />
            </div>
          </div>
        </SurfaceCard>
      )}

      <ModalDialog
        open={clientDialogOpen}
        onOpenChange={setClientDialogOpen}
        maxWidth="620px"
        title={editingClient ? "编辑门户客户端配置" : "新增门户客户端"}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setClientDialogOpen(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" loading={saveClientMut.isPending} onClick={() => saveClientMut.mutate()}>
              保存配置
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <label className="space-y-1">
            <span className="font-medium text-fg-secondary">客户端标识 (clientId)</span>
            <Input
              value={clientForm.clientId}
              disabled={Boolean(editingClient)}
              onChange={(e) => setClientForm({ ...clientForm, clientId: e.target.value })}
              placeholder="如 web-admin"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-fg-secondary">客户端名称</span>
            <Input
              value={clientForm.clientName}
              onChange={(e) => setClientForm({ ...clientForm, clientName: e.target.value })}
              placeholder="如 企业运营门户"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-fg-secondary">门户站点标题</span>
            <Input
              value={clientForm.portalTitle}
              onChange={(e) => setClientForm({ ...clientForm, portalTitle: e.target.value })}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-fg-secondary">人机校验模式</span>
            <select
              value={clientForm.captchaMode}
              onChange={(e) => setClientForm({ ...clientForm, captchaMode: e.target.value })}
              className="h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-fg"
            >
              <option value="SMART">智能无感盾 (SMART)</option>
              <option value="SLIDER">滑动拼图 (SLIDER)</option>
              <option value="AUTO">自适应 (AUTO)</option>
            </select>
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="font-medium text-fg-secondary">欢迎标语</span>
            <Input
              value={clientForm.welcomeText}
              onChange={(e) => setClientForm({ ...clientForm, welcomeText: e.target.value })}
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="font-medium text-fg-secondary">ICP / 备案信息</span>
            <Input
              value={clientForm.filingInfo}
              onChange={(e) => setClientForm({ ...clientForm, filingInfo: e.target.value })}
              placeholder="京ICP备..."
            />
          </label>
        </div>
      </ModalDialog>
    </div>
  );
}
