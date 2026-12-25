import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import {
  projectFieldGroups,
  type ProjectContact,
  type ProjectDossier,
  type Sandtable
} from "../../../../shared/real-estate/project";
import {
  projectHasMapPoint,
  projectInventoryLabel,
  projectMapPriceLabel,
  projectSaleModeLabel,
  projectSaleStatusLabel,
  type ProjectDirectoryItem
} from "../../../../shared/real-estate/project-directory";
import { apiGetReProject } from "@/services/real-estate";
import { hasReAction } from "@/utils/re-navigation";
import type { MapProjectPreview, MapProjectTab } from "@/utils/re-city-map";
import type { ProjectPoi } from "@/utils/re-nearby";
import { ReMapProjectRooms } from "./ReMapProjectRooms";
import { ReMobileProjectNearby } from "./ReMobileProjectNearby";
import ReMobileAmap3DSandtable from "./ReMobileAmap3DSandtable";
import { normalizeToGcj02 } from "../../../../shared/real-estate/amap-3d-sandtable";
import ReMobileModel from "./ReMobileModel";
import "./mobile-maps.scss";

interface ProjectDetails {
  panoramaUrl?: string;
  id: number;
  projectCode: string;
  registeredName?: string;
  developerName?: string;
  agencyName?: string;
  propertyCompany?: string;
  salesOfficeAddress?: string;
  businessHours?: string;
  contacts?: ProjectContact[];
  dossier?: ProjectDossier;
  sandtable?: Sandtable;
}

export interface ReMapProjectPanelProps {
  project: ProjectDirectoryItem;
  state: MapProjectPreview;
  visible: boolean;
  stockRevision: string;
  onState: (patch: Partial<MapProjectPreview>) => void;
  onPois: (v: ProjectPoi[]) => void;
  onFocusPoi: (v: ProjectPoi) => void;
}

const TABS: Array<{ key: MapProjectTab; label: string }> = [
  { key: "list", label: "项目资料" },
  { key: "inventory", label: "楼栋房号" },
  { key: "materials", label: "3D 沙盘" },
  { key: "nearby", label: "周边配套" }
];

