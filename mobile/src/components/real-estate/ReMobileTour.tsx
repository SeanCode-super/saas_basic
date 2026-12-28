import { useEffect, useRef, useState } from "react";
import { View, Text, Input, Picker } from "@tarojs/components";
import {
  apiMapInventory,
  apiListReMapProjects,
  apiListRealEstateOpportunities,
  apiGetRealEstateOpportunityDetail,
  type MobileReOpportunitySummary
} from "@/services/real-estate";
import { request } from "@/services/request";
import { hasReAction } from "@/utils/re-navigation";
import {
  roomAvailabilityLabel,
  roomAreaLabel,
  roomPriceLabel,
  type ProjectInventoryPage
} from "../../../../shared/real-estate/project-inventory";
import {
  computeSolarPhysics,
  type Amap3DSandtableController,
  type Amap3DPoiItem,
  type SolarSeason
} from "../../../../shared/real-estate/amap-3d-sandtable";
import {
  attention,
  concerns,
  groupPois,
  inferConcern,
  labelDistance,
  poiPoint,
  placeState,
  states,
  questions,
  xy,
  verifiedGates,
  activeTowers,
  windowView,
  type TourProfile,
  type XY
} from "../../../../shared/real-estate/tour";
import {
  modes,
  locate,
  planRoute,
  routeLabel,
  type Itinerary,
  type Mode
} from "../../../../shared/real-estate/tour-route";
import type { BuildingProfile } from "../../../../shared/real-estate/project";

