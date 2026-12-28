import { useCallback, useEffect, useRef, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import Taro, { useLoad } from "@tarojs/taro";
import { TianshuLogo } from "@/components/TianshuLogo";
import { mobileApi, type MobilePortalEntry } from "@/services/api";
import { useAuthStore } from "@/stores/auth";
import { getMobileTenantCode } from "@/services/request";
import { nav, ui } from "@/platform/bridge";
import { safeDecodeURIComponent } from "@/utils/mobileFormat";
import "./login.scss";

const isWeapp = process.env.TARO_ENV === "weapp";

const ASTRO_PALETTE = {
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
};

function extractTenantCodeFromUrl(query?: Record<string, string | undefined>): string {
  if (query?.tenantCode) return String(query.tenantCode).trim();
  if (query?.tenant) return String(query.tenant).trim();
  if (!isWeapp && typeof window !== "undefined") {
    if (window.location.search) {
      const sp = new URLSearchParams(window.location.search);
      const c = sp.get("tenantCode") || sp.get("tenant");
      if (c) return c.trim();
    }
    if (window.location.hash.includes("?")) {
      const hp = new URLSearchParams(window.location.hash.split("?")[1]);
      const c = hp.get("tenantCode") || hp.get("tenant");
      if (c) return c.trim();
    }
  }
  return "";
}

export default function LoginPage() {
  const login = useAuthStore((s) => s.login);
  const [tenantCode, setTenantCode] = useState("");
  const [clientId, setClientId] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [focusField, setFocusField] = useState<"username" | "password" | null>(null);
  const [portal, setPortal] = useState<MobilePortalEntry | null>(null);
  const [editingCompany, setEditingCompany] = useState(false);
  const [companyCode, setCompanyCode] = useState("");
  const [companyError, setCompanyError] = useState("");
  const portalRevisionRef = useRef(0);
  const returnToRef = useRef("");

  const isPrivateDeployment =
    portal?.deployment?.mode === "PRIVATE" || portal?.deployment?.multiWorkspaceSwitchEnabled === false;
  const isTenantPortal = Boolean(tenantCode && tenantCode.toLowerCase() !== "platform");
  const currentTenantTitle =
    portal?.clientName || (tenantCode ? `${tenantCode.toUpperCase()} 企业工作台` : "企业空间");

  const selectPortal = useCallback((code: string, manual = false) => {
    const rev = ++portalRevisionRef.current;
    setCompanyError("");
    mobileApi
      .portalEntry({ tenantCode: code || undefined, terminalCode: "h5" })
      .then((entry) => {
        if (rev !== portalRevisionRef.current) return;
        setPortal(entry);
        setClientId(entry.clientId || "");
        setTenantCode(entry.tenantCode || code);
        if (manual) {
          setUsername("");
          setPassword("");
          setEditingCompany(false);
        }
      })
      .catch(() => {
        if (manual && rev === portalRevisionRef.current) {
          setCompanyError("未能加载企业入口，请核对编号和网络后重试");
          setEditingCompany(true);
        }
      });
  }, []);

  useLoad((query) => {
    if (query?.returnTo) returnToRef.current = safeDecodeURIComponent(query.returnTo);
    const initialTenant = extractTenantCodeFromUrl(query) || getMobileTenantCode() || "";
    selectPortal(initialTenant);
  });

  useEffect(() => {
    setMfaRequired(false);
    setTotpCode("");
  }, [tenantCode, username]);

  const applyCompany = () => {
    const code = companyCode.trim();
    if (!code) {
      setCompanyError("请输入管理员提供的企业编号");
      return;
    }
    selectPortal(code, true);
  };

  const switchToPlatform = () => {
    if (!isWeapp && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("tenantCode");
      url.searchParams.delete("tenant");
      if (url.hash.includes("?")) {
        url.hash = url.hash.split("?")[0];
      }
      window.history.replaceState({}, "", url.toString());
    }
    selectPortal("");
    ui.toast("已切换至平台控制台");
  };

  const handleForgotPassword = () => {
    Taro.hideToast();
    void Taro.showModal({
      title: "密码找回提示",
      content: "请联系平台管理员或在电脑端工作台进行身份凭证重置。",
      showCancel: false,
      confirmText: "我知道了"
    });
  };

  const handleLogin = async () => {
    if (loading) return;
    if (!username.trim()) {
      ui.toast("请输入账号");
      return;
    }
    if (!password) {
      ui.toast("请输入密码");
      return;
    }
    if (mfaRequired && !totpCode.trim()) {
      ui.toast("请输入动态验证码或恢复码");
      return;
    }
    setLoading(true);
    try {
      await login({
        username: username.trim(),
        password,
        totpCode: mfaRequired ? totpCode.trim() : undefined,
        clientId: clientId || undefined,
        terminalCode: "h5",
        tenantCode: (tenantCode.trim() && tenantCode.trim().toLowerCase() !== "platform") ? tenantCode.trim() : undefined
      });
      const needReset = Boolean(useAuthStore.getState().user?.needResetPassword);
      ui.toast(needReset ? "首次登录请先修改初始密码" : "登录成功", "success");
      setTimeout(() => {
        if (needReset) {
          nav.reLaunch("/pages/profile/password?forced=1");
        } else if (returnToRef.current && returnToRef.current.startsWith("/pages/")) {
          nav.reLaunch(returnToRef.current);
        } else {
          nav.switchTab("/pages/index/index");
        }
      }, 320);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "登录失败，请检查账号密码";
      if ((err as { code?: string })?.code === "AUTH_MFA_REQUIRED" || msg.includes("MFA") || msg.includes("动态")) setMfaRequired(true);
      ui.toast(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className="mobile-login-shell">
      {/* 1. PC 同款宏观宇宙微光背景 */}
      <View className="universe-aurora">
        <View className="aurora-orb orb-primary" />
        <View className="aurora-orb orb-secondary" />
        <View className="aurora-orb orb-core" />
        <View className="aurora-orb orb-bottom" />
        <View className="universe-grid" />
        <View className="universe-stars" />
      </View>

      {/* 2. PC 同款天体仪动态星轨 */}
      <View className="cosmic-astrolabe-zone">
        {isWeapp ? (
          <View className="weapp-orbit-fallback">
            <TianshuLogo size={54} />
          </View>
        ) : (
          <svg viewBox="0 0 640 640" fill="none" xmlns="http://www.w3.org/2000/svg" className="grand-astrolabe">
            <defs>
              <radialGradient id="cosmos-nebula-ts-mobile" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={ASTRO_PALETTE.nebulaCenter} stopOpacity="0.34" />
                <stop offset="44%" stopColor={ASTRO_PALETTE.nebulaMid} stopOpacity="0.20" />
                <stop offset="100%" stopColor={ASTRO_PALETTE.nebulaEdge} stopOpacity="0" />
              </radialGradient>
              <radialGradient id="cosmos-core-aura-ts-mobile" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={ASTRO_PALETTE.coreAuraCenter} stopOpacity="0.56" />
                <stop offset="46%" stopColor={ASTRO_PALETTE.coreAuraMid} stopOpacity="0.24" />
                <stop offset="100%" stopColor={ASTRO_PALETTE.nebulaEdge} stopOpacity="0" />
              </radialGradient>
              <linearGradient id="orbit-grad-a-ts-mobile" x1="56" y1="420" x2="584" y2="220" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={ASTRO_PALETTE.orbitStart} stopOpacity="0.22" />
                <stop offset="50%" stopColor={ASTRO_PALETTE.orbitMid} stopOpacity="0.96" />
                <stop offset="100%" stopColor={ASTRO_PALETTE.orbitEnd} stopOpacity="0.26" />
              </linearGradient>
              <linearGradient id="orbit-grad-b-ts-mobile" x1="88" y1="200" x2="552" y2="440" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={ASTRO_PALETTE.orbitMid} stopOpacity="0.18" />
                <stop offset="50%" stopColor={ASTRO_PALETTE.orbitStart} stopOpacity="0.82" />
                <stop offset="100%" stopColor={ASTRO_PALETTE.orbitMid} stopOpacity="0.22" />
              </linearGradient>
              <linearGradient id="orbit-grad-c-ts-mobile" x1="200" y1="110" x2="440" y2="530" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={ASTRO_PALETTE.orbitMid} stopOpacity="0.12" />
                <stop offset="50%" stopColor={ASTRO_PALETTE.orbitEnd} stopOpacity="0.50" />
                <stop offset="100%" stopColor={ASTRO_PALETTE.orbitMid} stopOpacity="0.14" />
              </linearGradient>
              <linearGradient id="star-prism-ts-mobile" x1="240" y1="236" x2="400" y2="404" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={ASTRO_PALETTE.starTop} />
                <stop offset="48%" stopColor={ASTRO_PALETTE.starMid} />
                <stop offset="100%" stopColor={ASTRO_PALETTE.starBottom} />
              </linearGradient>
              <linearGradient id="radar-cone-ts-mobile" x1="320" y1="320" x2="520" y2="112" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={ASTRO_PALETTE.orbitMid} stopOpacity="0.22" />
                <stop offset="65%" stopColor={ASTRO_PALETTE.orbitEnd} stopOpacity="0.06" />
                <stop offset="100%" stopColor={ASTRO_PALETTE.orbitMid} stopOpacity="0" />
              </linearGradient>
            </defs>

            <circle cx="320" cy="320" r="280" fill="url(#cosmos-nebula-ts-mobile)" />
            <circle cx="320" cy="320" r="170" fill="url(#cosmos-core-aura-ts-mobile)" />
            <circle cx="320" cy="320" r="276" stroke={ASTRO_PALETTE.ringOuter} strokeWidth="1.2" strokeDasharray="2 10" className="astro-ring-outer" />
            <circle cx="320" cy="320" r="228" stroke={ASTRO_PALETTE.ringMiddle} strokeWidth="1.15" strokeDasharray="18 10 2 10" className="astro-ring-middle" />
            <circle cx="320" cy="320" r="164" stroke={ASTRO_PALETTE.ringInner} strokeWidth="1" />
            <circle cx="320" cy="320" r="104" stroke={ASTRO_PALETTE.ringInnerDash} strokeWidth="1" strokeDasharray="3 6" />
            <path d="M320 320 L320 44 A276 276 0 0 1 528 138 Z" fill="url(#radar-cone-ts-mobile)" className="astro-radar-sweep" />
            <ellipse cx="320" cy="320" rx="210" ry="62" transform="rotate(-68 320 320)" stroke="url(#orbit-grad-c-ts-mobile)" strokeWidth="1.35" />
            <ellipse cx="320" cy="320" rx="252" ry="78" transform="rotate(28 320 320)" stroke="url(#orbit-grad-b-ts-mobile)" strokeWidth="1.6" />
            <ellipse cx="320" cy="320" rx="252" ry="78" transform="rotate(28 320 320)" stroke={ASTRO_PALETTE.pulseSecondary} strokeWidth="2.2" strokeDasharray="36 440" className="astro-pulse-track-rev" />
            <ellipse cx="320" cy="320" rx="268" ry="86" transform="rotate(-24 320 320)" stroke="url(#orbit-grad-a-ts-mobile)" strokeWidth="2" />
            <ellipse cx="320" cy="320" rx="268" ry="86" transform="rotate(-24 320 320)" stroke={ASTRO_PALETTE.pulsePrimary} strokeWidth="2.6" strokeDasharray="48 460" className="astro-pulse-track" />
            <circle cx="320" cy="320" r="56" stroke={ASTRO_PALETTE.resonanceStroke} strokeWidth="1.5" strokeOpacity="0.48" className="astro-resonance-ring" />
            <g className="astro-core-star">
              <path d="M320 232L341 299L408 320L341 341L320 408L299 341L232 320L299 299Z" fill="url(#star-prism-ts-mobile)" />
              <path d="M320 232L341 299L320 320L232 320L299 299Z" fill="#FFFFFF" fillOpacity={ASTRO_PALETTE.starHighlightOpacity} />
              <path d="M320 292L348 320L320 348L292 320Z" fill={ASTRO_PALETTE.starCorePivot} fillOpacity="0.72" />
              <circle cx="320" cy="320" r="12" fill={ASTRO_PALETTE.orbitMid} fillOpacity="0.34" />
              <circle cx="320" cy="320" r="6" fill={ASTRO_PALETTE.starCenterDot} />
            </g>
            <g className="astro-satellites">
              <circle cx="142" cy="238" r="9" fill={ASTRO_PALETTE.sat1} fillOpacity="0.22" />
              <circle cx="142" cy="238" r="4.2" fill={ASTRO_PALETTE.sat1} />
              <circle cx="498" cy="242" r="10" fill={ASTRO_PALETTE.sat2} fillOpacity="0.24" />
              <circle cx="498" cy="242" r="4.5" fill={ASTRO_PALETTE.sat2} />
              <circle cx="204" cy="424" r="8.5" fill={ASTRO_PALETTE.sat3} fillOpacity="0.24" />
              <circle cx="204" cy="424" r="3.8" fill={ASTRO_PALETTE.sat3} />
              <circle cx="462" cy="398" r="9" fill={ASTRO_PALETTE.sat4} fillOpacity="0.22" />
              <circle cx="462" cy="398" r="4" fill={ASTRO_PALETTE.sat4} />
              <circle cx="358" cy="146" r="7.5" fill={ASTRO_PALETTE.sat5} fillOpacity="0.24" />
              <circle cx="358" cy="146" r="3.4" fill={ASTRO_PALETTE.sat5} />
            </g>
          </svg>
        )}
      </View>

      <View className="login-card">
        <View className="brand-header">
          <View className="logo-wrap">
            <TianshuLogo size={38} />
          </View>
          <Text className="brand-name">{isTenantPortal ? currentTenantTitle : "天枢协同云平台"}</Text>
          {isTenantPortal && !isPrivateDeployment && (
            <View className="platform-switch-pill" onClick={switchToPlatform}>
              <Text className="platform-switch-text">平台入口 →</Text>
            </View>
          )}
        </View>

        <View className="form-body">
          {isPrivateDeployment && portal?.deployment?.licenseValid === false && (
            <Text className="company-error">企业私有化授权已到期或无效，请联系管理员续签授权文件</Text>
          )}
          {editingCompany && !isPrivateDeployment && (
            <View className="company-picker">
              <Text>企业编号</Text>
              <View className="company-picker-controls">
                <Input
                  className="company-picker-input"
                  value={companyCode}
                  maxlength={64}
                  placeholder="管理员提供的企业编号"
                  onInput={(e) => setCompanyCode(e.detail.value)}
                  onConfirm={applyCompany}
                />
                <View className="forgot-btn" onClick={applyCompany}>
                  <Text>确认</Text>
                </View>
              </View>
            </View>
          )}
          {companyError && <Text className="company-error">{companyError}</Text>}

          <View className={`input-cell${focusField === "username" ? " is-focused" : ""}`}>
            <View className="cell-icon">
              {isWeapp ? (
                <Text>账</Text>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              )}
            </View>
            <Input
              className="cell-input"
              value={username}
              placeholder="账号"
              onInput={(e) => setUsername(e.detail.value)}
              onFocus={() => setFocusField("username")}
              onBlur={() => setFocusField(null)}
            />
          </View>

          <View className={`input-cell${focusField === "password" ? " is-focused" : ""}`}>
            <View className="cell-icon">
              {isWeapp ? (
                <Text>密</Text>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              )}
            </View>
            <Input
              className="cell-input"
              password={!showPassword}
              value={password}
              placeholder="密码"
              onInput={(e) => setPassword(e.detail.value)}
              onFocus={() => setFocusField("password")}
              onBlur={() => setFocusField(null)}
              onConfirm={() => void handleLogin()}
            />
            <View className="eye-toggle-btn" onClick={() => setShowPassword((v) => !v)}>
              {isWeapp ? (
                <Text>{showPassword ? "隐" : "显"}</Text>
              ) : showPassword ? (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#52647e" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                  <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                  <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                  <line x1="2" y1="2" x2="22" y2="22" />
                </svg>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#52647e" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </View>
          </View>

          {mfaRequired && (
            <View className="input-cell">
              <Input
                className="cell-input"
                value={totpCode}
                placeholder="动态验证码或恢复码"
                onInput={(e) => setTotpCode(e.detail.value)}
                onConfirm={() => void handleLogin()}
              />
            </View>
          )}

          <View className="sub-actions-row">
            <View />
            <View className="forgot-btn" onClick={handleForgotPassword}>
              <Text>忘记密码？</Text>
            </View>
          </View>

          <View
            className={`login-submit-btn${loading ? " is-disabled" : ""}${username.trim() && password ? " is-ready" : ""}`}
            onClick={() => void handleLogin()}
          >
            <Text className="submit-text">{loading ? "登录中..." : "登录"}</Text>
            <Text className="submit-arrow">→</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
