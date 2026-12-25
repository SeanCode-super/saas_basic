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
  createAmap3DSandtable,
  type Amap3DBuildingFootprint,
  type Amap3DPoiItem,
  type Amap3DSandtableController
} from "../../../../../shared/real-estate/amap-3d-sandtable";
import { ReSandtable } from "./ReSandtable";

export interface ReAmap3DSandtableProps {
  projectId: number;
  projectName: string;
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

const SUN_SLOTS = [
  { key: "morning", label: "清晨日照" },
  { key: "noon", label: "正午日照" },
  { key: "afternoon", label: "午后日照" }
] as const;

export function ReAmap3DSandtable({
  projectId,
  projectName,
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
  const [sunSlot, setSunSlot] = useState<"morning" | "noon" | "afternoon">("noon");
  const [poiCat, setPoiCat] = useState<string>("ALL");
  const [pois, setPois] = useState<ReProjectPoiRow[]>([]);
  const [loadingPois, setLoadingPois] = useState(false);
  const [syncingPois, setSyncingPois] = useState(false);
  const [selectedBuilding, setSelectedBuilding] = useState<Amap3DBuildingFootprint | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<Amap3DPoiItem | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<Amap3DSandtableController | null>(null);

  useEffect(() => {
    if (canUseAmap3D && viewMode === "model" && !sandtable) {
      setViewMode("3d");
    }
  }, [canUseAmap3D, sandtable, viewMode]);

  useEffect(() => {
    let active = true;
    setLoadingPois(true);
    void listReProjectPois(projectId)
      .then((rows) => {
        if (active) setPois(rows || []);
      })
      .catch(() => {
        if (active) setPois([]);
      })
      .finally(() => {
        if (active) setLoadingPois(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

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
      pois: amapPois,
      selectedBuildingCode: selectedBuilding?.code,
      selectedPoiId: selectedPoi?.id,
      poiCategory: poiCat,
      layerMode: viewMode === "satellite" ? "satellite" : "3d",
      onSelectBuilding: (b) => {
        setSelectedBuilding(b);
        setSelectedPoi(null);
      },
      onSelectPoi: (p) => {
        setSelectedPoi(p);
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

  // Sync sunlight direction
  useEffect(() => {
    ctrlRef.current?.setSunSlot(sunSlot);
  }, [sunSlot]);

  // Sync buildings / POIs / filter updates live
  useEffect(() => {
    ctrlRef.current?.updateData({
      sandtable,
      buildings,
      pois: amapPois,
      selectedBuildingCode: selectedBuilding?.code || "",
      selectedPoiId: selectedPoi?.id,
      poiCategory: poiCat
    });
  }, [sandtable, buildings, amapPois, selectedBuilding?.code, selectedPoi?.id, poiCat]);

  const handleSyncAmapPois = async () => {
    if (syncingPois) return;
    setSyncingPois(true);
    try {
      const updated = await syncReProjectPoisFromAmap(projectId);
      setPois(updated);
      onPoisSynced?.(updated);
      toast.success(`已从高德实时同步 ${updated.length} 处周边配套并渲染到 3D 沙盘`);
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
    <div className="flex flex-col gap-3">
      {/* Top Toolbar: View Modes + Camera + Sunlight + AMap POI Sync */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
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
            {SUN_SLOTS.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSunSlot(s.key)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  sunSlot === s.key
                    ? "bg-amber-100 text-amber-800"
                    : "text-fg-muted hover:bg-surface-subtle hover:text-fg"
                }`}
              >
                {s.label}
              </button>
            ))}
            {canSyncPoi && (
              <Button size="xs" variant="primary" loading={syncingPois} onClick={() => void handleSyncAmapPois()}>
                高德一键抓周边
              </Button>
            )}
          </div>
        )}
      </div>

      {viewMode === "model" ? (
        <ReSandtable value={sandtable} buildings={buildings} onBuilding={onBuilding} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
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
            <span className="text-[11px] text-fg-muted">
              {loadingPois ? "读取配套中…" : `已联动 ${pois.length} 处真实周边配套 · 拖动旋转 / 滚轮缩放 / 点楼栋查房号`}
            </span>
          </div>

          {/* 3D Map + Extruded Sandtable Stage */}
          <div className={`relative w-full bg-[#edf2f7] ${compact ? "h-[330px]" : "h-[480px]"}`}>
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
            {selectedBuilding && (
              <div className="absolute bottom-3 left-3 z-20 flex max-w-[320px] flex-col gap-2 rounded-xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-bold text-brand">{selectedBuilding.code}</span>
                    <span className="text-xs font-semibold text-fg">
                      {selectedBuilding.floors} 层 · 约 {Math.round(selectedBuilding.heightMeters)}m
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
                  已按真实比例尺叠加在「{projectName}」红线地块内，可结合周边路网与日照视角向客户讲解采光与楼间距。
                </p>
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
            {selectedPoi && (
              <div className="absolute bottom-3 left-3 z-20 flex max-w-[340px] flex-col gap-1.5 rounded-xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-fg">{selectedPoi.poiName}</span>
                  <button
                    type="button"
                    className="text-xs text-fg-muted hover:text-fg"
                    onClick={() => setSelectedPoi(null)}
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
                    {selectedPoi.adverseFlag ? "不利因素预警" : selectedPoi.poiType}
                  </span>
                  {selectedPoi.distanceMeters != null && (
                    <span>
                      距本案约{" "}
                      {selectedPoi.distanceMeters >= 1000
                        ? `${(selectedPoi.distanceMeters / 1000).toFixed(1)} 公里`
                        : `${selectedPoi.distanceMeters} 米`}
                    </span>
                  )}
                </div>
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
                    const item: Amap3DPoiItem = {
                      id: p.id,
                      poiType: p.poiType,
                      poiName: p.poiName,
                      gcj02Lng: p.gcj02Lng,
                      gcj02Lat: p.gcj02Lat,
                      distanceMeters: p.distanceMeters,
                      adverseFlag: p.adverseFlag,
                      note: p.note
                    };
                    setSelectedPoi(item);
                    setSelectedBuilding(null);
                    ctrlRef.current?.focusPoi(item);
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
      )}
    </div>
  );
}
