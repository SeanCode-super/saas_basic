import { useEffect, useMemo, useRef, useState } from "react";
import { estimatePurchaseCost } from "../../../../../shared/real-estate/purchase-cost";
import { meters } from "../../../../../shared/real-estate/tour";
import { planRoute, routeLabel, type Itinerary } from "../../../../../shared/real-estate/tour-route";
import {
  wan,
  xy,
  type PickRow,
  type Catalog,
  type Plan,
  type Note,
  type Needs
} from "../../../../../shared/real-estate/selection";
import { PublicShareIssuer, type ShareIssued } from "../../../../../shared/real-estate/public-share";
import { ChannelCards, type Channel } from "./ChannelCards";
import { PickMap, loadMap, type Config } from "./Map";
export type Props = {
  call: <T>(url: string, data?: unknown) => Promise<T>;
  origin: string;
  canTrade: boolean;
  canShare?: boolean;
  canCreate?: boolean;
  canVisit: boolean;
  canSave: boolean;
  initialId?: number;
  opportunities?: boolean;
  panel?: string;
  visit: (opp: number, code: string, room: string) => void;
  quote: (opp: number, p: number, r: number) => void;
  customer: (id: number) => void;
  project: (id: number) => void;
  studio: () => void;
  shareHistory: (id: number) => void;
};
export type Actions = Props & {
  opp: number;
  config?: Config;
  notify: (s: string) => void;
  change: (id: number) => void;
};
export const error = (e: unknown) => {
  const detail = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
  return detail && detail.length < 160
    ? detail
    : e instanceof Error && !e.message.includes("status code")
      ? e.message
      : "暂时无法获取数据，请重试";
};
export const risk = (x: PickRow) =>
  [...x.pending.map((x) => x + "待核"), ...x.risks].join(" · ") || "到访复核房态和价格";
