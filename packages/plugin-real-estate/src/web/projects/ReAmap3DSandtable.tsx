import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@saas-basics/ui";
import {
  getReMapConfig,
  listReProjectPois,
  syncReProjectPoisFromAmap,
  type ReProjectPoiRow,
  type ReTenantMapConfig
} from "../../api/real-estate";
import type { BuildingProfile, Sandtable } from "../../../../../shared/real-estate/project";
import {
  computeSolarPhysics,
  createAmap3DSandtable,
  type Amap3DBuildingFootprint,
  type Amap3DPoiItem,
  type Amap3DSandtableController,
  type SolarSeason
} from "../../../../../shared/real-estate/amap-3d-sandtable";
import { emptyTour, tourPlaces, poiLabels, type TourProfile } from "../../../../../shared/real-estate/tour";
import { readTour } from "../../api/real-estate-tour";
import { TourTools, TourWorkspace, type Tool, type TourAccess } from "./TourWorkspace";
import { ReSandtable } from "./ReSandtable";

export interface ReAmap3DSandtableProps {
  projectId: number;
  projectName: string;
  poiRefreshKey?: number;
  tour?: TourAccess;
  centerGcj02?: [number, number] | null;
  sandtable?: Sandtable | null;
  buildings?: BuildingProfile[];
  mapConfig?: ReTenantMapConfig | null;
  canSyncPoi?: boolean;
  compact?: boolean;
  onBuilding?: (code: string) => void;
  onPoisSynced?: (pois: ReProjectPoiRow[]) => void;
}

const POI_FILTERS = [
  { key: "ALL", label: "全部配套" },
  { key: "SUBWAY", label: "地铁" },
  { key: "SCHOOL", label: "学校" },
  { key: "MALL", label: "商业" },
  { key: "HOSPITAL", label: "医院" },
  { key: "PARK", label: "公园" },
  { key: "ADVERSE", label: "不利因素" }
] as const;

const SOLAR_SEASONS: Array<{ key: SolarSeason; label: string }> = [
  { key: "winter", label: "冬至日" },
  { key: "equinox", label: "春秋分" },
  { key: "summer", label: "夏至日" }
];

