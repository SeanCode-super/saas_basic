import ReMobileTour from "./ReMobileTour";
import {request} from "@/services/request";
import type {MobileReOpportunitySummary} from "@/services/real-estate";
import {emptyTour,tourPlaces,type TourProfile} from "../../../../shared/real-estate/tour";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Taro from "@tarojs/taro";
import { Button, ScrollView, Text, View } from "@tarojs/components";
import { apiGetReMapConfig, apiSyncReProjectPoisFromAmap, type MobileReMapConfig } from "@/services/real-estate";
import { readPois, type ProjectPoi } from "@/utils/re-nearby";
import type { BuildingProfile, Sandtable } from "../../../../shared/real-estate/project";
import {
  computeSolarPhysics,
  createAmap3DSandtable,
  type Amap3DBuildingFootprint,
  type Amap3DPoiItem,
  type Amap3DSandtableController,
  type SolarSeason
} from "../../../../shared/real-estate/amap-3d-sandtable";
import ReMobileModel from "./ReMobileModel";

export interface ReMobileAmap3DSandtableProps {
  projectId: number;
  projectName: string;
  city?:string;
  onMatch?:(o:MobileReOpportunitySummary)=>void;
  centerGcj02?: [number, number] | null;
  sandtable?: Sandtable | null;
  buildings?: BuildingProfile[];
  canSyncPoi?: boolean;
  onBuilding?: (buildingCode: string) => void;
}

const POI_FILTERS = [
  { key: "ALL", label: "全部" },
  { key: "SUBWAY", label: "地铁" },
  { key: "SCHOOL", label: "学校" },
  { key: "MALL", label: "商业" },
  { key: "HOSPITAL", label: "医院" },
  { key: "PARK", label: "公园" },
  { key: "ADVERSE", label: "不利因素" }
] as const;

let mobileAmapSeq = 0;

