import { WorkspaceSubscription } from "./WorkspaceSubscription";
import { serviceHint } from "../../../../shared/real-estate/subscription";
import { WorkspaceUsagePanel } from "./WorkspaceUsagePanel";
import { hasReAction } from "@/utils/re-navigation";
import { useCallback, useRef, useState } from "react";
import { Button, Input, Text, View } from "@tarojs/components";
import { useDidShow } from "@tarojs/taro";
import { MobileHeader } from "@/components/MobileHeader";
import { nav, ui } from "@/platform/bridge";
import { useAuthStore } from "@/stores/auth";
import { workspaceApi, type OpenKind, type Team, type Workspace } from "@/services/workspaces";
import { operationId } from "@/utils/operation-id";
import "./workspaces.scss";

const labels = { PERSONAL: "个人", TEAM: "团队", COMPANY: "公司", GROUP: "集团", PLATFORM: "平台" };
const offers: OpenKind[] = ["PERSONAL", "TEAM"];
const until = (value: string) => value.replace("T", " ").slice(0, 16);

export default function WorkspacesPage() {
  const { token, home, refreshUser, switchWorkspace } = useAuthStore();
  const [team, setTeam] = useState<Team>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [ready, setReady] = useState(false);
  const [kind, setKind] = useState<OpenKind>();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState("");
  const [answer, setAnswer] = useState("");
  const locked = useRef(false);
  const requests = useRef(new Map<string, string>());
  const current = home?.workspaces.find((item) => item.current);
  const canInvite = current?.kind === "TEAM" && current.canInvite && !home?.operator;
  const available = offers.filter((k) =>
    !home?.workspaces.some((item) => item.kind === k && (k === "PERSONAL" || item.canInvite)));

  const load = useCallback(async () => {
    setTeam(undefined);
    setReady(false);
    await refreshUser();
    const fresh = useAuthStore.getState().home;
    const ws = fresh?.workspaces.find((item) => item.current);
    setReady(true);
    if (ws?.kind === "TEAM" && ws.canInvite && !fresh?.operator) setTeam(await workspaceApi.team());
  }, [refreshUser]);

  const run = useCallback(async (operation: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setProblem("");
    try {
      await operation();
    } catch (err: any) {
      if (err?.code !== "STALE_SESSION") setProblem(err?.message || "网络连接失败，请重试");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }, []);

  useDidShow(() => {
    if (!token) nav.reLaunch("/pages/login/login");
    else void run(load);
  });

  function act(key: string, submit: (requestId: string) => Promise<unknown>, message: string, clear?: () => void) {
    void run(async () => {
      const requestId = requests.current.get(key) || operationId();
      requests.current.set(key, requestId);
      if (!await submit(requestId)) throw new Error("未能确认办理结果，请刷新后核对");
      requests.current.delete(key);
      clear?.();
      ui.toast(message);
      await load();
    });
  }

  function enter(space: Workspace) {
    void run(async () => {
      const retry = challenge === space.workspacePublicId;
      if (retry && !answer.trim()) throw new Error("请填写动态验证码或恢复码");
      try {
        await switchWorkspace(space, retry ? answer.trim() : undefined);
        nav.reLaunch("/pages/index/index");
      } catch (e: any) {
        if (e?.code === "AUTH_MFA_REQUIRED" || String(e?.code).startsWith("AUTH_MFA")) {
          setChallenge(space.workspacePublicId);
          setAnswer("");
        }
        throw e;
      }
    });
  }

  return (
    <View className="m-page m-page--inner ws-page">
      <MobileHeader title="我的空间" showBack right={
        <Button className="ws-action" disabled={busy} onClick={() => void run(load)}>刷新</Button>
      } />
      <View className="m-container">
        {problem && <View className="m-card ws-warning">
          <Text>{problem}</Text>
          <Button className="ws-action" disabled={busy} onClick={() => void run(load)}>重新读取</Button>
        </View>}
        {busy && <Text className="ws-muted">正在核对空间和授权…</Text>}
        {ready && home && <>
          <View className="m-card">
            <Text className="ws-title">可用空间</Text>
            {home.workspaces.map((item) => (
              <View className="ws-row" key={item.workspacePublicId}>
                <View className="ws-detail">
                  <Text className="ws-name">{item.tenantName}</Text>
                  <Text className="ws-muted">{labels[item.kind]}空间 · {item.role}</Text>
                  {!!serviceHint(item) && <Text className="ws-muted">{serviceHint(item)}</Text>}
                  {item.current && item.canInvite && item.kind === "TEAM" &&
                    <Text className="ws-muted">席位已用 {item.occupied} / {item.seats}</Text>}
                  {challenge === item.workspacePublicId && <Input className="ws-input" password value={answer}
                    placeholder="动态验证码或恢复码" maxlength={64} onInput={(e) => setAnswer(e.detail.value)} />}
                </View>
                {item.current ? <Text className="ws-tag">使用中</Text> :
                  !home.operator && item.kind !== "PLATFORM" && (
                    <Button className="ws-action" disabled={busy} onClick={() => enter(item)}>
                      {challenge === item.workspacePublicId ? "验证并进入" : "切换"}
                    </Button>
                  )}
              </View>
            ))}
            {!home.workspaces.length && <Text className="ws-muted">还没有可用空间。</Text>}
          </View>

          {current && <WorkspaceSubscription area={current} key={current.workspacePublicId + current.version} />}
          {current && current.serviceStatus !== "READ_ONLY" && (current.kind === "PERSONAL" || current.kind === "TEAM") && hasReAction("ai") &&
            <WorkspaceUsagePanel workspace={current.workspacePublicId} key={current.workspacePublicId} />}
          {!!home.accountCode && !home.operator && <View className="m-card">
            <Text className="ws-title">我的身份号</Text>
            <View className="ws-row"><Text selectable className="ws-name">{home.accountCode}</Text>
              <Button className="ws-action" onClick={() => ui.copy(home.accountCode)}>复制</Button>
            </View>
            <Text className="ws-muted">把身份号发给团队负责人，收到邀请后在这里确认加入。</Text>
            {home.invitations.map((item) => (
              <View className="ws-row" key={item.inviteId}>
                <View className="ws-detail">
                  <Text className="ws-name">{item.teamName}</Text>
                  <Text className="ws-muted">有效至 {until(item.expiresAt)}</Text>
                </View>
                <Button className="ws-action" disabled={busy} onClick={() => {
                  void ui.confirm("确认加入团队", "加入「" + item.teamName + "」将占用一个团队席位。").then((ok) => {
                    if (ok) act("join:" + item.inviteId, (id) => workspaceApi.accept(item.inviteId, id), "已加入，可切换到团队");
                  });
                }}>接受邀请</Button>
              </View>
            ))}
          </View>}

          {canInvite && team && <View className="m-card">
            <Text className="ws-title">团队成员</Text>
            {team.members.map((member) => <View key={member.memberId} className="ws-row">
              <View className="ws-detail">
                <Text className="ws-name">{member.name}</Text>
                <Text className="ws-muted">{member.role}</Text>
              </View>
              {!member.owner && <Button className="ws-action ws-danger" disabled={busy} onClick={() => {
                void ui.confirm("移出团队", member.name + " 将失去团队访问权限，待跟进的客户与未完事项将交给你。确认移出吗？").then((ok) => {
                  if (ok) act("revoke:" + member.memberId, () => workspaceApi.revoke(member.memberId), "已移出团队");
                });
              }}>移出</Button>}
            </View>)}
            {team.invitations.map((item) => <View className="ws-row" key={item.inviteId}>
              <View className="ws-detail">
                <Text className="ws-name">待接受 · {item.recipientHint || item.inviteId.slice(-6)}</Text>
                <Text className="ws-muted">有效至 {until(item.expiresAt)}</Text>
              </View>
              <Button className="ws-action" disabled={busy} onClick={() =>
                act("cancel:" + item.inviteId, () => workspaceApi.cancel(item.inviteId), "已撤销邀请")}>撤销</Button>
            </View>)}
            {current.serviceStatus === "READ_ONLY" ? <Text className="ws-muted">服务已到期，可撤销已有授权，暂停邀请新成员。</Text> : current.occupied < current.seats ? <>
              <Input className="ws-input" value={code} placeholder="填写对方的身份号" maxlength={40}
                onInput={(e) => setCode(e.detail.value)} />
              <Button className="ws-primary" disabled={busy || !code.trim() || code.trim() === home.accountCode}
                onClick={() => act("invite:" + code.trim(), (id) => workspaceApi.invite(code.trim(), id),
                  "已邀请，48 小时内有效", () => setCode(""))}>邀请加入</Button>
              <Text className="ws-muted">邀请有效期 48 小时，接受时核对剩余席位。</Text>
            </> : <Text className="ws-muted">团队席位已满。</Text>}
          </View>}

          {home.canOpen && !home.operator && available.length > 0 && <View className="m-card">
            <Text className="ws-title">开通试点空间</Text>
            <View className="ws-row">{available.map((k) => (
              <Button key={k} className="ws-action" disabled={busy} onClick={() => setKind(k)}>
                {labels[k]} · {k === "TEAM" ? 5 : 1} 席
              </Button>
            ))}</View>
            {kind && available.includes(kind) && <>
              <Text className="ws-muted">{labels[kind]}空间试点每月赠送 {kind === "TEAM" ? 50 : 20} 元额度，用完即停，不自动付费。</Text>
              <Input className="ws-input" maxlength={40} value={name} placeholder="空间名称，2 至 40 字"
                onInput={(e) => setName(e.detail.value)} />
              <Button className="ws-primary" disabled={busy || name.trim().length < 2} onClick={() =>
                act("open:" + kind + ":" + name.trim(), (id) => workspaceApi.open(kind, name.trim(), id),
                  "已开通，请在列表切换", () => { setKind(undefined); setName(""); })}>开通{labels[kind]}空间</Button>
            </>}
          </View>}
        </>}
      </View>
    </View>
  );
}
