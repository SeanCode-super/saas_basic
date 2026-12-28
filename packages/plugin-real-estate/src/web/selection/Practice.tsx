import { useState, useEffect, type ReactNode } from "react";
import { similar, advisorTip, type Method } from "../../../../../shared/real-estate/decision";
import type { Needs } from "../../../../../shared/real-estate/selection";
import { error, type Actions } from "./Panels";
import { TeamProgress } from "./TeamProgress";
import { randomKey } from "../acquisition/studio";

export type ManagerHelp = { request: boolean; resolve: boolean };

export function useRead<T>(a: Actions, url: string) {
  const [result, set] = useState<{ call: Actions["call"]; url: string; rev: number; data: T }>(),
    [problem, fail] = useState(""),
    [rev, bump] = useState(0);
  // Do not render a previous customer's history or permissions during a scope change.
  const data = result?.call === a.call && result.url === url && result.rev === rev ? result.data : undefined;
  useEffect(() => {
    let here = true;
    fail("");
    set(undefined);
    if (url)
      void a.call<T>(url).then(
        (v) => {
          if (here) set({ call: a.call, url, rev, data: v });
        },
        (e) => {
          if (here) fail(error(e));
        }
      );
    return () => {
      here = false;
    };
  }, [a.call, url, rev]);
  const reload = () => bump((x) => x + 1);
  const waiting = problem ? (
    <div className="rp-warn">
      {problem} <button onClick={reload}>重试</button>
    </div>
  ) : (
    <p className="rp-hint">正在核对业务记录…</p>
  );
  return { data, waiting, reload };
}
export const stamp = (s?: string) => s?.replace("T", " ").slice(0, 16) || "时间待定";
export const seconds = (s: string) => (s.length === 16 ? s + ":00" : s);
export function useSubmit(a: Actions, reload: () => void) {
  const [busy, set] = useState(false),
    [feedback, note] = useState("");
  async function post(
    kind: string,
    detail: string,
    values: Record<string, unknown>,
    success?: () => void,
    id = a.opp
  ) {
    if (!detail.trim() || detail.trim().length > 650) {
      note("请补充说明，最多 650 字");
      return;
    }
    if (busy) return;
    set(true);
    note("");
    const key = randomKey().replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
    try {
      const ok = await a.call<boolean>("/selection/desk/" + id, { key, kind, detail: detail.trim(), ...values });
      success?.();
      if (kind === "ANSWER" || kind === "BOOK") window.dispatchEvent(new Event("real-estate:selection-plan-changed"));
      note(
        ok
          ? kind === "BOOK"
            ? "已同步带看日程"
            : kind === "ANSWER"
              ? "已回复，对方可在原选房单查看"
              : "已保存记录"
          : "已处理，无需重复提交"
      );
      reload();
    } catch (e) {
      note(error(e));
      if (kind === "HELP" || kind === "RESOLVE") reload();
    } finally {
      set(false);
    }
  }
  return {
    busy,
    post,
    status: feedback ? (
      <p role="status" className="rp-band">
        {feedback}
      </p>
    ) : null
  };
}
type Profile = {
  advisor: string;
  clients: number;
  contacted: number;
  visited: number;
  revisited: number;
  quoted: number;
  ordered: number;
  signed: number;
  lost: number;
};
type PracticeData = {
  teamProgress?: boolean;
  team: boolean;
  managerHelp?: ManagerHelp;
  advisors: Profile[];
  methods: Method[];
  losses: { obstacle: string; destination: string; clients: number }[];
  help: {
    id: number;
    canResolve: number;
    topic: string;
    advisor: string;
    detail: string;
    opportunity: number;
    title: string;
    deadline: string;
  }[];
  pipeline: {
    id: number;
    title: string;
    advisor: string;
    decisionDate: string;
    nextStep: string;
    due: string;
    reserved: number;
    quoted: number;
  }[];
  content: {
    channel: string;
    topic: string;
    works: number;
    opens: number;
    requests: number;
    acquired: number;
    contacted: number;
    visited: number;
    signed: number;
  }[];
};
function Grid({
  titles,
  rows,
  empty = "暂无符合条件的记录"
}: {
  titles: string[];
  rows: ReactNode[][];
  empty?: string;
}) {
  if (!rows.length) return <p className="rp-hint">{empty}</p>;
  return (
    <div className="rp-scroll">
      <table style={{ minWidth: Math.max(540, 170 + titles.length * 91) }} className="rp-observations">
        <thead>
          <tr>
            {titles.map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Methods({ rows }: { rows: Method[] }) {
  return (
    <>
      <p className="rp-hint">
        近 180 天建档 ·
        按最近一次复盘归类，含仍在跟进的客户。对照签约与流失，样本少时请逐单核查。动作与结果的关联不能说明因果。
      </p>
      <Grid
        titles={[
          "预算档 / 置换",
          "卡点",
          "实际动作",
          "客户",
          "复看",
          "签约",
          "流失",
          "人均带看 / 报价",
          "签约平均天数"
        ]}
        rows={rows.map((m) => [
          m.band
            ? m.band - 100 + "–" + m.band + " 万" + (+m.replacement ? " · 置换" : "")
            : "预算待核" + (+m.replacement ? " · 置换" : ""),
          m.obstacle,
          m.step,
          m.clients,
          m.revisited,
          m.signed,
          m.lost,
          m.visits + " / " + m.quotes,
          m.days ?? "—"
        ])}
        empty="暂无同类样本。先记录卡点和采取的动作，签约或流失后会自动归入相应结果。"
      />
    </>
  );
}
export function Examples({
  a,
  budget,
  replacement,
  topic
}: {
  a: Actions;
  budget: number;
  replacement: boolean;
  topic: string;
}) {
  const { data, waiting } = useRead<PracticeData>(a, "/selection/practice");
  const list = similar(visibleMethods(data), budget, replacement, topic);
  return (
    <section className="rp-review">
      <b>
        相似案例 · {topic} · {replacement ? "卖旧买新" : "无卖旧依赖"} ·{" "}
        {budget ? Math.ceil(budget / 100) * 100 + " 万档" : "全部预算"}
      </b>
      {data ? <Methods rows={list} /> : waiting}
    </section>
  );
}
function hasHelp(data: PracticeData) {
  return data.managerHelp?.request === true || (data.team && data.managerHelp?.resolve === true);
}

function visibleMethods(data?: PracticeData) {
  if (!data) return [];
  return hasHelp(data) ? data.methods : data.methods.filter((method) => method.step !== "经理陪谈");
}

export function Practice({ a }: { a: Actions }) {
  const { data: d, waiting, reload } = useRead<PracticeData>(a, "/selection/practice");
  const { post, busy, status } = useSubmit(a, reload);
  const [reply, edit] = useState<Record<number, string>>({});
  const [filter, pick] = useState("全部");
  useEffect(() => edit({}), [a.call]);
  if (!d) return <section className="rp-box">{waiting}</section>;
  const methods = visibleMethods(d);
  const help = hasHelp(d) ? d.help : [];
  const pending = d.pipeline.filter((r) => +r.reserved);
  return (
    <section className="rp-box">
      <div className="rp-line">
        <strong>{d.team ? "团队" : "个人"}经营复盘</strong>
        {hasHelp(d) && <span className="rp-tag">协助待办 {help.length}</span>}
        <span className="rp-tag">认购待签 {pending.length}</span>
        <div className="rp-grow" />
        <button onClick={reload}>刷新经营数据</button>
      </div>
      {status}
      {d.teamProgress === true && a.canSave && <TeamProgress a={a} />}
      {help.map((h) => (
        <div key={h.id} className="rp-row">
          <div className="rp-line">
            <b>
              {h.topic} · {h.title}
            </b>
            {h.advisor}
            <span className={Date.parse(h.deadline) < Date.now() ? "rp-warn" : "rp-hint"}>
              {stamp(h.deadline)} 前
            </span>
            <button onClick={() => a.change(h.opportunity)}>查看客户情况</button>
          </div>
          <div>{h.detail}</div>
          {d.team && d.managerHelp?.resolve === true && +h.canResolve === 1 && (
            <div className="rp-line">
              <input
                maxLength={650}
                className="rp-grow"
                aria-label="经理处理意见"
                placeholder="写明协助人、处理结果与下一步"
                value={reply[h.id] || ""}
                onChange={(e) => edit({ ...reply, [h.id]: e.target.value })}
              />
              <button
                className="main"
                disabled={busy || !reply[h.id]?.trim()}
                onClick={() => void post("RESOLVE", reply[h.id]!, { parent: h.id }, undefined, h.opportunity)}
              >
                回复顾问
              </button>
            </div>
          )}
        </div>
      ))}
      <div className="rp-line">
        <b>本月计划决策及认购待签</b>
        <span className="rp-hint">按已认购、计划决策日列出前 50 条，需逐笔判断成交可能</span>
      </div>
      <Grid
        titles={["客户", "顾问", "进度", "计划决策日", "跟进动作", "期限"]}
        rows={d.pipeline.map((r) => [
          <button onClick={() => a.change(r.id)}>{r.title}</button>,
          r.advisor,
          +r.reserved ? "已认购" : +r.quoted ? "有未到期审批报价" : "待核实意向",
          r.decisionDate?.slice(0, 10) || "待确认",
          r.nextStep || "待安排",
          stamp(r.due)
        ])}
      />
      <b>顾问能力与辅导建议</b>
      <p className="rp-hint">
        近 180
        天建档且仍有负责人的非公海客户。各列独立按客户计，同一客户可在多列出现。复看需至少两次完成带看，认购含已签约。
      </p>
      <Grid
        titles={["顾问", "建档", "有效沟通", "到访", "复看", "审批报价", "认购", "签约", "流失", "建议抽查"]}
        rows={d.advisors.map((r) => [
          r.advisor,
          r.clients,
          r.contacted,
          r.visited,
          r.revisited,
          r.quoted,
          r.ordered,
          r.signed,
          r.lost,
          advisorTip(r)
        ])}
      />
      <div className="rp-line">
        <b>成交与流失案例</b>
        <select aria-label="复盘卡点" value={filter} onChange={(e) => pick(e.target.value)}>
          {["全部", ...new Set(methods.map((x) => x.obstacle))].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      <Methods rows={methods.filter((x) => filter === "全部" || x.obstacle === filter)} />
      <b>流失去向 · 近 180 天建档</b>
      <Grid
        titles={["卡点", "顾问核实的去向", "流失客户"]}
        rows={d.losses.map((r) => [r.obstacle, r.destination, r.clients])}
      />
      <b>我的内容带来了哪些客户</b>
      <p className="rp-hint">
        按最近作品的渠道和主题汇总。先看实际到访与签约，再决定下次拍什么。不同作品可能涉及同一客户。
      </p>
      <Grid
        titles={["渠道", "选题", "作品", "打开", "申请", "获客", "联系", "到访", "签约", "下次尝试"]}
        rows={d.content.map((r) => [
          r.channel,
          r.topic,
          r.works,
          r.opens,
          r.requests,
          r.acquired,
          r.contacted,
          r.visited,
          r.signed,
          r.signed
            ? "复盘客户最初提问"
            : r.visited
              ? "补充带看现场解答"
              : r.acquired
                ? "核实首次联系与邀约"
                : r.opens
                  ? "检查内容与自选房源是否一致"
                  : "核对分享入口"
        ])}
      />
    </section>
  );
}
type Market = {
  mine?: { id: number; title: string; segment: string; choices: number; matches: boolean; pending: string[] }[];
  team: boolean;
  active: number;
  profiles: number;
  missing: number;
  inventory: number;
  matches: number;
  uncovered: number;
  pending: number;
  segments: {
    segment: string;
    clients: number;
    empty: number;
    thin: number;
    matches: number;
    uncovered: number;
    pending: number;
  }[];
  topics: Record<string, number>;
};
export function Demand({ a, needs: n }: { a: Actions; needs: Needs }) {
  const { data: d, waiting, reload } = useRead<Market>(a, "/selection/market");
  const [draft, set] = useState({
    city: n.city,
    district: n.district,
    priceWan: String(n.budget || ""),
    beds: String(n.beds || ""),
    floor: "",
    area: String(n.area || ""),
    product: "RESIDENTIAL",
    facing: n.facing || "南",
    delivery: n.delivery || ""
  });
  const [simulation, show] = useState<Market>(),
    [problem, fail] = useState(""),
    [busy, start] = useState(false),
    [all, expand] = useState(false);
  const fields = [
    ["city", "城市", "text"],
    ["district", "区域", "text"],
    ["priceWan", "总价（万）", "number"],
    ["area", "面积（㎡）", "number"],
    ["beds", "居室数", "number"],
    ["floor", "所在楼层", "number"],
    ["facing", "朝向", "text"],
    ["delivery", "交付日期", "date"]
  ] as const;
  async function simulate() {
    const { priceWan, area, beds, floor } = draft;
    if (
      Object.values(draft).some((v) => !v.trim()) ||
      ![priceWan, area, beds, floor].every((v) => +v > 0) ||
      ![beds, floor].every((v) => Number.isInteger(+v)) ||
      !/^[东南西北]{1,4}$/.test(draft.facing)
    ) {
      fail("请填全条件，居室数和楼层需为正整数，朝向如东南");
      return;
    }
    start(true);
    fail("");
    try {
      show(
        await a.call<Market>("/selection/simulate", {
          ...draft,
          city: draft.city.trim(),
          district: draft.district.trim(),
          priceWan: +priceWan,
          beds: +beds,
          floor: +floor,
          area: +area
        })
      );
    } catch (e) {
      fail(error(e));
    } finally {
      start(false);
    }
  }
  if (!d) return <section className="rp-box">{waiting}</section>;
  const stats = simulation || d;
  const update = (key: string, v: string) => {
    set({ ...draft, [key]: v });
    show(undefined);
    fail("");
  };
  const ideas = Object.entries(d.topics).sort((a, b) => b[1] - a[1]);
  return (
    <section className="rp-box">
      <div className="rp-line">
        <b>{d.team ? "团队" : "我的"}未满足需求</b>
        <span className="rp-tag">{stats.missing} 位没有匹配房源</span>
        <span>
          可分析 {stats.profiles} / {stats.active} 位 · 当前可售 {stats.inventory} 套
        </span>
        <div className="rp-grow" />
        <button
          disabled={busy}
          onClick={() => {
            show(undefined);
            reload();
          }}
        >
          刷新供需
        </button>
      </div>
      <p className="rp-hint">
        按权限范围内可跟进客户的档案及已保存选盘条件，检查在售且核验有效的房源。有 {stats.active - stats.profiles}{" "}
        位资料不足或条件冲突，未计入分析。通勤、现场感受等需另行确认。
      </p>
      <section className="rp-review">
        <b>拟引进项目 · 试算一个典型户型</b>
        <div className="rpc-fields rp-flex-fields">
          {fields.map(([k, name, type]) => (
            <label key={k}>
              {name}
              <input type={type} disabled={busy} value={draft[k]} onChange={(e) => update(k, e.target.value)} />
            </label>
          ))}
          <label>
            类型
            <select value={draft.product} disabled={busy} onChange={(e) => update("product", e.target.value)}>
              {Object.entries({
                RESIDENTIAL: "住宅",
                APARTMENT: "公寓",
                VILLA: "别墅",
                OFFICE: "写字楼",
                SHOP: "商铺"
              }).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="rp-line">
          <button className="main" disabled={busy} onClick={() => void simulate()}>
            {busy ? "正在核对…" : "试算覆盖人数"}
          </button>
          {simulation && (
            <>
              <button onClick={() => show(undefined)}>清除试算</button>
              <b>
                初步匹配 {simulation.matches} 位 · 其中填补空缺 {simulation.uncovered} 位 · 有待核条件{" "}
                {simulation.pending} 位
              </b>
            </>
          )}
          <span className="rp-hint">不新增房源，不联系客户。匹配人数不代表预计成交。</span>
        </div>
        {problem && <p className="rp-warn">{problem}</p>}
      </section>
      <div className="rp-line">
        <b>各类需求的房源缺口</b>
        <button className={all ? "" : "on"} onClick={() => expand(!all)}>
          {all ? "只看房源不足" : "查看全部需求"}
        </button>
      </div>
      <Grid
        titles={[
          "需求分组",
          "客户",
          "无匹配",
          "仅 1–2 套",
          ...(simulation ? ["试算匹配", "新增覆盖", "待核实"] : [])
        ]}
        rows={stats.segments
          .filter((v) => all || v.empty || v.thin)
          .map((v) => [
            v.segment,
            v.clients,
            v.empty,
            v.thin,
            ...(simulation ? [v.matches, v.uncovered, v.pending] : [])
          ])}
        empty="当前筛选下没有需求分组"
      />
      <b>我的待核客户</b>
      <p className="rp-hint">
        仅列本人名下匹配不超过两套或符合试算的客户，优先展示试算匹配和房源较少的前 100 位。点击客户进入销售副驾。
      </p>
      <Grid
        titles={["我的客户", "需求", "当前可选", "试算", "下一步"]}
        rows={(stats.mine || []).map((r) => [
          <button onClick={() => a.change(r.id)}>{r.title}</button>,
          r.segment,
          r.choices === 3 ? "至少 3 套" : r.choices + " 套",
          simulation ? (r.matches ? "初步匹配" : "条件不符") : "尚未试算",
          r.pending.join(" · ") || (r.choices ? "核实带看意愿" : "确认可调整条件")
        ])}
      />
      <b>客户关注的问题 · 选题建议</b>
      <p className="rp-hint">
        按需求及家庭主动反馈计数。去顾问获客后选择在售房源，核对文案再生成链接。仅带入公开选题，不带入客户资料或人数。
      </p>
      {!ideas.length && <p>暂时没有足够的需求信息。可先完善选盘条件。</p>}
      {ideas.map(([topic, count]) => (
        <div key={topic} className="rp-line">
          <span className="rp-tag">{count} 位</span>
          <span className="rp-grow">{topic}</span>
          {a.canCreate && (
            <button
              onClick={() => {
                try {
                  sessionStorage.setItem("re:studio:idea", topic);
                } catch {
                  fail("无法暂存选题，请去获客页手动选择");
                  return;
                }
                a.studio();
              }}
            >
              用这个选题
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
