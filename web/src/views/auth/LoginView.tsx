import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Eye, EyeOff, Lock, Monitor, Moon, Sun, User } from "lucide-react";
import { fetchPortalEntry, type PortalEntry } from "@saas-basics/core-sdk/api/portal";
import {
  acceptTenantInvite,
  confirmPasswordReset,
  fetchSsoAuthorizeUrl,
  fetchTenantInvitePreview,
  sendPasswordResetCode,
  type TenantInviteResponse
} from "@saas-basics/core-sdk/api/auth";
import {
  extractSubdomainTenant,
  rememberPortalContext,
  resolvePortalContext
} from "@saas-basics/core-sdk";
import { Button, InlineAlert, Input, ModalDialog } from "@saas-basics/ui";
import { ActivateWorkspaceDialog } from "@/components/workspaces/WorkspaceForms";
import { TianshuLogo } from "@/components/brand/TianshuLogo";
import {
  SmartShieldCaptcha,
  type CaptchaTicket,
  type SmartShieldCaptchaHandle
} from "@/components/auth/SmartShieldCaptcha";
import { useAuthStore } from "@/stores/auth";
import { useMenuStore } from "@/stores/menu";
import { useThemeStore, type ThemeMode, type ThemePreset } from "@/stores/theme";
import "./LoginView.css";

interface PresetPalette {
  value: ThemePreset;
  label: string;
  color: string;
  rgb: string;
  btnMid: string;
  secondary: string;
  secondaryRgb: string;
}

const PRESET_OPTIONS: PresetPalette[] = [
  {
    value: "standard",
    label: "商务蓝（默认）",
    color: "#1677ff",
    rgb: "22, 119, 255",
    btnMid: "#0958d9",
    secondary: "#38bdf8",
    secondaryRgb: "56, 189, 248"
  },
  {
    value: "graphite",
    label: "极简石墨",
    color: "#334155",
    rgb: "51, 65, 85",
    btnMid: "#1e293b",
    secondary: "#64748b",
    secondaryRgb: "100, 116, 139"
  },
  {
    value: "sage",
    label: "青黛护眼",
    color: "#0f766e",
    rgb: "15, 118, 110",
    btnMid: "#115e59",
    secondary: "#14b8a6",
    secondaryRgb: "20, 184, 166"
  },
  {
    value: "warm",
    label: "暖纸护眼",
    color: "#7c5338",
    rgb: "124, 83, 56",
    btnMid: "#65412a",
    secondary: "#b08968",
    secondaryRgb: "176, 137, 104"
  },
  {
    value: "navy",
    label: "深海藏蓝",
    color: "#1e3a8a",
    rgb: "30, 58, 138",
    btnMid: "#172e6e",
    secondary: "#3b82f6",
    secondaryRgb: "59, 130, 246"
  }
];

const MODE_OPTIONS: Array<{ value: ThemeMode; label: string; Icon: typeof Sun }> = [
  { value: "light", label: "亮色", Icon: Sun },
  { value: "dark", label: "暗色", Icon: Moon },
  { value: "system", label: "跟随系统", Icon: Monitor }
];

function getAxiosErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const respMsg = (error as { response?: { data?: { message?: unknown } } }).response?.data?.message;
    if (typeof respMsg === "string" && respMsg) return respMsg;
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === "string" && msg) return msg;
  }
  return fallback;
}

