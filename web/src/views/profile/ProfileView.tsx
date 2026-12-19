import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, KeyRound, Laptop, ShieldCheck, User as UserIcon } from "lucide-react";
import {
  fetchMyProfileSessions,
  fetchUserProfile,
  revokeMyProfileSession,
  revokeOtherMyProfileSessions,
  updateUserPassword,
  updateUserProfile,
  uploadUserAvatar
} from "@saas-basics/core-sdk/api/profile";
import {
  clearAuthContext,
  disableMfa,
  enableMfa,
  fetchAssignmentOptions,
  fetchMfaStatus,
  selectAuthContext,
  setupMfa,
  type MfaSetupResponse
} from "@saas-basics/core-sdk/api/auth";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { formatDateTime } from "@saas-basics/shared-domain";
import {
  Button,
  ControlSurface,
  InlineAlert,
  Input,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { useAuthImageUrl } from "@/hooks/useAuthImageUrl";

type ProfileTab = "basic" | "org" | "security" | "logs";

function localizeProfileTenant(tenantName?: string | null, tenantCode?: string | null): string {
  const name = (tenantName || "").trim();
  const code = (tenantCode || "").trim();
  if (name && name.toUpperCase() !== "PLATFORM") return name;
  if (!code || code.toUpperCase() === "PLATFORM") return "平台空间";
  return code;
}

function localizeProfileUserType(userType?: string | null): string {
  const key = (userType || "").trim().toUpperCase();
  switch (key) {
    case "PLATFORM":
      return "平台账号";
    case "SUPER_ADMIN":
      return "超级管理员";
    case "TENANT_ADMIN":
      return "企业管理员";
    case "TENANT_USER":
      return "企业成员";
    case "TENANT":
      return "租户账号";
    case "EMPLOYEE":
    case "STAFF":
      return "员工账号";
    case "SYSTEM":
      return "系统管理";
    case "MOBILE":
    case "APP":
      return "移动端会话";
    case "WEB":
    case "":
      return "Web 网页端";
    default:
      return userType || "Web 网页端";
  }
}

function localizeProfileScopeType(scopeType?: string | null): string {
  switch ((scopeType || "").trim().toUpperCase()) {
    case "ALL":
    case "ALL_ACCESS":
      return "全部数据";
    case "DEPT_AND_CHILDREN":
    case "DEPARTMENT_AND_CHILDREN":
      return "本部门及下级";
    case "DEPT_ONLY":
    case "DEPARTMENT":
      return "仅本部门";
    case "ORG_AND_CHILDREN":
      return "本公司及分支";
    case "SELF_AND_SUBORDINATES":
      return "本人及下级";
    case "SELF":
    case "SELF_ONLY":
      return "仅本人";
    case "CUSTOM":
      return "自定义范围";
    default:
      return scopeType || "默认范围";
  }
}

export default function ProfileView() {
  const qc = useQueryClient();
  const updateUserSnapshot = useAuthStore((s) => s.updateUserSnapshot);
  const [tab, setTab] = useState<ProfileTab>("basic");

  const profileQuery = useQuery({
    queryKey: ["profile", "me"],
    queryFn: async () => (await fetchUserProfile()).data
  });

  const sessionsQuery = useQuery({
    queryKey: queryKeys.auth.sessions(),
    queryFn: async () => (await fetchMyProfileSessions()).data,
    enabled: tab === "security"
  });

  const mfaQuery = useQuery({
    queryKey: ["auth", "mfa-status"],
    queryFn: fetchMfaStatus,
    enabled: tab === "security"
  });

  const assignmentsQ = useQuery({
    queryKey: ["auth", "assignment-options"],
    queryFn: fetchAssignmentOptions,
    enabled: tab === "org"
  });

  const avatarMut = useMutation({
    mutationFn: (file: File) => uploadUserAvatar(file),
    onSuccess: (res) => {
      toast.success("个人头像已更新");
      if (res.data?.avatarUrl) {
        updateUserSnapshot({ avatarUrl: res.data.avatarUrl });
      }
      void qc.invalidateQueries({ queryKey: ["profile", "me"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "上传头像失败"))
  });

  const switchAssignMut = useMutation({
    mutationFn: (publicId: string) => (publicId ? selectAuthContext(publicId) : clearAuthContext()),
    onSuccess: (user) => {
      updateUserSnapshot(user);
      toast.success("当前任职上下文已切换，正在刷新工作区...");
      window.setTimeout(() => window.location.reload(), 400);
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "切换任职上下文失败"))
  });

  const profile = profileQuery.data;
  const resolvedAvatarUrl = useAuthImageUrl(profile?.avatarUrl);
  const [avatarBroken, setAvatarBroken] = useState(false);

  useEffect(() => {
    setAvatarBroken(false);
  }, [resolvedAvatarUrl]);

  const [basic, setBasic] = useState({
    nickname: "",
    mobile: "",
    email: "",
    workLocation: "",
    bio: ""
  });

  useEffect(() => {
    if (!profile) return;
    setBasic({
      nickname: profile.nickname || "",
      mobile: profile.mobile || "",
      email: profile.email || "",
      workLocation: profile.workLocation || "",
      bio: profile.bio || ""
    });
  }, [profile]);

  const [pwd, setPwd] = useState({ oldPassword: "", newPassword: "", confirmPassword: "" });
  const [mfaSetup, setMfaSetup] = useState<MfaSetupResponse | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaDisablePwd, setMfaDisablePwd] = useState("");

  const saveProfileMut = useMutation({
    mutationFn: () =>
      updateUserProfile({
        nickname: basic.nickname.trim(),
        mobile: basic.mobile.trim() || undefined,
        email: basic.email.trim() || undefined,
        workLocation: basic.workLocation.trim() || undefined,
        bio: basic.bio.trim() || undefined
      }),
    onSuccess: (res) => {
      toast.success("个人资料已更新");
      if (res.data) {
        updateUserSnapshot({ nickname: res.data.nickname });
      }
      void qc.invalidateQueries({ queryKey: ["profile", "me"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "保存资料失败"))
  });

  const changePwdMut = useMutation({
    mutationFn: () => updateUserPassword({ oldPassword: pwd.oldPassword, newPassword: pwd.newPassword }),
    onSuccess: () => {
      toast.success("登录密码修改成功");
      setPwd({ oldPassword: "", newPassword: "", confirmPassword: "" });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "修改密码失败"))
  });

  const revokeSessionMut = useMutation({
    mutationFn: revokeMyProfileSession,
    onSuccess: () => {
      toast.success("会话已下线");
      void qc.invalidateQueries({ queryKey: queryKeys.auth.sessions() });
    }
  });

  const revokeOthersMut = useMutation({
    mutationFn: revokeOtherMyProfileSessions,
    onSuccess: () => {
      toast.success("已下线所有其它在线设备");
      void qc.invalidateQueries({ queryKey: queryKeys.auth.sessions() });
    }
  });

  const handleSetupMfa = async () => {
    try {
      const data = await setupMfa();
      setMfaSetup(data);
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "初始化 MFA 失败"));
    }
  };

  const handleEnableMfa = async () => {
    if (!mfaCode.trim()) return;
    try {
      await enableMfa(mfaCode.trim());
      toast.success("TOTP 双因子认证已开启");
      setMfaSetup(null);
      setMfaCode("");
      void qc.invalidateQueries({ queryKey: ["auth", "mfa-status"] });
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "验证动态码失败"));
    }
  };

  const handleDisableMfa = async () => {
    if (!mfaDisablePwd) {
      toast.warning("请输入当前密码以关闭 MFA");
      return;
    }
    try {
      await disableMfa(mfaDisablePwd, mfaCode.trim());
      toast.success("已关闭 MFA 认证");
      setMfaDisablePwd("");
      setMfaCode("");
      void qc.invalidateQueries({ queryKey: ["auth", "mfa-status"] });
    } catch (e) {
      toast.error(extractApiErrorMessage(e, "关闭 MFA 失败"));
    }
  };

  return (
    <ControlSurface
      title="个人设置与安全中心"
      badge={
        profile ? (
          <StatusBadge tone={(profile.securityScore ?? 60) >= 80 ? "success" : "warning"}>
            安全分 {profile.securityScore ?? 60}
          </StatusBadge>
        ) : null
      }
      actions={
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: "basic", label: "基本资料" },
            { value: "org", label: "组织与权限" },
            { value: "security", label: "密码与 MFA" },
            { value: "logs", label: "登录记录" }
          ]}
        />
      }
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Identity Summary */}
        <SurfaceCard className="lg:col-span-4 flex flex-col gap-4 h-fit">
          <div className="flex items-center gap-3.5">
            <label className="group relative flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl bg-brand-soft text-xl font-bold text-brand-text">
              {resolvedAvatarUrl && !avatarBroken ? (
                <img
                  src={resolvedAvatarUrl}
                  alt={profile?.nickname || "avatar"}
                  className="h-full w-full object-cover"
                  onError={() => setAvatarBroken(true)}
                />
              ) : (
                (profile?.nickname || profile?.username || "U").slice(0, 1).toUpperCase()
              )}
              <span className="absolute inset-0 flex items-center justify-center bg-slate-950/50 text-white opacity-0 transition-opacity group-hover:opacity-100">
                <Camera className="h-4 w-4" />
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) avatarMut.mutate(file);
                  e.target.value = "";
                }}
              />
            </label>
            <div className="min-w-0">
              <div className="truncate text-base font-semibold text-fg">
                {profile?.nickname || profile?.username || "-"}
              </div>
              <div className="truncate text-xs text-fg-muted">
                @{profile?.username} · {localizeProfileTenant(profile?.tenantName, profile?.tenantCode)}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {(profile?.roles ?? []).map((r) => (
                  <StatusBadge key={r} tone="primary">{r}</StatusBadge>
                ))}
              </div>
            </div>
          </div>

          <div className="divide-y divide-line-subtle border-t border-line-subtle text-xs">
            <div className="flex justify-between py-2.5">
              <span className="text-fg-muted">最近登录时间</span>
              <span className="tabular-nums text-fg">{formatDateTime(profile?.lastLoginAt)}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-fg-muted">最近登录 IP</span>
              <span className="font-mono text-fg">{profile?.lastLoginIp || "-"}</span>
            </div>
            <div className="flex justify-between py-2.5">
              <span className="text-fg-muted">双因子认证</span>
              <StatusBadge tone={profile?.mfaEnabled ? "success" : "neutral"}>
                {profile?.mfaEnabled ? "已开启" : "未开启"}
              </StatusBadge>
            </div>
          </div>
        </SurfaceCard>

        {/* Right Detail Panel */}
        <SurfaceCard className="lg:col-span-8">
          {tab === "basic" && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <UserIcon className="h-4 w-4 text-brand" />
                基础资料维护
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">显示昵称</label>
                  <Input
                    value={basic.nickname}
                    onChange={(e) => setBasic({ ...basic, nickname: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">手机号码</label>
                  <Input
                    value={basic.mobile}
                    onChange={(e) => setBasic({ ...basic, mobile: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">电子邮箱</label>
                  <Input
                    value={basic.email}
                    onChange={(e) => setBasic({ ...basic, email: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-fg-secondary">办公地点</label>
                  <Input
                    value={basic.workLocation}
                    onChange={(e) => setBasic({ ...basic, workLocation: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-fg-secondary">个人简介</label>
                <Textarea
                  value={basic.bio}
                  onChange={(e) => setBasic({ ...basic, bio: e.target.value })}
                  rows={3}
                />
              </div>
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  loading={saveProfileMut.isPending}
                  onClick={() => saveProfileMut.mutate()}
                >
                  保存基本资料
                </Button>
              </div>
            </div>
          )}

          {tab === "org" && (
            <div className="flex flex-col gap-4">
              <h3 className="text-sm font-semibold text-fg">组织归属与数据权限范围</h3>
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-line-subtle bg-surface-subtle p-4 text-xs">
                <div>
                  <span className="text-fg-muted">所属部门路径</span>
                  <div className="mt-1 font-medium text-fg">
                    {profile?.employeeInfo?.deptFullPath || profile?.employeeInfo?.deptName || "未绑定员工档案"}
                  </div>
                </div>
                <div>
                  <span className="text-fg-muted">主岗位</span>
                  <div className="mt-1 font-medium text-fg">{profile?.employeeInfo?.positionName || "-"}</div>
                </div>
              </div>
              {(assignmentsQ.data ?? []).length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-fg-muted">多组织任职上下文切换</span>
                    <Button
                      variant="ghost"
                      size="xs"
                      loading={switchAssignMut.isPending}
                      onClick={() => switchAssignMut.mutate("")}
                    >
                      恢复默认任职
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(assignmentsQ.data ?? []).map((item) => {
                      const active = profile?.employeeInfo?.activeAssignmentPublicId === item.publicId;
                      return (
                        <button
                          key={item.publicId}
                          type="button"
                          onClick={() => !active && switchAssignMut.mutate(item.publicId)}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                            active
                              ? "border-brand bg-brand-soft text-brand-text"
                              : "border-line-subtle bg-surface-subtle hover:border-line-strong"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium">
                              {[item.organizationName, item.unitName].filter(Boolean).join(" / ") || "组织单元"}
                            </div>
                            <div className="truncate text-[11px] text-fg-muted">{item.positionName || "标准岗位"}</div>
                          </div>
                          {active && <StatusBadge tone="primary">当前</StatusBadge>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-fg-muted">已授权数据范围</span>
                {(profile?.dataScopes ?? []).length === 0 ? (
                  <div className="text-xs text-fg-muted">默认遵循角色基础权限范围</div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {profile?.dataScopes.map((ds, i) => (
                      <StatusBadge key={i} tone="neutral">
                        {ds.roleName} · {ds.scopeName || localizeProfileScopeType(ds.scopeType)}
                      </StatusBadge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "security" && (
            <div className="flex flex-col gap-6">
              {/* Password Change */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                  <KeyRound className="h-4 w-4 text-brand" />
                  修改登录密码
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Input
                    type="password"
                    placeholder="当前密码"
                    value={pwd.oldPassword}
                    onChange={(e) => setPwd({ ...pwd, oldPassword: e.target.value })}
                  />
                  <Input
                    type="password"
                    placeholder="新密码（至少8位）"
                    value={pwd.newPassword}
                    onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })}
                  />
                  <Input
                    type="password"
                    placeholder="确认新密码"
                    value={pwd.confirmPassword}
                    onChange={(e) => setPwd({ ...pwd, confirmPassword: e.target.value })}
                  />
                </div>
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    loading={changePwdMut.isPending}
                    onClick={() => {
                      if (!pwd.oldPassword || pwd.newPassword.length < 8) {
                        toast.warning("请填写原密码及至少 8 位新密码");
                        return;
                      }
                      if (pwd.newPassword !== pwd.confirmPassword) {
                        toast.warning("两次输入的新密码不一致");
                        return;
                      }
                      changePwdMut.mutate();
                    }}
                  >
                    更新密码
                  </Button>
                </div>
              </div>

              {/* TOTP MFA */}
              <div className="border-t border-line-subtle pt-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                    <ShieldCheck className="h-4 w-4 text-success" />
                    双因子动态认证 (TOTP MFA)
                  </div>
                  <StatusBadge tone={mfaQuery.data?.enabled ? "success" : "neutral"}>
                    {mfaQuery.data?.enabled ? "已保护" : "未开启"}
                  </StatusBadge>
                </div>
                {!mfaQuery.data?.enabled ? (
                  mfaSetup ? (
                    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-subtle p-4">
                      <InlineAlert tone="info" title="请在 Authenticator 应用中手动录入密钥">
                        <span className="font-mono">{mfaSetup.secret}</span>
                      </InlineAlert>
                      <div className="flex gap-2">
                        <Input
                          value={mfaCode}
                          onChange={(e) => setMfaCode(e.target.value)}
                          placeholder="输入 6 位动态验证码"
                          className="max-w-[220px]"
                        />
                        <Button variant="primary" onClick={handleEnableMfa}>验证并开启</Button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <Button variant="outline" onClick={handleSetupMfa}>生成 TOTP 绑定密钥</Button>
                    </div>
                  )
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      type="password"
                      placeholder="输入当前密码"
                      value={mfaDisablePwd}
                      onChange={(e) => setMfaDisablePwd(e.target.value)}
                      className="w-48"
                    />
                    <Input
                      placeholder="6位动态码（可选）"
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      className="w-40"
                    />
                    <Button variant="dangerOutline" onClick={handleDisableMfa}>关闭 MFA</Button>
                  </div>
                )}
              </div>

              {/* Active Online Sessions */}
              <div className="border-t border-line-subtle pt-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                    <Laptop className="h-4 w-4 text-brand" />
                    在线登录会话 ({sessionsQuery.data?.length ?? 0})
                  </div>
                  <Button
                    variant="outline"
                    size="xs"
                    loading={revokeOthersMut.isPending}
                    onClick={() => revokeOthersMut.mutate()}
                  >
                    下线其它设备
                  </Button>
                </div>
                <div className="divide-y divide-line-subtle rounded-xl border border-line">
                  {(sessionsQuery.data ?? []).map((s) => (
                    <div key={s.sessionNo} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-fg flex items-center gap-2">
                          <span>{localizeProfileUserType(s.userType)}</span>
                          <span className="font-mono text-fg-muted">{s.loginIp || "-"}</span>
                        </div>
                        <div className="text-[11px] text-fg-muted">
                          登录于 {formatDateTime(s.loginTime)} · 过期 {formatDateTime(s.expireAt)}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => revokeSessionMut.mutate(s.sessionNo)}
                      >
                        踢下线
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "logs" && (
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-fg">近期登录日志</h3>
              <div className="divide-y divide-line-subtle rounded-xl border border-line">
                {(profile?.recentLogs ?? []).map((log) => (
                  <div key={log.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      <StatusBadge tone={log.success ? "success" : "danger"}>
                        {log.success ? "成功" : "失败"}
                      </StatusBadge>
                      <span className="font-mono text-fg">{log.loginIp}</span>
                      {log.failReason && <span className="text-danger">{log.failReason}</span>}
                    </div>
                    <span className="tabular-nums text-fg-muted">{formatDateTime(log.occurredAt)}</span>
                  </div>
                ))}
                {(profile?.recentLogs ?? []).length === 0 && (
                  <div className="py-10 text-center text-xs text-fg-muted">暂无近期登录记录</div>
                )}
              </div>
            </div>
          )}
        </SurfaceCard>
      </div>
    </ControlSurface>
  );
}
