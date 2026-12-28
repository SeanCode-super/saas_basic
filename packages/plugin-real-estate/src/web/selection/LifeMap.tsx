import { useEffect, useRef, useState } from "react";
import { locate, modes, planRoute, routeLabel, type Mode } from "../../../../../shared/real-estate/tour-route";
import { weeklyMinutes, difference } from "../../../../../shared/real-estate/selection-advice";
import { xy, wan, type PickRow, type Routes } from "../../../../../shared/real-estate/selection";
import { PickMap, loadMap } from "./Map";
import { error, type Actions } from "./Panels";

const labels = ["通勤一", "通勤二", "接送孩子", "探望父母", "休闲购物"];
const types = [
  ["SUBWAY", "地铁"],
  ["SCHOOL", "学校"],
  ["HOSPITAL", "医疗"],
  ["MALL", "商业"],
  ["PARK", "公园"]
];
const format = (mins?: number) =>
  mins === undefined ? "待测" : mins < 60 ? mins + " 分钟" : Math.floor(mins / 60) + " 小时 " + (mins % 60) + " 分钟";

export function LifeMap({
  a,
  rows,
  places,
  routes,
  mode,
  visible
}: {
  a: Actions;
  rows: PickRow[];
  places: string[];
  routes: Routes;
  mode: Mode;
  visible: boolean;
}) {
  const [fields, edit] = useState(() =>
    labels.map((label, i) => ({
      label,
      name: places[i] || "",
      mode: i === 2 ? ("Walking" as Mode) : mode,
      days: i < 3 ? 5 : 0,
      weekend: i >= 3 ? 1 : 0
    }))
  );
  const [paths, store] = useState<Routes>(routes);
  const [points, setPoints] = useState<string[]>([]);
  const [selected, select] = useState(0),
    [radius, setRadius] = useState(1000);
  const [weekend, switchDay] = useState(false),
    [expanded, expand] = useState(false);
  const [status, report] = useState(""),
    [running, busy] = useState(false);
  const generation = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(
    () => () => {
      generation.current++;
    },
    []
  );
  useEffect(() => {
    if (!visible) {
      generation.current++;
      busy(false);
      expand(false);
      report("");
    }
  }, [visible]);
  useEffect(() => {
    if (expanded) dialog.current?.showModal();
  }, [expanded]);
  const focus = rows.find((x) => x.r.id === selected) || rows[0];
  const indices = fields.flatMap((f, i) => (f.name.trim() && (weekend ? f.weekend : f.days) > 0 ? [i] : []));
  const names = indices.map((i) => fields[i].label);
  const freq = fields.map((f, i) => (indices.includes(i) ? (weekend ? f.weekend : f.days) : 0));
  const totals = rows.map((r) => weeklyMinutes(paths[r.p.id] || [], freq));
  function change(i: number, next: Partial<(typeof fields)[number]>) {
    if (next.name !== undefined || next.mode !== undefined) {
      generation.current++;
      busy(false);
      report("");
      setPoints((t) => t.map((s, k) => (k === i ? "" : s)));
      store((prev) =>
        Object.fromEntries(
          Object.entries(prev).map(([id, list]) => [id, list.map((r, j) => (j === i ? undefined : r))])
        )
      );
    }
    edit(fields.map((f, j) => (i === j ? { ...f, ...next } : f)));
  }
  async function calculate() {
    const token = ++generation.current;
    busy(true);
    report("定位目的地…");
    const result: Routes = {};
    try {
      await loadMap(a.config || {});
      const targets = await Promise.all(
        fields.map((f) => (f.name.trim() ? locate(focus.p.city, f.name.trim()).catch(() => undefined) : undefined))
      );
      if (token !== generation.current) return;
      setPoints(targets.map((t) => t?.name || ""));
      const projects = [...new Map(rows.map((x) => [x.p.id, x.p])).values()];
      let missing = 0;
      for (const [j, p] of projects.entries()) {
        result[p.id] = [];
        const from = xy(p.point);
        for (const [i, f] of fields.entries()) {
          if (token !== generation.current) return;
          if (!f.name.trim()) continue;
          report("规划 " + (j + 1) + "/" + projects.length + " · " + f.label);
          const target = targets[i];
          const leg =
            from && target ? await planRoute(p.city, f.mode, from, target.point).catch(() => undefined) : undefined;
          if (!leg) missing++;
          result[p.id][i] = leg;
        }
      }
      if (token !== generation.current) return;
      store(result);
      report(missing ? missing + " 条路线待核实，未计入完整总时长" : "已更新 " + projects.length + " 个楼盘的路线");
    } catch (e) {
      if (token === generation.current) {
        store({});
        report(error(e));
      }
    } finally {
      if (token === generation.current) busy(false);
    }
  }
  if (!visible || !focus) return null;
  const panel = (
    <>
      <div className="rp-line">
        <h3>家庭生活地图</h3>
        <button className={!weekend ? "on" : ""} onClick={() => switchDay(false)}>
          工作日
        </button>
        <button className={weekend ? "on" : ""} onClick={() => switchDay(true)}>
          周末
        </button>
        <select aria-label="配套半径" value={radius} onChange={(e) => setRadius(+e.target.value)}>
          {[500, 1000, 1500, 3000].map((m) => (
            <option value={m} key={m}>
              半径 {m} 米
            </option>
          ))}
        </select>
        <div className="rp-grow" />
        <button className="main" onClick={() => expand(!expanded)}>
          {expanded ? "退出全屏" : "全屏对比"}
        </button>
      </div>
      <div className="rp-line">
        {rows.map((x) => (
          <button key={x.r.id} className={x === focus ? "on" : ""} onClick={() => select(x.r.id)}>
            {x.p.name} {x.r.label}
          </button>
        ))}
        <button onClick={() => a.project(focus.p.id)}>进入项目沙盘</button>
      </div>
      <PickMap
        key={String(weekend) + focus.p.id}
        rows={[focus]}
        active={focus}
        select={() => {}}
        config={a.config}
        radius={radius}
        routes={indices.map((i) => paths[focus.p.id]?.[i])}
        routeLabels={names}
      />
      <div className="rp-scroll">
        <table className="rp-life-table">
          <thead>
            <tr>
              <th>生活与房源</th>
              {rows.map((x) => (
                <th key={x.r.id}>
                  <button className={x === focus ? "on" : ""} onClick={() => select(x.r.id)}>
                    {x.p.name} · {x.r.label}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>总价与面积</td>
              {rows.map((x, i) => (
                <td key={x.r.id}>
                  {wan(x.r.price)} · {x.r.area ? x.r.area + "㎡" : "待核"}
                  <br />
                  <small>{i ? difference(x, rows[0]) : "对比基准"}</small>
                </td>
              ))}
            </tr>
            <tr>
              <td>每周{weekend ? "周末" : "工作日"}往返</td>
              {totals.map((t, i) => (
                <td key={i}>
                  <strong>{indices.length ? format(t) : "未设置"}</strong>
                  {i > 0 && t != null && totals[0] != null && (
                    <small>
                      {" "}
                      {t > totals[0] ? "多" : t === totals[0] ? "相差" : "少"} {Math.abs(t - totals[0])} 分钟
                    </small>
                  )}
                </td>
              ))}
            </tr>
            {indices.map((i) => (
              <tr key={i}>
                <td>
                  {labels[i]} · {freq[i]} 次
                </td>
                {rows.map((x) => {
                  const t = paths[x.p.id]?.[i];
                  return <td key={x.r.id}>{t ? routeLabel(t) : "待测"}</td>;
                })}
              </tr>
            ))}
            {types.map(([key, label]) => (
              <tr key={key}>
                <td>
                  {label} · {radius}m
                </td>
                {rows.map((x) => {
                  const near = x.p.pois
                    .filter((p) => !p.adverse && p.type === key && p.meters != null && p.meters <= radius)
                    .sort((a, b) => a.meters! - b.meters!);
                  return (
                    <td key={x.r.id}>
                      {near.length
                        ? near[0].name + " · " + near[0].meters + "m（共 " + near.length + " 处）"
                        : "暂无核验记录"}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <td>待确认</td>
              {rows.map((x) => (
                <td key={x.r.id}>{[...x.pending, ...x.risks].join(" · ") || "现场复核"}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <small>
        合计按单程路线 × 2 ×
        每周往返次数估算，工作日和周末分开累计。路线反映查询时的路况，不预测早晚高峰。周边按已核验资料展示，不代表划片或入学资格。
      </small>
    </>
  );
  return (
    <section className="rp-box rp-life">
      {!expanded && (
        <>
          <div className="rp-line">
            <h3>一家人常去哪里</h3>
            <small>输入地标，填写每周往返次数</small>
            <div className="rp-grow" />
            <button
              className="main"
              disabled={running || !fields.some((f) => f.name.trim())}
              onClick={() => void calculate()}
            >
              {running ? "规划中…" : "计算各盘路线"}
            </button>
          </div>
          <div className="rp-destinations">
            {fields.map((f, i) => (
              <div key={i}>
                <strong>{f.label}</strong>
                <input
                  aria-label={f.label + "目的地"}
                  value={f.name}
                  placeholder="地标或站名"
                  maxLength={64}
                  onChange={(e) => change(i, { name: e.target.value })}
                />
                <select
                  aria-label={f.label + "方式"}
                  value={f.mode}
                  onChange={(e) => change(i, { mode: e.target.value as Mode })}
                >
                  {Object.entries(modes).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <div className="rp-line">
                  {(["days", "weekend"] as const).map((k) => (
                    <label key={k}>
                      {k === "days" ? "平日" : "周末"}
                      <input
                        type="number"
                        min="0"
                        max="30"
                        value={f[k]}
                        onChange={(e) => change(i, { [k]: Math.max(0, Math.min(30, Math.floor(+e.target.value))) })}
                      />
                    </label>
                  ))}
                </div>
                {points[i] && <small>{points[i]}</small>}
              </div>
            ))}
          </div>
          <small>点击计算会使用高德定位和路线服务。请使用附近地标，地址不写入客户档案。</small>
          {status && <p role="status">{status}</p>}
        </>
      )}
      {expanded ? (
        <dialog ref={dialog} onClose={() => expand(false)} className="rp-full">
          <div className="rp-box">{panel}</div>
        </dialog>
      ) : (
        panel
      )}
    </section>
  );
}
