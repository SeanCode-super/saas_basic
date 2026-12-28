import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "@saas-basics/ui";
import { toast } from "sonner";
import {
  createPublicReShare,
  getReOpportunityDetail,
  getReProject,
  listReMapProjects,
  listReOpportunities,
  listReProjectUnits,
  matchReAiUnits,
  type ReAiMatchedUnit,
  type ReOpportunityDetail,
  type ReOpportunitySummary,
  type ReProjectMapMarker,
  type ReProjectRow,
  type ReUnitRow
} from "../../api/real-estate";
import { recordTour } from "../../api/real-estate-tour";
import { computeSolarPhysics } from "../../../../../shared/real-estate/amap-3d-sandtable";
import {
  activeTowers,
  attention,
  concerns,
  groupPois,
  inferConcern,
  labelDistance,
  meters,
  poiPoint,
  questions,
  windowView,
  xy,
  type XY
} from "../../../../../shared/real-estate/tour";
import {
  locate,
  planRoute,
  routeLabel,
  type Itinerary,
  type Mode
} from "../../../../../shared/real-estate/tour-route";
import { saleableRoom } from "../../../../../shared/real-estate/project";
import { PublicShareIssuer } from "../../../../../shared/real-estate/public-share";
import { estimatePurchaseCost } from "../../../../../shared/real-estate/purchase-cost";
import type { WorkspaceProps } from "./TourWorkspace";
import { extractErrorMessage, useProjectsAuth } from "./_projectsHelpers";