const tabs = ["周边路线", "通勤测算", "楼栋选房", "客户讲盘", "楼盘对比"];
const line = { display: "flex", gap: "5px", alignItems: "center", flexWrap: "wrap" as const, marginBottom: "6px" };
const note = { display: "block", lineHeight: 1.6, marginBottom: "6px", fontSize: "12px", color: "#566982" };
const field = {
  background: "#f6f8fb",
  padding: "7px 8px",
  borderRadius: "6px",
  marginBottom: "6px",
  color: "#1d3556",
  fontSize: "13px"
};
function pill(label: string, onClick: () => void, active = false) {
  return (
    <View
      key={label}
      onClick={onClick}
      style={{
        padding: "8px 4px",
        whiteSpace: "nowrap",
        textAlign: "center",
        background: active ? "#3370ff" : "#eef3ff",
        color: active ? "#fff" : "#2457b6",
        fontWeight: 500,
        fontSize: "12px",
        borderRadius: "7px",
        lineHeight: 1.25
      }}
    >
      {label}
    </View>
  );
}
function menu(values: string[], index: number, change: (i: number) => void, hint: string) {
  if (!values.length) return <Text style={note}>{hint}</Text>;
  return (
    <Picker
      mode="selector"
      range={values}
      value={Math.max(0, index)}
      onChange={(e) => change(Number(e.detail.value))}
    >
      <View style={field}>{index >= 0 ? values[index] : hint}　⌄</View>
    </Picker>
  );
}
interface Props {
  id: number;
  city: string;
  center: XY;
  control: Amap3DSandtableController;
  points: Amap3DPoiItem[];
  category: string;
  selected?: number;
  building?: string;
  buildings: BuildingProfile[];
  profile: TourProfile;
  season: SolarSeason;
  hour: number;
  showBuilding?: (code: string) => void;
  match: (o: MobileReOpportunitySummary) => void;
}
export default function ReMobileTour(p: Props) {
  const [tab, setTab] = useState(-1);
  const [rival, setRival] = useState<number>();
  const [room, setRoom] = useState<number>();
  const [inventory, setInventory] = useState<ProjectInventoryPage>();
  const [issue, setIssue] = useState("");
  useEffect(() => {
    if (tab !== 2 && tab !== 3) return;
    let alive = true;
    setIssue("");
    setInventory(undefined);
    apiMapInventory(p.id, { size: 50, buildingCode: tab === 2 ? p.building : undefined })
      .then((page) => {
        if (alive) setInventory(page);
      })
      .catch(() => {
        if (alive) setIssue("房源读取失败，请重新打开");
      });
    return () => {
      alive = false;
    };
  }, [tab, p.id, p.building]);
  useEffect(
    () => () => {
      p.control.showTour([]);
      p.control.updateData({ recommended: [] });
    },
    [p.control]
  );
  const towers = activeTowers(p.profile, p.buildings);
  const rows = inventory?.items.filter((r) => tab !== 2 || !p.building || p.building === r.buildingCode) ?? [];
  const chosen = rows.find((r) => r.id === room);
  const [bearing, setBearing] = useState(180);
  const view = chosen?.floorNo ? windowView(towers, chosen.buildingCode, chosen.floorNo, bearing) : undefined;
  const change = (i: number) => {
    p.control.showTour([]);
    p.control.updateData({ recommended: [] });
    if (tab !== i && i === 4) p.control.focusSurroundings();
    else p.control.focusEstate();
    setTab(tab === i ? -1 : i);
    setInventory(undefined);
    setIssue("");
  };
  return (
    <View style={{ margin: "0 10px 10px", borderTop: "1px solid #e8edf6", paddingTop: "8px" }}>
      <View
        style={{
          ...line,
          display: "grid",
          gridTemplateColumns: "repeat(5,minmax(52px,1fr))",
          gap: "3px",
          overflowX: "auto"
        }}
      >
        {tabs.map((t, i) => pill(t, () => change(i), tab === i))}
      </View>
      {!!issue && <Text style={note}>{issue}</Text>}
      {tab < 0 && <Text style={note}>{towers.length} 栋已标定 · 未标定位置仅作示意</Text>}
      {(tab === 0 || tab === 1) && <Routes key={tab} {...p} commute={tab === 1} />}
      {tab === 2 && (
        <>
          <Text style={note}>
            {p.building ? "已选 " + p.building + "，点地图可切换楼栋" : "点楼栋筛选或直接选房"} ·{" "}
            {inventory ? inventory.totalUnits + " 套，已载入 " + rows.length + " 套" : "读取房源中"}
          </Text>
          {menu(
            rows.map((r) => r.unitLabel + " · " + roomAvailabilityLabel(r)),
            rows.findIndex((r) => r.id === room),
            (i) => {
              setRoom(rows[i].id);
              p.control.updateData({ recommended: [rows[i].buildingCode] });
              p.control.focusEstate();
            },
            "选择房号"
          )}
          {chosen && (
            <>
              <Text style={note}>
                {[roomAreaLabel(chosen), chosen.orientation, chosen.layoutText, roomPriceLabel(chosen)]
                  .filter(Boolean)
                  .join(" · ")}
                {"\n"}核验 {chosen.lastVerifiedAt?.replace("T", " ").slice(0, 16) || "待确认"}
              </Text>
              {view && towers.length >= 2 ? (
                <>
                  <Text style={note}>请选择实际窗面方向 · 楼层和遮挡为已标定楼栋的模拟结果</Text>
                  <View style={line}>
                    {["北", "东北", "东", "东南", "南", "西南", "西", "西北"].map((d, i) =>
                      pill(d, () => setBearing(45 * i), bearing === 45 * i)
                    )}
                  </View>
                  <Text style={note}>
                    {p.hour.toFixed(1)} 点 · {view.exposure(computeSolarPhysics(p.center[1], p.season, p.hour))} ·{" "}
                    {view.front
                      ? "前方 " + view.front.code + " 约 " + labelDistance(view.front.dist)
                      : "前方未标注其他楼栋"}
                  </Text>
                </>
              ) : (
                <Text style={note}>请先校准当前和周边楼栋，补全楼层后再看窗外遮挡。</Text>
              )}
              <View style={line}>
                {p.showBuilding && pill("打开本栋销控", () => p.showBuilding?.(chosen.buildingCode))}
                {pill("带入客户讲盘", () => change(3))}
              </View>
            </>
          )}
        </>
      )}
      {tab === 3 && (
        <Sales
          {...p}
          room={chosen?.id}
          roomLabel={chosen?.unitLabel}
          rival={rival}
          clear={() => setRoom(undefined)}
        />
      )}
      {tab === 4 && <Compare {...p} rival={rival} select={setRival} />}
    </View>
  );
}