export default function ReMobileAmap3DSandtable({
  projectId,
  projectName, city, onMatch,
  centerGcj02,
  sandtable,
  buildings = [],
  canSyncPoi = false,
  onBuilding
}: ReMobileAmap3DSandtableProps) {
  const hostIdRef = useRef(`mobile-amap-3d-sandtable-${++mobileAmapSeq}`);
  const ctrlRef = useRef<Amap3DSandtableController | null>(null);

  const [mapConfig, setMapConfig] = useState<MobileReMapConfig | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [pois, setPois] = useState<ProjectPoi[]>([]);
  const [viewMode, setViewMode] = useState<"3d" | "satellite" | "model">("3d");
  const [sunEnabled, setSunEnabled] = useState(true);
  const [sunSeason, setSunSeason] = useState<SolarSeason>("winter");
  const [sunHour, setSunHour] = useState(10.0);
  const [sunPlaying, setSunPlaying] = useState(false);
  const [poiCat, setPoiCat] = useState<string>("ALL");
  const [showPois, setShowPois] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedBuilding, setSelectedBuilding] = useState<Amap3DBuildingFootprint | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<Amap3DPoiItem | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;
    void apiGetReMapConfig()
      .then((cfg) => {
        if (active) setMapConfig(cfg || null);
      })
      .catch(() => {
        if (active) setMapConfig(null);
      })
      .finally(() => {
        if (active) setConfigLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void readPois(projectId)
      .then((rows) => {
        if (active) setPois(rows || []);
      })
      .catch(() => {
        if (active) setPois([]);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const canUseAmap3D = Boolean(
    process.env.TARO_ENV === "h5" &&
      mapConfig?.mapProvider === "AMAP" &&
      mapConfig?.mapJsKey?.trim() &&
      centerGcj02 &&
      Number.isFinite(centerGcj02[0]) &&
      Number.isFinite(centerGcj02[1])
  );

  const [profile,setProfile]=useState<TourProfile>(emptyTour);
  const [profileError,setProfileError]=useState(false);
  useEffect(()=>{
    if(!canUseAmap3D||!onMatch)return;
    let active=true;
    request<TourProfile>({url:"/api/real-estate/projects/"+projectId+"/tour",method:"GET",silent:true})
      .then(value=>{if(active){setProfile(value);setProfileError(false);}})
      .catch(()=>{if(active)setProfileError(true);});
    return ()=>{active=false;};
  },[canUseAmap3D,projectId,Boolean(onMatch)]);
  const amapPois: Amap3DPoiItem[] = useMemo(
    () =>
      [...pois.map((p) => ({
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
      })),...(centerGcj02?tourPlaces(profile,centerGcj02):[])],
    [pois,profile,centerGcj02?.[0],centerGcj02?.[1]]
  );

  useEffect(() => {
    if (!canUseAmap3D || viewMode === "model" || !centerGcj02 || typeof document === "undefined") {
      ctrlRef.current?.destroy();
      ctrlRef.current = null;
      return;
    }

    let rafId = 0;
    let attempts = 0;
    let disposed = false;

    const mount = () => {
      if (disposed) return;
      const host = document.getElementById(hostIdRef.current);
      if (!host) {
        if (attempts < 24) {
          attempts++;
          rafId = requestAnimationFrame(mount);
        }
        return;
      }
      setMapError("");
      setMapReady(false);
      ctrlRef.current = createAmap3DSandtable({
        container: host,
        jsKey: mapConfig!.mapJsKey!.trim(),
        securityCode: mapConfig?.mapJsSecurityCode,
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
        onReady: () => {
          if (!disposed) setMapReady(true);
        },
        onError: (msg) => {
          if (!disposed) setMapError(msg);
        }
      });
    };

    mount();
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ctrlRef.current?.destroy();
      ctrlRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseAmap3D, viewMode === "model", isFullscreen, projectId, centerGcj02?.[0], centerGcj02?.[1], mapConfig?.mapJsKey]);

  useEffect(() => {
    if (viewMode !== "model") {
      ctrlRef.current?.setLayerMode(viewMode);
    }
  }, [viewMode]);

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

  useEffect(() => {
    if (!sunPlaying) return;
    setSunEnabled(true);
    const id = window.setInterval(() => {
      setSunHour((prev) => {
        const next = Number((prev + 0.5).toFixed(2));
        return next > 17.0 ? 8.0 : next;
      });
    }, 420);
    return () => window.clearInterval(id);
  }, [sunPlaying]);

  useEffect(() => {
    ctrlRef.current?.updateData({
      profile, sandtable,
      buildings,
      pois: amapPois,
      selectedBuildingCode: selectedBuilding?.code || "",
      selectedPoiId: selectedPoi?.id,
      poiCategory: poiCat,
      showPois
    });
  }, [mapReady,profile,sandtable, buildings, amapPois, selectedBuilding?.code, selectedPoi?.id, poiCat, showPois]);

  useEffect(() => {
    const t = window.setTimeout(() => ctrlRef.current?.resize(), 60);
    const t2 = window.setTimeout(() => ctrlRef.current?.resize(), 240);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(t2);
    };
  }, [isFullscreen]);

  const handleSyncAmapPois = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const updated = await apiSyncReProjectPoisFromAmap(projectId);
      setPois(updated || []);
      void Taro.showToast({ title: `当前共有 ${updated?.length || 0} 处配套`, icon: "none" });
      ctrlRef.current?.focusSurroundings();
    } catch (e: any) {
      void Taro.showToast({ title: e?.message || "同步失败", icon: "none" });
    } finally {
      setSyncing(false);
    }
  };

  if (!configLoaded) {
    return (
      <View
        style={{
          marginTop: "10px",
          padding: "24px 12px",
          borderRadius: "14px",
          backgroundColor: "#ffffff",
          textAlign: "center",
          fontSize: "12.5px",
          color: "#8f959e"
        }}
      >
        <Text>正在加载 3D 实景沙盘引擎…</Text>
      </View>
    );
  }

  if (!canUseAmap3D) {
    if (sandtable) {
      return <ReMobileModel model={sandtable} buildings={buildings} onBuilding={onBuilding} />;
    }
    return (
      <Text className="unit-meta" style={{ marginTop: "10px", display: "block" }}>
        本项目尚未发布 3D 沙盘，请先在地图设置中启用高德 3D 引擎或上传沙盘图片
      </Text>
    );
  }

  const content = (
    <View
      style={
        isFullscreen
          ? {
              position: "fixed",
              inset: 0,
              zIndex: 980,
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#ffffff"
            }
          : {
              marginTop: "10px",
              borderRadius: "14px",
              overflow: "hidden",
              backgroundColor: "#ffffff",
              border: "1px solid rgba(31, 35, 41, 0.08)",
              boxShadow: "0 2px 10px rgba(15, 23, 42, 0.04)"
            }
      }
    >
      {/* Top 3-mode switcher */}
      <View
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px",
          padding: isFullscreen ? "calc(10px + env(safe-area-inset-top)) 10px 8px" : "10px 10px 8px",
          borderBottom: "0.5px solid rgba(31, 35, 41, 0.06)"
        }}
      >
        <View style={{ display: "flex", gap: "6px", flex: 1 }}>
          {(
            [
              ["3d", "3D实景沙盘"],
              ["satellite", "卫星航拍"],
              ...(sandtable ? ([["model", "纯小区精模"]] as const) : [])
            ] as const
          ).map(([k, label]) => (
            <View
              key={k}
              onClick={() => setViewMode(k as "3d" | "satellite" | "model")}
              style={{
                padding: "5px 10px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: viewMode === k ? 700 : 500,
                backgroundColor: viewMode === k ? "#3370ff" : "#f2f3f5",
                color: viewMode === k ? "#ffffff" : "#4e5969"
              }}
            >
              <Text>{label}</Text>
            </View>
          ))}
        </View>
        <View style={{ display: "flex", gap: "6px" }}>
          {canSyncPoi && viewMode !== "model" && (
            <View
              onClick={() => void handleSyncAmapPois()}
              style={{
                padding: "5px 8px",
                borderRadius: "8px",
                fontSize: "11.5px",
                fontWeight: 600,
                backgroundColor: "#eef4ff",
                color: "#3370ff",
                opacity: syncing ? 0.6 : 1
              }}
            >
              <Text>{syncing ? "抓取中…" : "抓周边"}</Text>
            </View>
          )}
          {viewMode !== "model" && (
            <View
              onClick={() => setIsFullscreen((v) => !v)}
              style={{
                padding: "5px 9px",
                borderRadius: "8px",
                fontSize: "11.5px",
                fontWeight: 600,
                backgroundColor: isFullscreen ? "#fee2e2" : "#f2f3f5",
                color: isFullscreen ? "#b91c1c" : "#1f2329"
              }}
            >
              <Text>{isFullscreen ? "退出全屏" : "⛶ 全屏"}</Text>
            </View>
          )}
        </View>
      </View>

      {viewMode === "model" && sandtable ? (
        <View style={{ padding: "8px" }}>
          <ReMobileModel model={sandtable} buildings={buildings} onBuilding={onBuilding} />
        </View>
      ) : (
        <>
          {/* POI category pills */}
          <ScrollView scrollX style={{ whiteSpace: "nowrap", padding: "7px 10px", backgroundColor: "#fafbfc" }}>
            <View style={{ display: "inline-flex", gap: "6px" }}>
              {POI_FILTERS.map((f) => {
                const count =
                  f.key === "ALL"
                    ? amapPois.length
                    : f.key === "ADVERSE"
                      ? amapPois.filter((p) => p.adverseFlag || p.poiType === "ADVERSE").length
                      : amapPois.filter((p) => p.poiType === f.key).length;
                const active = poiCat === f.key;
                return (
                  <View
                    key={f.key}
                    onClick={() => setPoiCat(f.key)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      padding: "4px 9px",
                      borderRadius: "999px",
                      fontSize: "11.5px",
                      fontWeight: active ? 600 : 500,
                      backgroundColor: active ? "#3370ff" : "#ffffff",
                      color: active ? "#ffffff" : "#4e5969",
                      border: active ? "1px solid #3370ff" : "1px solid rgba(31, 35, 41, 0.1)"
                    }}
                  >
                    <Text>
                      {f.label}
                      {count > 0 ? ` ${count}` : ""}
                    </Text>
                  </View>
                );
              })}
            </View>
          </ScrollView>

          {/* 3D Map Canvas Stage */}
          <View
            style={{
              position: "relative",
              width: "100%",
              height: isFullscreen ? "auto" : "360px",
              flex: isFullscreen ? 1 : undefined,
              minHeight: isFullscreen ? "260px" : undefined,
              backgroundColor: "#edf2f7"
            }}
          >
            <View id={hostIdRef.current} style={{ width: "100%", height: "100%" }} />

            {!mapReady && !mapError && (
              <View
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "rgba(255,255,255,0.68)",
                  pointerEvents: "none"
                }}
              >
                <Text style={{ fontSize: "12px", color: "#4e5969" }}>正在加载高德真 3D 实景沙盘…</Text>
              </View>
            )}

            {mapError && (
              <View
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  backgroundColor: "rgba(255,255,255,0.92)",
                  padding: "16px"
                }}
              >
                <Text style={{ fontSize: "12.5px", color: "#1f2329" }}>{mapError}</Text>
              </View>
            )}
          </View>

          {/* Camera & Real Solar Shadow Controls */}
          <View
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              padding: "9px 10px",
              borderTop: "0.5px solid rgba(31, 35, 41, 0.06)",
              backgroundColor: "#ffffff"
            }}
          >
            <View style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px", whiteSpace:"nowrap",overflowX:"auto" }}>
              <View style={{ display: "flex", gap: "3px",flex:1,justifyContent:"space-around" }}>
                <View
                  onClick={() => ctrlRef.current?.focusEstate()}
                  style={{ padding: "6px 5px", borderRadius: "6px", backgroundColor: "#f2f3f5", fontSize: "11.5px", color: "#1f2329" }}
                >
                  <Text>聚焦楼栋</Text>
                </View>
                <View
                  onClick={() => ctrlRef.current?.focusSurroundings()}
                  style={{ padding: "6px 5px", borderRadius: "6px", backgroundColor: "#f2f3f5", fontSize: "11.5px", color: "#1f2329" }}
                >
                  <Text>看周边</Text>
                </View>
                <View
                  onClick={() => ctrlRef.current?.togglePitch()}
                  style={{ padding: "6px 5px", borderRadius: "6px", backgroundColor: "#f2f3f5", fontSize: "11.5px", color: "#1f2329" }}
                >
                  <Text>2D/3D</Text>
                </View>
                <View
                  onClick={() => setShowPois((v) => !v)}
                  style={{
                    padding: "6px 5px",
                    borderRadius: "6px",
                    backgroundColor: showPois ? "#f2f3f5" : "#eef2f6",
                    fontSize: "11.5px",
                    color: showPois ? "#1f2329" : "#94a3b8"
                  }}
                >
                  <Text>{showPois ? "藏标牌" : "显标牌"}</Text>
                </View>
              </View>
              <View
                onClick={() => {
                  setSunEnabled((v) => !v);
                  if (sunEnabled) setSunPlaying(false);
                }}
                style={{
                  padding: "6px 5px",
                  borderRadius: "7px",
                  fontSize: "11.5px",
                  fontWeight: 600,
                  backgroundColor: sunEnabled ? "#fef3c7" : "#f2f3f5",
                  color: sunEnabled ? "#b45309" : "#646a73"
                }}
              >
                <Text>日照{sunEnabled ? "·开" : "·关"}</Text>
              </View>
            </View>

            {sunEnabled && (
              <View
                style={{
                  padding: "8px 10px",
                  borderRadius: "10px",
                  backgroundColor: "#fffbeb",
                  border: "1px solid #fde68a",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px"
                }}
              >
                <View style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                  <View style={{ display: "flex", gap: "4px" }}>
                    {(
                      [
                        ["winter", "冬至"],
                        ["equinox", "春秋分"],
                        ["summer", "夏至"]
                      ] as const
                    ).map(([k, label]) => (
                      <View
                        key={k}
                        onClick={() => setSunSeason(k)}
                        style={{
                          padding: "3px 8px",
                          borderRadius: "6px",
                          fontSize: "11px",
                          fontWeight: sunSeason === k ? 700 : 500,
                          backgroundColor: sunSeason === k ? "#f59e0b" : "#ffffff",
                          color: sunSeason === k ? "#ffffff" : "#92400e"
                        }}
                      >
                        <Text>{label}</Text>
                      </View>
                    ))}
                  </View>
                  <View
                    onClick={() => setSunPlaying((p) => !p)}
                    style={{
                      padding: "3px 9px",
                      borderRadius: "6px",
                      fontSize: "11px",
                      fontWeight: 700,
                      backgroundColor: "#f59e0b",
                      color: "#ffffff"
                    }}
                  >
                    <Text>{sunPlaying ? "⏸ 暂停" : "▶ 播放全天"}</Text>
                  </View>
                </View>

                <View style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "4px" }}>
                  {[8, 10, 12, 14, 16].map((h) => {
                    const active = Math.abs(sunHour - h) < 0.4;
                    return (
                      <View
                        key={h}
                        onClick={() => {
                          setSunPlaying(false);
                          setSunHour(h);
                        }}
                        style={{
                          flex: 1,
                          textAlign: "center",
                          padding: "4px 0",
                          borderRadius: "6px",
                          fontSize: "11px",
                          fontWeight: active ? 700 : 500,
                          backgroundColor: active ? "#d97706" : "rgba(255,255,255,0.85)",
                          color: active ? "#ffffff" : "#78350f"
                        }}
                      >
                        <Text>{`${String(h).padStart(2, "0")}:00`}</Text>
                      </View>
                    );
                  })}
                </View>

                <Text style={{ fontSize: "11px", color: "#92400e" }}>
                  {solarTelemetry.seasonLabel} {solarTelemetry.timeText} · 太阳{solarTelemetry.azimuthLabel} · 高度角 {solarTelemetry.altitudeDeg}° · 影长倍率 {solarTelemetry.shadowRatio}x
                </Text>
              </View>
            )}
          </View>

          {mapReady && ctrlRef.current && onMatch && centerGcj02 && <View style={isFullscreen?{maxHeight:"30vh",overflowY:"auto"}:{}}>
            {profileError&&<Text style={{fontSize:"12px",color:"#97520a"}}>校准资料加载失败，仅显示原始沙盘</Text>}
            <ReMobileTour id={projectId} city={city||""} control={ctrlRef.current} center={centerGcj02}
              profile={profile} points={amapPois} category={poiCat} selected={selectedPoi?.id} building={selectedBuilding?.code}
              buildings={buildings} season={sunSeason} hour={sunHour} match={onMatch} showBuilding={onBuilding}/>
          </View>}

          {/* Selected Building Card */}
          {selectedBuilding && (
            <View
              style={{
                margin: "0 10px 10px",
                padding: "10px 12px",
                borderRadius: "10px",
                backgroundColor: "#eef4ff",
                border: "1px solid rgba(51, 112, 255, 0.22)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px"
              }}
            >
              <View>
                <Text style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#1d4ed8" }}>
                  {selectedBuilding.code} · {selectedBuilding.floors?selectedBuilding.floors+" 层（约 "+Math.round(selectedBuilding.heightMeters)+"m）":"层数待核"}
                </Text>
                <Text style={{ display: "block", fontSize: "11px", color: "#4e5969", marginTop: "2px" }}>
                  点击右侧按钮直达该栋可售房号与一房一价
                </Text>
              </View>
              {onBuilding && (
                <Button
                  size="mini"
                  style={{
                    margin: 0,
                    padding: "4px 10px",
                    borderRadius: "8px",
                    backgroundColor: "#3370ff",
                    color: "#ffffff",
                    fontSize: "11.5px",
                    fontWeight: 600
                  }}
                  onClick={() => onBuilding(selectedBuilding.code)}
                >
                  看本栋房号
                </Button>
              )}
            </View>
          )}

          {/* Selected POI Card */}
          {selectedPoi && (
            <View
              style={{
                margin: "0 10px 10px",
                padding: "9px 12px",
                borderRadius: "10px",
                backgroundColor: selectedPoi.adverseFlag ? "#fef2f2" : "#f7f9fc",
                border: selectedPoi.adverseFlag ? "1px solid #fecaca" : "1px solid rgba(31,35,41,0.08)"
              }}
            >
              <Text style={{ display: "block", fontSize: "12.5px", fontWeight: 700, color: "#1f2329" }}>
                {selectedPoi.poiName}
                {selectedPoi.distanceMeters != null
                  ? ` · 直线 ${
                      selectedPoi.distanceMeters >= 1000
                        ? `${(selectedPoi.distanceMeters / 1000).toFixed(1)}km`
                        : `${selectedPoi.distanceMeters}m`
                    }`
                  : ""}
              </Text>
              {selectedPoi.note && (
                <Text style={{ display: "block", fontSize: "11px", color: "#646a73", marginTop: "2px" }}>
                  {selectedPoi.note}
                </Text>
              )}
            </View>
          )}

          {/* Quick POI Strip */}
          {pois.length > 0 && (
            <ScrollView
              scrollX
              style={{
                whiteSpace: "nowrap",
                padding: "0 10px 10px"
              }}
            >
              <View style={{ display: "inline-flex", gap: "6px" }}>
                {pois.slice(0, 12).map((p) => (
                  <View
                    key={p.id}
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
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      padding: "5px 9px",
                      borderRadius: "8px",
                      fontSize: "11px",
                      backgroundColor: selectedPoi?.id === p.id ? "#eef4ff" : p.adverseFlag ? "#fef2f2" : "#f7f8fa",
                      color: selectedPoi?.id === p.id ? "#3370ff" : p.adverseFlag ? "#b91c1c" : "#4e5969",
                      border: selectedPoi?.id === p.id ? "1px solid #3370ff" : "1px solid rgba(31,35,41,0.08)"
                    }}
                  >
                    <Text>
                      {p.poiName}
                      {p.distanceMeters != null
                        ? ` · ${p.distanceMeters >= 1000 ? `${(p.distanceMeters / 1000).toFixed(1)}km` : `${p.distanceMeters}m`}`
                        : ""}
                    </Text>
                  </View>
                ))}
              </View>
            </ScrollView>
          )}
        </>
      )}
    </View>
  );

  if (isFullscreen && typeof document !== "undefined" && document.body) {
    return createPortal(content, document.body);
  }
  return content;
}
