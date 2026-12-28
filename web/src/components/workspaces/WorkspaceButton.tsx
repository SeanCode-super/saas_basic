import { WorkspaceSubscription } from "./WorkspaceSubscription";
import { serviceHint } from "../../../../shared/real-estate/subscription";
import { UsageReceipts } from "./UsageReceipts";
import { WorkspaceUsagePanel } from "./WorkspaceUsage";
import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, ArrowUpCircle, Building2, ChevronDown, Plus, RefreshCw, UserRound, UsersRound } from "lucide-react";
import { toast } from "sonner";
import {
  acceptWorkspaceInvitation,
  cancelWorkspaceInvitation,
  fetchWorkspaceTeam,
  inviteWorkspaceMember,
  issueWorkspaceActivation,
  openWorkspace,
  revokeWorkspaceMember,
  type PilotKind,
  type Workspace,
  type WorkspaceActivation,
  type WorkspaceTeam
} from "@saas-basics/core-sdk/api/auth";
import { formatDateTime } from "@saas-basics/shared-domain";
import { Button, cn, ConfirmDialog, InlineAlert, Input, ModalDialog } from "@saas-basics/ui";
import { useAuthStore } from "@/stores/auth";
import { useTenantStore } from "@/stores/tenant";
import { CopyValue, KindPicker, kindName, useRequestIds, workspaceError, WorkspaceName } from "./WorkspaceForms";

type Page = "receipts" | "usage" | "home" | "team" | "open" | "upgrade" | "issue" | "mfa";
type Confirmation = { action: "revoke" | "cancel"; id: string; name: string };
const titles = {
  receipts: "AI 采购核账", usage: "用量明细", home: "我的工作区", team: "团队成员与邀请", open: "开通工作区", upgrade: "原地升级为团队空间", issue: "发放邀请码", mfa: "验证登录身份"
};

function availableTypes(workspaces: Workspace[]) {
  const options: PilotKind[] = [];
  if (!workspaces.some((w) => w.kind === "PERSONAL")) options.push("PERSONAL");
  if (!workspaces.some((w) => w.kind === "TEAM" && w.canInvite)) options.push("TEAM");
  return options;
}

