import { useCallback, useEffect, useRef, useState } from "react";
import { canCapture, capture, toWav, type Capture } from "./advisorAudio";
import "./AdvisorMemoPanel.css";

export type MemoCall = <T>(path: string, payload?: unknown) => Promise<T>;
type Quote = { id: number; text: string; reason: "NEW" | "CONFLICT" | "CHECK" | "KEY"; hint: string };
type Memo = {
  id: number;
  kind: string;
  state: "REVIEW" | "CONFIRMED" | "UNKNOWN" | "PROCESSING" | "FAILED" | "DISCARDED" | "RESTRICTED" | "EXPIRED";
  seconds: number;
  created: string;
  text?: string;
  quotes: Quote[];
  version?: string;
  followUp?: number;
  summary?: string;
  action?: string;
  due?: string;
};
type Context = {
  allowAudio: boolean; dnd: boolean; previousAction?: string; previousDue?: string;
  recent: Memo[];
};
export type AdvisorMemoProps = { opportunity: number; call: MemoCall; onSaved: () => void };
const stateText: Record<Memo["state"], string> = {
  REVIEW: "待核对", CONFIRMED: "已归档", UNKNOWN: "转写待核账，勿重复提交", PROCESSING: "转写中，稍后刷新",
  FAILED: "转写失败，可改用手记", DISCARDED: "已丢弃", RESTRICTED: "转写权限已变化", EXPIRED: "已过期"
};
const stamp = (value?: string) => value ? String(value).replace("T"," ").slice(0,16) : "";
const errorText = (error: unknown) => {
  const ex = error as { response?: { data?: { message?: string } }; message?: string };
  return ex?.response?.data?.message || ex?.message || "无法确认处理结果，请刷新复盘记录后再试";
};

function DraftReview({ draft, context, busy, submit }: {
  draft: Memo; context: Context; busy: boolean; submit: (data: unknown) => void;
}) {
  const [summary, setSummary] = useState(draft.text?.slice(0,1000) ?? "");
  const [selected, setSelected] = useState<number[]>([]);
  const [action, setAction] = useState("");
  const [due, setDue] = useState("");
  const [replace, setReplace] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const ordinary = draft.quotes.filter(q => q.reason === "NEW").map(q => q.id);
  const nowReplacing = Boolean(action.trim() && (context.previousAction || context.previousDue));
  const ready = Boolean(summary.trim() && reviewed && (!nowReplacing || replace)
    && Boolean(action.trim()) === Boolean(due));
  const update = (ids: number[]) => {
    setSelected(ids);
    setReviewed(false);
  };

  return <div className="memo-card">
    <div className="memo-row memo-spread">
      <strong>核对此次复盘</strong>
      <span className="memo-sub">{draft.seconds ? "本人短口述 · " + draft.seconds + " 秒" : "本人手记"}</span>
    </div>
    <div className="memo-sub memo-summary">原文　{draft.text}</div>
    <label className="memo-label">跟进摘要
      <textarea className="memo-textarea" value={summary} maxLength={1000} disabled={busy}
        onChange={e => { setSummary(e.target.value); setReviewed(false); }} />
    </label>
    {draft.quotes.length > 0 && <>
      <div className="memo-row memo-spread">
        <strong>可补充的客户偏好</strong>
        {!!ordinary.length && <button className="memo-button" type="button" disabled={busy} onClick={() => update([...new Set([...selected, ...ordinary])])}>
          采纳无冲突项（{ordinary.length}）
        </button>}
      </div>
      <div className="memo-sub">仅将勾选的原句补充为顾问备注。预算、报价、房态及客户档案原值保持不变。</div>
      {draft.quotes.map(q => <label key={q.id} className="memo-label memo-check">
        <input className="memo-input" type="checkbox" disabled={busy} checked={selected.includes(q.id)}
          onChange={e => update(e.target.checked ? [...selected,q.id] : selected.filter(id => id!==q.id))} />
        <span>{q.text}<span className={q.reason==="NEW" ? "memo-mark memo-new" : "memo-mark"}>{q.hint}</span></span>
      </label>)}
    </>}
    {context.dnd ? <div className="memo-mark">客户已设置勿扰。本次仅可归档，不安排回访。</div> : <>
      <strong>安排回访（选填）</strong>
      {(context.previousAction || context.previousDue) && <div className="memo-sub">
        档案中的下一步　{context.previousAction} {stamp(context.previousDue)}
      </div>}
      <label className="memo-label">具体事项
        <input className="memo-input" value={action} maxLength={120} placeholder="例如，发两套房的采光对照" disabled={busy}
          onChange={e => { setAction(e.target.value); setReplace(false); setReviewed(false); }} />
      </label>
      <label className="memo-label">回访时间
        <input className="memo-input" type="datetime-local" value={due} disabled={busy}
          onChange={e => { setDue(e.target.value); setReplace(false); setReviewed(false); }} />
      </label>
      {Boolean(action.trim())!==Boolean(due) && <div className="memo-mark">请同时填写回访事项和时间，或都留空。</div>}
      {nowReplacing && <label className="memo-label memo-check">
        <input className="memo-input" type="checkbox" checked={replace} disabled={busy}
          onChange={e => { setReplace(e.target.checked); setReviewed(false); }} />
        <span>确认更新档案中的下一步，已排的日程仍保留</span>
      </label>}
    </>}
    <label className="memo-label memo-check">
      <input className="memo-input" type="checkbox" checked={reviewed} disabled={busy} onChange={e => setReviewed(e.target.checked)} />
      <span>已核对摘要、原话和回访安排，同意将摘要同步至 CRM</span>
    </label>
    <button type="button" className="memo-button memo-save" disabled={busy || !ready}
      onClick={() => submit({
        version: draft.version, summary: summary.trim(), accepted: selected,
        checkedSeparately: selected.filter(i => !ordinary.includes(i)),
        action: action.trim() || null, due: due ? due + ":00" : null,
        reviewed, replaceNext: replace
      })}>
      {action.trim() ? "确认跟进并安排回访" : "确认写入跟进"}
    </button>
  </div>;
}