function Routes(p: Props & { commute: boolean }) {
  const [gate, setGate] = useState(-1);
  const [target, setTarget] = useState(p.selected);
  const [destination, setDestination] = useState("");
  const [mode, setMode] = useState<Mode>(p.commute ? "Transfer" : "Walking");
  const [results, setResults] = useState<{ label: string; route: Itinerary }[]>([]);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const seq = useRef(0);
  const gates = verifiedGates(p.profile);
  const origin = gate >= 0 && gates[gate] ? xy(gates[gate].point) : p.center;
  const groups = groupPois(
    p.points.filter(
      (pt) =>
        poiPoint(pt) &&
        (p.category === "ALL" || pt.poiType === p.category || (pt.adverseFlag && p.category === "ADVERSE"))
    )
  );
  const points = groups.flatMap((g) => g.points);
  const active = points.find((v) => v.id === target) ?? points[0];
  useEffect(() => {
    if (!p.commute) {
      reset();
      setTarget(p.selected);
    }
  }, [p.selected, p.category]);
  useEffect(
    () => () => {
      seq.current++;
    },
    []
  );
  function reset() {
    seq.current++;
    setBusy(false);
    setResults([]);
    setIssue("");
    p.control.showTour([]);
  }
  async function calculate() {
    reset();
    const key = seq.current;
    setBusy(true);
    try {
      const dst = p.commute
        ? await locate(p.city, destination)
        : active
          ? { point: poiPoint(active), name: active.poiName }
          : undefined;
      if (!dst?.point) throw new Error("请选择有位置的配套");
      for (const back of p.commute ? [false, true] : [false]) {
        if (key !== seq.current) return;
        const route = await planRoute(p.city, mode, back ? dst.point : origin, back ? origin : dst.point);
        if (key !== seq.current) return;
        setResults((old) => [...old, { label: back ? "返程" : "前往 " + dst.name, route }]);
        if (!back) p.control.showTour([], route);
      }
    } catch (e) {
      if (key === seq.current) setIssue((e as Error).message);
    } finally {
      if (key === seq.current) setBusy(false);
    }
  }
  return (
    <>
      {menu(
        ["项目中心（参考）", ...gates.map((g) => g.name)],
        gate + 1,
        (i) => {
          reset();
          setGate(i - 1);
        },
        "起点"
      )}
      {p.commute ? (
        <Input
          style={field}
          placeholder="输入上班地点或地标"
          value={destination}
          onInput={(e) => {
            reset();
            setDestination(e.detail.value);
          }}
        />
      ) : (
        <>
          {menu(
            points.map((t) => t.poiName),
            points.findIndex((t) => t.id === active?.id),
            (i) => {
              reset();
              setTarget(points[i].id);
              p.control.focusPoi(points[i]);
            },
            "暂无可定位配套"
          )}
          {active && (
            <Text style={note}>
              {groups.length} 组 · 项目中心直线 {labelDistance(active.distanceMeters)} ·{" "}
              {states[placeState(active, p.profile)]}
            </Text>
          )}
        </>
      )}
      <View style={line}>
        {(Object.keys(modes) as Mode[]).map((m) =>
          pill(
            modes[m],
            () => {
              reset();
              setMode(m);
            },
            mode === m
          )
        )}
      </View>
      <View style={line}>
        {pill(
          busy ? "停止查询" : p.commute ? "测算往返" : "查看路线",
          () => (busy ? reset() : void calculate()),
          true
        )}
        {!!results.length &&
          pill("清空路线", () => {
            reset();
            p.control.focusEstate();
          })}
      </View>
      <Text style={note}>查询时地点会发给高德，结果为当前时段估算。</Text>
      {results.map(({ label, route }) => (
        <View key={label} style={field} onClick={() => p.control.showTour([], route)}>
          <Text style={note}>
            {label} · {route.at}
          </Text>
          {routeLabel(route)} · 定位
        </View>
      ))}
      {!!issue && <Text style={note}>{issue}</Text>}
    </>
  );
}

interface Marker {
  id: number;
  projectName: string;
  availableUnitCount: number;
  minTotalPrice?: number;
  gcj02Lng?: number;
  gcj02Lat?: number;
  pois?: Amap3DPoiItem[];
}
function Compare(p: Props & { rival?: number; select: (id?: number) => void }) {
  const [projects, setProjects] = useState<Marker[]>([]);
  const [issue, setIssue] = useState("");
  useEffect(() => {
    let alive = true;
    apiListReMapProjects(p.city)
      .then((rows) => {
        if (alive) setProjects(rows);
      })
      .catch(() => {
        if (alive) setIssue("读取同城项目失败");
      });
    return () => {
      alive = false;
    };
  }, [p.city]);
  const list = projects.filter((v) => v.id !== p.id);
  const selected = projects.filter((v) => v.id === p.id || v.id === p.rival);
  useEffect(() => {
    p.control.showTour(
      selected.flatMap((m) =>
        m.gcj02Lng != null && m.gcj02Lat != null
          ? [
              {
                point: [Number(m.gcj02Lng), Number(m.gcj02Lat)] as XY,
                label: m.projectName,
                tone: m.id === p.id ? ("success" as const) : ("brand" as const)
              }
            ]
          : []
      )
    );
  }, [p.rival, projects, p.control]);
  return (
    <>
      {menu(
        ["仅看本案", ...list.map((v) => v.projectName)],
        list.findIndex((v) => v.id === p.rival) + 1,
        (i) => p.select(list[i - 1]?.id),
        "选择对比楼盘"
      )}
      {!!issue && <Text style={note}>{issue}</Text>}
      {selected.map((v) => {
        const subway = v.pois
          ?.filter((q) => q.poiType === "SUBWAY" && q.distanceMeters != null)
          .sort((a, b) => Number(a.distanceMeters) - Number(b.distanceMeters))[0];
        return (
          <View key={v.id} style={field}>
            {v.projectName} · 可售 {v.availableUnitCount ?? "待核"} 套
            <Text style={note}>
              最近地铁直线 {labelDistance(subway?.distanceMeters)} · {groupPois(v.pois ?? []).length} 组配套
            </Text>
          </View>
        );
      })}
    </>
  );
}