export function ReMapProjectPanel({
  project,
  state,
  visible,
  stockRevision,
  onState,
  onPois,
  onFocusPoi
}: ReMapProjectPanelProps) {
  const [details, setDetails] = useState<ProjectDetails | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [issue, setIssue] = useState("");
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const detailRequestRef = useRef(0);
  const prevStockRef = useRef(stockRevision);

  const saleMode = useMemo(() => projectSaleModeLabel(project.saleMode), [project.saleMode]);

  const profileFacts = useMemo(() => {
    if (!details) return [];
    const fixed: Array<[string, string | undefined]> = [
      ["开发商", details.developerName],
      ["物业公司", details.propertyCompany],
      ["售楼处", details.salesOfficeAddress || project.salesOfficeAddress || undefined],
      ["接待时间", details.businessHours],
      ["备案名称", details.registeredName],
      ["代理公司", details.agencyName]
    ];
    const rawFacts = details.dossier?.facts as Record<string, unknown> | undefined;
    const dossier: Array<[string, string]> = projectFieldGroups.flatMap((group) =>
      group.fields.map((f): [string, string] => {
        const value =
          rawFacts && Object.prototype.hasOwnProperty.call(rawFacts, f.key) && typeof rawFacts[f.key] !== "function"
            ? rawFacts[f.key]
            : undefined;
        return [f.label, value != null && String(value).trim() !== "" ? `${String(value)}${f.unit ? ` ${f.unit}` : ""}` : ""];
      })
    );
    return [...fixed, ...dossier].filter(([, value]) => value != null && String(value).trim() !== "");
  }, [details, project.salesOfficeAddress]);

  const shownFacts = useMemo(
    () => (detailsExpanded ? profileFacts : profileFacts.slice(0, 5)),
    [detailsExpanded, profileFacts]
  );

  const load = useCallback(async () => {
    const sequence = ++detailRequestRef.current;
    const id = project.projectId;
    setLoading((prev) => prev || !details);
    setIssue("");
    try {
      const next = (await apiGetReProject(id, hasReAction("unit"), true)) as ProjectDetails;
      if (sequence !== detailRequestRef.current || !visible) return;
      if (next?.id !== id) throw new Error("楼盘资料已更新，请重新读取。");
      setDetails(next);
    } catch (e: any) {
      if (sequence !== detailRequestRef.current || !visible) return;
      if (e?.statusCode === 401 || e?.statusCode === 403) setDetails(undefined);
      setIssue(e?.statusCode === 403 ? "当前岗位已无权查看此楼盘资料。" : "楼盘档案暂未读取，请重试。");
    } finally {
      if (sequence === detailRequestRef.current) setLoading(false);
    }
  }, [project.projectId, visible, details]);

  useEffect(() => {
    detailRequestRef.current++;
    setDetails(undefined);
    setDetailsExpanded(false);
    setIssue("");
    if (visible) void load();
    return () => {
      detailRequestRef.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.projectId, visible]);

  useEffect(() => {
    if (stockRevision && prevStockRef.current && stockRevision !== prevStockRef.current && visible) {
      void load();
    }
    prevStockRef.current = stockRevision;
  }, [stockRevision, visible, load]);

  const seeBuilding = (code: string) => {
    onState({ tab: "inventory", building: code, roomKeyword: "", roomId: undefined, saleableOnly: true });
  };

  return (
    <View className="inline-project">
      <View className="map-project-summary">
        <View className="summary-top-row">
          <View className={`summary-status-pill${project.saleStatus === "ON_SALE" ? " on-sale" : ""}`}>
            <Text className="status-dot" />
            <Text>{projectSaleStatusLabel(project.saleStatus)}</Text>
          </View>
          {saleMode && <Text className="sale-method-pill">{saleMode}</Text>}
          {!projectHasMapPoint(project) && <Text className="unmapped-pill">位置待补</Text>}
          <View className="summary-metrics-inline">
            <Text className="summary-stock">{projectInventoryLabel(project)}</Text>
            {projectMapPriceLabel(project) && (
              <Text className="summary-price">{projectMapPriceLabel(project)}</Text>
            )}
          </View>
        </View>
        <Text className="map-address">
          {(() => {
            const d = (project.district || "").trim();
            const a = (project.address || "").trim();
            if (d && a) {
              if (a.startsWith(d)) {
                const rest = a.slice(d.length).replace(/^[\s·\-—、,，]+/, "");
                return rest ? `${d} · ${rest}` : d;
              }
              return `${d} · ${a}`;
            }
            return d || a || project.city;
          })()}
        </Text>
      </View>

      <View className="preview-tabs">
        {TABS.map((t) => (
          <Button
            key={t.key}
            className={state.tab === t.key ? "current" : ""}
            onClick={() => onState({ tab: t.key })}
          >
            {t.label}
          </Button>
        ))}
      </View>

      <View className="tab-content">
        {state.tab === "inventory" ? (
          <ReMapProjectRooms
            projectId={project.projectId}
            state={state}
            visible={visible}
            stockRevision={stockRevision}
            onState={onState}
          />
        ) : state.tab === "nearby" ? (
          <ReMobileProjectNearby
            key={`nearby-${project.projectId}`}
            project={project}
            panorama={details?.panoramaUrl}
            selected={state.poiId}
            onPoints={onPois}
            onFocus={onFocusPoi}
          />
        ) : (
          <>
            {issue ? (
              <View className="preview-message">
                <Text>{issue}</Text>
                <Button onClick={() => void load()}>重新读取档案</Button>
              </View>
            ) : loading ? (
              <Text className="preview-message">正在读取楼盘档案…</Text>
            ) : null}

            {details && state.tab === "list" && (
              <>
                {shownFacts.map(([key, value], idx) => (
                  <View key={`fact-${key}-${idx}`} className="profile-row">
                    <Text>{key}</Text>
                    <Text>{value}</Text>
                  </View>
                ))}
                {profileFacts.length > 5 && (
                  <Button className="reveal-fields" onClick={() => setDetailsExpanded((v) => !v)}>
                    {detailsExpanded ? "收起补充资料" : `显示其余 ${profileFacts.length - 5} 项资料`}
                  </Button>
                )}
                {(details.contacts || []).map((c, i) => (
                  <View key={`contact-${i}`} className="profile-row">
                    <Text>{c.role || "项目联系人"}</Text>
                    <Text selectable>{[c.name, c.phone].filter(Boolean).join("　")}</Text>
                  </View>
                ))}
                {!profileFacts.length && !details.contacts?.length && (
                  <Text className="preview-message">暂未补充物业、交付或联系人资料。</Text>
                )}
                {(details.dossier?.buildings?.length || 0) > 0 && (
                  <View className="registered-buildings">
                    <Text className="field-name">已登记楼栋</Text>
                    {details.dossier!.buildings!.map((b, i) => (
                      <Button key={`${b.code}-${i}`} onClick={() => seeBuilding(b.code)}>
                        {b.code}
                        {b.floors ? ` · ${b.floors} 层` : ""}
                        {b.elevators && b.homesPerFloor ? ` · ${b.elevators}梯${b.homesPerFloor}户` : ""} ›
                      </Button>
                    ))}
                  </View>
                )}
              </>
            )}

            {state.tab === "materials" && !loading && !issue && (
              <ReMobileAmap3DSandtable
                key={`panel-amap3d-${project.projectId}`}
                projectId={project.projectId}
                projectName={project.projectName}
                centerGcj02={
                  project.gcj02Lng != null && project.gcj02Lat != null
                    ? [Number(project.gcj02Lng), Number(project.gcj02Lat)]
                    : normalizeToGcj02(project.longitude, project.latitude, project.coordSystem)
                }
                sandtable={details?.sandtable}
                buildings={details?.dossier?.buildings}
                canSyncPoi={hasReAction("unit")}
                onBuilding={seeBuilding}
              />
            )}
          </>
        )}
      </View>
    </View>
  );
}

export default ReMapProjectPanel;