export function WorkspaceButton() {
  const { current, home } = useTenantStore();
  const { refreshWorkspaces, switchTenant, upgradePersonalWorkspaceToTeam, hasPermission } = useAuthStore();
  const [visible, setVisible] = useState(false);
  const [page, setPage] = useState<Page>("home");
  const [kind, setKind] = useState<PilotKind>("PERSONAL");
  const [activation, setActivation] = useState<WorkspaceActivation | null>(null);
  const [team, setTeam] = useState<WorkspaceTeam | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [target, setTarget] = useState<Workspace | null>(null);
  const [upgradeMfaRequired, setUpgradeMfaRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const request = useRequestIds();
  if (!current || !home) return null;
  const readOnly = current.serviceStatus === "READ_ONLY";
  const showUsage = !readOnly && (current.kind === "PERSONAL" || current.kind === "TEAM") && hasPermission("biz_real_estate:ai");
  const hasOwnedTeam = home.workspaces.some((w) => w.kind === "TEAM" && w.canInvite);
  const canUpgradeInPlace = !readOnly && !home.operator && current.kind === "PERSONAL" && !hasOwnedTeam;
  const owner = current.kind === "TEAM" && current.canInvite;
  const canIssue = home.operator && home.canIssue && current.kind === "PLATFORM";
  const canReconcile = canIssue && hasPermission("tenant:write") && hasPermission("ai:billing:reconcile");
  if (!canIssue && !home.canOpen && !home.accountCode && !owner && home.workspaces.length <= 1) return null;
  const openKinds = home.canOpen && !home.operator ? availableTypes(home.workspaces) : [];
  const Icon = current.kind === "PERSONAL" ? UserRound : current.kind === "TEAM" ? UsersRound : Building2;
  const pending = home.invitations.length;

  function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    void task().catch((e) => setError(workspaceError(e))).finally(() => {
      setBusy(false);
      lock.current = false;
    });
  }

  async function load(teamPage: boolean) {
    setLoaded(false);
    setTeam(null);
    const refreshed = await refreshWorkspaces();
    const active = refreshed.workspaces.find((w) => w.current);
    if (teamPage && active?.kind === "TEAM" && active.canInvite) setTeam(await fetchWorkspaceTeam());
    else if (teamPage) setPage("home");
    setLoaded(true);
  }

  function show(next: Page) {
    setPage(next);
    setConfirmation(null);
    setTarget(null);
    setUpgradeMfaRequired(false);
    setError("");
    setActivation(null);
    if (next === "open") setKind(openKinds[0]);
    if (next === "home" || next === "team" || next === "issue") run(() => load(next === "team"));
  }

  async function enter(destination: Workspace, totpCode?: string) {
    try {
      await switchTenant(destination.workspacePublicId, totpCode);
    } catch (e) {
      if ((e as { response?: { data?: { code?: string } } })?.response?.data?.code === "AUTH_MFA_REQUIRED") {
        setTarget(destination);
        setPage("mfa");
        if (!totpCode) return;
      }
      throw e;
    }
  }

  async function enterCreated(created: Workspace) {
    setPage("home");
    setLoaded(false);
    const refreshed = await refreshWorkspaces();
    setLoaded(true);
    const destination = refreshed.workspaces.find((w) => w.workspacePublicId === created.workspacePublicId);
    if (!destination) throw new Error("工作区已保存，请刷新列表后进入。");
    if (!destination.current) await enter(destination);
  }

  function openNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (name.length < 2) return setError("请输入 2–40 字的空间名称。");
    run(async () => {
      const created = await request(`open:${kind}:${name}`, requestId => openWorkspace({ kind, name, requestId }));
      toast.success("工作区已开通");
      await enterCreated(created);
    });
  }

  function upgradeInPlace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current) return;
    const workspaceId = current.workspacePublicId;
    const formData = new FormData(event.currentTarget);
    const rawName = String(formData.get("teamName") ?? "").trim();
    const totpCode = String(formData.get("totpCode") ?? "").trim();
    if (rawName && (rawName.length < 2 || rawName.length > 40)) {
      return setError("团队名称请填写 2–40 个字符，或留空保持原名称。");
    }
    if (upgradeMfaRequired && !totpCode) {
      return setError("请输入动态验证码或恢复码后再确认升级。");
    }
    run(async () => {
      try {
        await request(`upgrade:${workspaceId}`, (requestId) =>
          upgradePersonalWorkspaceToTeam(rawName || undefined, requestId, totpCode || undefined)
        );
        toast.success("已原地升级为 5 席团队空间，历史客户与楼盘已全部保留");
      } catch (e) {
        if ((e as { response?: { data?: { code?: string } } })?.response?.data?.code === "AUTH_MFA_REQUIRED") {
          setUpgradeMfaRequired(true);
          if (!totpCode) return;
        }
        throw e;
      }
    });
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const accountCode = String(new FormData(form).get("accountCode") ?? "").trim();
    if (!accountCode || home?.accountCode === accountCode) return setError("请填写其他成员的身份号。");
    run(async () => {
      await request(`invite:${accountCode}`, requestId => inviteWorkspaceMember({ accountCode, requestId }));
      form.reset();
      toast.success("邀请已发送，对方可在“我的工作区”接受");
      await load(true);
    });
  }

  function confirm() {
    if (!confirmation) return;
    setConfirmation(null);
    run(async () => {
      const revoked = confirmation.action === "revoke";
      const ok = revoked ? await revokeWorkspaceMember(confirmation.id) : await cancelWorkspaceInvitation(confirmation.id);
      if (!ok) throw new Error("未完成操作，请刷新后核对最新状态。");
      toast.success(revoked ? "成员权限已撤销" : "邀请已取消");
      await load(true);
    });
  }

  return (
    <>
      <button type="button" title={canIssue ? "发放邀请码" : "我的工作区"}
        aria-label={canIssue ? "发放邀请码" : `我的工作区，当前为${current.tenantName}${pending ? `，${pending} 条邀请` : ""}`}
        className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 text-xs font-medium text-fg transition-colors hover:border-line-strong"
        onClick={() => { setVisible(true); show(canIssue ? "issue" : "home"); }}>
        <Icon className="size-3.5 text-brand" />
        <span className="hidden max-w-32 truncate md:inline">{canIssue ? "发放邀请码" : current.tenantName}</span>
        {readOnly && <span className="text-xs text-warning">已到期 · 只读</span>}
        {pending > 0 && <span className="rounded-full bg-brand px-1.5 text-xs text-brand-fg">{pending}</span>}
        <ChevronDown className="size-3 text-fg-muted" />
      </button>
      <ModalDialog open={visible} maxWidth="536px" onOpenChange={(open) => {
        if (busy) return;
        setVisible(open);
        if (!open) {
          setActivation(null);
          setTeam(null);
          setConfirmation(null);
          setError("");
        }
      }} title={titles[page]}>
        <fieldset className="grid min-w-0 gap-4 text-sm text-fg" disabled={busy} aria-busy={busy}>
          {(page !== "issue" || !activation) && <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
            {page !== "home" && page !== "issue" ?
              <Button variant="ghost" size="xs" onClick={() => show(canIssue ? "issue" : "home")}><ArrowLeft className="size-3.5" />{canIssue ? "返回邀请码" : "返回工作区"}</Button> :
              <span>{home.operator ? "平台运营" : "切换后，其他标签页也会进入所选工作区。"}</span>}
            {["home", "team", "issue"].includes(page) &&
              <Button size="xs" variant="ghost" onClick={() => run(() => load(page === "team"))}>
                <RefreshCw className={cn("size-3.5", busy && "animate-spin")} />刷新
              </Button>}
          </div>}
          {error && <InlineAlert tone="danger">{error}</InlineAlert>}
          {!loaded && busy && <p className="text-xs text-fg-muted" role="status">正在核验工作区…</p>}
          {loaded && page === "home" && <>
            <ul className="grid gap-2">
              {home.workspaces.map((item) => (
                <li key={item.workspacePublicId} className={cn("flex items-center gap-3 rounded-lg border p-3",
                  item.current ? "border-brand-border bg-brand-soft" : "border-line")}>
                  <div className="min-w-0 flex-1">
                    <div className="break-all font-medium">
                      {item.tenantName}
                      {item.current && <span className="ml-2 text-xs text-brand-text">当前</span>}
                    </div>
                    <div className="mt-1 text-xs text-fg-secondary">{kindName[item.kind]} · {item.role}</div>
                    {serviceHint(item) && <div className="mt-1 text-xs text-fg-secondary">{serviceHint(item)}</div>}
                    {item.current && (item.kind === "PERSONAL" || item.kind === "TEAM") &&
                      <div className="mt-1 text-xs text-fg-muted">
                        {item.kind === "TEAM" ? `已用 ${item.occupied}/${item.seats} 席` : "1 席"}
                      </div>}
                  </div>
                  {item.current && owner && <Button variant="outline" size="xs" onClick={() => show("team")}>管理成员</Button>}
                  {!home.operator && !item.current && <Button size="xs" aria-label={`切换到${item.tenantName}`} onClick={() => run(() => enter(item))}>
                    切换 <ArrowRight className="size-3.5" />
                  </Button>}
                </li>
              ))}
            </ul>
            <WorkspaceSubscription area={current} key={current.workspacePublicId + current.version} />
            {pending > 0 && <section>
              <h3 className="mb-2 text-xs font-medium text-fg-secondary">收到的团队邀请</h3>
              {home.invitations.map((item) => (
                <div key={item.inviteId} className="flex items-center justify-between gap-3 border-b border-line-subtle py-2">
                  <div className="min-w-0 break-all">{item.teamName}
                    <p className="text-xs text-fg-muted">{formatDateTime(item.expiresAt, false)} 到期</p>
                  </div>
                  <Button variant="soft" size="xs" onClick={() => run(async () => {
                    const accepted = await request(`accept:${item.inviteId}`, id => acceptWorkspaceInvitation(item.inviteId, id));
                    toast.success("已加入团队");
                    await enterCreated(accepted);
                  })}>接受并进入</Button>
                </div>
              ))}
            </section>}
            {showUsage && <Button variant="outline" onClick={() => show("usage")}>AI 用量与赠额</Button>}
            {home.accountCode && <CopyValue label="我的身份号" value={home.accountCode} />}
            {canUpgradeInPlace && <Button variant="primary" onClick={() => show("upgrade")}>
              <ArrowUpCircle className="size-3.5" />原地升级为团队空间（保留数据 · 升至 5 席）
            </Button>}
            {openKinds.length > 0 && <Button variant="outline" onClick={() => show("open")}>
              <Plus className="size-3.5" />{openKinds.length === 1 ? `开通${kindName[openKinds[0]]}` : "开通新工作区"}
            </Button>}
          </>}
          {loaded && page === "usage" && showUsage &&
            <WorkspaceUsagePanel workspace={current.workspacePublicId} key={current.workspacePublicId} />}
          {loaded && page === "open" && openKinds.includes(kind) &&
            <form className="grid gap-4" onSubmit={openNew}>
              <KindPicker kind={kind} onChange={setKind} options={openKinds} />
              <WorkspaceName kind={kind} />
              <Button variant="primary" type="submit" loading={busy}>开通并进入</Button>
            </form>}
          {loaded && page === "upgrade" && canUpgradeInPlace &&
            <form className="grid gap-3.5" onSubmit={upgradeInPlace}>
              <InlineAlert tone="info" title="原地升级，100% 保留现有数据">
                当前个人空间内的所有客户、跟进、楼盘、选房单和成交记录都会完整保留。升级后席位扩展至 5 席，首月 AI 赠额升至 50 元，并解锁团队公海、客资分派、成员邀请与业绩排行。
              </InlineAlert>
              <label className="grid gap-1 text-xs text-fg-secondary">
                团队空间名称（选填，留空沿用「{current.tenantName}」）
                <Input name="teamName" maxLength={40} placeholder={`默认沿用：${current.tenantName}`} />
              </label>
              {upgradeMfaRequired && (
                <label className="grid gap-1 text-xs text-fg-secondary">
                  动态验证码 / 恢复码（账号已开启 MFA）
                  <Input name="totpCode" maxLength={64} autoComplete="one-time-code" required placeholder="输入 6 位动态验证码或恢复码" />
                </label>
              )}
              <Button variant="primary" type="submit" loading={busy}>确认原地升级并进入团队空间</Button>
            </form>}
          {loaded && page === "receipts" && canReconcile && <UsageReceipts />}
          {loaded && page === "issue" && !activation && canReconcile &&
            <Button variant="outline" onClick={() => show("receipts")}>AI 采购核账</Button>}
          {loaded && page === "issue" && canIssue && (activation ? <>
            <CopyValue label={`${kindName[kind]}邀请码`} value={activation.code} />
            <p className="text-xs text-fg-secondary">请将邀请码单独交给申请人，在 {formatDateTime(activation.expiresAt, false)} 前从登录页开通。关闭后不再显示。</p>
            <Button onClick={() => setActivation(null)}>继续发码</Button>
          </> : <>
            <KindPicker kind={kind} onChange={setKind} />
            <p className="text-xs text-fg-secondary">邀请码用于首次开户。已有账号可登录后直接开通工作区。</p>
            <Button variant="primary" loading={busy} onClick={() => run(async () => {
              setActivation(await request(`issue:${kind}`, requestId => issueWorkspaceActivation({ kind, requestId })));
            })}>生成邀请码</Button>
          </>)}
          {loaded && page === "team" && owner && team && <>
            <div>
              <div className="mb-1 flex justify-between gap-2">
                <strong className="break-all">{current.tenantName}</strong>
                <span className="shrink-0 text-sm text-fg-secondary">已用 {current.occupied}/{current.seats} 席</span>
              </div>
              {!readOnly && <p className="text-xs text-fg-muted">让对方从“我的工作区”复制身份号。邀请 48 小时内有效。</p>}
            </div>
            {readOnly ? <InlineAlert tone="info">服务已到期，可撤销已有授权，暂停邀请新成员。</InlineAlert> : current.occupied < current.seats ?
              <form onSubmit={invite} className="flex items-center gap-2">
                <Input name="accountCode" aria-label="对方的身份号" autoComplete="off" maxLength={40} required placeholder="输入对方的身份号" />
                <Button variant="primary" type="submit">发送邀请</Button>
              </form> : <InlineAlert tone="info">席位已满，暂时无法邀请新成员。</InlineAlert>}
            <section>
              <h3 className="text-xs font-medium text-fg-secondary">团队成员</h3>
              {team.members.map(member => (
                <div key={member.memberId} className="flex items-center justify-between gap-3 border-b border-line-subtle py-2">
                  <div className="break-all">{member.name} <span className="text-xs text-fg-muted">{member.role}</span></div>
                  {!member.owner && <Button variant="ghost" size="xs" className="text-danger"
                    onClick={() => setConfirmation({ action: "revoke", id: member.memberId, name: member.name })}>撤销权限</Button>}
                </div>
              ))}
            </section>
            <section>
              <h3 className="text-xs font-medium text-fg-secondary">待接受邀请</h3>
              {!team.invitations.length && <p className="mt-2 text-xs text-fg-muted">暂无待接受的邀请</p>}
              {team.invitations.map(item => (
                <div key={item.inviteId} className="flex items-center justify-between gap-3 border-b border-line-subtle py-2">
                  <div>{item.recipientHint ? `身份号尾号 ${item.recipientHint}` : `邀请尾号 ${item.inviteId.slice(-6)}`}
                    <p className="text-xs text-fg-muted">{formatDateTime(item.expiresAt, false)} 到期</p>
                  </div>
                  <Button variant="ghost" size="xs" onClick={() => setConfirmation({ action: "cancel", id: item.inviteId, name: item.recipientHint || item.inviteId.slice(-6) })}>取消邀请</Button>
                </div>
              ))}
            </section>
          </>}
          {page === "mfa" && target && <form className="grid gap-3" onSubmit={(e) => {
            e.preventDefault();
            const code = String(new FormData(e.currentTarget).get("totpCode") ?? "").trim();
            if (code) run(() => enter(target, code));
          }}>
            <label className="grid gap-2 text-xs">进入 {target.tenantName} 需要二次验证
              <Input name="totpCode" required autoComplete="one-time-code" placeholder="6 位动态码或恢复码" maxLength={16} />
            </label>
            <Button variant="primary" loading={busy} type="submit">验证并切换</Button>
          </form>}
        </fieldset>
      </ModalDialog>
      <ConfirmDialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open) setConfirmation(null); }}
        danger title={confirmation?.action === "revoke" ? "撤销成员权限" : "取消邀请"} onConfirm={confirm}
        description={confirmation?.action === "revoke" ?
          `确认撤销“${confirmation.name}”的权限？该成员将立即失去团队访问权限，名下待跟进的客户与未完事项将一并交给你。` :
          `确认取消尾号为 ${confirmation?.name} 的邀请？对方将无法再使用它加入团队。`} />
    </>
  );
}
