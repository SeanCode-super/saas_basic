import { useEffect, useRef, useState } from "react";
import { randomKey } from "../acquisition/studio";
import { error, type Actions } from "./Panels";

const views = [
  ["OPEN", "推进中", "openCount"],
  ["OVERDUE", "已逾期", "overdue"],
  ["AWAITING", "待回报", "awaiting"],
  ["SIGNED", "平台签约", "signedCount"],
  ["EXTERNAL", "外部已核实", "verified"],
  ["LOST", "已流失", "lostCount"],
  ["UNVERIFIED", "待核实", "unverified"]
] as const;
const kinds = {
  ASSIGN: "分派客户", DIRECT: "约定回报", REPLY: "回报进展", LOSS: "补充流失依据",
  SUBMIT: "登记外部签约", VERIFIED: "通过核实", RETURN: "退回补充", WITHDRAW: "撤回登记", VOID: "撤销核实"
} as const;
const proofs: Record<string,string> = {
  SUBMIT: "外部签约待核实", VERIFIED: "已核对外部凭据", RETURN: "凭据已退回", WITHDRAW: "登记已撤回", VOID: "核实已撤销"
};
const history: Record<string, string> = {
  ASSIGN: "负责人分派", DIRECT: "负责人要求", REPLY: "顾问回报", LOSS: "流失依据",
  CLAIM: "公海认领", HANDOVER: "离职交接", ACCEPT: "转交已签收"
};
type View = typeof views[number][0];
type Kind = keyof typeof kinds;
type Id = number | string;
type Row = {
  id: Id; code: string; version: number; title: string; owner: Id; advisor: string; obstacle?: string;
  stage: string; outcome: string; nextStep?: string; due?: string; lastContact?: string;
  lastVisit?: string; nextVisit?: string; signedAt?: string; promises: number; waiting: number;
  overdue: number; eventId?: Id; action?: string; detail?: string; recorded?: string; deadline?: string;
  transferredPlans: number; transferredVisits: number; transferredInvitations: number;
  closedCards: number; feedbackCards: number;
  evidenceId?: Id; proofState?: string; project?: string; reference?: string; signedOn?: string;
  proofNote?: string; submissionNote?: string; submitter?: Id; checkedAt?: string;
};
type Board = {
  leader: boolean; viewer: Id; recipients: { id: Id; name: string }[];
  totals: Record<typeof views[number][2], number>;
  rows: Row[]; page: number; more: boolean; projects: { id: Id; name: string }[];
};
type Receipt = { kind: Kind; plans: number; visits: number; invitations: number; cards: number; feedback: number };
type Draft = { id: Id; kind: Kind; key: string; target: string; deadline: string; note: string; project: string; reference: string; signedOn: string };
const day = (value?: string) => value?.replace("T", " ").slice(0, 16) || "暂无";
const same = (a: Id, b: Id) => String(a) === String(b);
const key = () => randomKey().replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
const endpoint = "/selection/team-progress";
const lossStages = ["LOST", "CLOSED", "INVALID", "DROPPED", "CANCELLED"];

