import { useEffect, useRef, useState } from "react";
import type { Actions } from "./Panels";

const channels = { WECHAT: "微信", WECOM: "企微" };
export type Channel = keyof typeof channels;
type Grant = {
  id: number;
  shareToken: string;
  channel: Channel;
  selectionRevision: number;
  revoked: boolean;
  expiresAt: string;
  canImportFeedback: boolean;
};
type Review = { taskId: number; type: string; content: string; createdAt: string };
type ActionsForCards = Pick<Actions, "call" | "notify" | "opp" | "origin">;
const issue = (error: unknown) => error instanceof Error ? error.message : "暂时无法读取，请重试";

function Feedback({ grant, actions }: { grant: Grant; actions: ActionsForCards }) {
  const [rows, setRows] = useState<Review[]>([]);
  const [messageId, setMessageId] = useState("");
  const [type, setType] = useState("TEXT");
  const [content, setContent] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [failure, setFailure] = useState("");
  const [working, setWorking] = useState(false);
  const [readable, setReadable] = useState(false);
  const [revision, setRevision] = useState(0);
  const retry = useRef<{ body: string; requestId: string } | undefined>(undefined);
  const submitting = useRef(false);
  const path = "/public-shares/" + encodeURIComponent(grant.shareToken) + "/channel-feedback";
  const { call, notify } = actions;
  const valid = /^[A-Za-z0-9_-]{1,80}$/.test(messageId.trim());
  const ready = valid && !!content.trim() && authorized && reviewed && readable;
  useEffect(() => {
    let live = true;
    function reload() {
      if (!live) return;
      setRows([]);
      setReadable(false);
      setFailure("");
      void call<Review[]>(path).then((data) => {
        if (!live) return;
        setRows(data);
        setReadable(true);
      }).catch((err) => {
        if (live) setFailure(issue(err));
      });
    }
    reload();
    window.addEventListener("focus", reload);
    return () => {
      live = false;
      window.removeEventListener("focus", reload);
    };
  }, [call, path, revision]);

  async function submit() {
    if (!ready || submitting.current) return;
    submitting.current = true;
    setWorking(true);
    setFailure("");
    try {
      const payload = { channel: grant.channel, messageId: messageId.trim(), type, content: content.trim(), authorized, reviewed };
      const body = JSON.stringify(payload);
      if (retry.current?.body !== body) retry.current = { body, requestId: crypto.randomUUID() };
      const receipt = await call<{ taskId: number; duplicate: boolean }>(path, { ...payload, requestId: retry.current.requestId });
      if (!receipt?.taskId) throw new Error("未取得待办编号，请使用原消息号重试");
      retry.current = undefined;
      setContent("");
      setMessageId("");
      setAuthorized(false);
      setReviewed(false);
      notify((receipt.duplicate ? "已记录过此条反馈，原待办 #" : "已生成回访待办 #") + receipt.taskId);
      setRevision((n) => n + 1);
    } catch (err) {
      setRows([]);
      setFailure(issue(err));
    } finally {
      submitting.current = false;
      setWorking(false);
    }
  }

  return (
    <div className="rp-desk">
      {failure && <p role="alert">{failure} <button onClick={() => setRevision((n) => n + 1)}>重新核对</button></p>}
      {rows.map((row) => (
        <article className="rp-row" key={row.taskId}>
          <small>待办 #{row.taskId} · {row.type === "TEXT" ? "文字" : "语音转写"} · {row.createdAt}</small>
          <p>{row.content}</p>
        </article>
      ))}
      {readable && <>
        <p className="rp-hint">仅手工录入已获授权的选房意见。语音请先取得本人同意，再粘贴核对过的转写。</p>
        <div className="rp-line">
          <select disabled={working} aria-label="消息类型" value={type} onChange={(e) => {
            setType(e.target.value);
            setAuthorized(false);
            setReviewed(false);
          }}>
            <option value="TEXT">文字</option>
            <option value="VOICE_TRANSCRIPT">语音转写</option>
          </select>
          <input disabled={working} aria-label="原消息编号" value={messageId} maxLength={80} placeholder="原消息编号"
            onChange={(e) => { setMessageId(e.target.value); setReviewed(false); }} />
        </div>
        <small>使用原消息号或固定记录号，重复提交沿用同一编号。仅支持字母、数字、下划线和短横线。</small>
        <textarea disabled={working} value={content} maxLength={2000} placeholder="粘贴本次选房意见，勿包含无关聊天或联系方式"
          onChange={(e) => { setContent(e.target.value); setReviewed(false); }} />
        <label><input type="checkbox" disabled={working} checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} />
          已获得本人对本条{type === "TEXT" ? "文字" : "语音转写"}的使用授权</label>
        <label><input type="checkbox" disabled={working} checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
          已核对原消息、客户与本次选房方案</label>
        <button className="main" disabled={!ready || working} onClick={() => void submit()}>保存并生成回访待办</button>
      </>}
    </div>
  );
}

export function ChannelCards({ actions, revision, refresh }: { actions: ActionsForCards; revision: number; refresh: number }) {
  const [grants, setGrants] = useState<Grant[]>([]);
  const [expanded, setExpanded] = useState("");
  const [failure, setFailure] = useState("");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const { call, opp, notify } = actions;
  useEffect(() => {
    let active = true;
    setGrants([]);
    setExpanded("");
    setFailure("");
    void call<Grant[]>("/shares?opportunityId=" + encodeURIComponent(opp)).then((rows) => {
      if (active) setGrants(rows.filter((row) => !!channels[row.channel] && row.selectionRevision === revision));
    }).catch((e) => { if (active) setFailure(issue(e)); });
    return () => { active = false; };
  }, [call, opp, revision, reload, refresh]);

  async function revoke(grant: Grant) {
    if (busy || !window.confirm("撤回后，客户无法打开原链接，也不能再补录这张卡的反馈。")) return;
    setBusy(true);
    try {
      await call("/shares/" + grant.id + "/revoke", {});
      notify("已撤回选房卡片");
      setReload((n) => n + 1);
    } catch (err) { setFailure(issue(err)); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="rp-line"><h4>本版选房卡片</h4><button onClick={() => setReload((n) => n + 1)}>刷新授权</button></div>
      {failure ? <p role="alert">{failure}</p> : !grants.length && <p className="rp-hint">本版尚未发出微信或企微卡片。</p>}
      {grants.map((grant) => (
        <article className="rp-row" key={grant.id}>
          <div className="rp-line">
            <b>{channels[grant.channel]} · V{grant.selectionRevision} · {grant.shareToken.slice(-6)}</b>
            <small>{grant.revoked ? "已撤回" : "截至 " + grant.expiresAt?.replace("T", " ").slice(0, 16)}</small>
          </div>
          {!grant.revoked && <div className="rp-line">
            {grant.canImportFeedback ? <button className="main"
              onClick={() => setExpanded(expanded === grant.shareToken ? "" : grant.shareToken)}>
              {expanded === grant.shareToken ? "收起" : "核对并补录反馈"}
            </button> : <small>当前没有可用授权</small>}
            <button disabled={busy} onClick={() => void revoke(grant)}>撤回卡片</button>
          </div>}
          {grant.canImportFeedback && !grant.revoked && expanded === grant.shareToken &&
            <Feedback grant={grant} actions={actions} />}
        </article>
      ))}
    </>
  );
}
