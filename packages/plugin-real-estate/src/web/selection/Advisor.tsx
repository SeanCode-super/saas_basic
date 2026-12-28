import { useEffect, useRef, useState } from "react";
import { randomKey } from "../acquisition/studio";
import { fields, shifts, type Changes } from "../../../../../shared/real-estate/decision";
import { wan, type Catalog, type Needs, type PickRow } from "../../../../../shared/real-estate/selection";
import { type Actions, error, risk } from "./Panels";
import { Follow } from "./Conversion";
import { Examples, stamp, useRead, useSubmit, seconds, type ManagerHelp } from "./Practice";
import { Funding } from "./Funding";

type Guest = {
  grant: number;
  ref: string;
  note: string;
  revisit: boolean;
  room: string;
  unit?: number;
  at: string;
  received: string;
  answer: string;
  confirmed: string;
};
type Desk = {
  deepAvailable?: boolean;
  managerHelp?: ManagerHelp;
  stage: string;
  purpose: string;
  obstacle: string;
  next: string;
  due?: string;
  replacement: boolean;
  timeline: {
    happened: string;
    beforeStage: string;
    afterStage: string;
    intent: string;
    summary: string;
    objection: string;
    nextStep: string;
  }[];
  rounds: Changes[];
  inbox: Guest[];
  visits: { status: string; time: string; finished?: string; project: string }[];
  quotes: { unitId: number; id: number; amount: number; untilDate: string; currentQuote: number }[];
  commitments: { title: string; due: string; kind: string }[];
};
const stages: Record<string, string> = {
  NEW: "新建待联系",
  CONTACTED: "已联系",
  VISITED: "已到访",
  QUOTED: "已报价",
  NEGOTIATING: "谈判中",
  SUBSCRIBED: "已认购",
  DEAL: "已签约",
  LOST: "已流失",
  COMPLETED: "已带看",
  LATE_COMPLETED: "已补录到访",
  SCHEDULED: "已安排",
  RESCHEDULED: "已改期",
  CONFIRMED: "已确认",
  SUPERSEDED: "已调整",
  CANCELLED: "已取消",
  NO_SHOW: "未到访",
  IN_PROGRESS: "进行中",
  SIGNED: "已签约",
  WON: "已成交",
  CLOSED: "已关闭"
};
const stage = (v: string) => stages[v] || v || "待确认";
const options = (list: string[]) => list.map((t) => <option key={t}>{t}</option>);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const name = (x: PickRow) => x.p.name + " " + x.r.label;
const names = ["跟进依据", "家庭问答与复看", "购房测算", "谈判与竞品", "经理协助", "案例复盘"];
export function Advisor({
  a,
  catalog,
  items,
  needs,
  jump
}: {
  a: Actions;
  catalog: Catalog;
  items: PickRow[];
  needs: Needs;
  jump: (v: number) => void;
}) {
  const url = a.opp ? "/selection/desk/" + a.opp : "";
  const { data: d, waiting, reload } = useRead<Desk>(a, url);
  const [selected, select] = useState(0),
    [unit, pick] = useState(0);
  const [reviewCost, setReviewCost] = useState(false);
  const attempt = useRef<{ key: string; deep: boolean } | null>(null);
  const sequence = useRef(0);
  useEffect(() => {
    sequence.current++;
    attempt.current = null;
    setReviewCost(false);
    advise("");
    run(false);
  }, [a.call, a.opp]);
  const [brief, advise] = useState(""),
    [running, run] = useState(false);
  const { busy, status, post } = useSubmit(a, reload);
  const [answers, reply] = useState<Record<string, string>>({});
  const [help, setHelp] = useState({ topic: "陪访", due: "", detail: "" });
  useEffect(() => setHelp({ topic: "陪访", due: "", detail: "" }), [a.call, a.opp]);
  const [review, setReview] = useState({ topic: "预算", step: "共同复看", source: "", detail: "" });
  const [round, edit] = useState({ topic: "", price: "", step: "", detail: "" });
  const [rival, setRival] = useState({
    topic: "",
    price: "",
    area: "",
    source: "",
    verified: today(),
    until: "",
    detail: ""
  });
  if (!a.opp)
    return (
      <div className="rp-box">
        <b>销售副驾</b>请先在上方关联客户，或从今日机会打开一位客户。
        <div>
          <button className="main" onClick={() => jump(8)}>
            查看今日机会
          </button>
        </div>
      </div>
    );
  if (!d) return <div className="rp-box">{waiting}</div>;
  const x = items.find((x) => x.r.id === unit) || items[0];
  const editable = catalog.editable && a.canSave;
  const canRequestHelp = d.managerHelp?.request === true;
  const hasHelp = canRequestHelp || d.managerHelp?.resolve === true;
  const tab = selected === 4 && !hasHelp ? 0 : selected;
  const reviewStep = !canRequestHelp && review.step === "经理陪谈" ? "" : review.step;
  const latest = d.timeline[0];
  const incoming = d.inbox.filter(
    (g) =>
      (!g.answer && (g.note || (g.revisit && !g.at))) ||
      (g.at && !g.confirmed && (!g.answer || Date.parse(g.at) > Date.now()))
  );
  const unanswered = incoming[0];
  const ongoing = hasHelp
    ? d.rounds.filter((e) => e.kind === "HELP" && !d.rounds.some((y) => y.kind === "RESOLVE" && y.parent === e.id))
    : [];
  const q = d.quotes.find((v) => v.unitId === x?.r.id && +v.currentQuote);
  const first = d.commitments[0];
  const upcoming = d.visits
    .filter((v) => ["SCHEDULED", "CONFIRMED"].includes(v.status) && Date.parse(v.time) > Date.now())
    .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))[0];
  const next = unanswered
    ? unanswered.at && !unanswered.confirmed
      ? "核实客户提出的复看时段"
      : "答复家庭选房问题"
    : first?.title ||
      (upcoming ? "准备 " + stamp(upcoming.time) + " 的带看，核实参与人、集合点和现场问题" : "") ||
      d.next ||
      latest?.nextStep ||
      catalog.questions[0] ||
      (d.obstacle ? "与客户核实主要顾虑" : x ? "确认首选房源并预约带看" : "核对购房条件，再筛选房源");
  const list = d.rounds.filter((r) => r.kind === "ROUND" && r.unitId === x?.r.id);
  const quote = x && q ? Number(q.amount) : x?.r.price;
  const gap = (v: number) =>
    !quote
      ? ""
      : Number(quote) === +v
        ? "与本案持平"
        : (quote > v ? "低于本案 " : "高于本案 ") + wan(Math.abs(quote - v));
  async function ask(deep = false) {
    if (running) return;
    const turn = ++sequence.current;
    run(true);
    setReviewCost(false);
    if (!attempt.current || attempt.current.deep !== deep) attempt.current = { key: randomKey(), deep };
    try {
      const v = await a.call<{ ai: boolean; advice: string }>(url + "/brief", {
        requestId: attempt.current.key, deep, approved: deep
      });
      if (turn !== sequence.current) return;
      attempt.current = null;
      advise((v.ai ? (deep ? "深度分析 · " : "AI 建议 · ") : "") + v.advice);
    } catch (e) {
      if (turn === sequence.current) advise(error(e));
    } finally {
      if (turn === sequence.current) run(false);
    }
  }
  const detail = (v: string, change: (s: string) => void, title: string) => (
    <textarea
      rows={2}
      maxLength={650}
      value={v}
      aria-label={title}
      placeholder={title}
      onChange={(e) => change(e.target.value)}
    />
  );
  return (
    <section className="rp-box rp-desk">
      <div className="rp-line">
        <strong>销售副驾</strong>
        <span className="rp-tag">{stage(d.stage)}</span>
        {d.replacement && <span className="rp-tag">需卖旧房</span>}
        <div className="rp-grow" />
        <button onClick={() => a.customer(a.opp)}>客户档案</button>
        <button onClick={() => jump(6)}>成交策略</button>
        <button
          onClick={() => {
            advise("");
            reload();
          }}
        >
          刷新进展
        </button>
      </div>
      <div className="rp-review">
        <div className="rp-line">
          <b className="rp-grow">{next}</b>
          {unanswered ? (
            <button className="main" onClick={() => select(1)}>
              处理家庭反馈
            </button>
          ) : (
            editable && <Follow id={a.opp} title={next.slice(0, 100)} a={a} done={reload} />
          )}
        </div>
        {!unanswered &&
          (first ? (
            <span>计划时间 · {stamp(first.due)}</span>
          ) : (
            !upcoming && d.due && <span>档案约定 · {stamp(d.due)}</span>
          ))}
        {latest?.summary && (
          <span>
            最近沟通 · {stamp(latest.happened)}　{latest.summary}
          </span>
        )}
        {(latest?.objection || d.obstacle) && <span>待解决 · {latest?.objection || d.obstacle}</span>}
        <div className="rp-line">
          <button disabled={running} onClick={() => void ask()}>
            {running ? "整理中…" : "生成 AI 接待建议"}
          </button>
          {d.deepAvailable && !reviewCost && <button disabled={running} onClick={() => setReviewCost(true)}>
            深度分析
          </button>}
          <span className="rp-hint">仅使用阶段与进展摘要。请核对后使用，不会自动联系客户。</span>
        </div>
        {d.deepAvailable && reviewCost && <div className="rp-line">
          <span>将进展摘要交给已批准的模型，分析不同轮次的反馈和待核问题。成功后使用 0.30 元赠额，余额不足时停止。</span>
          <button disabled={running} onClick={() => void ask(true)}>确认分析</button>
          <button onClick={() => setReviewCost(false)}>取消</button>
        </div>}
        {brief && <div className="rp-ai-text">{brief}</div>}
      </div>
      <div className="rp-line">
        {names.map((t, i) => i === 4 && !hasHelp ? null : (
          <button key={t} className={tab === i ? "on" : ""} onClick={() => select(i)}>
            {t}
            {i === 1 && incoming.length
              ? " (" + incoming.length + ")"
              : i === 4 && ongoing.length
                ? " (" + ongoing.length + ")"
                : ""}
          </button>
        ))}
      </div>
      {status}
      {!editable && <p className="rp-hint">当前仅展示可查看的进展。接待和谈判由在跟进的客户负责人办理。</p>}
      {tab === 0 && (
        <>
          <div className="rp-duo">
            <div className="rp-box">
              <b>已约事项</b>
              {!d.commitments.length && !d.visits.length && <p className="rp-hint">暂无未完成承诺或带看日程</p>}
              {d.commitments.map((c, i) => (
                <div key={i} className="rp-row">
                  {stamp(c.due)} · {c.title}
                </div>
              ))}
              {d.visits.map((v, i) => (
                <div key={i} className="rp-row">
                  {stamp(v.time)} · {v.project} · {stage(v.status)}
                </div>
              ))}
            </div>
            <div className="rp-box">
              <b>选盘需求变化</b>
              {d.rounds
                .filter((e) => e.kind === "NEEDS")
                .map((e) => (
                  <div key={e.id} className="rp-row">
                    <span className="rp-hint">{stamp(e.happened)}</span>
                    {shifts(e).join(" · ") || "已更新选盘偏好"}
                  </div>
                ))}
              {!d.rounds.some((e) => e.kind === "NEEDS") && (
                <p className="rp-hint">保存新需求后，会在此保留前后变化。</p>
              )}
              <div className="rp-line">
                <button onClick={() => jump(0)}>调整选盘</button>
                <button onClick={() => jump(2)}>家庭意见与报告</button>
              </div>
            </div>
          </div>
          <b>有效沟通与意向变化 · 最近 15 次</b>
          {!latest && <p className="rp-hint">还没有有效沟通记录。请在档案确认后记录客户原话。</p>}
          {d.timeline.map((t, i) => (
            <div key={i} className="rp-row">
              <div className="rp-line">
                <span className="rp-tag">{stamp(t.happened)}</span>
                {t.beforeStage && t.beforeStage !== t.afterStage ? stage(t.beforeStage) + " → " : ""}
                {stage(t.afterStage)}
                {t.intent && " · 意向 " + t.intent}
              </div>
              <div>{t.summary}</div>
              {t.objection && <div>关注与异议 · {t.objection}</div>}
              {t.nextStep && <span className="rp-hint">下一步 · {t.nextStep}</span>}
            </div>
          ))}
        </>
      )}
      {tab === 1 && (
        <>
          <p className="rp-hint">
            仅负责人可见有效分享单中的最新问题和申请。答复仅原访客可查。确认复看会创建或改期一小时带看，其他时间请先与客户沟通。
          </p>
          {!d.inbox.length && (
            <div>
              暂无可处理的家庭提问或复看申请。 <button onClick={() => jump(2)}>打开选房单</button>
            </div>
          )}
          {d.inbox.map((g) => (
            <div className="rp-row" key={g.ref}>
              <div className="rp-line">
                <span className="rp-tag">{g.revisit ? "申请复看" : "家庭提问"}</span>
                <b>{g.room}</b>
                {stamp(g.received)}
              </div>
              {g.note && <div>{g.note}</div>}
              {g.at && (
                <div className="rp-line">
                  希望复看 · {stamp(g.at)}{" "}
                  {!g.confirmed && Date.parse(g.at) <= Date.now() && (
                    <span className="rp-warn">时段已过，请联系客户重新选时</span>
                  )}
                  {g.confirmed ? (
                    <b>已处理 · {stamp(g.confirmed)}</b>
                  ) : (
                    editable &&
                    a.canVisit && (
                      <button
                        className="main"
                        disabled={busy || Date.parse(g.at) <= Date.now()}
                        onClick={() => {
                          if (
                            window.confirm(
                              "已与客户核实 " + g.room + " " + stamp(g.at) + " 的复看安排？确认将写入或调整带看日程。"
                            )
                          )
                            void post("BOOK", "已核对复看时间", {
                              ref: g.ref,
                              grant: g.grant,
                              unit: g.unit,
                              due: seconds(g.at)
                            });
                        }}
                      >
                        确认写入日程
                      </button>
                    )
                  )}
                </div>
              )}
              {g.revisit && !g.at && <span className="rp-hint">尚未指定时段，请先询问客户</span>}
              {g.answer ? (
                <div className="rp-band">已回复 · {g.answer}</div>
              ) : (
                editable && (
                  <>
                    {detail(
                      answers[g.ref] || "",
                      (v) => reply({ ...answers, [g.ref]: v }),
                      "给这位访客的答复，勿填内部底价或他人信息"
                    )}
                    <div>
                      <button
                        disabled={busy || !answers[g.ref]?.trim()}
                        onClick={() => {
                          if (window.confirm("确认让这位访客在原选房单查看答复？"))
                            void post("ANSWER", answers[g.ref]!, { ref: g.ref, grant: g.grant });
                        }}
                      >
                        回复访客
                      </button>
                    </div>
                  </>
                )
              )}
            </div>
          ))}
        </>
      )}
      {tab === 2 &&
        (items.length ? (
          <Funding rooms={items.map((x) => ({ name: name(x), price: x.r.price }))} open />
        ) : (
          <p>请先在选盘地图添加可售房源。</p>
        ))}
      {tab === 3 && (
        <>
          <div className="rp-line">
            {x ? (
              <>
                <select
                  aria-label="谈判房源"
                  value={x.r.id}
                  onChange={(e) => {
                    pick(+e.target.value);
                    edit({ topic: "", price: "", detail: "", step: "" });
                  }}
                >
                  {items.map((v) => (
                    <option key={v.r.id} value={v.r.id}>
                      {name(v)}
                    </option>
                  ))}
                </select>
                <strong>
                  {q ? "有效审批报价" : "在售价"} {wan(quote!)}
                </strong>
                <span>
                  {x.r.area ? x.r.area + "㎡" : "面积待核"} · {risk(x)}
                </span>
                {editable && a.canTrade && (
                  <button className="main" onClick={() => a.quote(a.opp, x.p.id, x.r.id)}>
                    进入正式报价与审批
                  </button>
                )}
              </>
            ) : (
              <button onClick={() => jump(0)}>先选择在售房源</button>
            )}
          </div>
          {x && (
            <>
              <p className="rp-hint">客户目标价只用于内部沟通。对外承诺前须走正式报价审批并核实有效期。</p>
              {d.quotes
                .filter((r) => r.unitId === x.r.id)
                .map((r) => (
                  <div key={r.id}>
                    审批报价 {wan(r.amount)} · 截至 {stamp(r.untilDate)} ·{" "}
                    {+r.currentQuote ? "核验有效" : "需重新核验"}
                  </div>
                ))}
              <div className="rp-duo">
                <div className="rp-box">
                  <b>本房源谈判 · 已记录 {list.length} 轮</b>
                  {editable && (
                    <>
                      <div className="rpc-fields rp-flex-fields">
                        <label>
                          客户目标价（万）
                          <input
                            type="number"
                            value={round.price}
                            onChange={(e) => edit({ ...round, price: e.target.value })}
                          />
                        </label>
                        <label>
                          主要异议
                          <input
                            maxLength={40}
                            value={round.topic}
                            onChange={(e) => edit({ ...round, topic: e.target.value })}
                          />
                        </label>
                        <label>
                          下次动作
                          <input
                            maxLength={30}
                            value={round.step}
                            onChange={(e) => edit({ ...round, step: e.target.value })}
                          />
                        </label>
                      </div>
                      {+round.price > 0 && (
                        <span>目标价{gap(Math.round(+round.price * 10000))}，先核实付款条件与有效期。</span>
                      )}
                      {detail(
                        round.detail,
                        (v) => edit({ ...round, detail: v }),
                        "客户原话、已解释的条件与仍未确认的事项"
                      )}
                      <div>
                        <button
                          className="main"
                          disabled={
                            busy ||
                            !(+round.price > 0) ||
                            !round.detail.trim() ||
                            !round.topic.trim() ||
                            !round.step.trim()
                          }
                          onClick={() =>
                            void post(
                              "ROUND",
                              round.detail,
                              {
                                unit: x.r.id,
                                price: Math.round(+round.price * 10000),
                                topic: round.topic.trim(),
                                step: round.step.trim()
                              },
                              () => edit({ price: "", topic: "", step: "", detail: "" })
                            )
                          }
                        >
                          记录本轮谈判
                        </button>{" "}
                        {canRequestHelp && <button onClick={() => select(4)}>申请协助</button>}
                      </div>
                    </>
                  )}
                </div>
                <div className="rp-box">
                  <b>历史出价与反馈</b>
                  {!list.length && <span className="rp-hint">暂无谈判记录</span>}
                  {list.map((e, i) => {
                    const f = fields(e);
                    return (
                      <div key={e.id} className="rp-row">
                        <b>
                          第 {list.length - i} 轮 · {e.topic}
                        </b>
                        <span className="rp-hint">
                          {stamp(e.happened)} · 当时售价 {wan(f.list)} · 目标 {wan(f.target)}
                        </span>
                        {e.detail}
                        <div>后续 · {f.step}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
          <b>客户正在比较的楼盘</b>
          {d.rounds
            .filter((e) => e.kind === "RIVAL")
            .map((e) => {
              const f = fields(e),
                expired = f.until < today();
              return (
                <div className="rp-row" key={e.id}>
                  <div className="rp-line">
                    <b>{e.topic}</b>
                    <span>
                      {wan(f.price)} · {f.area}㎡
                    </span>
                    {expired ? (
                      <span className="rp-warn">已过期，待复核</span>
                    ) : (
                      x && (
                        <span className="rp-tag">
                          {gap(f.price)}
                          {x.r.area ? " · 面积差 " + Number((+f.area - x.r.area).toFixed(2)) + "㎡" : ""}
                        </span>
                      )
                    )}
                  </div>
                  {e.detail}
                  <span className="rp-hint">
                    来源 · {f.source} · 核对 {f.verified} · 有效至 {f.until}
                  </span>
                </div>
              );
            })}
          {editable && (
            <>
              <div className="rpc-fields rp-flex-fields">
                {(
                  [
                    ["topic", "竞品名称", "text"],
                    ["price", "竞品总价（万）", "number"],
                    ["area", "面积（㎡）", "number"],
                    ["source", "信息来源", "text"],
                    ["verified", "核实日期", "date"],
                    ["until", "有效至", "date"]
                  ] as const
                ).map(([k, title, type]) => (
                  <label key={k}>
                    {title}
                    <input
                      type={type}
                      maxLength={k === "source" ? 120 : 40}
                      value={rival[k]}
                      onChange={(e) => setRival({ ...rival, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              {detail(
                rival.detail,
                (v) => setRival({ ...rival, detail: v }),
                "记录已核实差异，如交付时间、装修标准及总价口径"
              )}
              <div>
                <button
                  disabled={busy || Object.values(rival).some((v) => !v.trim())}
                  onClick={() =>
                    void post(
                      "RIVAL",
                      rival.detail,
                      {
                        topic: rival.topic,
                        price: Math.round(+rival.price * 10000),
                        area: +rival.area,
                        source: rival.source,
                        verified: rival.verified,
                        until: rival.until
                      },
                      () =>
                        setRival({
                          topic: "",
                          price: "",
                          area: "",
                          source: "",
                          verified: today(),
                          until: "",
                          detail: ""
                        })
                    )
                  }
                >
                  保存竞品资料
                </button>
              </div>
            </>
          )}
        </>
      )}
      {hasHelp && tab === 4 && (
        <>
          {editable && canRequestHelp && (
            <>
              <div className="rp-line">
                <label>
                  事项
                  <select value={help.topic} onChange={(e) => setHelp({ ...help, topic: e.target.value })}>
                    {options(["陪访", "谈判", "案场核实", "特批咨询"])}
                  </select>
                </label>
                <label>
                  期望完成时间
                  <input
                    type="datetime-local"
                    value={help.due}
                    onChange={(e) => setHelp({ ...help, due: e.target.value })}
                  />
                </label>
              </div>
              {detail(help.detail, (v) => setHelp({ ...help, detail: v }), "客户卡在哪里，希望经理具体协助什么")}
              <div className="rp-line">
                <button
                  className="main"
                  disabled={busy || !help.detail.trim() || !help.due}
                  onClick={() =>
                    void post("HELP", help.detail, { topic: help.topic, due: seconds(help.due) }, () =>
                      setHelp({ ...help, due: "", detail: "" })
                    )
                  }
                >
                  提交协助申请
                </button>
                <span className="rp-hint">经理可在经营复盘回复。特批咨询仍需另走价格审批。</span>
              </div>
            </>
          )}
          {d.rounds
            .filter((e) => e.kind === "HELP")
            .map((e) => {
              const answer = d.rounds.find((v) => v.kind === "RESOLVE" && v.parent === e.id);
              return (
                <div key={e.id} className="rp-row">
                  <b>
                    {e.topic} · {stamp(e.deadline)} 前
                  </b>
                  <div>{e.detail}</div>
                  <span className={answer ? "rp-band" : "rp-hint"}>
                    {answer ? "经理回复 · " + answer.detail + " · " + stamp(answer.happened) : "等待经理回复"}
                  </span>
                </div>
              );
            })}
        </>
      )}
      {tab === 5 && (
        <>
          <div className="rp-line">
            <label>
              主要卡点
              <select
                value={review.topic}
                onChange={(e) => setReview({ ...review, topic: e.target.value, source: "" })}
              >
                {options(["预算", "通勤", "户型", "置换", "家庭分歧", "竞品", "其他"])}
              </select>
            </label>
            {a.canSave && (
              <>
                <label>
                  采取的动作
                  <select value={reviewStep} onChange={(e) => setReview({ ...review, step: e.target.value })}>
                    {!reviewStep && <option value="">请重新选择动作</option>}
                    {options(["共同复看", "付款推演", "补核资料", "更换房源", ...(canRequestHelp ? ["经理陪谈"] : []), "暂缓跟进"])}
                  </select>
                </label>
                {review.topic === "竞品" && (
                  <label>
                    核实去向
                    <input
                      placeholder="不确定请留空"
                      value={review.source}
                      maxLength={120}
                      onChange={(e) => setReview({ ...review, source: e.target.value })}
                    />
                  </label>
                )}
              </>
            )}
          </div>
          <Examples
            a={a}
            budget={needs.budget || (catalog.ceiling || 0) / 10000}
            topic={review.topic}
            replacement={d.replacement}
          />
          {a.canSave && (
            <>
              {detail(
                review.detail,
                (v) => setReview({ ...review, detail: v }),
                "客户反馈和动作结果。订单与流失状态从业务记录读取。"
              )}
              <div>
                <button
                  disabled={busy || !reviewStep || !review.detail.trim()}
                  onClick={() =>
                    void post(
                      "REVIEW",
                      review.detail,
                      { topic: review.topic, step: reviewStep, source: review.source },
                      () => setReview({ ...review, detail: "" })
                    )
                  }
                >
                  负责人记录复盘
                </button>
              </div>
            </>
          )}
          {d.rounds
            .filter((e) => e.kind === "REVIEW" && (hasHelp || fields(e).step !== "经理陪谈"))
            .map((e) => (
              <div key={e.id} className="rp-row">
                <b>
                  {e.topic} · {fields(e).step} · {stamp(e.happened)}
                </b>
                {e.detail}
                {fields(e).destination && " · 去向 " + fields(e).destination}
              </div>
            ))}
        </>
      )}
    </section>
  );
}