function getAxiosErrorCode(error: unknown): string | undefined {
  if (error && typeof error === "object") {
    const code = (error as { response?: { data?: { code?: unknown } } }).response?.data?.code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

export default function LoginView() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const loginWithSso = useAuthStore((s) => s.loginWithSso);
  const bootstrapMenus = useMenuStore((s) => s.bootstrap);
  const { mode, preset, isDark, setMode, setPreset } = useThemeStore();

  const rawUid = useId();
  const svgUid = rawUid.replace(/:/g, "");

  const [tenantCode, setTenantCode] = useState("");
  const [explicitTenantCode, setExplicitTenantCode] = useState("");
  const [clientId, setClientId] = useState("");
  const [terminalCode, setTerminalCode] = useState("web");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [activateOpen, setActivateOpen] = useState(false);
  const [activated, setActivated] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [booting, setBooting] = useState(true);
  const [portal, setPortal] = useState<PortalEntry | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [loginError, setLoginError] = useState("");
  const shieldRef = useRef<SmartShieldCaptchaHandle | null>(null);
  const [captchaTicket, setCaptchaTicket] = useState<CaptchaTicket | null>(null);

  // 自助找回密码 (OTP) 状态
  const [resetDialogVisible, setResetDialogVisible] = useState(false);
  const [resetSendingOtp, setResetSendingOtp] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetSandboxHint, setResetSandboxHint] = useState("");
  const [resetForm, setResetForm] = useState({
    username: "",
    tenantCode: "",
    contact: "",
    otpCode: "",
    newPassword: ""
  });

  // 租户成员邀请链接入驻 (?inviteToken=...)
  const [inviteDialogVisible, setInviteDialogVisible] = useState(false);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [invitePreview, setInvitePreview] = useState<TenantInviteResponse | null>(null);
  const [inviteTokenValue, setInviteTokenValue] = useState("");
  const [inviteForm, setInviteForm] = useState({
    username: "",
    nickname: "",
    email: "",
    mobile: "",
    password: ""
  });

  const captchaEnabled = Boolean(portal && portal.captcha.mode !== "NONE");
  const activePreset = useMemo(
    () => PRESET_OPTIONS.find((item) => item.value === preset) ?? PRESET_OPTIONS[0],
    [preset]
  );

  const universeStyle = useMemo<CSSProperties>(
    () =>
      ({
        "--portal-glow": activePreset.color,
        "--portal-glow-rgb": activePreset.rgb,
        "--portal-btn-mid": activePreset.btnMid,
        "--portal-secondary": activePreset.secondary,
        "--portal-secondary-rgb": activePreset.secondaryRgb
      }) as CSSProperties,
    [activePreset]
  );

  // 双色系动态星轨 SVG 调色板：亮色版高对比度蓝靛晶钻，暗色版深空冰青极光
  const astroPalette = useMemo(
    () =>
      isDark
        ? {
            nebulaCenter: "#38BDF8",
            nebulaMid: "#6366F1",
            nebulaEdge: "#030614",
            coreAuraCenter: "#E0F2FE",
            coreAuraMid: "#38BDF8",
            ringOuter: "rgba(148, 163, 184, 0.24)",
            ringMiddle: "rgba(129, 140, 248, 0.28)",
            ringInner: "rgba(56, 189, 248, 0.24)",
            ringInnerDash: "rgba(165, 180, 252, 0.30)",
            orbitStart: "#818CF8",
            orbitMid: "#38BDF8",
            orbitEnd: "#6366F1",
            pulsePrimary: "#7DD3FC",
            pulseSecondary: "#A5B4FC",
            starTop: "#FFFFFF",
            starMid: "#BAE6FD",
            starBottom: "#6366F1",
            starHighlightOpacity: "0.92",
            starCorePivot: "#060A17",
            starCenterDot: "#FFFFFF",
            resonanceStroke: "#38BDF8",
            sat1: "#38BDF8",
            sat2: "#C7D2FE",
            sat3: "#6EE7B7",
            sat4: "#7DD3FC",
            sat5: "#67E8F9"
          }
        : {
            nebulaCenter: "#38BDF8",
            nebulaMid: "#6366F1",
            nebulaEdge: "#EEF2FF",
            coreAuraCenter: "#FFFFFF",
            coreAuraMid: "#60A5FA",
            ringOuter: "rgba(79, 70, 229, 0.24)",
            ringMiddle: "rgba(37, 99, 235, 0.28)",
            ringInner: "rgba(2, 132, 199, 0.26)",
            ringInnerDash: "rgba(79, 70, 229, 0.30)",
            orbitStart: "#4F46E5",
            orbitMid: "#0284C7",
            orbitEnd: "#2563EB",
            pulsePrimary: "#0284C7",
            pulseSecondary: "#4F46E5",
            starTop: "#E0F2FE",
            starMid: "#3B82F6",
            starBottom: "#3730A3",
            starHighlightOpacity: "0.96",
            starCorePivot: "#0F172A",
            starCenterDot: "#FFFFFF",
            resonanceStroke: "#2563EB",
            sat1: "#0284C7",
            sat2: "#4F46E5",
            sat3: "#059669",
            sat4: "#2563EB",
            sat5: "#0891B2"
          },
    [isDark]
  );

  const displayPortalTitle = useMemo(() => {
    const title = portal?.portalTitle?.trim();
    if (
      !title ||
      tenantCode === "platform" ||
      title === "SaaS 基础底座控制台" ||
      title.includes("Tianshu PaaS")
    ) {
      return "天枢协同云平台";
    }
    return title;
  }, [portal?.portalTitle, tenantCode]);

  const customLogoUrl = useMemo(() => {
    const url = portal?.logoUrl?.trim();
    if (!url || url === "/logo.svg" || url === "/favicon.svg") return "";
    return url;
  }, [portal?.logoUrl]);

  const onShieldVerified = useCallback((ticket: CaptchaTicket) => {
    setCaptchaTicket(ticket);
  }, []);

  const onShieldReset = useCallback(() => {
    setCaptchaTicket(null);
  }, []);

  const bootstrappedRef = useRef(false);
  useEffect(() => {
    if (bootstrappedRef.current) return;
    bootstrappedRef.current = true;

    const queryObj: Record<string, string> = {};
    searchParams.forEach((v, k) => {
      queryObj[k] = v;
    });

    const bootstrapPortal = async () => {
      setBooting(true);
      try {
        const context = resolvePortalContext(queryObj);
        const entry = await fetchPortalEntry(context);
        setPortal(entry);
        setClientId(entry.clientId);
        setTerminalCode(entry.terminal.terminalCode);
        setTenantCode(entry.tenantCode);
        const title =
          !entry.portalTitle?.trim() ||
          entry.tenantCode === "platform" ||
          entry.portalTitle === "SaaS 基础底座控制台" ||
          entry.portalTitle.includes("Tianshu PaaS")
            ? "天枢协同云平台"
            : entry.portalTitle.trim();
        document.title = `${title} | 登录`;
        setLoginError("");
        rememberPortalContext({
          clientId: entry.clientId,
          terminalCode: entry.terminal.terminalCode,
          tenantCode: entry.tenantCode
        });

        const subdomain = extractSubdomainTenant();
        const nextParams = new URLSearchParams(searchParams);
        let needsUpdate = false;
        if (!subdomain && entry.tenantCode && nextParams.get("tenantCode") !== entry.tenantCode) {
          nextParams.set("tenantCode", entry.tenantCode);
          nextParams.delete("tenant");
          needsUpdate = true;
        }
        if (entry.clientId && nextParams.get("clientId") !== entry.clientId) {
          nextParams.set("clientId", entry.clientId);
          needsUpdate = true;
        }
        if (entry.terminal.terminalCode && nextParams.get("terminalCode") !== entry.terminal.terminalCode) {
          nextParams.set("terminalCode", entry.terminal.terminalCode);
          needsUpdate = true;
        }
        if (needsUpdate) {
          setSearchParams(nextParams, { replace: true });
        }
      } catch (error: unknown) {
        const msg = getAxiosErrorMessage(error, "门户入口配置加载失败");
        setLoginError(msg);
        toast.error(msg);
      } finally {
        setBooting(false);
      }
    };

    const checkInviteToken = async () => {
      const rawToken = (searchParams.get("inviteToken") || "").trim();
      if (!rawToken) return;
      try {
        const preview = await fetchTenantInvitePreview(rawToken);
        setInviteTokenValue(rawToken);
        setInvitePreview(preview);
        setInviteForm((prev) => ({ ...prev, email: preview.invitedEmail || "" }));
        setInviteDialogVisible(true);
      } catch (err: unknown) {
        toast.warning(getAxiosErrorMessage(err, "邀请链接已失效或已过期"));
      }
    };

    void bootstrapPortal();
    void checkInviteToken();
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (searchParams.get("ssoCallback") !== "true") return;
    const code = (searchParams.get("code") || "").trim();
    const state = (searchParams.get("state") || "").trim();
    const channel = (searchParams.get("channel") || "OIDC").trim().toUpperCase();
    const cbTenant = (searchParams.get("tenantCode") || tenantCode || "platform").trim();
    if (!code || !state) return;
    let active = true;
    setLoading(true);
    setLoginError("");
    void loginWithSso({ channel, authCode: code, state, tenantCode: cbTenant })
      .then(async () => {
        if (!active) return;
        await bootstrapMenus(true);
        const rawRedirect = searchParams.get("redirect") || "";
        const safeRedirect =
          rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") && !rawRedirect.includes("\\")
            ? rawRedirect
            : "/dashboard";
        navigate(safeRedirect, { replace: true });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = getAxiosErrorMessage(err, "企业单点登录校验失败，请重试或改用账号密码登录");
        setLoginError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [searchParams, tenantCode, loginWithSso, bootstrapMenus, navigate]);

  const handleLogin = async (e?: FormEvent) => {
    e?.preventDefault();
    setLoginError("");
    if (!username.trim()) {
      setLoginError("请输入用户名");
      return;
    }
    if (!password.trim()) {
      setLoginError("请输入密码");
      return;
    }
    if (mfaRequired && !totpCode.trim()) {
      setLoginError("请输入 6 位 MFA 动态验证码或恢复码");
      return;
    }

    setLoading(true);
    try {
      const chosenTenant = explicitTenantCode.trim() || (tenantCode.trim().toLowerCase() !== "platform" ? tenantCode.trim() : "");
      let entry = portal;
      if (chosenTenant && chosenTenant !== portal?.tenantCode) {
        entry = await fetchPortalEntry({ tenantCode: chosenTenant, terminalCode });
        if (entry.tenantCode !== chosenTenant) throw new Error("请核对登录空间。");
        setPortal(entry);
        setClientId(entry.clientId);
        setTerminalCode(entry.terminal.terminalCode);
        if (entry.captcha.mode !== "NONE" && entry.captcha.mode !== portal?.captcha.mode) {
          setCaptchaTicket(null);
          shieldRef.current?.resetShield();
          setLoginError("该空间需要安全验证，请完成验证后登录。");
          return;
        }
      }
      const needsCaptcha = Boolean(entry && entry.captcha.mode !== "NONE");
      let activeTicket = captchaTicket;
      if (needsCaptcha && !activeTicket) {
        activeTicket = (await shieldRef.current?.ensureVerified()) ?? null;
        if (!activeTicket) return;
        setCaptchaTicket(activeTicket);
      }
      const loginClient = entry?.clientId || clientId;
      const loginTerminal = entry?.terminal.terminalCode || terminalCode;
      await login({
        tenantCode: chosenTenant || undefined,
        clientId: loginClient || undefined,
        terminalCode: loginTerminal,
        captchaId: needsCaptcha && activeTicket ? activeTicket.captchaId : undefined,
        captchaCode: needsCaptcha && activeTicket ? activeTicket.passToken : undefined,
        totpCode: mfaRequired ? totpCode.trim() : undefined,
        username: username.trim(),
        password
      });
      rememberPortalContext({ tenantCode: chosenTenant || entry?.tenantCode || "", clientId: loginClient, terminalCode: loginTerminal });
    } catch (error: unknown) {
      const errCode = getAxiosErrorCode(error);
      const errMsg = getAxiosErrorMessage(error, "登录失败，请检查账号或密码");
      if (errCode === "AUTH_MFA_REQUIRED") {
        setMfaRequired(true);
        setLoginError(errMsg);
        toast.warning(errMsg);
      } else {
        setLoginError(errMsg);
        toast.error(errMsg);
      }
      setCaptchaTicket(null);
      if (captchaEnabled) {
        shieldRef.current?.resetShield(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSsoLogin = async (channel: string) => {
    setLoading(true);
    setLoginError("");
    try {
      const channelName =
        channel === "WECOM"
          ? "企业微信"
          : channel === "DINGTALK"
            ? "钉钉"
            : channel === "FEISHU"
              ? "飞书"
              : "SAML/OIDC 身份联合";
      const chosenTenant = tenantCode.trim() || "platform";
      const callbackUrl = `${window.location.origin}/login?ssoCallback=true&channel=${encodeURIComponent(channel)}&tenantCode=${encodeURIComponent(chosenTenant)}`;
      const res = await fetchSsoAuthorizeUrl(channel, callbackUrl, chosenTenant);
      if (!res?.authorizeUrl || !/^https?:\/\//i.test(res.authorizeUrl)) {
        throw new Error(`${channelName}单点登录尚未完成配置，请使用账号密码登录`);
      }
      toast.info(`正在跳转至【${channelName}】身份认证页...`);
      window.location.assign(res.authorizeUrl);
    } catch (err: unknown) {
      const msg = getAxiosErrorMessage(err, "当前空间暂未配置该企业单点登录，请使用账号密码登录");
      setLoginError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const openResetDialog = () => {
    setResetForm({
      username: username.trim(),
      tenantCode: tenantCode.trim(),
      contact: "",
      otpCode: "",
      newPassword: ""
    });
    setResetSandboxHint("");
    setResetDialogVisible(true);
  };

  const handleSendResetOtp = async () => {
    if (!resetForm.username.trim() || !resetForm.contact.trim()) {
      toast.warning("请先填写用户名和绑定邮箱或手机号");
      return;
    }
    setResetSendingOtp(true);
    setResetSandboxHint("");
    try {
      const res = await sendPasswordResetCode({
        username: resetForm.username.trim(),
        tenantCode: resetForm.tenantCode.trim() || tenantCode.trim() || undefined,
        contact: resetForm.contact.trim()
      });
      if (res.sandboxOtpCode) {
        setResetForm((prev) => ({ ...prev, otpCode: res.sandboxOtpCode || "" }));
        setResetSandboxHint(`沙箱模式已自动回填验证码: ${res.sandboxOtpCode}`);
      }
      toast.success(`验证码已通过 ${res.deliveryChannel} 发送，${res.expireSeconds} 秒内有效`);
    } catch (err: unknown) {
      toast.error(getAxiosErrorMessage(err, "发送验证码失败"));
    } finally {
      setResetSendingOtp(false);
    }
  };

  const handleConfirmResetPassword = async () => {
    if (!resetForm.username.trim() || !resetForm.otpCode.trim() || !resetForm.newPassword.trim()) {
      toast.warning("请填写完整用户名、验证码与新密码");
      return;
    }
    setResetSubmitting(true);
    try {
      await confirmPasswordReset({
        username: resetForm.username.trim(),
        tenantCode: resetForm.tenantCode.trim() || tenantCode.trim() || undefined,
        otpCode: resetForm.otpCode.trim(),
        newPassword: resetForm.newPassword
      });
      toast.success("密码已重置成功，请使用新密码登录");
      setUsername(resetForm.username.trim());
      setPassword("");
      setResetDialogVisible(false);
    } catch (err: unknown) {
      toast.error(getAxiosErrorMessage(err, "重置密码失败"));
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleAcceptInvite = async () => {
    if (!inviteForm.username.trim() || !inviteForm.nickname.trim() || !inviteForm.password) {
      toast.warning("请填写完整的账号名、显示姓名与登录密码");
      return;
    }
    setInviteSubmitting(true);
    try {
      const accepted = await acceptTenantInvite(inviteTokenValue, {
        username: inviteForm.username.trim(),
        nickname: inviteForm.nickname.trim(),
        password: inviteForm.password,
        email: inviteForm.email.trim() || undefined,
        mobile: inviteForm.mobile.trim() || undefined
      });
      toast.success(`已成功加入「${accepted.tenantName}」，请立即登录`);
      setTenantCode(accepted.tenantCode);
      setUsername(inviteForm.username.trim());
      setPassword("");
      setInviteDialogVisible(false);
    } catch (err: unknown) {
      toast.error(getAxiosErrorMessage(err, "邀请入驻提交失败"));
    } finally {
      setInviteSubmitting(false);
    }
  };

  return (
    <div className={`login-universe${isDark ? " is-dark" : ""}`} style={universeStyle}>
      {/* 全屏空间背景（支持亮色晨曦星轨版与暗夜深空版） */}
      <div className="universe-aurora" aria-hidden="true">
        <div className="aurora-orb orb-primary" />
        <div className="aurora-orb orb-secondary" />
        <div className="aurora-orb orb-core" />
        <div className="universe-grid" />
        <div className="universe-stars" />
      </div>

      {/* 右上角悬浮外观控制条：亮色 / 暗色 / 跟随系统 + 5 套光效光谱点 */}
      <div className="floating-controls">
        <div className="mode-switcher" role="group" aria-label="外观模式切换">
          {MODE_OPTIONS.map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              className={`mode-pill-btn${mode === value ? " is-active" : ""}`}
              title={`切换为${label}模式`}
              onClick={() => setMode(value)}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <span className="controls-divider" aria-hidden="true" />

        <div className="spectrum-group" title="切换光效主题">
          {PRESET_OPTIONS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`spectrum-dot-btn${preset === item.value ? " is-active" : ""}`}
              title={item.label}
              aria-label={`切换主题为${item.label}`}
              onClick={() => setPreset(item.value)}
            >
              <span className="dot-core" style={{ backgroundColor: item.color }} />
            </button>
          ))}
        </div>
      </div>

      {/* 左右分域空间舞台：左侧纯净大型星轨动效 · 右侧极简琉璃登录舱 */}
      <main className="universe-layout">
        {/* 左侧：放大全屏动态星轨（无文字、无边框） */}
        <section className="cosmic-astrolabe-zone" aria-hidden="true">
          <svg viewBox="0 0 640 640" fill="none" xmlns="http://www.w3.org/2000/svg" className="grand-astrolabe">
            <defs>
              <radialGradient id={`cosmos-nebula-${svgUid}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={astroPalette.nebulaCenter} stopOpacity="0.34" />
                <stop offset="44%" stopColor={astroPalette.nebulaMid} stopOpacity="0.20" />
                <stop offset="100%" stopColor={astroPalette.nebulaEdge} stopOpacity="0" />
              </radialGradient>
              <radialGradient id={`cosmos-core-aura-${svgUid}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={astroPalette.coreAuraCenter} stopOpacity="0.56" />
                <stop offset="46%" stopColor={astroPalette.coreAuraMid} stopOpacity="0.24" />
                <stop offset="100%" stopColor={astroPalette.nebulaEdge} stopOpacity="0" />
              </radialGradient>
              <linearGradient id={`orbit-grad-a-${svgUid}`} x1="56" y1="420" x2="584" y2="220" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={astroPalette.orbitStart} stopOpacity="0.22" />
                <stop offset="50%" stopColor={astroPalette.orbitMid} stopOpacity="0.96" />
                <stop offset="100%" stopColor={astroPalette.orbitEnd} stopOpacity="0.26" />
              </linearGradient>
              <linearGradient id={`orbit-grad-b-${svgUid}`} x1="88" y1="200" x2="552" y2="440" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={astroPalette.orbitMid} stopOpacity="0.18" />
                <stop offset="50%" stopColor={astroPalette.orbitStart} stopOpacity="0.82" />
                <stop offset="100%" stopColor={astroPalette.orbitMid} stopOpacity="0.22" />
              </linearGradient>
              <linearGradient id={`orbit-grad-c-${svgUid}`} x1="200" y1="110" x2="440" y2="530" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={astroPalette.orbitMid} stopOpacity="0.12" />
                <stop offset="50%" stopColor={astroPalette.orbitEnd} stopOpacity="0.50" />
                <stop offset="100%" stopColor={astroPalette.orbitMid} stopOpacity="0.14" />
              </linearGradient>
              <linearGradient id={`star-prism-${svgUid}`} x1="240" y1="236" x2="400" y2="404" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={astroPalette.starTop} />
                <stop offset="48%" stopColor={astroPalette.starMid} />
                <stop offset="100%" stopColor={astroPalette.starBottom} />
              </linearGradient>
              <linearGradient id={`radar-cone-${svgUid}`} x1="320" y1="320" x2="520" y2="112" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={astroPalette.orbitMid} stopOpacity="0.22" />
                <stop offset="65%" stopColor={astroPalette.orbitEnd} stopOpacity="0.06" />
                <stop offset="100%" stopColor={astroPalette.orbitMid} stopOpacity="0" />
              </linearGradient>
            </defs>

            <circle cx="320" cy="320" r="280" fill={`url(#cosmos-nebula-${svgUid})`} />
            <circle cx="320" cy="320" r="170" fill={`url(#cosmos-core-aura-${svgUid})`} />

            <circle
              cx="320"
              cy="320"
              r="276"
              stroke={astroPalette.ringOuter}
              strokeWidth="1.2"
              strokeDasharray="2 10"
              className="astro-ring-outer"
            />
            <circle
              cx="320"
              cy="320"
              r="228"
              stroke={astroPalette.ringMiddle}
              strokeWidth="1.15"
              strokeDasharray="18 10 2 10"
              className="astro-ring-middle"
            />
            <circle cx="320" cy="320" r="164" stroke={astroPalette.ringInner} strokeWidth="1" />
            <circle cx="320" cy="320" r="104" stroke={astroPalette.ringInnerDash} strokeWidth="1" strokeDasharray="3 6" />

            <path d="M320 320 L320 44 A276 276 0 0 1 528 138 Z" fill={`url(#radar-cone-${svgUid})`} className="astro-radar-sweep" />

            <ellipse
              cx="320"
              cy="320"
              rx="210"
              ry="62"
              transform="rotate(-68 320 320)"
              stroke={`url(#orbit-grad-c-${svgUid})`}
              strokeWidth="1.35"
            />

            <ellipse
              cx="320"
              cy="320"
              rx="252"
              ry="78"
              transform="rotate(28 320 320)"
              stroke={`url(#orbit-grad-b-${svgUid})`}
              strokeWidth="1.6"
            />
            <ellipse
              cx="320"
              cy="320"
              rx="252"
              ry="78"
              transform="rotate(28 320 320)"
              stroke={astroPalette.pulseSecondary}
              strokeWidth="2.2"
              strokeDasharray="36 440"
              className="astro-pulse-track-rev"
            />

            <ellipse
              cx="320"
              cy="320"
              rx="268"
              ry="86"
              transform="rotate(-24 320 320)"
              stroke={`url(#orbit-grad-a-${svgUid})`}
              strokeWidth="2"
            />
            <ellipse
              cx="320"
              cy="320"
              rx="268"
              ry="86"
              transform="rotate(-24 320 320)"
              stroke={astroPalette.pulsePrimary}
              strokeWidth="2.6"
              strokeDasharray="48 460"
              className="astro-pulse-track"
            />

            <circle
              cx="320"
              cy="320"
              r="56"
              stroke={astroPalette.resonanceStroke}
              strokeWidth="1.5"
              strokeOpacity="0.48"
              className="astro-resonance-ring"
            />

            <g className="astro-core-star">
              <path
                d="M320 232L341 299L408 320L341 341L320 408L299 341L232 320L299 299Z"
                fill={`url(#star-prism-${svgUid})`}
              />
              <path
                d="M320 232L341 299L320 320L232 320L299 299Z"
                fill="#FFFFFF"
                fillOpacity={astroPalette.starHighlightOpacity}
              />
              <path d="M320 292L348 320L320 348L292 320Z" fill={astroPalette.starCorePivot} fillOpacity="0.72" />
              <circle cx="320" cy="320" r="12" fill={astroPalette.orbitMid} fillOpacity="0.34" />
              <circle cx="320" cy="320" r="6" fill={astroPalette.starCenterDot} />
            </g>

            <g className="astro-satellites">
              <circle cx="142" cy="238" r="9" fill={astroPalette.sat1} fillOpacity="0.22" />
              <circle cx="142" cy="238" r="4.2" fill={astroPalette.sat1} />
              <circle cx="498" cy="242" r="10" fill={astroPalette.sat2} fillOpacity="0.24" />
              <circle cx="498" cy="242" r="4.5" fill={astroPalette.sat2} />
              <circle cx="204" cy="424" r="8.5" fill={astroPalette.sat3} fillOpacity="0.24" />
              <circle cx="204" cy="424" r="3.8" fill={astroPalette.sat3} />
              <circle cx="462" cy="398" r="9" fill={astroPalette.sat4} fillOpacity="0.22" />
              <circle cx="462" cy="398" r="4" fill={astroPalette.sat4} />
              <circle cx="358" cy="146" r="7.5" fill={astroPalette.sat5} fillOpacity="0.24" />
              <circle cx="358" cy="146" r="3.4" fill={astroPalette.sat5} />
            </g>
          </svg>
        </section>

        {/* 右侧：极简自适应琉璃登录舱（亮色晶透白 / 暗色曜石黑） */}
        <section className="auth-prism-card" aria-label="账号登录">
          <header className="card-brand">
            {customLogoUrl ? (
              <img src={customLogoUrl} alt="品牌标识" className="custom-portal-logo" />
            ) : (
              <TianshuLogo size={42} theme={isDark ? "dark" : "light"} animated />
            )}
            <span className="card-brand__name">{displayPortalTitle}</span>
          </header>

          {booting ? (
            <div className="prism-skeleton" />
          ) : (
            <>
              <form className="prism-form" onSubmit={handleLogin}>
                {loginError && (
                  <div className="auth-error-alert" role="alert">
                    {loginError}
                  </div>
                )}

                {portal?.deployment?.mode === "PRIVATE" && portal.deployment.licenseValid === false && (
                  <div className="auth-error-alert" role="alert">
                    企业私有化商业授权已失效或到期（{portal.deployment.licenseStatus}），请联系天枢交付团队续签授权文件。
                  </div>
                )}

                {activated && <InlineAlert tone="success">工作区已开通，请输入刚设置的密码直接登录。</InlineAlert>}
                <div className="prism-input-wrap">
                  <span className="prism-input-icon" aria-hidden="true">
                    <User className="h-4 w-4" />
                  </span>
                  <input
                    className="prism-input"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="用户名 / 手机号 / 邮箱"
                    autoComplete="username"
                  />
                </div>

                <div className="prism-input-wrap">
                  <span className="prism-input-icon" aria-hidden="true">
                    <Lock className="h-4 w-4" />
                  </span>
                  <input
                    className="prism-input"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="登录密码"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="prism-eye-btn"
                    aria-label={showPassword ? "隐藏密码" : "显示密码"}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {/* 天枢智盾：低风险一键无感核验 / 高风险自动弹滑动拼图 */}
                {captchaEnabled && (
                  <SmartShieldCaptcha
                    ref={shieldRef}
                    dark={isDark}
                    modeHint={portal?.captcha.mode || "SMART"}
                    onVerified={onShieldVerified}
                    onReset={onShieldReset}
                  />
                )}

                {mfaRequired && (
                  <div className="prism-input-wrap">
                    <span className="prism-input-icon" aria-hidden="true">
                      <Lock className="h-4 w-4" />
                    </span>
                    <input
                      className="prism-input"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      placeholder="6 位 MFA 动态码 / 恢复码"
                      maxLength={16}
                    />
                  </div>
                )}

                <div className="auth-meta-row">
                  {portal?.deployment?.mode !== "PRIVATE" && portal?.deployment?.selfServiceActivationEnabled !== false && (
                    <button type="button" className="meta-link-btn mr-auto" disabled={loading} onClick={() => setActivateOpen(true)}>
                      用邀请码开通工作区
                    </button>
                  )}
                  <button type="button" className="meta-link-btn" onClick={openResetDialog}>
                    忘记密码？
                  </button>
                </div>

                <button type="submit" className="cyber-submit-btn" disabled={loading}>
                  <span className="btn-sheen" aria-hidden="true" />
                  <span className="btn-label">{loading ? "安全验证中..." : "立即登录"}</span>
                </button>
              </form>

              <div className="sso-icon-row">
                <div className="sso-hairline" aria-hidden="true" />
                <div className="sso-icons">
                  <button
                    type="button"
                    className="sso-icon-btn"
                    title="企业微信"
                    aria-label="企业微信登录"
                    disabled={loading}
                    onClick={() => void handleSsoLogin("WECOM")}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M4 11c0-3.9 3.6-7 8-7s8 3.1 8 7-3.6 7-8 7c-1.2 0-2.4-.2-3.4-.7L4 19l1-3.3C4.4 14.3 4 12.7 4 11z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="sso-icon-btn"
                    title="钉钉"
                    aria-label="钉钉登录"
                    disabled={loading}
                    onClick={() => void handleSsoLogin("DINGTALK")}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M13 3L5 14h6l-1 7 9-11h-6l0-7z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="sso-icon-btn"
                    title="飞书"
                    aria-label="飞书登录"
                    disabled={loading}
                    onClick={() => void handleSsoLogin("FEISHU")}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <path d="M4 17L19 5l-4 14-4.5-4.5L4 17z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="sso-icon-btn"
                    title="OIDC / SAML"
                    aria-label="OIDC / SAML 登录"
                    disabled={loading}
                    onClick={() => void handleSsoLogin("SAML_OIDC")}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                      <circle cx="8" cy="12" r="3" />
                      <path d="M11 12h9M17 12v3M20 12v2" />
                    </svg>
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>

      {activateOpen && <ActivateWorkspaceDialog passwordPolicy={portal?.passwordPolicy} onClose={() => setActivateOpen(false)} onActivated={(receipt) => {
        setActivateOpen(false);
        setActivated(true);
        setLoginError("");
        setTenantCode(receipt.tenantCode);
        setExplicitTenantCode(receipt.tenantCode);
        setUsername(receipt.username);
        setPassword("");
        setShowPassword(false);
        setMfaRequired(false);
        setTotpCode("");
        setCaptchaTicket(null);
        shieldRef.current?.resetShield();
        const next = new URLSearchParams(searchParams);
        next.set("tenantCode", receipt.tenantCode);
        next.delete("redirect");
        next.delete("tenant");
        next.delete("inviteToken");
        setSearchParams(next, { replace: true });
      }} />}

      {/* 自助找回密码对话框 */}
      <ModalDialog
        open={resetDialogVisible}
        onOpenChange={setResetDialogVisible}
        title="自助找回并重置密码"
        maxWidth="440px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setResetDialogVisible(false)}>
              取消
            </Button>
            <Button variant="primary" size="sm" loading={resetSubmitting} onClick={() => void handleConfirmResetPassword()}>
              确认重置密码
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">用户名</label>
            <Input
              value={resetForm.username}
              onChange={(e) => setResetForm((p) => ({ ...p, username: e.target.value }))}
              placeholder="请输入待重置的账号用户名"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">绑定邮箱或手机号</label>
            <div className="flex gap-2">
              <Input
                value={resetForm.contact}
                onChange={(e) => setResetForm((p) => ({ ...p, contact: e.target.value }))}
                placeholder="输入绑定邮箱或手机号"
              />
              <Button variant="outline" size="sm" loading={resetSendingOtp} onClick={() => void handleSendResetOtp()}>
                发送验证码
              </Button>
            </div>
          </div>
          {resetSandboxHint && <InlineAlert tone="info">{resetSandboxHint}</InlineAlert>}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">6 位数字验证码</label>
            <Input
              maxLength={6}
              value={resetForm.otpCode}
              onChange={(e) => setResetForm((p) => ({ ...p, otpCode: e.target.value }))}
              placeholder="请输入 6 位 OTP 验证码"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">设置新密码</label>
            <Input
              type="password"
              value={resetForm.newPassword}
              onChange={(e) => setResetForm((p) => ({ ...p, newPassword: e.target.value }))}
              placeholder="至少 8 位且符合安全基线"
            />
          </div>
        </div>
      </ModalDialog>

      {/* 企业成员邀请链接入驻对话框 */}
      <ModalDialog
        open={inviteDialogVisible}
        onOpenChange={setInviteDialogVisible}
        title="受邀加入企业空间"
        maxWidth="460px"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setInviteDialogVisible(false)}>
              稍后注册
            </Button>
            <Button variant="primary" size="sm" loading={inviteSubmitting} onClick={() => void handleAcceptInvite()}>
              完成激活入驻
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {invitePreview && (
            <InlineAlert tone="success">
              邀请空间：{invitePreview.tenantName} ({invitePreview.tenantCode})
            </InlineAlert>
          )}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">登录账号</label>
            <Input
              value={inviteForm.username}
              onChange={(e) => setInviteForm((p) => ({ ...p, username: e.target.value }))}
              placeholder="设置英文/数字登录账号名"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">显示姓名</label>
            <Input
              value={inviteForm.nickname}
              onChange={(e) => setInviteForm((p) => ({ ...p, nickname: e.target.value }))}
              placeholder="请输入您的真实姓名或昵称"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">联系邮箱 (可选)</label>
            <Input
              value={inviteForm.email}
              onChange={(e) => setInviteForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="name@company.com"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-fg-secondary">设置初始密码</label>
            <Input
              type="password"
              value={inviteForm.password}
              onChange={(e) => setInviteForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="请输入登录密码"
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