function MemoComposer({ busy, audio, onCreate }: {
  busy: boolean; audio: boolean; onCreate: (data: unknown, requestId: string) => void;
}) {
  const [note, setNote] = useState("");
  const [local, setLocal] = useState<Blob>();
  const [preview, setPreview] = useState("");
  const [authorize, setAuthorize] = useState(false);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState<number>();
  const [starting, setStarting] = useState(false);
  const [converting, setConverting] = useState(false);
  const recorder = useRef<Capture | undefined>(undefined);
  const alive = useRef(false);
  const nonce = useRef("");
  const recording = elapsed !== undefined;
  const allowCapture = audio && canCapture();
  useEffect(() => {
    alive.current = true;
    const halt = () => {
      if (document.visibilityState === "hidden") recorder.current?.finish();
    };
    document.addEventListener("visibilitychange",halt);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange",halt);
      recorder.current?.cancel();
    };
  }, []);
  useEffect(() => {
    if (!recording) return;
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Math.min(120, Math.floor((Date.now()-start)/1000))),500);
    return () => clearInterval(timer);
  },[recording]);
  useEffect(() => {
    if (!local) { setPreview(""); return; }
    const url = URL.createObjectURL(local);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  },[local]);
  async function start() {
    setStarting(true);
    setError("");
    try {
      const mic = await capture(blob => {
        if (!alive.current) return;
        nonce.current = "";
        setElapsed(undefined);
        setLocal(blob);
      }, () => {
        setElapsed(undefined);
        setError("未获取到有效录音，可改用文字手记");
      });
      if (!alive.current || document.visibilityState === "hidden") { mic.cancel(); return; }
      recorder.current = mic;
      setElapsed(0);
    } catch {
      setError("无法使用麦克风，请检查浏览器权限或改用文字手记");
    } finally {
      if (alive.current) setStarting(false);
    }
  }
  async function send() {
    if (busy || converting) return;
    setError("");
    try {
      if (!nonce.current) nonce.current = crypto.randomUUID();
      if (local && authorize && allowCapture) {
        setConverting(true);
        const wav = await toWav(local);
        if (alive.current) onCreate({ wav, selfOnly: true, approvedTranscription: true },nonce.current);
      } else if (!local && note.trim()) onCreate({ note: note.trim() },nonce.current);
    } catch (err) {
      setError(errorText(err));
    } finally {
      if (alive.current) setConverting(false);
    }
  }
  return <div className="memo-card">
    <strong>带看后两分钟复盘</strong>
    <div className="memo-sub">离开现场后只录本人总结。请去掉姓名、电话等信息，含客户原声的录音请走单独的告知同意流程。</div>
    {allowCapture && !local && !note && <div className="memo-row">
      <button className="memo-button" type="button" disabled={busy || starting} onClick={() => recording ? recorder.current?.finish() : void start()}>
        {recording ? "结束并试听" : starting ? "正在申请麦克风" : "录本人复盘"}
      </button>
      <span className="memo-sub">{recording ? elapsed + " / 120 秒" : "录音仅留本机，转写前可删除"}</span>
    </div>}
    {!allowCapture && <div className="memo-sub">
      {audio ? "当前设备不支持安全录音，仍可输入手记。" : "本工作区当前未启用短口述转写，文字手记照常可用。"}
    </div>}
    {local ? <>
      {preview && <audio className="memo-player" controls src={preview} />}
      <label className="memo-label memo-check">
        <input className="memo-input" type="checkbox" checked={authorize} disabled={busy || converting}
          onChange={e => setAuthorize(e.target.checked)} />
        <span>已试听，只有我的声音并已去除个人识别信息。允许本次提交到获准转写服务，成功后计一次短口述额度。</span>
      </label>
      <div className="memo-row">
        <button type="button" className="memo-button memo-save" onClick={() => void send()} disabled={!authorize || !allowCapture || busy || converting}>
          {busy || converting ? "正在转写" : "转写并核对"}
        </button>
        <button className="memo-button" type="button" disabled={busy || converting} onClick={() => {
          setLocal(undefined); setAuthorize(false); nonce.current = ""; setError("");
        }}>删除本机录音</button>
      </div>
    </> : !recording && !starting && <>
      <label className="memo-label">顾问手记
        <textarea className="memo-textarea" rows={3} value={note} maxLength={2000} disabled={busy}
          placeholder="例如，家人喜欢南向，预算上限 300 万，周五确认通勤"
          onChange={e => { setNote(e.target.value); nonce.current = ""; }} />
      </label>
      <div className="memo-row memo-spread">
        <span className="memo-sub">工作区内整理，不调用模型</span>
        <button type="button" className="memo-button memo-save" onClick={() => void send()} disabled={!note.trim() || busy}>
          整理并核对
        </button>
      </div>
    </>}
    {error && <div role="alert" className="memo-error">{error}</div>}
  </div>;
}