function Sales(p: Props & { room?: number; roomLabel?: string; rival?: number; clear: () => void }) {
  const [buyers, setBuyers] = useState<MobileReOpportunitySummary[]>([]);
  const [keyword, setKeyword] = useState("");
  const [buyer, setBuyer] = useState<MobileReOpportunitySummary>();
  const [concern, setConcern] = useState<keyof typeof concerns>("BUDGET");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "busy" | "saved">("idle");
  const [ready, setReady] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () =>
        void apiListRealEstateOpportunities({ keyword })
          .then((rows) => {
            if (active) setBuyers(rows.filter((b) => !b.summaryRestricted && b.visibilityScope !== "SUMMARY_ONLY"));
          })
          .catch(() => {
            if (active) setMessage("未能读取客户，请检查权限。");
          }),
      260
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [keyword]);
  useEffect(() => {
    let alive = true;
    setReady(false);
    setMessage("");
    setStatus("idle");
    if (buyer)
      void apiGetRealEstateOpportunityDetail(buyer.id)
        .then((d) => {
          if (!alive) return;
          if (d.summaryRestricted || d.visibilityScope === "SUMMARY_ONLY") throw new Error();
          setConcern(
            inferConcern(
              [d.purpose, d.blockersText, ...(d.preferences ?? []).map((r: { content: string }) => r.content)].join(
                " "
              )
            )
          );
          setReady(true);
        })
        .catch(() => {
          if (alive) setMessage("无权读取详情或客户已变更");
        });
    return () => {
      alive = false;
      ++seq.current;
    };
  }, [buyer]);
  const focus = p.points
    .filter((q) => attention[concern].includes(q.adverseFlag ? "ADVERSE" : q.poiType))
    .slice(0, 3);
  async function save() {
    if (!ready || !buyer || status !== "idle") return;
    setStatus("busy");
    setMessage("");
    const key = seq.current;
    try {
      await request({
        url: "/api/real-estate/projects/" + p.id + "/tour/sessions",
        method: "POST",
        data: { opportunityId: buyer.id, unitId: p.room, concern, rivalId: p.rival },
        silent: true
      });
      if (key === seq.current) setStatus("saved");
    } catch {
      if (key === seq.current) {
        setMessage("未能登记，请核对客户归属和跟进权限");
        setStatus("idle");
      }
    }
  }
  return (
    <>
      <Input
        style={field}
        placeholder="搜索客户或商机"
        value={keyword}
        onInput={(e) => {
          setBuyer(undefined);
          setBuyers([]);
          setKeyword(e.detail.value);
        }}
      />
      {menu(
        ["请选择客户", ...buyers.map((b) => b.title || b.opportunityCode)],
        buyers.findIndex((x) => x.id === buyer?.id) + 1,
        (i) => setBuyer(buyers[i - 1]),
        "选择客户"
      )}
      {p.room && (
        <View style={line}>
          <Text>关注房源 {p.roomLabel}</Text>
          {status === "idle" && pill("移除", p.clear)}
        </View>
      )}
      {p.rival && <Text style={note}>将记录已选的对比楼盘，可在楼盘对比中取消。</Text>}
      {ready && buyer && (
        <>
          <View style={line}>
            {(Object.keys(concerns) as (keyof typeof concerns)[]).map((k) =>
              pill(
                concerns[k],
                () => {
                  if (status === "idle") setConcern(k);
                },
                k === concern
              )
            )}
          </View>
          <Text style={note}>{questions[concern]}</Text>
          {focus.map((pt) => (
            <View key={pt.id} style={field} onClick={() => p.control.focusPoi(pt)}>
              {pt.poiName} · 直线 {labelDistance(pt.distanceMeters)} · {states[placeState(pt, p.profile)]}
            </View>
          ))}
          <View style={line}>
            {hasReAction("ai") && pill("智能选房与分享", () => p.match(buyer), true)}
            {hasReAction("followup") &&
              pill(
                status === "saved" ? "本次已登记" : status === "busy" ? "登记中…" : "确认已讲盘",
                () => void save()
              )}
          </View>
        </>
      )}
      {!!message && <Text style={note}>{message}</Text>}
    </>
  );
}
