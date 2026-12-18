import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  CheckCircle2,
  Database,
  KeyRound,
  Play,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle
} from "lucide-react";
import {
  fetchIamDepartments,
  fetchIamUsers,
  fetchUserPermissionInspection,
  simulatePermission,
  type PermissionSimulationResponse
} from "@saas-basics/core-sdk/api/iam";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  EmptyState,
  InlineAlert,
  Input,
  KpiStrip,
  SegmentedTabs,
  StatusBadge,
  SurfaceCard,
  cn
} from "@saas-basics/ui";

export function IamPermissionInspector() {
  const [selectedUserId, setSelectedUserId] = useState<number>(0);
  const [userKeyword, setUserKeyword] = useState("");
  const [detailTab, setDetailTab] = useState<"menus" | "buttons" | "datascope" | "simulate">("menus");
  const [permKeyword, setPermKeyword] = useState("");

  // Simulation form state
  const [simActionCode, setSimActionCode] = useState("");
  const [simMenuCode, setSimMenuCode] = useState("");
  const [simTargetDeptId, setSimTargetDeptId] = useState<string>("");
  const [simResult, setSimResult] = useState<PermissionSimulationResponse | null>(null);

  const usersQ = useQuery({
    queryKey: ["iam", "users"],
    queryFn: fetchIamUsers
  });

  const deptsQ = useQuery({
    queryKey: ["iam", "departments"],
    queryFn: fetchIamDepartments
  });

  const users = useMemo(() => usersQ.data ?? [], [usersQ.data]);
  const activeUserId = selectedUserId || users[0]?.id || 0;

  const filteredUsers = useMemo(() => {
    const kw = userKeyword.trim().toLowerCase();
    if (!kw) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(kw) ||
        (u.nickname || "").toLowerCase().includes(kw) ||
        (u.email || "").toLowerCase().includes(kw)
    );
  }, [userKeyword, users]);

  const inspectQ = useQuery({
    queryKey: ["iam", "permission-inspection", activeUserId],
    queryFn: () => fetchUserPermissionInspection(activeUserId),
    enabled: activeUserId > 0
  });

  const simMut = useMutation({
    mutationFn: () =>
      simulatePermission({
        userId: activeUserId,
        actionCode: simActionCode.trim() || undefined,
        menuCode: simMenuCode.trim() || undefined,
        targetDepartmentId: simTargetDeptId ? Number(simTargetDeptId) : undefined
      }),
    onSuccess: (res) => {
      setSimResult(res);
      toast.success(res.overallGranted ? "权限仿真通过（ALLOW）" : "权限仿真拒绝（DENY）");
    },
    onError: (err) => toast.error(extractApiErrorMessage(err, "权限仿真执行失败"))
  });

  const data = inspectQ.data;
  const filteredMenus = useMemo(() => {
    const list = data?.menus ?? [];
    const kw = permKeyword.trim().toLowerCase();
    if (!kw) return list;
    return list.filter(
      (m) =>
        m.menuName.toLowerCase().includes(kw) ||
        m.menuCode.toLowerCase().includes(kw) ||
        (m.path || "").toLowerCase().includes(kw)
    );
  }, [data?.menus, permKeyword]);

  const filteredButtons = useMemo(() => {
    const list = data?.buttonPermissions ?? [];
    const kw = permKeyword.trim().toLowerCase();
    if (!kw) return list;
    return list.filter((code) => code.toLowerCase().includes(kw));
  }, [data?.buttonPermissions, permKeyword]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left user picker list */}
      <SurfaceCard className="lg:col-span-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-line-subtle pb-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg">
            <UserCheck className="h-4 w-4 text-brand" />
            选择诊断对象
          </div>
          <StatusBadge tone="neutral">{users.length} 人</StatusBadge>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-muted" />
          <input
            value={userKeyword}
            onChange={(e) => setUserKeyword(e.target.value)}
            placeholder="搜索用户名、姓名或部门..."
            className="h-8 w-full rounded-lg border border-line bg-surface-subtle pl-8 pr-2.5 text-xs text-fg focus:border-brand focus:bg-surface focus:outline-none"
          />
        </div>

        <div className="max-h-[540px] divide-y divide-line-subtle overflow-y-auto rounded-lg border border-line-subtle">
          {filteredUsers.map((u) => {
            const active = u.id === activeUserId;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setSelectedUserId(u.id);
                  setSimResult(null);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors cursor-pointer",
                  active ? "bg-brand-soft text-brand-text" : "hover:bg-surface-hover"
                )}
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">
                    {u.nickname || u.username}{" "}
                    <span className="font-mono font-normal text-fg-muted">@{u.username}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-fg-muted">
                    {u.email || u.mobile || `账号 #${u.id}`}
                  </div>
                </div>
                <StatusBadge tone={u.status === "ENABLED" ? "success" : "danger"}>
                  {u.status === "ENABLED" ? "启用" : "停用"}
                </StatusBadge>
              </button>
            );
          })}
          {filteredUsers.length === 0 && (
            <div className="py-10 text-center text-xs text-fg-muted">未匹配到账号</div>
          )}
        </div>
      </SurfaceCard>

      {/* Right inspection details & simulator */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {!data ? (
          <SurfaceCard>
            <EmptyState
              title={inspectQ.isLoading ? "正在透视账号生效权限..." : "请选择左侧账号开始权限诊断"}
              description="实时计算该账号在当前租户下的有效角色、菜单、按钮权限码、数据权限范围与 SQL 隔离条件"
            />
          </SurfaceCard>
        ) : (
          <>
            <SurfaceCard className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-sm font-bold text-brand-text">
                    {(data.nickname || data.username).slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-fg">{data.nickname || data.username}</span>
                      <span className="font-mono text-xs text-fg-muted">@{data.username}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3 w-3" />
                        {data.companyDepartmentName || "-"} / {data.departmentName || "-"}
                      </span>
                      <span>·</span>
                      <span>岗位：{data.positionName || "未设置"}</span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {data.roles.map((r) => (
                    <StatusBadge key={r.id} tone={r.status === "ENABLED" ? "primary" : "neutral"}>
                      {r.roleName}
                    </StatusBadge>
                  ))}
                  {data.roles.length === 0 && <StatusBadge tone="warning">无角色</StatusBadge>}
                </div>
              </div>

              <KpiStrip
                columns={4}
                items={[
                  { label: "绑定角色", value: data.roles.length, tone: "brand" },
                  { label: "可见菜单节点", value: data.menus.length, tone: "success" },
                  { label: "按钮权限码", value: data.buttonPermissions.length },
                  { label: "数据权限规则", value: data.dataScopeRules.length, tone: "warning" }
                ]}
              />
            </SurfaceCard>

            <SurfaceCard className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-3">
                <SegmentedTabs
                  value={detailTab}
                  onChange={setDetailTab}
                  options={[
                    { value: "menus", label: `有效菜单 (${data.menus.length})` },
                    { value: "buttons", label: `按钮权限码 (${data.buttonPermissions.length})` },
                    { value: "datascope", label: `数据范围 (${data.dataScopeRules.length})` },
                    { value: "simulate", label: "权限仿真器" }
                  ]}
                />
                {(detailTab === "menus" || detailTab === "buttons") && (
                  <Input
                    value={permKeyword}
                    onChange={(e) => setPermKeyword(e.target.value)}
                    placeholder="过滤菜单或权限码..."
                    className="w-52"
                  />
                )}
              </div>

              {detailTab === "menus" && (
                <div className="max-h-[420px] overflow-auto rounded-lg border border-line-subtle">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 bg-surface-subtle">
                      <tr>
                        <th className="min-w-[130px] whitespace-nowrap border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">菜单名称</th>
                        <th className="whitespace-nowrap border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">菜单编码</th>
                        <th className="whitespace-nowrap border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">类型</th>
                        <th className="whitespace-nowrap border-b border-line-subtle px-3 py-2 font-medium text-fg-secondary">路由路径</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-subtle">
                      {filteredMenus.map((m) => (
                        <tr key={m.id} className="hover:bg-surface-hover/50">
                          <td className="whitespace-nowrap px-3 py-2 font-medium text-fg">{m.menuName}</td>
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-fg-secondary">{m.menuCode}</td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <StatusBadge tone={m.menuType === "DIRECTORY" ? "neutral" : "primary"}>
                              {m.menuType}
                            </StatusBadge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-fg-muted">{m.path || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {detailTab === "buttons" && (
                <div className="flex max-h-[420px] flex-wrap gap-1.5 overflow-y-auto p-1">
                  {filteredButtons.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setSimActionCode(code);
                        setDetailTab("simulate");
                      }}
                      title="点击带入权限仿真器测试"
                      className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-subtle px-2 py-1 font-mono text-[11px] text-fg-secondary hover:border-brand hover:bg-brand-soft hover:text-brand-text cursor-pointer"
                    >
                      <KeyRound className="h-3 w-3 text-brand" />
                      {code}
                    </button>
                  ))}
                  {filteredButtons.length === 0 && (
                    <div className="w-full py-8 text-center text-xs text-fg-muted">暂无匹配的按钮权限码</div>
                  )}
                </div>
              )}

              {detailTab === "datascope" && (
                <div className="space-y-2">
                  {data.dataScopeRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-subtle bg-surface-subtle/50 px-3.5 py-2.5 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Database className="h-3.5 w-3.5 text-brand" />
                          <span className="font-semibold text-fg">{rule.resourceName || rule.resourceCode}</span>
                          <StatusBadge tone="primary">{rule.scopeType}</StatusBadge>
                          <StatusBadge tone="neutral">
                            {rule.subjectType}: {rule.subjectValue}
                          </StatusBadge>
                        </div>
                        <div className="text-[11.5px] text-fg-muted">{rule.configSummary || "默认数据隔离策略"}</div>
                      </div>
                      <span className="font-mono text-[11px] text-fg-muted">
                        覆盖部门：{rule.resolvedDepartmentIds?.length ?? 0} 个
                      </span>
                    </div>
                  ))}
                  {data.dataScopeRules.length === 0 && (
                    <div className="py-8 text-center text-xs text-fg-muted">
                      该账号未配置显式数据权限规则（走系统默认租户隔离）
                    </div>
                  )}
                </div>
              )}

              {detailTab === "simulate" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-fg-secondary">待测权限码 (Action Code)</span>
                      <Input
                        value={simActionCode}
                        onChange={(e) => setSimActionCode(e.target.value)}
                        placeholder="如 iam:user:update"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-fg-secondary">待测菜单码 (可选)</span>
                      <Input
                        value={simMenuCode}
                        onChange={(e) => setSimMenuCode(e.target.value)}
                        placeholder="如 iam_users"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-fg-secondary">目标数据归属部门</span>
                      <select
                        value={simTargetDeptId}
                        onChange={(e) => setSimTargetDeptId(e.target.value)}
                        className="h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none"
                      >
                        <option value="">不限定目标部门</option>
                        {(deptsQ.data ?? []).map((dept) => (
                          <option key={dept.id} value={String(dept.id)}>
                            {dept.deptFullName || dept.deptName} (#{dept.id})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-end">
                    <Button variant="primary" size="sm" loading={simMut.isPending} onClick={() => simMut.mutate()}>
                      <Play className="h-3.5 w-3.5" />
                      执行权限链路仿真
                    </Button>
                  </div>

                  {simResult && (
                    <div className="space-y-3 rounded-xl border border-line bg-surface-subtle/50 p-4 text-xs">
                      <InlineAlert
                        tone={simResult.overallGranted ? "success" : "danger"}
                        title={
                          simResult.overallGranted
                            ? "综合判定：放行（ALLOW）"
                            : "综合判定：拦截（DENY）"
                        }
                      >
                        <div className="mt-1 flex flex-wrap items-center gap-3">
                          <span className="inline-flex items-center gap-1">
                            {simResult.actionGranted ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-danger" />
                            )}
                            功能权限：{simResult.actionGranted ? "通过" : "拒绝"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {simResult.dataScopeGranted ? (
                              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <ShieldAlert className="h-3.5 w-3.5 text-danger" />
                            )}
                            数据范围：{simResult.dataScopeGranted ? "通过" : "越权拦截"} ({simResult.scopeType})
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Shield className="h-3.5 w-3.5 text-brand" />
                            命中角色：{simResult.matchedRoles.join("、") || "无"}
                          </span>
                        </div>
                      </InlineAlert>

                      {simResult.decisionTrace.length > 0 && (
                        <div className="space-y-1">
                          <div className="font-medium text-fg-secondary">决策追踪链路（Decision Trace）</div>
                          <ol className="list-decimal space-y-1 pl-4 text-fg">
                            {simResult.decisionTrace.map((line, i) => (
                              <li key={i}>{line}</li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {simResult.simulatedSqlCondition && (
                        <div className="space-y-1">
                          <div className="font-medium text-fg-secondary">MyBatis 数据隔离注入 SQL 预览</div>
                          <pre className="overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-emerald-300">
                            <code>{simResult.simulatedSqlCondition}</code>
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </SurfaceCard>
          </>
        )}
      </div>
    </div>
  );
}