export function Compare({
  items,
  actions,
  labels,
  remove,
  needs
}: {
  items: PickRow[];
  actions: Actions;
  labels: Record<number, string>;
  remove: (id: number) => void;
  needs: Needs;
}) {
  const [down, setDown] = useState(30),
    [rate, setRate] = useState(3.5),
    [years, setYears] = useState(30);
  const base = items.reduce((v, x) => (v.r.price < x.r.price ? v : x), items[0]);
  const cost = (x: PickRow) => estimatePurchaseCost(x.r.price, down, years, rate);
  const delta = (n: number, unit: string) => (n > 0 ? "+" : "") + Number(n.toFixed(2)) + unit;
  const table: [string, (x: PickRow) => string][] = [
    ["总价", (x) => wan(x.r.price)],
    ["房源", (x) => x.r.label + " · " + (x.r.layout || "户型待核")],
    ["面积 / 朝向", (x) => (x.r.area ? Number(x.r.area) + " ㎡" : "待核") + " · " + (x.r.facing || "待核")],
    [
      "相对最低总价",
      (x) =>
        x === base
          ? "对比基准"
          : [
              delta((x.r.price - base.r.price) / 10000, " 万"),
              x.r.area && base.r.area ? delta(x.r.area - base.r.area, "㎡") : "面积待核"
            ].join(" · ")
    ],
    ["首付估算", (x) => (cost(x) ? wan(cost(x)!.downPayment) : "请核对参数")],
    ["月供估算", (x) => (cost(x) ? Math.round(cost(x)!.monthly).toLocaleString() + " 元" : "请核对参数")],
    ["通勤路线估算", (x) => (x.minutes.length ? x.minutes.join(" / ") + " 分钟" : "尚未规划")],
    ["地铁点位", (x) => (x.metro ? x.metro.name + " · " + x.metro.meters + "m" : "资料待补")],
    ["交付日期", (x) => x.p.delivery || "待核实"],
    ["匹配依据", (x) => x.pros.join(" · ") || "按当前在售清单筛选"],
    ["现场核实", risk],
    ["房态核验", (x) => x.r.verified?.replace("T", " ").slice(0, 16) || "待核实"]
  ];
  return (
    <section className="rp-box">
      <div className="rp-line">
        <h3>方案对比</h3>
        <small>按总价估算等额本息，不含税费。参数可改，以实际审批为准。</small>
      </div>
      <div className="rp-line rp-band">
        {[
          ["首付比例 %", down, setDown, 100],
          ["贷款年限", years, setYears, 50],
          ["年利率 %", rate, setRate, 100]
        ].map(([label, value, set, max]) => (
          <label key={String(label)}>
            {String(label)}
            <input
              aria-label={String(label)}
              className="rp-num"
              type="number"
              min={0}
              max={Number(max)}
              step="any"
              value={Number(value)}
              onChange={(e) => (set as typeof setRate)(Math.min(+e.target.value, +max))}
            />
          </label>
        ))}
      </div>
      <div className="rp-scroll">
        <table>
          <thead>
            <tr>
              <th>比较项</th>
              {items.map((x) => (
                <th key={x.r.id}>
                  <small>{labels[x.r.id] || "自选方案"}</small>
                  <h3>{x.p.name}</h3>
                  <button onClick={() => remove(x.r.id)}>移出对比</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.map(([k, cell]) => (
              <tr key={k}>
                <th>{k}</th>
                {items.map((x) => (
                  <td key={x.r.id}>{cell(x)}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th>下一步</th>
              {items.map((x) => (
                <td key={x.r.id}>
                  <div className="rp-line">
                    <button onClick={() => actions.project(x.p.id)}>看沙盘</button>
                    {actions.opp > 0 && actions.canTrade && (
                      <button onClick={() => actions.quote(actions.opp, x.p.id, x.r.id)}>去报价</button>
                    )}
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {needs.budget > 0 && (
        <p className="rp-hint">
          最省预算的方案是{base.p.name}，距离上限还有 {wan(needs.budget * 10000 - base.r.price)}。
          {items.length > 1 ? "优先确认客户愿意为面积、通勤还是交付多付预算。" : ""}
        </p>
      )}
    </section>
  );
}
function copy(value: string, notify: Actions["notify"]) {
  if (!navigator.clipboard) return notify("当前环境不能复制，请长按文字手动复制");
  void navigator.clipboard
    .writeText(value)
    .then(() => notify("已复制，请核对后自行分享"))
    .catch(() => notify("请选中文字手动复制"));
}
export function Family({
  actions: a,
  revision,
  blocked,
  items,
  all,
  catalog,
  refresh,
  apply
}: {
  actions: Actions;
  revision: number;
  blocked: boolean;
  items: PickRow[];
  all: PickRow[];
  catalog: Catalog;
  refresh: () => void;
  apply: (weights: Needs["weights"]) => void;
}) {
  const [channel, setChannel] = useState<Channel>("WECHAT");
  const [refreshCards, setRefreshCards] = useState(0);
  const [suffix, setSuffix] = useState(""),
    [link, setLink] = useState(""),
    [pending, setPending] = useState(false);
  const [issuer] = useState(() => new PublicShareIssuer());
  const selection = JSON.stringify([a.opp, revision, channel, items.map(x => [x.r.id, x.r.price, x.r.verified])]);
  const active = useRef(selection);
  const [checking, setChecking] = useState(false);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    active.current = selection;
    setLink("");
    setInvalid(false);
    return () => { active.current = ""; issuer.reset(); };
  }, [selection, catalog, issuer]);
  const f = catalog.family,
    opinions = all.filter((x) => x.r.likes || x.r.excludes);
  const groups = [...new Set(f.priorities)];
  const repeated = new Set(items.map((x) => x.r.label)).size !== items.length;
  const report = [
    "选房对比 · " + items.length + " 套",
    ...items.map(({ p, r, metro, minutes, pending }, i) =>
      [
        i + 1 + ". " + p.name + " · " + p.district,
        [r.area ? Number(r.area) + "㎡" : "", r.layout, r.facing, wan(r.price)].filter(Boolean).join(" · "),
        metro ? "地铁点位 " + metro.name + " " + metro.meters + "m（非步行距离）" : "周边配套待核实",
        minutes.length ? "路线估算 " + minutes.join(" / ") + " 分钟" : "",
        p.delivery ? "资料标注交付 " + p.delivery : "交付时间待核实",
        pending.length ? "需核实 " + pending.join("、") : "",
        "核验于 " + r.verified?.replace("T", " ").slice(0, 16)
      ]
        .filter(Boolean)
        .join("\n")
    ),
    "以上仅供选房比较，实际房态、价格与交付以项目核实为准。"
  ].join("\n\n");
  async function copyVerifiedReport() {
    if (blocked || invalid || checking) return;
    setChecking(true);
    try {
      const outstanding = new Map(items.map(({ r }) => [r.id, r]));
      let after = 0;
      do {
        const page = await a.call<Catalog>("/selection?after=" + after + (a.opp ? "&opportunityId=" + a.opp : ""));
        if (active.current !== selection) return;
        if (a.opp && revision && page.plan?.revision !== revision) break;
        for (const project of page.projects) for (const room of project.rooms) {
          const previous = outstanding.get(room.id);
          if (previous && !room.block && Number(room.price) === Number(previous.price) && room.verified === previous.verified)
            outstanding.delete(room.id);
        }
        if (!page.more || !outstanding.size) break;
        const next = page.projects.at(-1)?.id;
        if (!next || next <= after) throw new Error("未能核实全部项目，请刷新后再试");
        after = next;
      } while (outstanding.size);
      if (outstanding.size) {
        setInvalid(true);
        setLink("");
        a.notify("房态、价格或方案已变动，请刷新后重新核对。");
        return;
      }
      copy(report, a.notify);
    } catch (e) {
      a.notify(error(e));
    } finally { setChecking(false); }
  }
  async function create() {
    if (blocked || invalid || pending || issuer.busy || !revision || !a.opp) return;
    if (!a.origin) return a.notify("尚未配置客户页地址，请联系管理员");
    setPending(true);
    setLink("");
    try {
      const payload = {
        opportunityId: a.opp,
        unitIds: items.map((x) => x.r.id),
        recipientPhoneLast4: suffix,
        channel,
        selectionRevision: revision,
        prices: Object.fromEntries(items.map((x) => [x.r.id, x.r.price])),
        includeTour: true
      };
      const result = await issuer.submit("selection:" + a.origin, payload, body => a.call<ShareIssued>("/public-shares", body));
      if (!result || active.current !== selection) return;
      setLink(a.origin + "/public/re-share/" + encodeURIComponent(result.shareToken));
      setRefreshCards((n) => n + 1);
      setSuffix("");
    } catch (e) {
      const fault = e as { response?: { data?: { code?: string } }; code?: string };
      if (["SHARE_STOCK_CHANGED","SELECTION_INVALID","SHARE_REISSUE"].includes(fault?.response?.data?.code || fault?.code || ""))
        setInvalid(true);
      a.notify(error(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="rp-duo">
      <section className="rp-box">
        <div className="rp-line">
          <h3>家庭意见</h3>
          <button onClick={refresh}>刷新意见</button>
          {a.opp > 0 && a.canTrade && <button onClick={() => a.shareHistory(a.opp)}>管理分享</button>}
        </div>
        <p className="rp-hint">
          {a.opp
            ? f.members + " 份可见反馈 · 仅统计有效分享中家人授权给顾问的意见"
            : "关联客户后，可邀请家人分别收藏、排除房源并选择优先项。"}
        </p>
        {groups.length > 0 && (
          <div className="rp-line">
            {groups.map((k) => (
              <span key={k} className="rp-tag">
                {k} {f.priorities.filter((x) => x === k).length} 票
              </span>
            ))}
            <button
              onClick={() => {
                const map: Record<string, keyof Needs["weights"]> = {
                  总价: "cost",
                  通勤: "commute",
                  空间: "space",
                  采光: "light",
                  交付: "delivery",
                  安静: "quiet"
                };
                apply(
                  Object.fromEntries(
                    groups.map((k) => [map[k], Math.min(5, 3 + f.priorities.filter((x) => x === k).length)])
                  ) as Needs["weights"]
                );
              }}
            >
              按家人优先项试排
            </button>
          </div>
        )}
        {opinions.map(({ r, p }) => (
          <article className="rp-row" key={r.id}>
            <b>
              {p.name} · {r.label}
            </b>
            <p>
              喜欢 {r.likes} · 排除 {r.excludes}
            </p>
            <small>
              {r.excludes
                ? r.likes
                  ? "意见有分歧，先核实原因。家人可在原链接修改反馈，确认前暂不推荐"
                  : "已有排除意见，暂不推荐"
                : r.likes > 1
                  ? "多份反馈喜欢，可安排复看"
                  : "有意向，待其他家人确认"}
            </small>
          </article>
        ))}
        {f.partial && <p>反馈记录较多，请先在分享记录核对。</p>}
        {a.opp > 0 && (a.canTrade || a.canShare) && a.canSave && catalog.editable && items.length > 0 && (
          <>
            <h4>邀请家人独立反馈</h4>
            <div className="rp-line">
              <select aria-label="分享渠道" disabled={pending} value={channel}
                onChange={(e) => { setChannel(e.target.value as Channel); setLink(""); }}>
                <option value="WECHAT">微信</option>
                <option value="WECOM">企业微信</option>
              </select>
              <b>家庭选房单 · {items.length} 套 · {revision ? "V" + revision : "待保存"}</b>
            </div>
            {(blocked || !revision) && <p className="rp-hint">请先核对房态并保存当前方案，再生成卡片。</p>}
            <p>仅分享报告中的 {items.length} 套及公开看房资料。请把验证信息与链接分开发送。</p>
            {repeated ? (
              <p>不同项目有相同房号，请分开分享。</p>
            ) : (
              <div className="rp-line">
                <input
                  aria-label="收件人手机尾号"
                  maxLength={4}
                  inputMode="numeric"
                  value={suffix}
                  disabled={pending}
                  onChange={(e) => { setLink(""); setSuffix(e.target.value.replace(/\D/g, "")); }}
                  placeholder="收件人手机后四位"
                />
                <button className="main" disabled={blocked || invalid || !revision || pending || suffix.length !== 4} onClick={create}>
                  生成{channel === "WECHAT" ? "微信" : "企微"}卡片
                </button>
              </div>
            )}
            {link && !blocked && (
              <div className="rp-line">
                <p>卡片已生成，请复制链接后在{channel === "WECHAT" ? "微信" : "企业微信"}发送。受邀人可在选房单单独授权补录反馈。</p>
                <input readOnly value={link} />
                <button onClick={() => copy(link, a.notify)}>复制链接</button>
              </div>
            )}
            {!blocked && revision > 0 && <ChannelCards actions={a} revision={revision} refresh={refreshCards} />}
          </>
        )}
      </section>
      <section className="rp-box">
        <div className="rp-line">
          <h3>客户版选房报告</h3>
          {!!items.length && <button disabled={blocked || invalid || checking} onClick={copyVerifiedReport}>{checking ? "核验中…" : "复制报告"}</button>}
        </div>
        {invalid || blocked ? <p>请刷新房态并保存当前方案后查看报告。</p> : items.length ? <pre>{report}</pre> : <p>暂无候选房源，请先选盘。</p>}
      </section>
    </div>
  );
}

export function Visits({
  items,
  notes,
  actions: a,
  note,
  order,
  back
}: {
  items: PickRow[];
  notes: Plan["notes"];
  actions: Actions;
  note: (id: number, v?: Note) => void;
  order: (ids: number[]) => void;
  back: () => void;
}) {
  const [start, setStart] = useState("10:00"),
    [stay, setStay] = useState(40);
  const [legs, setLegs] = useState<(Itinerary | undefined)[]>([]),
    [busy, setBusy] = useState(false);
  const [h, m] = start.split(":").map(Number);
  const min = h * 60 + m;
  function nearest() {
    const path = items.slice(0, 1),
      pending = items.slice(1);
    while (pending.length) {
      const from = xy(path[path.length - 1].p.point)!;
      pending.sort((a, b) => meters(from, xy(a.p.point)!) - meters(from, xy(b.p.point)!));
      path.push(pending.shift()!);
    }
    order(path.map((x) => x.r.id));
  }
  async function route() {
    setBusy(true);
    try {
      await loadMap(a.config || {});
      const result: (Itinerary | undefined)[] = [];
      for (let i = 1; i < items.length; i++) {
        const u = items[i - 1].p,
          v = items[i].p;
        if (u.id === v.id) {
          result.push(undefined);
          continue;
        }
        result.push(await planRoute(v.city, "Driving", xy(u.point)!, xy(v.point)!).catch(() => undefined));
      }
      setLegs(result);
      if (result.some((v, i) => !v && items[i].p.id !== items[i + 1].p.id))
        a.notify("有路段未能规划，请现场核实车程");
    } catch (e) {
      a.notify(error(e));
    } finally {
      setBusy(false);
    }
  }
  function time(i: number) {
    let at = min + i * stay;
    for (let j = 0; j < i; j++) {
      if (items[j].p.id === items[j + 1].p.id) continue;
      if (!legs[j]) return "到达时间待核";
      at += Math.ceil(legs[j]!.seconds / 60);
    }
    return Number.isFinite(at)
      ? (at >= 1440 ? "次日 " : "") +
          String(Math.floor(at / 60) % 24).padStart(2, "0") +
          ":" +
          String(at % 60).padStart(2, "0")
      : "请设置时间";
  }
  const disabled = items.length < 2 || items.some((x) => !xy(x.p.point));
  const next =
    items.find((x) => notes[x.r.id]?.state === "ASK") || items.find((x) => notes[x.r.id]?.state === "LIKE");
  return (
    <div className="rp-duo">
      <section className="rp-box">
        <div className="rp-line">
          <h3>带看路线</h3>
          <button disabled={disabled || busy} onClick={nearest}>
            就近排序
          </button>
          <button disabled={disabled || busy} className="main" onClick={route}>
            {busy ? "规划中…" : "高德规划车程"}
          </button>
        </div>
        <div className="rp-line rp-band">
          <label>
            出发时间
            <input aria-label="出发时间" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            每套停留（分）
            <input
              className="rp-num"
              type="number"
              min={5}
              max={180}
              value={stay}
              onChange={(e) => setStay(Math.max(5, Math.min(180, +e.target.value)))}
            />
          </label>
        </div>
        <PickMap rows={items} active={items[0]} select={() => {}} config={a.config} routes={legs} stops />
        <small>就近排序按项目间直线距离计算。车程需单独规划，出发前请核对售楼处入口。</small>
      </section>
      <section className="rp-box">
        <div className="rp-line">
          <h3>现场记录</h3>
          <button onClick={back}>按新条件重选</button>
        </div>
        {items.map((x, i) => {
          const id = x.r.id,
            v = notes[id];
          return (
            <article className="rp-row" key={id}>
              {i > 0 && legs[i - 1] && <small>{routeLabel(legs[i - 1]!)}</small>}
              <div className="rp-line">
                <strong>
                  {i + 1} · {time(i)}
                </strong>
                <b>
                  {x.p.name} {x.r.label}
                </b>
                {!!i && (
                  <button onClick={() => order([id, ...items.filter((y) => y !== x).map((y) => y.r.id)])}>
                    先看这套
                  </button>
                )}
              </div>
              <p>
                {risk(x)} · {x.r.floor ?? "待核"} 层，现场看采光、噪音和动线
              </p>
              <div className="rp-line">
                {(["LIKE", "ASK", "PASS"] as const).map((state, i) => (
                  <button
                    key={state}
                    className={v?.state === state ? "on" : ""}
                    onClick={() => note(id, v?.state === state ? undefined : { state, text: v?.text || "" })}
                  >
                    {["喜欢", "待答疑", "放弃并重选"][i]}
                  </button>
                ))}
                {a.canVisit && a.opp > 0 && (
                  <button className="main" onClick={() => a.visit(a.opp, x.p.code, x.r.label)}>
                    预约带看
                  </button>
                )}
              </div>
              <input
                className="wide"
                aria-label={x.r.label + "现场备注"}
                maxLength={160}
                value={v?.text || ""}
                onChange={(e) => note(id, { state: v?.state || "ASK", text: e.target.value })}
                placeholder="客户顾虑、喜欢的原因或需要补充的材料"
              />
            </article>
          );
        })}
        <p className="rp-hint">
          {next
            ? "下次跟进 · " +
              next.p.name +
              " " +
              (notes[next.r.id].state === "ASK" ? "先补充答疑材料" : "核对房态并约家人复看")
            : "逐套登记反馈，放弃的房源将退出候选。"}
        </p>
        {a.opp > 0 && <button onClick={() => a.customer(a.opp)}>去客户档案跟进</button>}
      </section>
    </div>
  );
}
type Reverse = {
  considered: number;
  matches: number;
  visits: number;
  quotes: number;
  changed: number;
  mine: {
    id: number;
    title: string;
    room: string;
    reason: string;
    contacted?: string;
    scheduled: boolean;
    changed: boolean;
  }[];
};
export function ReverseSearch({
  actions: a,
  projects,
  initial
}: {
  actions: Actions;
  projects: Catalog["projects"];
  initial?: number;
}) {
  const [id, setId] = useState(initial || projects[0]?.id),
    [unit, setUnit] = useState(0),
    [only, setOnly] = useState(false);
  const [data, setData] = useState<Reverse>(),
    [msg, setMsg] = useState(""),
    [refresh, setRefresh] = useState(0);
  const project = projects.find((x) => x.id === id);
  useEffect(() => {
    let active = true;
    setData(undefined);
    if (!id) return;
    setMsg("核对可跟进范围与已确认条件…");
    a.call<Reverse>("/selection/reverse/" + id + (unit ? "?unitId=" + unit : ""))
      .then((v) => {
        if (active) {
          setData(v);
          setMsg("");
        }
      })
      .catch((e) => {
        if (active) setMsg(error(e));
      });
    return () => {
      active = false;
    };
  }, [id, unit, refresh]);
  const list = useMemo(() => data?.mine.filter((row) => !only || row.changed) || [], [data, only]);
  return (
    <section className="rp-box">
      <div className="rp-line">
        <h3>反向找客户</h3>
        <select
          aria-label="反查楼盘"
          value={id}
          onChange={(e) => {
            setUnit(0);
            setId(+e.target.value);
          }}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.city} · {p.name}
            </option>
          ))}
        </select>
        <select aria-label="反查房源" value={unit} onChange={(e) => setUnit(+e.target.value)}>
          <option value={0}>全部在售房源</option>
          {project?.rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label} · {wan(r.price)}
            </option>
          ))}
        </select>
        <button onClick={() => setRefresh((x) => x + 1)}>重新核对</button>
      </div>
      {msg && <p>{msg}</p>}
      {data && (
        <>
          <div className="rp-stats">
            {[
              ["可跟进", data.considered],
              ["初步匹配", data.matches],
              ["其中有带看", data.visits],
              ["其中已报价", data.quotes],
              ["我的价格或房态机会", data.changed]
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <h2>{v}</h2>
              </div>
            ))}
          </div>
          <p>统计按岗位可见范围计算，仅列出本人负责的客户。带看和报价为客户历史进度，联系前请复核待确认项。</p>
          <div className="rp-line">
            <h4>我的匹配客户 · {list.length}</h4>
            <button className={only ? "on" : ""} onClick={() => setOnly(!only)}>
              只看降价或重新可售
            </button>
          </div>
          {list.map((row) => (
            <article key={row.id} className="rp-row">
              <div className="rp-line">
                <b>{row.title}</b>
                <span>
                  {row.room} · {row.reason}
                </span>
                <small>
                  {row.scheduled
                    ? "已有预约"
                    : row.contacted
                      ? "上次联系 " + row.contacted.slice(0, 10)
                      : "尚无联系记录"}
                </small>
                <button onClick={() => a.change(row.id)}>为他选盘</button>
                <button className="main" onClick={() => a.customer(row.id)}>
                  去跟进
                </button>
              </div>
            </article>
          ))}
          {!list.length && <p className="rp-hint">当前没有符合条件的本人客户，未发送任何通知。</p>}
        </>
      )}
    </section>
  );
}