export function ReAmap3DSandtable({
  projectId,
  projectName,
  poiRefreshKey,
  tour,
  centerGcj02,
  sandtable,
  buildings = [],
  mapConfig,
  canSyncPoi = false,
  compact = false,
  onBuilding,
  onPoisSynced
}: ReAmap3DSandtableProps) {
  const [fetchedConfig, setFetchedConfig] = useState<ReTenantMapConfig | null>(null);
  useEffect(() => {
    if (mapConfig?.mapJsKey) return;
    let active = true;
    void getReMapConfig()
      .then((cfg) => {
        if (active) setFetchedConfig(cfg || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mapConfig?.mapJsKey]);

  const effectiveConfig = mapConfig?.mapJsKey ? mapConfig : fetchedConfig || mapConfig;
  const canUseAmap3D = Boolean(
    effectiveConfig?.mapProvider === "AMAP" &&
      effectiveConfig?.mapJsKey?.trim() &&
      centerGcj02 &&
      Number.isFinite(centerGcj02[0]) &&
      Number.isFinite(centerGcj02[1])
  );

  const [viewMode, setViewMode] = useState<"3d" | "satellite" | "model">(canUseAmap3D ? "3d" : "model");
  const [sunEnabled, setSunEnabled] = useState(true);
  const [sunSeason, setSunSeason] = useState<SolarSeason>("winter");
  const [sunHour, setSunHour] = useState(10.0);
  const [sunPlaying, setSunPlaying] = useState(false);
  const [poiCat, setPoiCat] = useState<string>("ALL");
  const [showPois, setShowPois] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pois, setPois] = useState<ReProjectPoiRow[]>([]);
  const [loadingPois, setLoadingPois] = useState(true);
  const [poiLoadFailed, setPoiLoadFailed] = useState(false);
  const [poiRetry, setPoiRetry] = useState(0);
  const [syncingPois, setSyncingPois] = useState(false);
  const [selectedBuilding, setSelectedBuilding] = useState<Amap3DBuildingFootprint | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<number>();
  const [profile,setProfile]=useState<TourProfile>(emptyTour);
  const [profileIssue,setProfileIssue]=useState(false);
  const [profileReady,setProfileReady]=useState(false);
  const [profileRetry,setProfileRetry]=useState(0);
  const [tool,setTool]=useState<Tool|null>(null);
  const [building,setBuilding]=useState<string>();
  const [recommended,setRecommended]=useState<string[]>([]);
  const controllerAccess=!!tour;
  useEffect(()=>{
    if(!controllerAccess)return;
    const c=new AbortController();
    setProfileIssue(false);
    void readTour(projectId,c.signal).then(r=>{
      if(!c.signal.aborted){setProfile(r);setProfileReady(true);}
    }).catch(()=>{if(!c.signal.aborted)setProfileIssue(true);});
    return ()=>c.abort();
  },[projectId,controllerAccess,profileRetry,poiRefreshKey]);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<Amap3DSandtableController | null>(null);
  const poiReadRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (canUseAmap3D && viewMode === "model" && !sandtable) {
      setViewMode("3d");
    }
  }, [canUseAmap3D, sandtable, viewMode]);

  useEffect(() => {
    const controller = new AbortController();
    poiReadRef.current = controller;
    setLoadingPois(true);
    setPoiLoadFailed(false);
    void listReProjectPois(projectId, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setPois(rows || []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPoiLoadFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPois(false);
      });
    return () => controller.abort();
  }, [projectId, poiRefreshKey, poiRetry, centerGcj02?.[0], centerGcj02?.[1]]);

  const amapPois: Amap3DPoiItem[] = useMemo(
    () =>
      pois.map((p) => ({
        id: p.id,
        poiType: p.poiType,
        poiName: p.poiName,
        gcj02Lng: p.gcj02Lng,
        gcj02Lat: p.gcj02Lat,
        wgs84Lng: p.wgs84Lng,
        wgs84Lat: p.wgs84Lat,
        distanceMeters: p.distanceMeters,
        adverseFlag: p.adverseFlag,
        note: p.note
      })),
    [pois]
  );

  const mapPoints=useMemo(()=>centerGcj02?[...amapPois,...tourPlaces(profile,centerGcj02)]:amapPois,
    [amapPois,profile,centerGcj02?.[0],centerGcj02?.[1]]);
  const selectedPoi=mapPoints.find(p=>p.id===selectedPoiId);
  function changeTool(next:Tool|null){
    ctrlRef.current?.showTour([]);
    ctrlRef.current?.pickPoint();
    if(!next || next==="rooms"||next==="edit"||next==="sales")ctrlRef.current?.focusEstate();
    if(next==="area"){setShowPois(true);setPoiCat("ALL");}
    if(next==="edit")setShowPois(false);
    if(tool==="edit"&&next!=="edit")setShowPois(true);
    setSelectedBuilding(null);
    setTool(next);
  }
  useEffect(()=>{
    if(!controllerAccess)return;
    const timeout=window.setTimeout(()=>ctrlRef.current?.resize(),80);
    return ()=>window.clearTimeout(timeout);
  },[tool,controllerAccess]);
  // Mount / destroy AMap 3D sandtable when in 3d or satellite mode
  useEffect(() => {
    if (!canUseAmap3D || viewMode === "model" || !containerRef.current || !centerGcj02) {
      ctrlRef.current?.destroy();
      ctrlRef.current = null;
      return;
    }

    setMapError("");
    setMapReady(false);
    const ctrl = createAmap3DSandtable({
      container: containerRef.current,
      jsKey: effectiveConfig!.mapJsKey!.trim(),
      securityCode: effectiveConfig?.mapJsSecurityCode,
      projectName,
      center: centerGcj02,
      sandtable,
      buildings,
      pois: mapPoints,
      selectedBuildingCode: selectedBuilding?.code,
      selectedPoiId: selectedPoi?.id,
      poiCategory: poiCat,
      layerMode: viewMode === "satellite" ? "satellite" : "3d",
      onSelectBuilding: (b) => {
        setSelectedBuilding(b);
        setBuilding(b.code);
        setSelectedPoiId(undefined);
      },
      onSelectPoi: (p) => {
        setSelectedPoiId(p.id);
        setSelectedBuilding(null);
      },
      onReady: () => setMapReady(true),
      onError: (msg) => setMapError(msg)
    });
    ctrlRef.current = ctrl;

    return () => {
      ctrl.destroy();
      ctrlRef.current = null;
    };
    // Only recreate map instance when project or map credentials change, or switching in/out of model mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseAmap3D, viewMode === "model", projectId, centerGcj02?.[0], centerGcj02?.[1], effectiveConfig?.mapJsKey]);

  // Sync layer mode without destroying map
  useEffect(() => {
    if (viewMode !== "model") {
      ctrlRef.current?.setLayerMode(viewMode);
    }
  }, [viewMode]);

  // Sync real astronomical shadow simulation
  const solarTelemetry = useMemo(
    () => computeSolarPhysics(centerGcj02?.[1] ?? 39.9, sunSeason, sunHour).telemetry,
    [centerGcj02, sunSeason, sunHour]
  );

  useEffect(() => {
    ctrlRef.current?.setSunSimulation({
      enabled: sunEnabled,
      season: sunSeason,
      hour: sunHour
    });
  }, [sunEnabled, sunSeason, sunHour, mapReady]);

  // Auto-play smooth sunrise -> sunset animation
  useEffect(() => {
    if (!sunPlaying) return;
    setSunEnabled(true);
    const id = window.setInterval(() => {
      setSunHour((prev) => {
        const next = Number((prev + 0.25).toFixed(2));
        return next > 17.0 ? 8.0 : next;
      });
    }, 320);
    return () => window.clearInterval(id);
  }, [sunPlaying]);

  // Sync buildings / POIs / filter updates live
  useEffect(() => {
    ctrlRef.current?.updateData({
      sandtable,
      buildings,
      pois: mapPoints,
      profile,
      recommended,
      selectedBuildingCode: selectedBuilding?.code || (tool==="rooms"||tool==="sales"?building:"") || "",
      selectedPoiId: selectedPoi?.id,
      poiCategory: poiCat,
      showPois
    });
  }, [sandtable, buildings, mapPoints, profile, recommended, building, tool, selectedBuilding?.code, selectedPoi?.id, poiCat, showPois, mapReady]);

  // Trigger map resize & ESC close when toggling full-screen mode
  useEffect(() => {
    const t = window.setTimeout(() => ctrlRef.current?.resize(), 60);
    const t2 = window.setTimeout(() => ctrlRef.current?.resize(), 240);
    if (!isFullscreen) {
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(t2);
      };
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(t2);
      window.removeEventListener("keydown", onKey);
    };
  }, [isFullscreen]);

  const handleSyncAmapPois = async () => {
    if (syncingPois) return;
    setSyncingPois(true);
    try {
      const updated = await syncReProjectPoisFromAmap(projectId);
      poiReadRef.current?.abort();
      setLoadingPois(false);
      setPoiLoadFailed(false);
      setPois(updated);
      onPoisSynced?.(updated);
      toast.success(`高德查询完成，项目现有 ${updated.length} 处周边配套`);
      ctrlRef.current?.focusSurroundings();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "同步高德周边配套失败");
    } finally {
      setSyncingPois(false);
    }
  };

  if (!canUseAmap3D) {
    return (
      <ReSandtable
        value={sandtable}
        buildings={buildings}
        onBuilding={onBuilding}
      />
    );
  }

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-[1200] flex flex-col gap-2.5 bg-surface p-3.5 shadow-2xl"
          : "flex flex-col gap-3"
      }
    >
      {/* Top Toolbar: View Modes + Camera + Sunlight + Fullscreen + AMap POI Sync */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {isFullscreen && (
            <span className="mr-1 rounded-lg bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand">
              {projectName} · 3D 实景沙盘
            </span>
          )}
          {(
            [
              ["3d", "高德 3D 实景沙盘"],
              ["satellite", "卫星航拍 + 沙盘"],
              ["model", "纯小区精模"]
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setViewMode(k)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === k
                  ? "bg-brand text-white shadow-sm"
                  : "bg-surface-subtle text-fg-secondary hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {viewMode !== "model" && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="xs" variant="outline" onClick={() => ctrlRef.current?.focusEstate()}>
              聚焦本案楼栋
            </Button>
            <Button size="xs" variant="outline" onClick={() => ctrlRef.current?.focusSurroundings()}>
              总览周边配套
            </Button>
            <Button size="xs" variant="ghost" onClick={() => ctrlRef.current?.rotateBy(-30)}>
              左转
            </Button>
            <Button size="xs" variant="ghost" onClick={() => ctrlRef.current?.rotateBy(30)}>
              右转
            </Button>
            <Button size="xs" variant="ghost" onClick={() => ctrlRef.current?.togglePitch()}>
              2D/3D
            </Button>
            <div className="mx-1 h-4 w-px bg-line" />
            <button
              type="button"
              onClick={() => setShowPois((v) => !v)}
              className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                showPois
                  ? "bg-surface-subtle text-fg"
                  : "bg-surface-subtle text-fg-muted line-through"
              }`}
            >
              周边标牌
            </button>
            <button
              type="button"
              onClick={() => {
                setSunEnabled((v) => !v);
                if (sunEnabled) setSunPlaying(false);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                sunEnabled
                  ? "bg-amber-100 text-amber-800 ring-1 ring-amber-300"
                  : "bg-surface-subtle text-fg-secondary hover:text-fg"
              }`}
            >
              ☀ 日照阴影{sunEnabled ? " · 开" : ""}
            </button>
            {canSyncPoi && (
              <Button size="xs" variant="primary" loading={syncingPois} onClick={() => void handleSyncAmapPois()}>
                高德一键抓周边
              </Button>
            )}
            <Button
              size="xs"
              variant={isFullscreen ? "danger" : "outline"}
              onClick={() => setIsFullscreen((v) => !v)}
            >
              {isFullscreen ? "✕ 退出全屏 (ESC)" : "⛶ 全屏沉浸看盘"}
            </Button>
          </div>
        )}
      </div>

      {tour&&viewMode!=="model"&&<div className="flex flex-wrap items-center justify-between gap-1.5">
        <TourTools access={tour} active={tool} change={changeTool}/>
        {profileIssue?<button type="button" className="text-xs text-danger" onClick={()=>setProfileRetry(v=>v+1)}>校准资料加载失败，重试</button>:
        <span className="text-[11px] text-fg-muted">{profile.outline.length?"项目已描边":"地块示意"} · {profile.towers.length?"已校准 "+profile.towers.length+" 栋":"楼栋位置与日照仅供示意"} · 配套为直线距离</span>}
      </div>}
      {/* Real Astronomical Solar Shadow Simulation Bar */}
      {viewMode !== "model" && sunEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-amber-900">☀ 日照采光模拟</span>
            <div className="flex items-center gap-1 rounded-lg bg-white/90 p-0.5 shadow-xs">
              {SOLAR_SEASONS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setSunSeason(s.key)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    sunSeason === s.key
                      ? "bg-amber-500 text-white"
                      : "text-amber-900/75 hover:bg-amber-100/70"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSunPlaying((p) => !p)}
              className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-amber-600"
            >
              {sunPlaying ? "⏸ 暂停演示" : "▶ 播放全天日照"}
            </button>
          </div>

          <div className="flex min-w-[210px] flex-1 items-center gap-2.5">
            <span className="shrink-0 font-mono text-[11px] font-bold text-amber-900">
              {solarTelemetry.timeText}
            </span>
            <input
              type="range"
              min={8}
              max={17}
              step={0.25}
              value={sunHour}
              onChange={(e) => {
                setSunPlaying(false);
                setSunHour(Number(e.target.value));
              }}
              aria-label="日照时间滑块"
              className="h-1.5 flex-1 cursor-pointer accent-amber-500"
            />
            <span className="hidden shrink-0 text-[11px] text-amber-900/80 sm:inline">
              {solarTelemetry.azimuthLabel} · 高度角 {solarTelemetry.altitudeDeg}° · 影长 {solarTelemetry.shadowRatio}x
            </span>
          </div>
        </div>
      )}

      {viewMode === "model" ? (
        <ReSandtable value={sandtable} buildings={buildings} onBuilding={onBuilding} />
      ) : (
        <div className={`re-tour-stage ${tool&&tour?"with-panel":""} ${isFullscreen?"min-h-0 flex-1":""}`}>
        <div
          className={`re-tour-map flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sm ${
            isFullscreen ? "min-h-0 flex-1" : ""
          }`}
        >
          {/* POI Category Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-surface-subtle/70 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {POI_FILTERS.map((f) => {
                const count =
                  f.key === "ALL"
                    ? pois.length
                    : f.key === "ADVERSE"
                      ? pois.filter((p) => p.adverseFlag || p.poiType === "ADVERSE").length
                      : pois.filter((p) => p.poiType === f.key).length;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setPoiCat(f.key)}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                      poiCat === f.key
                        ? "bg-brand text-white"
                        : "bg-surface text-fg-secondary border border-line-subtle hover:border-brand/40"
                    }`}
                  >
                    {f.label}
                    {count > 0 ? ` (${count})` : ""}
                  </button>
                );
              })}
            </div>
            {poiLoadFailed ? (
              <span role="alert" className="flex items-center gap-2 text-xs text-danger">
                {pois.length ? "配套刷新失败，当前显示上次读取的结果" : "周边配套读取失败"}
                <Button size="xs" variant="link" onClick={() => setPoiRetry((v) => v + 1)}>
                  重试
                </Button>
              </span>
            ) : (
              <span role="status" className="text-[11px] text-fg-muted">
                {loadingPois ? "读取配套中…" : `已联动 ${pois.length} 处周边配套 · 拖动旋转 / 滚轮缩放 / 点楼栋查房号`}
              </span>
            )}
          </div>

          {/* 3D Map + Extruded Sandtable Stage */}
          <div
            className={`relative w-full bg-[#edf2f7] ${
              isFullscreen ? "min-h-0 flex-1" : compact ? "h-[330px]" : "h-[520px]"
            }`}
          >
            <div ref={containerRef} className="h-full w-full" />

            {!mapReady && !mapError && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-surface/65 backdrop-blur-[2px]">
                <span className="rounded-full bg-surface px-4 py-1.5 text-xs font-medium text-fg-secondary shadow">
                  正在加载高德真 3D 实景底图与楼盘沙盘…
                </span>
              </div>
            )}

            {mapError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface/90 p-4 text-center">
                <p className="text-sm font-medium text-fg">{mapError}</p>
                <Button size="xs" variant="outline" onClick={() => setViewMode("model")}>
                  切换至纯小区 3D 精模
                </Button>
              </div>
            )}

            {/* Floating Selection Card: Selected Building */}
            {selectedBuilding && tool!=="rooms" && tool!=="edit" && (
              <div className="absolute bottom-3 left-3 z-20 flex max-w-[320px] flex-col gap-2 rounded-xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand">{selectedBuilding.code}</span>
                    <span className="text-xs font-semibold text-fg">
                      {selectedBuilding.floors ? selectedBuilding.floors+" 层 · 约 "+Math.round(selectedBuilding.heightMeters)+"m" : "层数待核"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="text-xs text-fg-muted hover:text-fg"
                    onClick={() => setSelectedBuilding(null)}
                  >
                    关闭
                  </button>
                </div>
                <p className="text-[11.5px] text-fg-secondary">
                  {selectedBuilding.verified?"已按录入尺寸校准。":"楼栋位置与高度为示意。"}日照与视野需现场核实。
                </p>
                {tour&&<Button size="xs" variant="outline" onClick={()=>changeTool("rooms")}>分层选房与视野</Button>}
                {onBuilding && (
                  <Button
                    size="xs"
                    variant="primary"
                    onClick={() => onBuilding(selectedBuilding.code)}
                  >
                    查看 {selectedBuilding.code} 可售房号与一房一价
                  </Button>
                )}
              </div>
            )}

            {/* Floating Selection Card: Selected POI */}
            {selectedPoi && tool!=="edit" && tool!=="area" && (
              <div className="absolute bottom-3 left-3 z-20 flex max-w-[340px] flex-col gap-1.5 rounded-xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-fg">{selectedPoi.poiName}</span>
                  <button
                    type="button"
                    className="text-xs text-fg-muted hover:text-fg"
                    onClick={() => setSelectedPoiId(undefined)}
                  >
                    关闭
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-fg-secondary">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      selectedPoi.adverseFlag ? "bg-red-100 text-red-700" : "bg-surface-subtle text-fg-secondary"
                    }`}
                  >
                    {selectedPoi.adverseFlag ? "不利因素预警" : poiLabels[selectedPoi.poiType]||"配套"}
                  </span>
                  {selectedPoi.distanceMeters != null && (
                    <span>
                      距项目中心直线约{" "}
                      {selectedPoi.distanceMeters >= 1000
                        ? `${(selectedPoi.distanceMeters / 1000).toFixed(1)} 公里`
                        : `${selectedPoi.distanceMeters} 米`}
                    </span>
                  )}
                </div>
                {tour&&<button type="button" className="text-left text-xs text-brand" onClick={()=>changeTool("area")}>查看步行与公交路线</button>}
                {selectedPoi.note && <p className="text-[11px] text-fg-muted">{selectedPoi.note}</p>}
              </div>
            )}
          </div>

          {/* Quick POI Strip Below Map */}
          {pois.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto border-t border-line-subtle bg-surface px-3 py-2">
              {pois.slice(0, 12).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPoiId(p.id);
                    setSelectedBuilding(null);
                    ctrlRef.current?.focusPoi(p);
                  }}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11.5px] transition-colors ${
                    selectedPoi?.id === p.id
                      ? "border-brand bg-brand/10 font-semibold text-brand"
                      : p.adverseFlag
                        ? "border-red-200 bg-red-50 text-red-700"
                        : "border-line-subtle bg-surface-subtle text-fg-secondary hover:border-brand/40"
                  }`}
                >
                  {p.poiName}
                  {p.distanceMeters != null ? ` · ${p.distanceMeters >= 1000 ? `${(p.distanceMeters / 1000).toFixed(1)}km` : `${p.distanceMeters}m`}` : ""}
                </button>
              ))}
            </div>
          )}
        </div>
        {tour&&tool&&centerGcj02&&(tool!=="edit"||profileReady&&!profileIssue?<TourWorkspace
          tool={tool} change={changeTool} access={tour} control={mapReady?ctrlRef.current:null}
          profile={profile} save={setProfile} city={tour.project.city} center={centerGcj02}
          points={mapPoints} category={poiCat} selected={selectedPoi?.id}
          select={(id)=>{setSelectedPoiId(id);const p=mapPoints.find(x=>x.id===id);if(p)ctrlRef.current?.focusPoi(p);}}
          building={building} highlight={setBuilding} season={sunSeason} hour={sunHour} recommend={setRecommended}
        />:<div className="re-tour p-3">{profileIssue?"校准资料读取失败，请先重试":"读取校准资料中…"}</div>)}
        </div>
      )}
    </div>
  );
}