export function AdvisorMemoPanel({ opportunity,call,onSaved }: AdvisorMemoProps) {
  const [data,setData]=useState<Context>();
  const [active,setActive]=useState<Memo>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [discarding,setDiscarding]=useState<number>();
  const generation=useRef(0);
  const sending=useRef(false);
  const url="/advisor-memos/"+opportunity;
  const reload=useCallback(async (pick?: number) => {
    const seq=++generation.current;
    setError("");
    try {
      const latest=await call<Context>(url);
      if (seq!==generation.current) return;
      setData(latest);
      setActive(prev=>latest.recent.find(m => m.id===(pick ?? prev?.id)));
    } catch(e) {
      if (seq!==generation.current) return;
      setData(undefined); setActive(undefined);
      setError(errorText(e));
    }
  },[call,url]);

  useEffect(() => {
    setData(undefined);
    setActive(undefined);
    void reload();
    function recheck() {
      if (!sending.current && document.visibilityState !== "hidden" && navigator.onLine!==false) void reload();
    }
    function offline() {
      ++generation.current;
      setData(undefined); setActive(undefined);
      setError("当前离线。联网后重新核验，已提交草稿可从复盘记录打开。");
    }
    const interval=setInterval(recheck,30000);
    document.addEventListener("visibilitychange",recheck);
    window.addEventListener("online",recheck);
    window.addEventListener("offline",offline);
    return () => {
      ++generation.current;
      clearInterval(interval);
      document.removeEventListener("visibilitychange",recheck);
      window.removeEventListener("online",recheck);
      window.removeEventListener("offline",offline);
    };
  },[reload]);

  async function write(path: string,body: unknown,kind:"new"|"save"|"discard") {
    if (sending.current) return;
    sending.current=true;
    const seq=++generation.current;
    setBusy(true); setError("");
    try {
      const saved=await call<Memo|boolean>(url+path,body);
      if (seq!==generation.current) return;
      setDiscarding(undefined);
      if (kind==="discard") {
        setActive(undefined); await reload();
      } else if (typeof saved==="object" && saved?.id) {
        setActive(saved);
        await reload(saved.id);
        if (kind==="save" && saved.followUp) onSaved();
      } else throw new Error("未收到回执，请刷新核实");
    } catch(e) {
      if (seq!==generation.current) return;
      const issue=errorText(e);
      await reload();
      if (generation.current===seq+1) setError(issue);
    } finally {
      sending.current=false;
      setBusy(false);
    }
  }

  return <section className="re-memo" aria-busy={busy} aria-label="本人复盘">
    <div className="memo-row memo-spread">
      <strong>{active ? stateText[active.state] : "本人复盘"}</strong>
      <div className="memo-row">
        {active && <button className="memo-button" type="button" disabled={busy} onClick={() => { setActive(undefined); setDiscarding(undefined); }}>新建</button>}
        <button className="memo-button" type="button" disabled={busy} onClick={() => void reload()}>刷新记录</button>
      </div>
    </div>
    {!data && !error && <div className="memo-sub">正在核对客户归属</div>}
    {data && <>
      {!active && <MemoComposer busy={busy} audio={data.allowAudio}
        onCreate={(body,id) => void write("",{...body as object, requestId:id},"new")} />}
      {active?.state==="REVIEW" && <DraftReview key={active.version} context={data} draft={active}
        busy={busy} submit={body => void write("/"+active.id+"/confirm",body,"save")} />}
      {active?.state==="CONFIRMED" && <div role="status" className="memo-card">
        <strong className="memo-ok">{active.due ? "已保存跟进并安排回访" : "已保存跟进"}</strong>
        <div className="memo-summary">{active.summary}</div>
        {active.due && <div>{stamp(active.due)}　{active.action}</div>}
        <div className="memo-sub">跟进编号 {active.followUp} · {active.due ? "可在销售日程核对回访安排" : "未新增联系任务"}</div>
      </div>}
      {active && active.state!=="CONFIRMED" && <div className="memo-row">
        {discarding===active.id ? <>
          <span>丢弃后无法恢复，已完成的转写仍计入用量。</span>
          <button className="memo-button" type="button" disabled={busy} onClick={() => void write("/"+active.id+"/discard",{},"discard")}>确认丢弃</button>
          <button className="memo-button" type="button" disabled={busy} onClick={() => setDiscarding(undefined)}>保留</button>
        </> : <button className="memo-button" type="button" disabled={busy} onClick={() => setDiscarding(active.id)}>丢弃草稿</button>}
      </div>}
      {error && <div role="alert" className="memo-error">{error}</div>}
      <div className="memo-sub">最近复盘 · 仅本人可核对草稿，未确认草稿七天内有效</div>
      {data.recent.length===0 && <span className="memo-sub">暂无复盘记录</span>}
      {data.recent.map(m => <div className="memo-row memo-spread" key={m.id}>
        <span className="memo-sub">{stamp(m.created)} · {m.kind==="NOTE" ? "手记" : "短口述"}</span>
        <button className="memo-button" type="button" disabled={busy} onClick={() => {
          setActive(m);setError("");setDiscarding(undefined);void reload(m.id);
        }}>{stateText[m.state]}</button>
      </div>)}
    </>}
    {!data && error && <div role="alert" className="memo-error">{error}</div>}
  </section>;
}
