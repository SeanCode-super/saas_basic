import { useEffect, useState } from "react";
import { wan, type Plan, type PickRow, type Needs, type Catalog } from "../../../../../shared/real-estate/selection";
import {
  strategy,
  coaching,
  difference,
  type Report,
  type Metrics
} from "../../../../../shared/real-estate/selection-advice";
import { error, type Actions, type Props } from "./Panels";

type SignalRow = {
  id: number;
  title: string;
  stage: string;
  reason: string;
  next: string;
  unitId?: number;
  room: string;
  at: string;
  scheduled: boolean;
  planned: boolean;
  priority: number;
};
type Page = { rows: SignalRow[]; reviewed: number; after: number };
const planChanged = "real-estate:selection-plan-changed";
function useOpportunities(call: Props["call"], overview = false) {
  const [value, set] = useState<Page>();
  const [message, say] = useState("");
  const [refresh, update] = useState(0);
  useEffect(() => {
    if (!overview) return;
    const reload = () => update((v) => v + 1);
    window.addEventListener(planChanged, reload);
    return () => window.removeEventListener(planChanged, reload);
  }, [overview]);
  useEffect(() => {
    let active = true;
    set(undefined);
    say("");
    (async () => {
      let after = 0,
        reviewed = 0;
      const rows: SignalRow[] = [];
      for (;;) {
        const data: Page = await call<Page>("/selection/opportunities?after=" + after);
        if (!active) return;
        reviewed += data.reviewed;
        rows.push(...data.rows);
        if (!data.after || data.after <= after) break;
        after = data.after;
      }
      rows.sort(
        (a, b) => Number(a.planned) - Number(b.planned) || a.priority - b.priority || b.at.localeCompare(a.at)
      );
      set({ rows, reviewed, after: 0 });
    })().catch((e) => {
      if (active) say(error(e));
    });
    return () => {
      active = false;
    };
  }, [refresh]);
  return { value, message, reload: () => update((n) => n + 1) };
}
export function TodaySelection({
  call,
  open
}: {
  call: Props["call"];
  open: (panel: boolean | "practice" | "demand") => void;
}) {
  const { value, message } = useOpportunities(call, true);
  const todo = value?.rows.filter((x) => !x.planned);
  return (
    <div className="re-pick">
      <div className="rp-box">
        <div className="rp-line">
          <h3>智能选盘</h3>
          <span className="rp-tag">{todo ? todo.length + " 位待安排" : message ? "待刷新" : "正在核对…"}</span>
          <small>
            {todo?.length ? [...new Set(todo.slice(0, 3).map((x) => x.reason))].join(" · ") : "客户反馈与房态变化"}
          </small>
          <div className="rp-grow" />
          <button onClick={() => open("practice")}>经营复盘</button>
          <button onClick={() => open("demand")}>需求拓盘</button>
          <button onClick={() => open(false)}>按需求选楼盘</button>
          <button className="main" onClick={() => open(true)}>
            今日机会
          </button>
        </div>
      </div>
    </div>
  );
}
export function Follow({ id, title, a, done }: { id: number; title: string; a: Actions; done?: () => void }) {
  const [edit, setEdit] = useState(false);
  const [task, setTask] = useState(title);
  const [at, setAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [failure, setFailure] = useState("");
  async function send() {
    if (!at || !task.trim() || new Date(at).getTime() <= Date.now()) {
      setFailure("请填写跟进内容及未来时间");
      return;
    }
    setBusy(true);
    setFailure("");
    try {
      const ok = await a.call<boolean>("/selection/tasks/" + id, { title: task.trim(), at: at + ":00" });
      setSaved(ok ? "已加入我的工作计划 · " + at.replace("T", " ") : "已有未完成的选盘跟进，未重复创建");
      window.dispatchEvent(new Event(planChanged));
      done?.();
    } catch (e) {
      setFailure(error(e));
    } finally {
      setBusy(false);
    }
  }
  if (!id || !a.canSave) return null;
  if (saved)
    return (
      <span className="rp-tag" role="status">
        {saved}
      </span>
    );
  if (!edit)
    return (
      <button className="main" onClick={() => setEdit(true)}>
        安排跟进
      </button>
    );
  return (
    <div className="rp-review rp-follow">
      <h4>加入我的工作计划</h4>
      <input aria-label="跟进内容" maxLength={100} value={task} onChange={(e) => setTask(e.target.value)} />
      <div className="rp-line">
        <input type="datetime-local" aria-label="跟进时间" value={at} onChange={(e) => setAt(e.target.value)} />
        <button className="main" disabled={busy} onClick={() => void send()}>
          确认安排
        </button>
        <button disabled={busy} onClick={() => setEdit(false)}>
          取消
        </button>
      </div>
      <small>仅提醒自己，不给客户发消息。</small>
      {failure && <p className="rp-warn">{failure}</p>}
    </div>
  );
}
export function Opportunities({ a, open }: { a: Actions; open: (id: number, unit?: number) => void }) {
  const { value, message, reload } = useOpportunities(a.call);
  const [filter, choose] = useState("全部");
  const rows = value?.rows.filter(
    (x) =>
      filter === "全部" || (filter === "待安排" ? !x.planned : filter === "已安排" ? x.planned : x.reason === filter)
  );
  return (
    <section className="rp-box">
      <div className="rp-line">
        <h3>今日机会</h3>
        <small>
          {value
            ? "已核对 " + value.reviewed + " 位可跟进客户 · " + value.rows.length + " 位有新情况"
            : message || "核对中…"}
        </small>
        <div className="rp-grow" />
        <select aria-label="机会类型" value={filter} onChange={(e) => choose(e.target.value)}>
          {["全部", "待安排", "已安排", ...new Set(value?.rows.map((x) => x.reason))].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button
          onClick={() => {
            choose("全部");
            reload();
          }}
        >
          重新核对
        </button>
      </div>
      <p className="rp-hint">
        每位客户只列优先处理的一件事。核对上次有效联系后的家庭反馈、现场疑问、近七天房态变化及推荐满七天仍无进展的客户。多次查看或试算仅供提问参考。
      </p>
      {rows?.length === 0 && (
        <p className="rp-band">当前没有符合条件的机会。可先为客户保存方案，或邀请家人填写意见。</p>
      )}
      {rows?.map((x) => (
        <article key={x.id} className="rp-row">
          <div className="rp-line">
            <span className="rp-tag">{x.reason}</span>
            <strong>{x.title}</strong>
            {x.scheduled && <small>已有带看安排</small>}
            {x.planned && <small>已安排跟进</small>}
            <div className="rp-grow" />
            <small>{x.at.replace("T", " ").slice(0, 16)}</small>
          </div>
          <p>
            {x.room} · {x.next}
          </p>
          <div className="rp-line">
            <button className="main" onClick={() => open(x.id)}>
              销售副驾
            </button>
            {x.unitId && <button onClick={() => open(x.id, x.unitId)}>查看选盘</button>}
            <button onClick={() => a.customer(x.id)}>客户档案</button>
            {!x.planned && (
              <Follow
                a={a}
                id={x.id}
                title={x.next}
                done={() => {
                  a.notify("该客户已有选盘跟进计划，可在今日工作中查看。");
                  reload();
                }}
              />
            )}
          </div>
        </article>
      ))}
    </section>
  );
}
function useReport(call: Props["call"], days: number, team: boolean) {
  const [report, set] = useState<Report>();
  const [message, say] = useState("");
  const [v, inc] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    say("");
    call<Report>("/selection/results?days=" + days + "&team=" + team)
      .then((r) => {
        if (active) set(r);
      })
      .catch((e) => {
        if (active) say(error(e));
      });
    return () => {
      active = false;
    };
  }, [days, team, v]);
  return { report, message, reload: () => inc((x) => x + 1) };
}
function rate(n: number, m: number) {
  return m ? Number(((100 * n) / m).toFixed(1)) + "%" : "—";
}
const amount = (n: number) => "¥" + Number(n).toLocaleString("zh-CN", { maximumFractionDigits: 2 });
export function Review({ a }: { a: Actions }) {
  const [days, select] = useState(90),
    [team, toggle] = useState(false),
    [by, group] = useState("project");
  const { report, message, reload } = useReport(a.call, days, team);
  const m = report?.total;
  const list = report?.groups.filter((x) => x.dimension === by) || [];
  const [info, detail] = useState<Metrics>();
  const show = info && list.includes(info) ? info : m;
  return (
    <section className="rp-box">
      <div className="rp-line">
        <h3>推荐效果复盘</h3>
        <select aria-label="统计周期" value={days} onChange={(e) => select(+e.target.value)}>
          {[30, 90, 180, 365].map((n) => (
            <option value={n} key={n}>
              近 {n} 天
            </option>
          ))}
        </select>
        {report?.canTeam && (
          <>
            <button className={!report.team ? "on" : ""} onClick={() => toggle(false)}>
              我的
            </button>
            <button className={report.team ? "on" : ""} onClick={() => toggle(true)}>
              团队
            </button>
          </>
        )}
        <div className="rp-grow" />
        <button onClick={reload}>刷新统计</button>
      </div>
      {!m ? (
        <p>{message || "正在核对推荐记录…"}</p>
      ) : (
        <>
          <div className="rp-stats rp-metrics">
            {[
              ["推荐客户", m.customers],
              ["首次推荐", m.presented],
              ["已带看", m.visits],
              ["已批报价", m.quotes],
              ["认购含签约", m.orders],
              ["已签约", m.signed]
            ].map(([label, count]) => (
              <div key={label}>
                <small>{label}</small>
                <h2>{count}</h2>
              </div>
            ))}
          </div>
          <div className="rp-line">
            <span className="rp-tag">推荐到访率 {rate(m.visits, m.presented)}</span>
            <span className="rp-tag">推荐签约率 {rate(m.signed, m.presented)}</span>
            <span>平均签约用时 {m.daysToSign == null ? "—" : m.daysToSign + " 天"}</span>
            {m.cash != null && <strong>净回款 {amount(m.cash)}</strong>}
            {m.commission != null && <strong>推荐顾问实发佣金 {amount(m.commission)}</strong>}
          </div>
          <p className="rp-hint">
            按周期内首次确认推荐的客户与房源组合去重，归首次推荐人。只统计随后同一套的记录，各阶段可跳过。比例分母是首次推荐套次，不能据此认定增量收益。
          </p>
          {!m.presented ? (
            <div className="rp-band">
              暂无确认推荐。客户听过方案后，在「成交策略」中确认实际介绍过的房源。草稿与生成分享链接均不计入。
            </div>
          ) : (
            <>
              <div className="rp-line">
                {[
                  ["project", "按楼盘"],
                  ["layout", "按户型"],
                  ["advisor", "按顾问"]
                ].map(([k, l]) => (
                  <button
                    key={k}
                    className={by === k ? "on" : ""}
                    onClick={() => {
                      detail(undefined);
                      group(k);
                    }}
                  >
                    {l}
                  </button>
                ))}
                <small>选中一行可查看跟进建议</small>
              </div>
              <div className="rp-scroll">
                <table className="rp-results">
                  <thead>
                    <tr>
                      {[
                        "对象",
                        "客户",
                        "推荐",
                        "到访",
                        "报价",
                        "认购",
                        "签约",
                        "签约率",
                        "放弃",
                        "7 天未推进",
                        "签约天数",
                        ...(m.cash != null ? ["净回款"] : []),
                        ...(m.commission != null ? ["实发佣金"] : [])
                      ].map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r, i) => (
                      <tr key={i}>
                        <td>
                          <button className={show === r ? "on" : ""} onClick={() => detail(r)}>
                            {r.name}
                          </button>
                        </td>
                        {[
                          r.customers,
                          r.presented,
                          r.visits,
                          r.quotes,
                          r.orders,
                          r.signed,
                          rate(r.signed, r.presented),
                          r.passed,
                          r.inactive,
                          r.daysToSign ?? "—",
                          ...(r.cash != null ? [amount(r.cash)] : []),
                          ...(r.commission != null ? [amount(r.commission)] : [])
                        ].map((v, j) => (
                          <td key={j}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {show && (
                <div className="rp-review">
                  <strong>
                    {show.name} · {show.presented} 次推荐
                  </strong>
                  <p>{coaching(show)}</p>
                </div>
              )}
            </>
          )}
          <small>
            到访按完成带看核对，放弃按现场明确放弃且未认购统计。7
            天未推进指满七天仍无带看、获批报价或认购，已放弃除外。签约用时从首次推荐起算。
            {m.cash != null ? "净回款仅计有效订单的人民币确认收款，扣除已结退款，排除开发商监管款。" : ""}
          </small>
        </>
      )}
    </section>
  );
}
export function Strategy({
  a,
  rows,
  all,
  needs,
  catalog,
  notes,
  revision,
  blocked,
  jump,
  choose
}: {
  a: Actions;
  rows: PickRow[];
  all: PickRow[];
  needs: Needs;
  catalog: Catalog;
  notes: Plan["notes"];
  revision: number;
  blocked: boolean;
  jump: (tab: number) => void;
  choose: (ids: number[]) => void;
}) {
  const plan = strategy(rows, all, needs, catalog, notes);
  const { first, ranked, priceAlternative } = plan;
  const [confirm, ask] = useState(false),
    [busy, setBusy] = useState(false),
    [status, say] = useState("");
  const { report } = useReport(a.call, 90, false);
  const past = report?.groups.find(
    (m) => m.projectId === first?.p.id && m.dimension === "project" && m.presented >= 5
  );
  const editor = catalog.editable && a.opp > 0 && a.canSave;
  const ready = !!(editor && revision && rows.length && !blocked && !rows.some((r) => r.pending.length));
  const signals = (catalog.family.signals || []).filter((s) => s.revisit || s.note || s.opens || s.calculations);
  async function present() {
    if (!ready) return;
    setBusy(true);
    try {
      const created = await a.call<boolean>("/selection/recommendations/" + a.opp, {
        revision,
        prices: Object.fromEntries(rows.map((x) => [x.r.id, x.r.price]))
      });
      say(created ? "已记录推荐，可在效果复盘查看。" : "本版已确认过，未重复记录。");
      ask(false);
    } catch (e) {
      say(error(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rp-duo">
      <section className="rp-box">
        <div className="rp-line">
          <h3>客户为什么买</h3>
          <small>根据需求和主动反馈整理，动机待本人确认</small>
        </div>
        <div className="rp-line">
          {plan.motives.length ? (
            plan.motives.map((x) => (
              <span className="rp-tag" key={x}>
                {x}
              </span>
            ))
          ) : (
            <p>还缺少明确需求，先问清购房原因和预算。</p>
          )}
        </div>
        <div className="rp-review">
          <h4>建议先问</h4>
          <p>{plan.question}</p>
        </div>
        <h4>家庭反馈与顾虑</h4>
        {signals.length ? (
          signals.map((s, i) => (
            <div key={i} className="rp-row">
              <div className="rp-line">
                <strong>{s.room}</strong>
                {s.revisit && <span className="rp-tag">希望复看</span>}
                <small>{s.receivedAt.replace("T", " ").slice(0, 16)}</small>
              </div>
              {s.note && <p>“{s.note}”</p>}
              {!!(s.opens || s.calculations) && (
                <p>
                  户型图 {s.opens} 次 · 前台查看 {s.seconds} 秒 · 试算月供 {s.calculations} 次
                </p>
              )}
            </div>
          ))
        ) : (
          <small>暂未收到可见的留言、复看请求或查看摘要。</small>
        )}
        <small>查看与试算来自访客自愿提交，仅作为沟通线索。家庭反馈按提交记录统计。</small>
        {plan.concerns.length > 0 && (
          <div className="rp-band">
            <h4>推荐前核实</h4>
            {plan.concerns.map((x) => (
              <p key={x}>· {x}</p>
            ))}
          </div>
        )}
        {past && (
          <p>
            该盘近 90 天个人复盘 · {past.presented} 次推荐。{coaching(past)}
          </p>
        )}
        <h4>下一步</h4>
        <p>{plan.next}</p>
        <div className="rp-line">
          {editor ? (
            <Follow key={a.opp + plan.next} id={a.opp} a={a} title={plan.next} />
          ) : (
            <small>关联本人可跟进的客户后可安排提醒。</small>
          )}
          {a.opp > 0 && <button onClick={() => a.customer(a.opp)}>客户档案</button>}
          <button onClick={() => jump(2)}>家庭意见与报告</button>
        </div>
      </section>
      <section className="rp-box">
        <div className="rp-line">
          <h3>推荐与带看顺序</h3>
          <div className="rp-grow" />
          <button onClick={() => jump(0)}>调整选盘</button>
        </div>
        {first ? (
          ranked.map((r, i) => (
            <article className="rp-row" key={r.r.id}>
              <div className="rp-line">
                <span className="rp-tag">{r.pending.length ? "先核实" : i === 0 ? "先看" : "再看"}</span>
                <strong>
                  {r.p.name} · {r.r.label}
                </strong>
                <div className="rp-grow" />
                <strong>{wan(r.r.price)}</strong>
              </div>
              <p>
                {i > 0 ? difference(r, first) + " · " : ""}
                {r.pros.slice(0, 3).join(" · ") || "核对现场条件"}
              </p>
              <small>
                {r.score} 分 · {r.evidence.join(" · ") || "暂无计分依据"}
              </small>
              <p className="rp-warn">{[...r.pending.map((x) => x + "待核"), ...r.risks].join(" · ")}</p>
            </article>
          ))
        ) : (
          <p>暂无可推荐方案，请先核对条件或明确排除原因。</p>
        )}
        {first && priceAlternative && !ranked.includes(priceAlternative) && (
          <div className="rp-band">
            <h4>如果客户觉得贵</h4>
            <p>
              {priceAlternative.p.name} {priceAlternative.r.label} · {difference(priceAlternative, first)} ·{" "}
              {priceAlternative.score} 分
            </p>
            <button
              onClick={() => {
                choose([first.r.id, priceAlternative.r.id, ...ranked.slice(1, 2).map((x) => x.r.id)]);
                jump(1);
              }}
            >
              和首选对比
            </button>
          </div>
        )}
        <div className="rp-review">
          <h4>沟通参考</h4>
          <p>{plan.talk}</p>
        </div>
        <div className="rp-line">
          <button onClick={() => jump(7)}>家庭生活地图</button>
          <button
            onClick={() => {
              choose(ranked.map((r) => r.r.id));
              jump(3);
            }}
            disabled={!ranked.length}
          >
            按此顺序带看
          </button>
          <button onClick={() => jump(9)}>效果复盘</button>
        </div>
        {editor && (
          <>
            <small>
              只记录实际介绍过的房源。若只介绍了部分，请先到方案对比移除其余房源，再保存。确认不会给客户发送消息。
            </small>
            {!ready && <small>请先保存当前方案，并核实所有待确认的硬性条件。</small>}
            {confirm && ready ? (
              <div className="rp-review">
                <p>
                  确认已向客户逐一介绍 {rows.map((x) => x.p.name + " " + x.r.label).join("、")}，共 {rows.length} 套？
                </p>
                <div className="rp-line">
                  <button className="main" disabled={busy} onClick={() => void present()}>
                    确认记录
                  </button>
                  <button disabled={busy} onClick={() => ask(false)}>
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <button className="main" disabled={!ready || busy} onClick={() => ask(true)}>
                记录已向客户推荐
              </button>
            )}
            {status && <p role="status">{status}</p>}
          </>
        )}
      </section>
    </div>
  );
}