type Concern = keyof typeof concerns;
type GroupProps = WorkspaceProps & {
  presentingId?: number;
  setPresentingId: (id?: number) => void;
  recorded: boolean;
  setRecorded: (flag: boolean) => void;
  opportunity?: number;
  setOpportunity: (id?: number) => void;
  picked: number[];
  setPicked: Dispatch<SetStateAction<number[]>>;
  concern: Concern;
  setConcern: (c: Concern) => void;
  rivals: number[];
  setRivals: Dispatch<SetStateAction<number[]>>;
};
function money(price?: number | null, currency = "CNY") {
  if (!price) return "待核";
  return currency === "CNY" ? Number((price / 10000).toFixed(2)) + " 万" : price.toLocaleString() + " " + currency;
}
function state(u: ReUnitRow, p: ReProjectRow) {
  if (u.externalConflictFlag) return "房态冲突";
  if (saleableRoom(u, p)) return "可售";
  if (u.unitStatus === "AVAILABLE") return "待核验";
  return (
    (
      {
        SOLD: "已售",
        SIGNED: "已签",
        SUBSCRIBED: "已认购",
        HELD: "保留",
        LOCKED: "已锁",
        OFF_SHELF: "下架"
      } as Record<string, string>
    )[u.unitStatus] || "不可售"
  );
}
function Cost({ rows }: { rows: ReUnitRow[] }) {
  const [percent, setPercent] = useState(30),
    [years, setYears] = useState(30),
    [rate, setRate] = useState(3);
  if (!rows.length) return null;
  return (
    <div className="note">
      <strong>同口径测算 · 等额本息</strong>
      <div className="triple">
        {(
          [
            ["首付 %", percent, setPercent],
            ["年限", years, setYears],
            ["年利率 %", rate, setRate]
          ] as const
        ).map(([name, v, fn]) => (
          <label key={name}>
            {name}
            <input type="number" min={0} step="any" value={v} onChange={(e) => fn(+e.target.value)} />
          </label>
        ))}
      </div>
      {rows.map((u) => {
        const r = estimatePurchaseCost(u.totalPrice, percent, years, rate);
        return (
          <div key={u.id} className="item">
            <b>{u.unitLabel}</b> · {money(u.totalPrice, u.currency)}
            <div>
              {r
                ? "首付 " +
                  money(r.downPayment, u.currency) +
                  " · 月供 " +
                  Math.round(r.monthly).toLocaleString() +
                  " " +
                  (u.currency || "CNY")
                : "请核对输入"}
            </div>
            <small>
              {u.areaSqm ?? "—"} ㎡ · {u.orientation || "朝向待核"} · {u.layoutText || "户型待核"}
            </small>
          </div>
        );
      })}
      <small>按输入参数试算，未含税费及优惠。房态待核时仅供内部比较。</small>
    </div>
  );
}
function toggle(ids: number[], id: number, max = 3) {
  return ids.includes(id) ? ids.filter((i) => i !== id) : ids.length >= max ? ids : [...ids, id];
}
export function TourRooms({
  access,
  presentingId,
  setPresentingId,
  building,
  highlight,
  picked,
  setPicked,
  change,
  season,
  hour,
  profile,
  points,
  center,
  control
}: GroupProps) {
  const { project, units } = access;
  const [id, setId] = useState<number | undefined>(presentingId);
  const [bearing, setBearing] = useState(180),
    [offset, setOffset] = useState(0);
  const [available, setAvailable] = useState(false);
  const [walkTo, setWalkTo] = useState("");
  const [walkNote, setWalkNote] = useState("");
  const walkRequest = useRef(0);
  const codes = [
    ...new Set([...units.map((u) => u.buildingCode), ...(project.dossier?.buildings ?? []).map((b) => b.code)])
  ];
  const code = building || codes[0];
  const floorRows = units
    .filter((u) => u.buildingCode === code && (!available || saleableRoom(u, project)))
    .sort((a, b) => (b.floorNo || 0) - (a.floorNo || 0));
  const focus = floorRows.find((u) => u.id === id) ?? floorRows[0];
  const paired = picked.flatMap((k) => units.filter((u) => u.id === k));
  const towers = activeTowers(profile, project.dossier?.buildings || []);
  const view = windowView(towers, code, focus?.floorNo || 0, bearing, offset);
  const start = towers.find((t) => t.code === code);
  const nearby = points.filter(
    (p) => p.adverseFlag || p.poiType === "ADVERSE" || p.poiType === "GARDEN" || p.poiType === "ROAD"
  );
  useEffect(
    () => () => {
      ++walkRequest.current;
      control?.showTour([]);
    },
    [control, code, walkTo]
  );
  useEffect(() => {
    setWalkNote("");
    setWalkTo("");
  }, [code]);
  return (
    <>
      <div className="row">
        {codes.map((c) => (
          <button key={c} type="button" className="pill" aria-pressed={c === code} onClick={() => highlight(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="row between">
        <strong>已录入 {floorRows.length} 套</strong>
        <label>
          <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} /> 只看核验可售
        </label>
      </div>
      {floorRows.length === 0 && (
        <div className="note">{available ? "当前没有核验通过的可售房号" : "此楼栋尚未登记房号"}</div>
      )}
      {Array.from(new Set(floorRows.map((u) => u.floorNo))).map((f) => (
        <div key={f || "other"} className="item row">
          <strong>{f ? f + " 层" : "层待核"}</strong>
          {floorRows
            .filter((u) => u.floorNo === f)
            .map((u) => (
              <button
                type="button"
                key={u.id}
                className="pill"
                aria-pressed={focus?.id === u.id}
                onClick={() => {
                  setId(u.id);
                  highlight(u.buildingCode);
                }}
              >
                {u.unitNo} {u.roomNo || u.unitLabel} · {state(u, project)}
              </button>
            ))}
        </div>
      ))}
      {focus && (
        <>
          <div className="note">
            <div className="row between">
              <strong>{focus.unitLabel}</strong>
              <b>{money(focus.totalPrice, focus.currency)}</b>
            </div>
            {focus.layoutText} · {focus.areaSqm || "—"}㎡ · {focus.orientation || "朝向待核"}
            {focus.areaSqm && focus.totalPrice > 0 && (
              <div>
                单价 {Math.round(focus.totalPrice / focus.areaSqm).toLocaleString()} {focus.currency || "CNY"}/㎡
              </div>
            )}
            <p className="muted">
              {state(focus, project)} · 上次核验 {focus.lastVerifiedAt?.replace("T", " ").slice(0, 16) || "暂无"}
            </p>
          </div>
          <div className="row">
            <Button size="xs" variant="outline" onClick={() => access.inspect(focus)}>
              查看一房一价
            </Button>
            <Button
              size="xs"
              disabled={picked.length >= 3 && !picked.includes(focus.id)}
              variant="primary"
              onClick={() => setPicked((old) => toggle(old, focus.id))}
            >
              {picked.includes(focus.id) ? "移出对比" : "加入对比"} ({picked.length}/3)
            </Button>
            <button
              type="button"
              className="link"
              onClick={() => {
                setPresentingId(focus.id);
                highlight(focus.buildingCode);
                change("sales");
              }}
            >
              带入讲盘
            </button>
          </div>
          <strong>窗外视野 · {focus.floorNo || "—"} 层</strong>
          {view && towers.length >= 2 ? (
            <div className="note">
              <label>
                观察方向 {bearing}°（正北 0°，正南 180°）
                <input
                  type="range"
                  min={0}
                  max={359}
                  step={1}
                  value={bearing}
                  onChange={(e) => setBearing(+e.target.value)}
                />
              </label>
              <label>
                窗位偏移 · {offset < 0 ? "偏左" : offset > 0 ? "偏右" : "居中"}
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={offset}
                  onChange={(e) => setOffset(+e.target.value)}
                />
              </label>
              <svg viewBox="0 0 300 100" className="minimap" aria-label="左右各 45 度视野轮廓">
                <path d="M0 70 H300" stroke="#657999" strokeDasharray="4 3" />
                {Array.from({ length: 90 }, (_, i) => {
                  const rad = ((bearing + i - 45) * Math.PI) / 180,
                    hit = view.ray(Math.sin(rad), Math.cos(rad))[0];
                  if (!hit) return null;
                  const y = Math.max(3, Math.min(99, 70 - hit.angle));
                  return (
                    <rect
                      key={i}
                      x={(i * 300) / 90}
                      y={y}
                      width={3.5}
                      height={100 - y}
                      fill={hit.angle > 0 ? "#6587b4" : "#94abbe"}
                    >
                      <title>
                        {hit.code} · {labelDistance(hit.dist)}
                      </title>
                    </rect>
                  );
                })}
                <path d="M150 0 V100" stroke="#1764ff" strokeDasharray="4 3" />
                <text x="6" y="14" fill="#344f76" fontSize="10">
                  视点高 {view.eye.toFixed(1)} m · 已标楼栋轮廓
                </text>
              </svg>
              <p>
                {view.front
                  ? "正前方 " + view.front.code + " · 窗至楼面 " + labelDistance(view.front.dist)
                  : "正前方未命中已标楼栋"}
              </p>
              <p className="accent">当前时刻 · {view.exposure(computeSolarPhysics(center[1], season, hour))}</p>
              {[8, 10, 12, 14, 16].map((h) => (
                <div key={h} className="row between">
                  <span>{h}:00</span>
                  <span>{view.exposure(computeSolarPhysics(center[1], season, h))}</span>
                </div>
              ))}
              <small>
                真太阳时示意。仅计算已校准的 {towers.length}{" "}
                栋，不含场外建筑、地形与窗檐。窗位按所选方向模拟，请现场复核。
              </small>
            </div>
          ) : (
            <p className="note">
              请校准当前楼栋及周边楼栋并补全房号楼层，再看分层遮挡与日照。
              {access.canEdit && (
                <button className="link" type="button" onClick={() => change("edit")}>
                  去校准
                </button>
              )}
            </p>
          )}
          {nearby.map((p) => (
            <p key={p.id} className="muted">
              {p.poiName} ·{" "}
              {start && poiPoint(p)
                ? "楼栋中心直线 " + labelDistance(meters(xy(start.center), poiPoint(p)!))
                : "项目中心直线 " + labelDistance(p.distanceMeters)}
              {p.adverseFlag ? " · 需实测噪音" : ""}
            </p>
          ))}
          {start && (
            <div className="row">
              <select
                aria-label="小区动线"
                value={walkTo}
                onChange={(e) => {
                  setWalkTo(e.target.value);
                  setWalkNote("");
                }}
              >
                <option value="">选择出入口、车库或快递柜</option>
                {profile.places.map(
                  (p, i) =>
                    ["GATE", "GARAGE", "LOCKER", "GARDEN"].includes(p.kind) && (
                      <option key={i} value={i}>
                        {p.name}
                      </option>
                    )
                )}
              </select>
              <button
                className="link"
                type="button"
                disabled={walkTo === ""}
                onClick={async () => {
                  const id = ++walkRequest.current;
                  const p = profile.places[+walkTo];
                  const a = xy(start.center),
                    b = xy(p.point);
                  try {
                    const path = await planRoute(project.city, "Walking", a, b);
                    if (id !== walkRequest.current) return;
                    control?.showTour([], path);
                    setWalkNote(routeLabel(path) + "，请现场确认园区通行条件");
                  } catch {
                    if (id !== walkRequest.current) return;
                    setWalkNote("暂未获得内部路径，楼栋中心至目标直线 " + labelDistance(meters(a, b)));
                  }
                }}
              >
                查看动线
              </button>
              <p>{walkNote}</p>
            </div>
          )}
        </>
      )}
      <Cost rows={paired} />
    </>
  );
}

export function TourSales({
  access,
  presentingId,
  setPresentingId,
  recorded,
  setRecorded,
  points,
  opportunity,
  setOpportunity,
  concern,
  setConcern,
  picked,
  setPicked,
  control,
  change,
  recommend,
  highlight,
  rivals
}: GroupProps) {
  const { project } = access;
  const [customers, setCustomers] = useState<ReOpportunitySummary[]>([]);
  const [keyword, setKeyword] = useState("");
  const [detail, setDetail] = useState<ReOpportunityDetail>();
  const [matches, setMatches] = useState<ReAiMatchedUnit[]>();
  const [issue, setIssue] = useState("");
  const [last4, setLast4] = useState(""),
    [link, setLink] = useState("");
  const [withTour, setWithTour] = useState(true);
  const [issuer] = useState(() => new PublicShareIssuer());
  const { identity, hasPermission } = useProjectsAuth();
  const canShare = hasPermission("biz_real_estate:query") && (access.canTrade || hasPermission("biz_real_estate:share"));
  const [busy, setBusy] = useState(false);
  const [unit, setUnit] = useState<number>();

  const [script, setScript] = useState("");
  const [rivalName, setRivalName] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(
      () =>
        void listReOpportunities({ keyword: keyword.trim(), size: 50 })
          .then((rows) => {
            if (alive) setCustomers(rows.filter((c) => !c.summaryRestricted && c.visibilityScope !== "SUMMARY_ONLY"));
          })
          .catch(() => {
            if (alive) setIssue("无法读取客户清单");
          }),
      260
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [keyword, identity]);
  useEffect(() => {
    let alive = true;
    if (rivals[0])
      void getReProject(rivals[0])
        .then((p) => {
          if (alive) setRivalName(p.projectName);
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [rivals]);
  useEffect(() => {
    let alive = true;
    ++seq.current;
    setDetail(undefined);
    setMatches(undefined);
    setIssue("");
    setLast4("");
    setLink("");
    setBusy(false);
    setUnit(undefined);
    if (opportunity)
      void getReOpportunityDetail(opportunity)
        .then((row) => {
          if (!alive) return;
          if (row.summaryRestricted || row.visibilityScope === "SUMMARY_ONLY") throw new Error("仅有摘要权限");
          setDetail(row);
          const content = [row.purpose, row.blockersText, ...row.preferences.map((r) => r.content)].join(" ");
          setConcern(inferConcern(content));
        })
        .catch(() => {
          if (alive) setIssue("无法读取该客户的需求，请核对权限后重新选择。");
        });
    return () => {
      alive = false;
      ++seq.current;
      recommend([]);
    };
  }, [opportunity, identity, project.id]);
  const focus = points.filter((p) => attention[concern].includes(p.adverseFlag ? "ADVERSE" : p.poiType));
  const manual = access.units.find((row) => row.id === presentingId);
  const active = matches?.find((m) => m.unit.id === unit) ?? matches?.[0];
  const current = active?.unit ?? (!matches ? manual : undefined);
  const selected = matches?.filter((m) => picked.includes(m.unit.id) && saleableRoom(m.unit, project)) ?? [];
  const selectedStock = JSON.stringify(selected.map(({ unit: u }) => [u.id, u.version, u.totalPrice]));
  useEffect(() => {
    setLink("");
    return () => issuer.reset();
  }, [issuer, identity, project.id, opportunity, canShare, selectedStock, last4, withTour]);
  const nearest = groupPois(focus)
    .slice(0, 3)
    .map((g) => g.points[0]);
  useEffect(() => {
    if (!detail) return;
    const lines = [
      questions[concern],
      ...nearest.map(
        (p) => p.poiName + "，项目中心直线 " + labelDistance(p.distanceMeters) + "，通行和开放情况待核。"
      )
    ];
    if (current)
      lines.push(
        current.unitLabel +
          " · " +
          [
            current.layoutText,
            current.areaSqm ? current.areaSqm + " ㎡" : "",
            money(current.totalPrice, current.currency),
            state(current, project)
          ]
            .filter(Boolean)
            .join(" · ")
      );
    lines.push(...(active?.tradeOffs || []).slice(0, 2), ...(active?.adverseFactorNotes || []).slice(0, 2));
    lines.push("复看时核实最在意的两项，再确认预算和备选房。");
    setScript(lines.join("\n"));
  }, [detail, concern, active, points, current]);
  async function match() {
    if (!detail || busy) return;
    const gen = seq.current;
    setBusy(true);
    setIssue("");
    setLink("");
    setMatches(undefined);
    recommend([]);
    try {
      const result = await matchReAiUnits({ opportunityId: detail.id, projectId: project.id, limit: 10 });
      if (gen !== seq.current) return;
      const all = result.candidates.filter((m) => m.unit.projectId === project.id && saleableRoom(m.unit, project));
      const preferred = (id: number) => picked.includes(id) || id === presentingId;
      const best = [...all.filter((m) => preferred(m.unit.id)), ...all.filter((m) => !preferred(m.unit.id))].slice(
        0,
        3
      );
      setMatches(best);
      setUnit(best.find((m) => m.unit.id === presentingId)?.unit.id ?? best[0]?.unit.id);
      recommend(best.map((m) => m.unit.buildingCode));
      setPicked((old) => old.filter((id) => best.some((m) => m.unit.id === id)));
      if (best.length) control?.focusEstate();
    } catch (e) {
      if (seq.current === gen) setIssue(extractErrorMessage(e, "匹配失败，请稍后重试"));
    } finally {
      if (seq.current === gen) setBusy(false);
    }
  }
  async function save(action: "present" | "share") {
    if (!detail || detail.id !== opportunity || busy || issuer.busy) return;
    const gen = seq.current;
    setBusy(true);
    setIssue("");
    try {
      if (action === "present") {
        await recordTour(project.id, {
          opportunityId: detail.id,
          concern,
          unitId: current?.id,
          rivalId: rivals[0]
        });
        if (gen === seq.current) {
          setRecorded(true);
          toast.success("已登记讲盘");
        }
      } else {
        setLink("");
        if (!canShare || !selected.length || !/^\d{4}$/.test(last4)) return;
        const grant = await issuer.submit(identity, {
          opportunityId: detail.id,
          unitIds: selected.map((m) => m.unit.id),
          recipientPhoneLast4: last4,
          includeTour: withTour
        }, createPublicReShare);
        if (gen === seq.current && grant) {
          setLink(window.location.origin + "/public/re-share/" + encodeURIComponent(grant.shareToken));
        }
      }
    } catch (e) {
      if (gen === seq.current) setIssue(extractErrorMessage(e, "操作失败，请核对权限、库存和客户状态"));
    } finally {
      if (gen === seq.current) setBusy(false);
    }
  }
  return (
    <>
      {manual && !matches && (
        <div className="note row between">
          <strong>
            当前主讲 · {manual.unitLabel} · {state(manual, project)}
          </strong>
          <button type="button" className="link" onClick={() => setPresentingId(undefined)}>
            移除
          </button>
        </div>
      )}
      <input placeholder="搜索客户或需求" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
      <select
        aria-label="讲盘客户"
        value={opportunity || ""}
        onChange={(e) => {
          if (opportunity) setPresentingId(undefined);
          setPicked([]);
          setRecorded(false);
          setOpportunity(+e.target.value || undefined);
        }}
      >
        <option value="">选择有权限的客户</option>
        {detail && !customers.some((c) => c.id === detail.id) && <option value={detail.id}>{detail.title}</option>}
        {customers.map((c) => (
          <option key={c.id} value={c.id}>
            {[c.primaryCustomerName, c.title].filter(Boolean).join(" · ")}
          </option>
        ))}
      </select>
      {issue && (
        <p role="alert" className="note warn">
          {issue}
        </p>
      )}
      {!detail ? (
        <p className="note">
          {opportunity
            ? "核对客户访问权限与需求"
            : "选择客户后读取已登记预算、购房偏好和顾虑，按需匹配本盘可售房源。"}
        </p>
      ) : (
        <>
          <div className="note">
            <strong>
              预算 {money(detail.budgetMin, detail.budgetCurrency)} 至{" "}
              {money(detail.budgetMax, detail.budgetCurrency)}
            </strong>
            <div>
              {[detail.purpose, ...detail.preferences.map((p) => p.content), detail.blockersText]
                .filter(Boolean)
                .join(" · ") || "尚未登记详细需求"}
            </div>
          </div>
          <div className="row">
            {Object.entries(concerns).map(([k, label]) => (
              <button
                type="button"
                className="pill"
                key={k}
                aria-pressed={concern === k}
                onClick={() => {
                  setConcern(k as Concern);
                  const marks = points
                    .filter(
                      (p) => attention[k as Concern].includes(p.adverseFlag ? "ADVERSE" : p.poiType) && poiPoint(p)
                    )
                    .slice(0, 6);
                  control?.showTour(
                    marks.map((p) => ({
                      point: poiPoint(p)!,
                      label: p.poiName,
                      tone: p.adverseFlag ? "danger" : "brand"
                    }))
                  );
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="row">
            {access.canMatch && (
              <Button size="sm" variant="primary" disabled={busy} onClick={() => void match()}>
                匹配本盘可售房源
              </Button>
            )}
            <button type="button" className="link" onClick={() => change("rooms")}>
              楼栋选房
            </button>
            <button type="button" className="link" onClick={() => change("compare")}>
              对比其他楼盘
            </button>
          </div>
          {matches?.length === 0 && (
            <p className="note warn">暂无同时符合需求和库存核验要求的房源。待核、冲突和已排除的房号不参与推荐。</p>
          )}
          {matches?.map((m) => (
            <div className="item" key={m.unit.id}>
              <div className="row between">
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setUnit(m.unit.id);
                    highlight(m.unit.buildingCode);
                    control?.focusEstate();
                  }}
                >
                  {active === m ? "主讲 · " : ""}
                  {m.unit.unitLabel} · {money(m.unit.totalPrice, m.unit.currency)}
                </button>
                <label>
                  <input
                    type="checkbox"
                    checked={picked.includes(m.unit.id)}
                    onChange={() => {
                      setLink("");
                      setPicked((old) => toggle(old, m.unit.id));
                    }}
                  />{" "}
                  加入选房单
                </label>
              </div>
              {m.matchReason}
              <small> {m.tradeOffs.join(" · ")}</small>
            </div>
          ))}
          <strong>讲解提纲 · 顾问可修改</strong>
          <textarea
            aria-label="讲解提纲"
            className="w-full rounded-lg border border-line bg-surface p-2"
            rows={5}
            value={script}
            onChange={(e) => setScript(e.target.value)}
          />
          <div className="row">
            <button
              className="link"
              type="button"
              onClick={() =>
                void navigator.clipboard
                  .writeText(script)
                  .then(() => toast.success("已复制，请核对后讲解"))
                  .catch(() => toast.error("请手动复制"))
              }
            >
              复制提纲
            </button>
            {access.canVisit && (
              <button
                className="link"
                type="button"
                onClick={() => access.visit?.(detail.id, project.projectCode, current?.unitLabel)}
              >
                预约带看
              </button>
            )}
            {current && saleableRoom(current, project) && access.canTrade && (
              <button
                className="link"
                type="button"
                onClick={() => access.quote?.(detail.id, project.id, current.id)}
              >
                报价
              </button>
            )}
            {access.canMatch && (
              <button className="link" type="button" onClick={() => access.goMatch?.(detail.id)}>
                完整选房与反馈
              </button>
            )}
          </div>
          {access.canRecord && (
            <div className="note">
              <p className="muted">
                仅登记本次讲盘、关注点{current ? "、主讲房号 " + current.unitLabel : ""}
                {rivalName ? "、对比楼盘 " + rivalName : ""}。
              </p>
              <Button size="xs" variant="outline" disabled={busy || recorded} onClick={() => void save("present")}>
                {recorded ? "本次已登记" : "登记本次讲盘"}
              </Button>
            </div>
          )}
          {canShare && !!selected.length && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={withTour}
                  onChange={(e) => {
                    setWithTour(e.target.checked);
                    setLink("");
                  }}
                />{" "}
                选房单附项目沙盘和已核验配套
              </label>
              <p className="muted">仅向受邀家人分享勾选房号及勾选的公开资料。链接 7 天有效，可在家庭选房单撤回。</p>
              <div className="row">
                <input
                  aria-label="受邀人手机尾号"
                  placeholder="受邀人手机后四位"
                  maxLength={4}
                  inputMode="numeric"
                  value={last4}
                  onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))}
                />
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || last4.length !== 4}
                  onClick={() => void save("share")}
                >
                  {link ? "重新生成选房单" : "生成选房单"}
                </Button>
              </div>
            </>
          )}
          {canShare && !!selected.length && link && (
            <div className="note">
              <a href={link} target="_blank" rel="noreferrer" className="link">
                查看选房单
              </a>
              　
              <button
                className="link"
                type="button"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(link)
                    .then(() => toast.success("链接已复制"))
                    .catch(() => toast.error("请手动复制链接"))
                }
              >
                复制链接
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

type CompareEntry = { marker: ReProjectMapMarker; project: ReProjectRow; units: ReUnitRow[] };
export function TourCompare({
  access,
  rivals,
  setRivals,
  control,
  destinations,
  setDestinations,
  concern: initialConcern
}: GroupProps & { destinations: string[]; setDestinations: (v: string[]) => void }) {
  const { project } = access;
  const [list, setList] = useState<ReProjectMapMarker[]>([]);
  const [entries, setEntries] = useState<CompareEntry[]>([]);
  const [travel, setTravel] = useState<Record<string, Itinerary>>({});
  const [selection, setSelection] = useState<Record<number, number>>({});
  const [concern, setConcern] = useState<Concern>(initialConcern);
  const [mode, setMode] = useState<Mode>("Driving");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    let ok = true;
    void listReMapProjects({ city: project.city })
      .then((rows) => {
        if (ok) setList(rows);
      })
      .catch(() => {
        if (ok) setError("未能读取同城项目");
      });
    return () => {
      ok = false;
    };
  }, [project.city]);
  function clear() {
    ++seq.current;
    setTravel({});
    setBusy(false);
  }
  useEffect(() => {
    let ok = true;
    const ids = [project.id, ...rivals];
    const selected = ids.flatMap((id) => list.filter((row) => row.id === id));
    clear();
    setEntries([]);
    setError("");
    if (selected.length) {
      control?.showTour(
        selected.flatMap((row) =>
          row.gcj02Lng && row.gcj02Lat
            ? [
                {
                  point: [row.gcj02Lng, row.gcj02Lat] as XY,
                  label: (row.id === project.id ? "本案 · " : "") + row.projectName,
                  tone: row.id === project.id ? ("success" as const) : ("brand" as const)
                }
              ]
            : []
        )
      );
      void Promise.all(
        selected.map(async (marker) => ({
          marker,
          project: marker.id === project.id ? project : await getReProject(marker.id),
          units: await listReProjectUnits(marker.id)
        }))
      )
        .then((data) => {
          if (ok) setEntries(data);
        })
        .catch(() => {
          if (ok) setError("对比资料读取失败，请核对项目权限");
        });
    }
    return () => {
      ok = false;
      ++seq.current;
      control?.showTour([]);
    };
  }, [rivals, list, control, project.id]);
  const room = (row: CompareEntry) =>
    row.units.find((u) => u.id === selection[row.marker.id]) ??
    row.units.find((u) => saleableRoom(u, row.project)) ??
    row.units[0];
  const rank = (entry: CompareEntry) => {
    const u = room(entry),
      m = entry.marker;
    if (concern === "COMMUTE") {
      const indexes = destinations.flatMap((v, i) => (v.trim() ? [i] : []));
      const paths = indexes.map((i) => travel[m.id + "-" + i]);
      return indexes.length && paths.every(Boolean) ? Math.max(...paths.map((p) => p.seconds)) : Infinity;
    }
    if (concern === "FAMILY")
      return Math.min(
        ...m.pois.filter((p) => attention.FAMILY.includes(p.poiType)).map((p) => p.distanceMeters ?? Infinity)
      );
    if (concern === "DELIVERY") return Date.parse(entry.project.dossier?.facts.contractDelivery || "") || Infinity;
    return (u?.currency || "CNY") === "CNY" ? u?.totalPrice || Infinity : Infinity;
  };
  const rows = [...entries].sort((a, b) => rank(a) - rank(b));
  async function commute() {
    clear();
    setBusy(true);
    setError("");
    const id = seq.current;
    let failed = 0;
    for (const [i, address] of destinations.entries()) {
      if (id !== seq.current) return;
      if (!address.trim()) continue;
      try {
        const dest = await locate(project.city, address);
        for (const { marker: m } of entries) {
          if (id !== seq.current) return;
          try {
            if (m.gcj02Lng == null || m.gcj02Lat == null) {
              failed++;
              continue;
            }
            const route = await planRoute(project.city, mode, [m.gcj02Lng, m.gcj02Lat], dest.point);
            if (seq.current === id) setTravel((old) => ({ ...old, [m.id + "-" + i]: route }));
          } catch {
            failed++;
          }
        }
      } catch {
        failed++;
      }
    }
    if (id === seq.current) {
      setBusy(false);
      if (failed) setError("部分路线未查到，请检查地址或切换出行方式");
    }
  }
  const metrics: [string, (e: CompareEntry) => string][] = [
    ["本盘核验可售", (r) => r.marker.availableUnitCount + " 套"],
    [
      "房号 / 房态",
      (r) => {
        const u = room(r);
        return u ? u.unitLabel + " · " + state(u, r.project) : "待核";
      }
    ],
    ["总价", (r) => money(room(r)?.totalPrice, room(r)?.currency)],
    ["面积 / 朝向", (r) => [room(r)?.areaSqm, room(r)?.orientation].filter(Boolean).join("㎡ · ") || "待核"],
    [
      "单价 / ㎡",
      (r) => {
        const u = room(r);
        return u?.areaSqm
          ? Math.round(u.totalPrice / u.areaSqm).toLocaleString() + " " + (u.currency || "CNY")
          : "待核";
      }
    ],
    [
      "得房率",
      (r) => {
        const u = room(r);
        return u?.measurements?.interiorArea && u.areaSqm
          ? ((100 * u.measurements.interiorArea) / u.areaSqm).toFixed(1) + "%"
          : "待核";
      }
    ],
    ["户型", (r) => room(r)?.layoutText || "待核"],
    [
      "梯户",
      (r) => {
        const b = r.project.dossier?.buildings.find((b) => b.code === room(r)?.buildingCode);
        return b?.elevators && b?.homesPerFloor ? b.elevators + "梯" + b.homesPerFloor + "户" : "待核";
      }
    ],
    [
      "地铁 / 学校 / 医院",
      (r) =>
        ["SUBWAY", "SCHOOL", "HOSPITAL"]
          .map((k) => {
            const a = groupPois(r.marker.pois).filter((g) => g.kind === k);
            return a.length ? a.length + "组" : "待核";
          })
          .join(" / ")
    ],
    ["最近地铁直线", (r) => labelDistance(r.marker.pois.find((p) => p.poiType === "SUBWAY")?.distanceMeters)],
    [
      "最近不利因素",
      (r) => r.marker.pois.find((p) => p.adverseFlag || p.poiType === "ADVERSE")?.poiName || "暂无记录"
    ],
    ["容积率", (r) => r.project.dossier?.facts.floorAreaRatio || "待核"],
    ["物业费", (r) => r.project.dossier?.facts.propertyFee || "待核"],
    ["车位比", (r) => r.project.dossier?.facts.parkingRatio || "待核"],
    ["合同交付", (r) => r.project.dossier?.facts.contractDelivery || "待核"]
  ];
  return (
    <>
      <strong>{project.projectName} · 最多再选两个同城楼盘</strong>
      <div className="row">
        {list
          .filter((p) => p.id !== project.id)
          .map((p) => (
            <button
              type="button"
              key={p.id}
              aria-pressed={rivals.includes(p.id)}
              disabled={rivals.length >= 2 && !rivals.includes(p.id)}
              className="pill"
              onClick={() => setRivals((old) => toggle(old, p.id, 2))}
            >
              {p.projectName}
            </button>
          ))}
      </div>
      {error && (
        <p role="alert" className="note warn">
          {error}
        </p>
      )}
      {entries.map((e) => (
        <label key={e.project.id}>
          {e.project.projectName}
          <select
            value={room(e)?.id ?? ""}
            onChange={(ev) => setSelection({ ...selection, [e.project.id]: +ev.target.value })}
          >
            {!e.units.length && <option>暂无房号</option>}
            {e.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.unitLabel} · {money(u.totalPrice, u.currency)} · {state(u, e.project)}
              </option>
            ))}
          </select>
        </label>
      ))}
      <select
        aria-label="对比排序"
        value={["COMMUTE", "FAMILY", "DELIVERY"].includes(concern) ? concern : "BUDGET"}
        onChange={(e) => setConcern(e.target.value as Concern)}
      >
        <option value="BUDGET">按所选房号总价从低到高</option>
        <option value="COMMUTE">按两人较长的通勤时间从短到长</option>
        <option value="FAMILY">按最近家庭配套直线距离</option>
        <option value="DELIVERY">按合同交付日期从早到晚</option>
      </select>
      <div className="matrix">
        <table>
          <thead>
            <tr>
              <th>对比项</th>
              {rows.map((r) => (
                <th key={r.marker.id}>{r.project.projectName}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {metrics.map(([label, fn]) => (
              <tr key={label}>
                <td>{label}</td>
                {rows.map((row) => (
                  <td key={row.marker.id}>{fn(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <strong>从各项目中心出发</strong>
      {destinations.map((v, i) => (
        <input
          key={i}
          maxLength={80}
          placeholder={"目的地 " + (i + 1)}
          value={v}
          onChange={(e) => {
            clear();
            setDestinations(destinations.map((s, j) => (i === j ? e.target.value : s)));
          }}
        />
      ))}
      <div className="row">
        <select
          aria-label="通勤方式"
          value={mode}
          onChange={(e) => {
            clear();
            setMode(e.target.value as Mode);
          }}
        >
          <option value="Driving">驾车</option>
          <option value="Transfer">公交地铁</option>
        </select>
        <Button
          size="sm"
          variant="outline"
          disabled={!destinations.some((s) => s.trim()) || busy || !entries.length}
          onClick={() => void commute()}
        >
          对比通勤
        </Button>
      </div>
      <small>查询时将地址发给高德，仅比较当前时段的估算。待核价格不作为报价。</small>
      {rows.map((r) => (
        <div key={r.marker.id}>
          {destinations.map((_, i) => {
            const path = travel[r.marker.id + "-" + i];
            return path ? (
              <p key={i}>
                <button className="link" type="button" onClick={() => control?.showTour([], path)}>
                  {r.project.projectName} → 目的地 {i + 1} · {routeLabel(path)}
                </button>
              </p>
            ) : null;
          })}
        </div>
      ))}
      <Cost rows={rows.flatMap((r) => (room(r) ? [room(r)!] : []))} />
    </>
  );
}
