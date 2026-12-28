import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@saas-basics/ui";
import type { Amap3DPoiItem, Amap3DSandtableController } from "../../../../../shared/real-estate/amap-3d-sandtable";
import {
  groupPois,
  placeState,
  states,
  poiLabels,
  labelDistance,
  poiPoint,
  verifiedGates,
  xy,
  type XY,
  type TourProfile
} from "../../../../../shared/real-estate/tour";
import {
  locate,
  modes,
  planRoute,
  routeLabel,
  type Mode,
  type Itinerary
} from "../../../../../shared/real-estate/tour-route";

export interface AreaProps {
  center: XY;
  city: string;
  control: Amap3DSandtableController | null;
  profile: TourProfile;
  points: Amap3DPoiItem[];
  selected?: number;
  category: string;
  select: (id: number) => void;
}
export function TourArea({ center, city, profile, control, points, selected, category, select }: AreaProps) {
  const [gate, setGate] = useState(-1);
  const [keyword, setKeyword] = useState("");
  const [mode, setMode] = useState<Mode>("Walking");
  const [limit, setLimit] = useState(0);
  const [routes, setRoutes] = useState<Record<number, Itinerary>>({});
  const [active, setActive] = useState<{ name: string; path: Itinerary }>();
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const seq = useRef(0);
  const gates = verifiedGates(profile);
  const origin = gate >= 0 && gates[gate] ? xy(gates[gate].point) : center;
  const start = gate >= 0 ? gates[gate]?.name : "项目中心";
  const originKey = origin.join(",");
  useEffect(() => {
    reset();
    setLimit(0);
    setRoutes({});
  }, [originKey, points]);
  function reset() {
    ++seq.current;
    setActive(undefined);
    setBusy("");
    setIssue("");
    control?.showTour([]);
  }
  useEffect(
    () => () => {
      ++seq.current;
      control?.showTour([]);
    },
    [control]
  );
  const source = useMemo(
    () =>
      points.filter((p) => category === "ALL" || p.poiType === category || (category === "ADVERSE" && p.adverseFlag)),
    [points, category]
  );
  useEffect(() => {
    reset();
    setLimit(0);
  }, [category]);
  const groups = groupPois(
    source.filter((p) => p.poiName.includes(keyword.trim()) && (!limit || routes[p.id]?.seconds <= limit * 60))
  );
  const chosen = points.find((p) => p.id === selected);
  const order = groups.sort(
    (a, b) => Number(b.points.some((p) => p.id === selected)) - Number(a.points.some((p) => p.id === selected))
  );
  function display(p: Amap3DPoiItem, path: Itinerary) {
    setActive({ name: p.poiName, path });
    control?.showTour([], path);
  }
  async function go(p: Amap3DPoiItem, kind: Mode) {
    const end = poiPoint(p);
    if (!end) return setIssue("点位缺少高德坐标");
    reset();
    const id = seq.current;
    setBusy("规划路线中…");
    try {
      const path = kind === "Walking" && routes[p.id] ? routes[p.id] : await planRoute(city, kind, origin, end);
      if (id !== seq.current) return;
      if (kind === "Walking") setRoutes((old) => ({ ...old, [p.id]: path }));
      display(p, path);
    } catch (e) {
      if (id === seq.current) setIssue((e as Error).message);
    } finally {
      if (id === seq.current) setBusy("");
    }
  }
  async function measure() {
    reset();
    setLimit(0);
    const id = seq.current;
    const targets = source.filter(
      (p) =>
        poiPoint(p) &&
        p.poiName.includes(keyword.trim()) &&
        !routes[p.id] &&
        !["PAUSED", "PLANNED", "BUILDING"].includes(placeState(p, profile)) &&
        !p.adverseFlag
    );
    if (!targets.length) return setIssue("当前筛选中没有待测的可用点位");
    let failed = 0;
    for (const [i, p] of targets.entries()) {
      if (id !== seq.current) return;
      setBusy("测算步行 " + (i + 1) + "/" + targets.length);
      try {
        const route = await planRoute(city, "Walking", origin, poiPoint(p)!);
        if (id !== seq.current) return;
        setRoutes((old) => ({ ...old, [p.id]: route }));
      } catch (e) {
        if (id !== seq.current) return;
        failed++;
        if (failed >= 3) {
          setIssue((e as Error).message + "，已停止批量测算");
          break;
        }
      }
    }
    if (id === seq.current) {
      setBusy("");
      if (failed > 0 && failed < 3) setIssue(failed + " 处未取得步行路线，未计入生活圈");
    }
  }
  function filter(n: number) {
    reset();
    setLimit(n);
    const marks = source
      .filter((p) => p.poiName.includes(keyword.trim()) && routes[p.id]?.seconds <= n * 60 && poiPoint(p))
      .map((p) => ({ point: poiPoint(p)!, label: p.poiName + " · " + Math.ceil(routes[p.id].seconds / 60) + "分" }));
    control?.showTour(n ? [{ point: origin, label: start || "起点" }, ...marks] : []);
  }
  return (
    <>
      <div className="row between">
        <strong>{groups.length} 组配套</strong>
        <span className="muted">保留各出入口 · 按直线距离排序</span>
      </div>
      <label>
        步行与路线起点
        <select
          value={gate}
          onChange={(e) => {
            setGate(+e.target.value);
            setRoutes({});
            reset();
            setLimit(0);
          }}
        >
          <option value="-1">项目中心（参考）</option>
          {gates.map((g, i) => (
            <option key={i} value={i}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <input
          aria-label="搜索周边"
          placeholder="搜索站名、院区或其他配套"
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value);
            reset();
            setLimit(0);
          }}
        />
        <Button size="sm" variant="primary" disabled={!control} onClick={() => (busy ? reset() : void measure())}>
          {busy ? "停止" : "测算生活圈"}
        </Button>
      </div>
      <div className="row">
        {[0, 5, 10, 15].map((n) => (
          <button type="button" key={n} className="pill" aria-pressed={n === limit} onClick={() => filter(n)}>
            {n ? n + " 分钟内" : "全部"}
          </button>
        ))}
      </div>
      <p className="muted">
        按高德步行路线逐点计算。已测 {source.filter((p) => routes[p.id]).length} / {source.length}{" "}
        处，未测点不计入限时筛选。{!gates.length && "可在校准里标注小区出入口。"}
      </p>
      <div className="row">
        {(Object.keys(modes) as Mode[]).map((k) => (
          <button
            key={k}
            type="button"
            className="pill"
            aria-pressed={mode === k}
            onClick={() => {
              reset();
              setMode(k);
            }}
          >
            {modes[k]}
          </button>
        ))}
      </div>
      {busy && <p role="status">{busy}</p>}
      {issue && (
        <p className="note warn" role="alert">
          {issue}
        </p>
      )}
      {active && (
        <div className="note">
          <div className="row between">
            <strong>
              {start} → {active.name}
            </strong>
            <button
              type="button"
              className="link"
              onClick={() => {
                reset();
                control?.focusEstate();
              }}
            >
              收起路线
            </button>
          </div>
          <div className="accent">{routeLabel(active.path)}</div>
          <small>
            高德 {active.path.at} 查询 · {active.path.segments.length ? "按返回路段绘制" : "暂无路线几何数据"}
          </small>
          {!!active.path.details.length && (
            <details>
              <summary>展开路线指引</summary>
              {active.path.details.map((s, i) => (
                <p key={i}>
                  {i + 1}. {s}
                </p>
              ))}
            </details>
          )}
        </div>
      )}
      {chosen && !order.some((g) => g.points.some((p) => p.id === chosen.id)) && (
        <button className="link" type="button" onClick={() => void go(chosen, mode)}>
          前往{chosen.poiName}
        </button>
      )}
      {!order.length && (
        <p className="note">{limit ? "暂无已测算的符合点位，可先测算生活圈。" : "暂无匹配的配套记录"}</p>
      )}
      {order.map((g) => (
        <section key={g.kind + g.name} className="item">
          <strong>
            {poiLabels[g.kind] || "配套"} · {g.name}
          </strong>
          {g.points.length > 1 && <small>　{g.points.length} 个点位</small>}
          {g.points.map((p) => {
            const review = p.id < 0 ? profile.places[-p.id - 1] : profile.reviews.find((r) => r.poiId === p.id);
            const state = placeState(p, profile);
            return (
              <div key={p.id} style={{ marginTop: 6 }}>
                <div className="row between">
                  <button type="button" className="link" onClick={() => select(p.id)}>
                    {g.name === p.poiName ? "地图定位" : p.poiName}
                  </button>
                  <button
                    type="button"
                    className="pill"
                    disabled={!!busy || !control || !poiPoint(p)}
                    onClick={() => void go(p, mode)}
                  >
                    {modes[mode]}路线
                  </button>
                </div>
                <div className="muted">
                  直线 {labelDistance(p.distanceMeters)} · {states[state]}
                  {routes[p.id] ? " · 步行 " + Math.ceil(routes[p.id].seconds / 60) + " 分钟" : ""}
                </div>
                {review?.source && (
                  <small>
                    {review.source} · {review.checked}{" "}
                    {review.photo?.startsWith("https://") && (
                      <a className="link" href={review.photo} target="_blank" rel="noreferrer">
                        核验照片
                      </a>
                    )}
                  </small>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}

export interface Destination {
  name: string;
  point: XY;
}
export function Commute({
  city,
  origin,
  control,
  destinations,
  setDestinations
}: {
  city: string;
  origin: XY;
  control: Amap3DSandtableController | null;
  destinations: string[];
  setDestinations: (v: string[]) => void;
}) {
  const [mode, setMode] = useState<Mode>("Transfer");
  const [routes, setRoutes] = useState<{ from: string; to: string; path: Itinerary }[]>([]);
  const [busy, setBusy] = useState(false),
    [issue, setIssue] = useState("");
  const seq = useRef(0);
  useEffect(
    () => () => {
      ++seq.current;
      control?.showTour([]);
    },
    [control]
  );
  function reset() {
    seq.current++;
    setRoutes([]);
    setIssue("");
    setBusy(false);
    control?.showTour([]);
  }
  async function search() {
    reset();
    const id = seq.current;
    setBusy(true);
    const problems: string[] = [];
    try {
      let shown = false;
      for (const [i, name] of destinations.entries()) {
        if (id !== seq.current) return;
        if (!name.trim()) continue;
        let dst: Destination;
        try {
          dst = await locate(city, name);
        } catch (e) {
          problems.push("目的地 " + (i + 1) + " · " + (e as Error).message);
          continue;
        }
        for (const back of [false, true]) {
          if (id !== seq.current) return;
          try {
            const path = await planRoute(city, mode, back ? dst.point : origin, back ? origin : dst.point);
            if (id !== seq.current) return;
            setRoutes((old) => [...old, { from: back ? dst.name : "本案", to: back ? "本案" : dst.name, path }]);
            if (!shown) {
              control?.showTour([], path);
              shown = true;
            }
          } catch (e) {
            problems.push(name + (back ? " 返程" : " 去程") + " · " + (e as Error).message);
          }
        }
      }
    } finally {
      if (seq.current === id) {
        setIssue([...new Set(problems)].join("；"));
        setBusy(false);
      }
    }
  }
  return (
    <>
      <strong>两地通勤 · 分别计算去程与返程</strong>
      {destinations.map((v, i) => (
        <label key={i}>
          目的地 {i + 1}
          {i ? "（选填）" : ""}
          <input
            value={v}
            placeholder="写字楼、地铁站或地标"
            maxLength={80}
            onChange={(e) => {
              reset();
              setDestinations(destinations.map((s, k) => (k === i ? e.target.value : s)));
            }}
          />
        </label>
      ))}
      <div className="row">
        {(Object.keys(modes) as Mode[]).map((k) => (
          <button
            type="button"
            key={k}
            className="pill"
            aria-pressed={k === mode}
            onClick={() => {
              reset();
              setMode(k);
            }}
          >
            {modes[k]}
          </button>
        ))}
      </div>
      <div className="row">
        <Button
          size="sm"
          variant="primary"
          disabled={!control || !destinations.some((s) => s.trim()) || busy}
          onClick={() => void search()}
        >
          {busy ? "测算中…" : "查询往返"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            reset();
            setDestinations(["", ""]);
          }}
        >
          清空
        </Button>
      </div>
      <p className="muted">查询时将地点发给高德，地址仅在本次页面使用。显示查询当时的估算，早晚高峰需分时复测。</p>
      {issue && (
        <p className="note warn" role="alert">
          {issue}
        </p>
      )}
      {routes.map((r, i) => (
        <div key={i} className="item">
          <button className="link" type="button" onClick={() => control?.showTour([], r.path)}>
            {r.from} → {r.to}
          </button>
          <div>
            {routeLabel(r.path)} · {r.path.at}
          </div>
          {!!r.path.details.length && (
            <details>
              <summary>查看路线</summary>
              {r.path.details.map((d, i) => (
                <p key={i}>{d}</p>
              ))}
            </details>
          )}
        </div>
      ))}
    </>
  );
}