export function TeamProgress({ a }: { a: Actions }) {
  const [focus, setFocus] = useState(a.panel === "practice" ? a.initialId : undefined);
  const [view, choose] = useState<View>(focus ? "AWAITING" : "OPEN");
  const [page, turn] = useState(1);
  const [revision, refresh] = useState(0);
  const [loaded, load] = useState<{ call: Actions["call"]; query: string; data: Board }>();
  const [problem, fail] = useState("");
  const [draft, write] = useState<Draft>();
  const [notice, report] = useState("");
  const [saving, busy] = useState(false);
  const gate = useRef(false);
  const epoch = useRef(0);
  const query = endpoint + "?view=" + view + "&page=" + page + (focus ? "&opportunity=" + focus : "");
  const data = loaded?.call === a.call && loaded.query === query ? loaded.data : undefined;
  useEffect(() => {
    const scope = ++epoch.current;
    gate.current = false;
    busy(false);
    write(undefined);
    load(undefined);
    fail("");
    void a.call<Board>(query).then(
      (value) => {
        if (scope !== epoch.current) return;
        if (!value.rows.length && page > 1) turn(page - 1);
        else {
          load({ query, call: a.call, data: value });
          const row = value.rows[0];
          if (focus && row && same(row.id,focus) && same(row.owner,value.viewer) && row.waiting > 0) {
            write({ id: row.id, kind: "REPLY", key: key(), target: String(row.owner), note: "", deadline: "", project: "", reference: "", signedOn: "" });
          }
        }
      },
      (e) => { if (scope === epoch.current) fail(error(e)); }
    );
    return () => { epoch.current++; };
  }, [a.call, page, query, revision, focus]);
  useEffect(() => { report(""); }, [a.call]);

  function start(row: Row, kind: Kind) {
    write({ id: row.id, kind, key: key(), target: kind === "ASSIGN" ? "" : String(row.owner), note: "", deadline: "", project: "", reference: "", signedOn: "" });
    report("");
  }
  function edit(field: "target" | "note" | "deadline" | "project" | "reference" | "signedOn", value: string) {
    if (draft) write({ ...draft, [field]: value, key: key() });
  }
  async function submit(row: Row) {
    if (gate.current || !draft || !data || draft.id !== row.id || !draft.target || !draft.note.trim()) return;
    if (draft.kind === "DIRECT" && !draft.deadline) return;
    if (draft.kind === "SUBMIT" && (!draft.project || !draft.reference.trim() || !draft.signedOn)) return;
    const scope = epoch.current;
    busy(true);
    gate.current = true;
    report("");
    try {
      if (draft.kind in proofs) {
        const result = await a.call<string>(endpoint + "/evidence", {
          opportunity: row.id, version: row.version, key: draft.key, kind: draft.kind, note: draft.note.trim(),
          ...(draft.kind === "SUBMIT"
             ? { project: draft.project, reference: draft.reference.trim(), signedOn: draft.signedOn }
             : { parent: row.evidenceId })
        });
        if (scope !== epoch.current) return;
        write(undefined);
        report(proofs[result] + "。仅供团队复盘，不生成订单或佣金。");
        choose(result === "SUBMIT" ? "UNVERIFIED" : result === "VERIFIED" ? "EXTERNAL" : "OPEN");
        turn(1);
        refresh(n => n + 1);
        return;
      }
      const receipt = await a.call<Receipt>(endpoint, {
        opportunity: row.id, version: row.version, target: draft.target, key: draft.key,
        kind: draft.kind, note: draft.note.trim(),
        deadline: draft.kind === "DIRECT" ? draft.deadline + ":00" : undefined,
        parent: draft.kind === "REPLY" ? row.eventId : undefined
      });
      if (scope !== epoch.current) return;
      write(undefined);
      if (receipt.kind === "REPLY") {
        window.dispatchEvent(new Event("real-estate:team-report"));
        if (focus) {
          setFocus(undefined);
          choose("OPEN");
        }
      }
      report(receipt.kind === "ASSIGN"
        ? "已交接 " + receipt.plans + " 项待办、" + receipt.visits + " 场带看、" + receipt.invitations + " 份邀约，关闭 " + receipt.cards + " 张旧卡。"
        : receipt.kind === "DIRECT" ? "回报要求已写入顾问日程。" : receipt.kind === "REPLY" ? "已回报，负责人可在经营复盘查看。" : "流失依据已记录。");
      refresh(n => n + 1);
    } catch (e) {
      if (scope === epoch.current) report(error(e));
    } finally {
      if (scope === epoch.current) {
        busy(false);
        gate.current = false;
      }
    }
  }

  return (
    <section className="rp-row" aria-label="客户推进">
      <div className="rp-line">
        <strong>{data?.leader ? "团队客户推进" : "客户推进"}</strong>
        <span className="rp-grow rp-hint">先看逾期和待回报。平台签约仅统计有效签约订单，外部签约由顾问登记、负责人核实，另行统计。</span>
        <button disabled={saving} onClick={() => refresh(n => n + 1)}>刷新进展</button>
      </div>
      {problem && <div role="alert" className="rp-warn">{problem} <button onClick={() => refresh(n => n + 1)}>重新加载</button></div>}
      {notice && <p role="status" className="rp-band">{notice}</p>}
      {!problem && !data && <p className="rp-hint">核对客户、日程和订单…</p>}
      {data && <>
        <div className="rp-line">
          {focus ? <button disabled={saving} onClick={() => { setFocus(undefined); choose("OPEN"); }}>查看全部客户</button> :
            views.map(([id, label, field]) => (
            <button key={id} disabled={saving} className={view === id ? "main" : ""} aria-pressed={view === id}
              onClick={() => { choose(id); turn(1); report(""); }}>
              {label} {data.totals[field]}
            </button>
          ))}
        </div>
        {data.rows.length === 0 && <p className="rp-hint">{focus ? "这条日程已处理或不再由你负责。" : "当前范围暂无客户。"}</p>}
        {data.rows.map(row => {
          const own = same(row.owner, data.viewer);
          const open = row.outcome === "OPEN";
          const reviewing = row.proofState === "SUBMIT";
          const verified = row.proofState === "VERIFIED";
          const loss = lossStages.includes(row.stage);
          const current = draft?.id === row.id ? draft : undefined;
          const recipients = data.recipients.filter(m => !same(m.id, row.owner));
          return <article className="rp-row" key={row.id}>
            <div className="rp-line">
              <b>{row.title || row.code}</b>
              <span className="rp-tag">{row.advisor}</span>
              {(open || row.waiting > 0) && row.overdue > 0 && <strong className="rp-warn">已逾期</strong>}
              {row.waiting > 0 && <span className="rp-tag">待回报</span>}
              {row.promises > 0 && <span>待兑现承诺 {row.promises}</span>}
              <div className="rp-grow" />
              <button disabled={saving} onClick={() => a.customer(Number(row.id))}>查看客户</button>
            </div>
            <div className="rp-hint">有效跟进 {day(row.lastContact)} · 最近带看 {day(row.lastVisit)}{row.nextVisit && " · 下次带看 " + day(row.nextVisit)}</div>
            {open && <div>{row.obstacle && "卡点 " + row.obstacle + " · "}{row.nextStep || "待补充下一步"}{row.due && " · 最早待办 " + day(row.due)}</div>}
            {row.signedAt && <strong>订单签约 {day(row.signedAt)}</strong>}
            {row.outcome === "LOST" && !row.signedAt && <span>已登记流失，依据见客户跟进及回报记录。</span>}
            {row.outcome === "UNVERIFIED" && !reviewing && <span className="rp-warn">{verified ? "外部凭据与流失阶段冲突，需核实" : loss ? "未核对流失依据" : "未找到有效签约订单"}</span>}
            {row.proofState && <div className="rp-band">
              <b>{proofs[row.proofState]}</b> · {row.project} · 签约日期 {row.signedOn} · 凭据索引 {row.reference}
              {row.submissionNote && <div>登记依据 {row.submissionNote}</div>}
              <div>{day(row.checkedAt)}　{row.proofNote}</div>
              {row.signedAt && <div>已有平台签约，仅按平台订单计一次。</div>}
            </div>}
            {row.action && <div className="rp-band">
              <b>{history[row.action] || "进展"}</b> · {day(row.recorded)}　{row.detail}
              {row.deadline && " · 请在 " + day(row.deadline) + " 前回报"}
              {(row.transferredVisits + row.transferredInvitations + row.transferredPlans + row.closedCards) > 0 &&
                <div>承接 {row.transferredPlans} 项待办、{row.transferredVisits} 场带看、{row.transferredInvitations} 份邀约。关闭 {row.closedCards} 张旧卡，其中 {row.feedbackCards} 张有反馈，请先重新核对客户授权。</div>}
            </div>}
            <div className="rp-line">
              {open && data.leader && recipients.length > 0 && <button disabled={saving} onClick={() => start(row,"ASSIGN")}>分派客户</button>}
              {open && data.leader && !own && row.waiting === 0 && <button disabled={saving} onClick={() => start(row,"DIRECT")}>约定回报</button>}
              {own && row.waiting > 0 && <button disabled={saving} className="main" onClick={() => start(row,"REPLY")}>回报进展</button>}
              {own && !data.leader && row.waiting === 0 && !reviewing && !verified && !loss && !row.signedAt &&
                (data.projects.length ? <button disabled={saving} onClick={() => start(row,"SUBMIT")}>登记外部签约</button>
                 : <span className="rp-hint">登记外部签约前，先核验发布在售项目。</span>)}
              {reviewing && own && !data.leader && <button disabled={saving} onClick={() => start(row,"WITHDRAW")}>撤回登记</button>}
              {reviewing && data.leader && <>
                {!row.signedAt && !loss && <button disabled={saving} className="main" onClick={() => start(row,"VERIFIED")}>通过核实</button>}
                <button disabled={saving} onClick={() => start(row,"RETURN")}>退回补充</button>
              </>}
              {verified && data.leader && <button disabled={saving} onClick={() => start(row,"VOID")}>撤销核实</button>}
              {own && row.outcome === "UNVERIFIED" && loss && !reviewing && !verified &&
                <button disabled={saving} onClick={() => start(row,"LOSS")}>补充流失依据</button>}
            </div>
            {current && <div className="rp-row">
              {current.kind === "ASSIGN" && <>
                <select aria-label="接手顾问" disabled={saving} value={current.target} onChange={e => edit("target",e.target.value)}>
                  <option value="">选择接手顾问</option>
                  {recipients.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <span className="rp-warn">确认后立即变更负责人，同步未办任务与预约，原分享卡停止使用。新顾问须重新核对客户授权。</span>
              </>}
              {current.kind === "SUBMIT" && <>
                <div className="rp-line">
                  <select aria-label="签约项目" disabled={saving} value={current.project} onChange={e => edit("project",e.target.value)}>
                    <option value="">选择签约项目</option>
                    {data.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <label>签约日期 <input type="date" value={current.signedOn} disabled={saving} onChange={e => edit("signedOn",e.target.value)} /></label>
                  <input aria-label="凭据索引" maxLength={48} placeholder="渠道凭据索引" disabled={saving} value={current.reference}
                    onChange={e => edit("reference",e.target.value)} />
                </div>
                <span className="rp-hint">填写可回查的索引（5–48 位字母、数字、横线或下划线），请勿填写完整合同号、证件号、电话。</span>
              </>}
              {current.kind === "VERIFIED" && <span className="rp-warn">请先查验渠道原始回执，核对项目、日期、客户与凭据索引。认购和意向不能确认签约。</span>}
              {current.kind === "VOID" && <span className="rp-warn">将撤销本次外部核实并保留原始记录。平台交易不受影响。</span>}
              {current.kind === "DIRECT" && <label>回报截止时间（工作区时间）
                <input disabled={saving} type="datetime-local" value={current.deadline} onChange={e => edit("deadline",e.target.value)} />
              </label>}
              <textarea aria-label={kinds[current.kind] + "说明"} rows={2} maxLength={300} disabled={saving}
                value={current.note} onChange={e => edit("note",e.target.value)}
                placeholder="写明依据、卡点或下一步，不填写私人电话" />
              <div className="rp-line">
                <button className="main" disabled={saving || !current.target || !current.note.trim() || (current.kind === "DIRECT" && !current.deadline)
                  || (current.kind === "SUBMIT" && (!current.project || !current.signedOn || !current.reference.trim()))}
                  onClick={() => void submit(row)}>{saving ? "保存中…" : "确认" + kinds[current.kind]}</button>
                <button disabled={saving} onClick={() => write(undefined)}>取消</button>
              </div>
            </div>}
          </article>;
        })}
        {(page > 1 || data.more) && <div className="rp-line">
          <button disabled={saving || page === 1} onClick={() => turn(page - 1)}>上一页</button>
          第 {page} 页
          <button disabled={saving || !data.more} onClick={() => turn(page + 1)}>下一页</button>
        </div>}
      </>}
    </section>
  );
}
