import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Building2, KeyRound, Lock, Moon, ShieldCheck, Sun, User } from "lucide-react";
import { fetchPortalEntry, type PortalEntry } from "@saas-basics/core-sdk/api/portal";
import {
  acceptTenantInvite,
  confirmPasswordReset,
  fetchTenantInvitePreview,
  sendPasswordResetCode,
  type TenantInviteResponse
} from "@saas-basics/core-sdk/api/auth";
import {
  extractApiErrorMessage,
  extractSubdomainTenant,
  rememberPortalContext,
  resolvePortalContext
} from "@saas-basics/core-sdk";
import { Button, InlineAlert, Input, ModalDialog } from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { useMenuStore } from "@/stores/menu";
import { useThemeStore } from "@/stores/theme";

const loginSchema = z.object({
  tenantCode: z.string().optional(),
  username: z.string().min(1, "请输入登录账号"),
  password: z.string().min(1, "请输入登录密码"),
  totpCode: z.string().optional()
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginView() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const bootstrapMenus = useMenuStore((s) => s.bootstrap);
  const { isDark, setMode } = useThemeStore();

  const [portal, setPortal] = useState<PortalEntry | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [loginError, setLoginError] = useState("");

  // Password reset modal state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetUsername, setResetUsername] = useState("");
  const [resetContact, setResetContact] = useState("");
  const [resetOtp, setResetOtp] = useState("");
  const [resetNewPwd, setResetNewPwd] = useState("");
  const [resetHint, setResetHint] = useState("");

  // Invite modal state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePreview, setInvitePreview] = useState<TenantInviteResponse | null>(null);
  const [inviteToken, setInviteToken] = useState("");
  const [inviteUser, setInviteUser] = useState({ username: "", nickname: "", password: "" });
  const [inviteBusy, setInviteBusy] = useState(false);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      tenantCode: "",
      username: "",
      password: "",
      totpCode: ""
    }
  });

  useEffect(() => {
    const queryObj: Record<string, string> = {};
    searchParams.forEach((v, k) => {
      queryObj[k] = v;
    });
    const ctx = resolvePortalContext(queryObj);
    const subTenant = extractSubdomainTenant();
    const tenantCode = ctx.tenantCode || subTenant || "";
    if (tenantCode) form.setValue("tenantCode", tenantCode);

    fetchPortalEntry({
      tenantCode: tenantCode || undefined,
      clientId: ctx.clientId || undefined,
      terminalCode: "web"
    })
      .then((entry) => {
        setPortal(entry);
        if (entry.tenantCode && !form.getValues("tenantCode")) {
          form.setValue("tenantCode", entry.tenantCode);
        }
        rememberPortalContext({
          tenantCode: entry.tenantCode,
          clientId: entry.clientId,
          terminalCode: entry.terminal?.terminalCode || "web"
        });
      })
      .catch(() => {
        // Fallback to standard login when portal metadata endpoint is unavailable
      });

    const invToken = searchParams.get("inviteToken");
    if (invToken) {
      setInviteToken(invToken);
      fetchTenantInvitePreview(invToken)
        .then((preview) => {
          setInvitePreview(preview);
          setInviteOpen(true);
        })
        .catch(() => {
          toast.error("邀请链接无效或已过期");
        });
    }
  }, [searchParams, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    setLoginError("");
    try {
      await login({
        tenantCode: values.tenantCode?.trim() || portal?.tenantCode || undefined,
        clientId: portal?.clientId || undefined,
        terminalCode: "web",
        username: values.username.trim(),
        password: values.password,
        totpCode: mfaRequired ? values.totpCode?.trim() || undefined : undefined
      });
      await bootstrapMenus(true);
      toast.success("登录成功");
      const redirect = searchParams.get("redirect");
      navigate(redirect && redirect.startsWith("/") ? redirect : "/dashboard", { replace: true });
    } catch (err: unknown) {
      const msg = extractApiErrorMessage(err, "账号或密码错误");
      if (msg.includes("MFA") || msg.includes("动态口令") || msg.includes("TOTP")) {
        setMfaRequired(true);
      }
      setLoginError(msg);
    }
  });

  const handleSendResetOtp = async () => {
    if (!resetUsername.trim()) {
      toast.warning("请先填写登录账号");
      return;
    }
    setResetBusy(true);
    try {
      const res = await sendPasswordResetCode({
        username: resetUsername.trim(),
        tenantCode: form.getValues("tenantCode")?.trim() || undefined,
        contact: resetContact.trim()
      });
      setResetHint(res.sandboxOtpCode ? `验证码已发送（调试码：${res.sandboxOtpCode}）` : "验证码已发送至绑定联系方式");
      toast.success("验证码已发送");
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "发送验证码失败"));
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!resetUsername.trim() || !resetOtp.trim() || resetNewPwd.length < 8) {
      toast.warning("请填写账号、验证码及至少 8 位新密码");
      return;
    }
    setResetBusy(true);
    try {
      await confirmPasswordReset({
        username: resetUsername.trim(),
        tenantCode: form.getValues("tenantCode")?.trim() || undefined,
        otpCode: resetOtp.trim(),
        newPassword: resetNewPwd
      });
      toast.success("密码已重置，请使用新密码登录");
      setResetOpen(false);
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "重置密码失败"));
    } finally {
      setResetBusy(false);
    }
  };

  const handleAcceptInvite = async () => {
    if (!inviteUser.username.trim() || inviteUser.password.length < 8) {
      toast.warning("请填写用户名及至少 8 位密码");
      return;
    }
    setInviteBusy(true);
    try {
      await acceptTenantInvite(inviteToken, {
        username: inviteUser.username.trim(),
        nickname: inviteUser.nickname.trim() || inviteUser.username.trim(),
        password: inviteUser.password
      });
      toast.success("加入成功，请使用刚设置的账号登录");
      form.setValue("username", inviteUser.username.trim());
      setInviteOpen(false);
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "接受邀请失败"));
    } finally {
      setInviteBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-canvas px-4 py-10">
      {/* Subtle Top-Right Appearance Switch */}
      <div className="fixed right-5 top-5 flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={() => setMode(isDark ? "light" : "dark")}
          title="切换深浅主题"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>

      {/* Clean Minimal Enterprise Login Card (Zero top accent bar) */}
      <div className="w-full max-w-[400px] rounded-2xl border border-line bg-surface p-7 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-base font-bold text-brand-fg shadow-xs">
            天
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[17px] font-semibold tracking-tight text-fg">
              {portal?.portalTitle || "天枢协同云平台"}
            </h1>
            <p className="truncate text-xs text-fg-muted">
              {portal?.welcomeTitle || portal?.clientName || "企业一体化协同与 AI 中枢"}
            </p>
          </div>
        </div>

        {loginError && (
          <InlineAlert tone="danger" className="mb-4">
            {loginError}
          </InlineAlert>
        )}

        <form onSubmit={onSubmit} className="flex flex-col gap-3.5">
          {!extractSubdomainTenant() && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">企业编码（可选）</label>
              <Input
                {...form.register("tenantCode")}
                leadingIcon={<Building2 className="h-4 w-4" />}
                placeholder="默认平台空间 (platform)"
                autoComplete="organization"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-fg-secondary">登录账号</label>
            <Input
              {...form.register("username")}
              leadingIcon={<User className="h-4 w-4" />}
              placeholder="输入用户名或手机号"
              autoComplete="username"
              autoFocus
            />
            {form.formState.errors.username && (
              <span className="text-xs text-danger">{form.formState.errors.username.message}</span>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-fg-secondary">登录密码</label>
              <button
                type="button"
                onClick={() => {
                  setResetUsername(form.getValues("username") || "");
                  setResetOpen(true);
                }}
                className="text-xs text-brand-text hover:underline cursor-pointer"
              >
                忘记密码？
              </button>
            </div>
            <Input
              {...form.register("password")}
              type="password"
              leadingIcon={<Lock className="h-4 w-4" />}
              placeholder="输入登录密码"
              autoComplete="current-password"
            />
            {form.formState.errors.password && (
              <span className="text-xs text-danger">{form.formState.errors.password.message}</span>
            )}
          </div>

          {mfaRequired && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-fg-secondary">双因子动态口令 (TOTP)</label>
              <Input
                {...form.register("totpCode")}
                leadingIcon={<KeyRound className="h-4 w-4" />}
                placeholder="输入 6 位验证器动态码"
                maxLength={6}
              />
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={form.formState.isSubmitting}
            className="mt-2 w-full"
          >
            登录系统
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11.5px] text-fg-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-success" />
          <span>全链路传输加密与多租户安全隔离已就绪</span>
        </div>
      </div>

      {/* Password Reset Modal */}
      <ModalDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="自助重置密码"
        maxWidth="440px"
        footer={
          <>
            <Button variant="outline" onClick={() => setResetOpen(false)}>取消</Button>
            <Button variant="primary" loading={resetBusy} onClick={handleConfirmReset}>确认重置</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {resetHint && <InlineAlert tone="info">{resetHint}</InlineAlert>}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">登录账号</label>
            <Input value={resetUsername} onChange={(e) => setResetUsername(e.target.value)} placeholder="输入用户名" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">预留手机或邮箱</label>
            <div className="flex gap-2">
              <Input value={resetContact} onChange={(e) => setResetContact(e.target.value)} placeholder="可选" />
              <Button variant="secondary" loading={resetBusy} onClick={handleSendResetOtp}>
                获取验证码
              </Button>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">验证码</label>
            <Input value={resetOtp} onChange={(e) => setResetOtp(e.target.value)} placeholder="输入 6 位验证码" />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">新密码</label>
            <Input
              type="password"
              value={resetNewPwd}
              onChange={(e) => setResetNewPwd(e.target.value)}
              placeholder="至少 8 位包含字母与数字"
            />
          </div>
        </div>
      </ModalDialog>

      {/* Tenant Invite Modal */}
      <ModalDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        title={`受邀加入 ${invitePreview?.tenantName || "企业空间"}`}
        maxWidth="440px"
        footer={
          <>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>取消</Button>
            <Button variant="primary" loading={inviteBusy} onClick={handleAcceptInvite}>激活并加入</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">设置登录用户名</label>
            <Input
              value={inviteUser.username}
              onChange={(e) => setInviteUser({ ...inviteUser, username: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">显示姓名</label>
            <Input
              value={inviteUser.nickname}
              onChange={(e) => setInviteUser({ ...inviteUser, nickname: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">设置初始密码</label>
            <Input
              type="password"
              value={inviteUser.password}
              onChange={(e) => setInviteUser({ ...inviteUser, password: e.target.value })}
              placeholder="至少 8 位"
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
