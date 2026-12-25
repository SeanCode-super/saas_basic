import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";
import { ChevronDown, ChevronRight, MapPin, X } from "lucide-react";
import {
  projectHasMapPoint,
  projectSaleModeLabel,
  projectSaleStatusLabel,
  type ProjectDirectoryItem
} from "../../../../../shared/real-estate/project-directory";
import type { ProjectInventoryPage } from "../../../../../shared/real-estate/project-inventory";
import { projectFieldGroups } from "../../../../../shared/real-estate/project";
import { getReProject, type ReProjectRow } from "../../api/real-estate";
import { formatExactMoney } from "../../utils/re-money";
import { maskPhone } from "./_projectsHelpers";
import { CityProjectInventory, type CityProjectInventoryHandle } from "./CityProjectInventory";
import { RePublishedBuildingModels } from "./RePublishedBuildingModels";
import { ReAmap3DSandtable } from "./ReAmap3DSandtable";
import { normalizeToGcj02 } from "../../../../../shared/real-estate/amap-3d-sandtable";
import { ReProjectFloorPlans } from "./ReProjectFloorPlans";
import "./projects-workspace.css";

export type CityProjectTab = "facts" | "floorplans" | "inventory" | "model" | "nearby";

export interface CityProjectDetailsProps {
  project: ProjectDirectoryItem;
  canEdit: boolean;
  tab: CityProjectTab;
  building: string;
  saleable: boolean;
  className?: string;
  renderNearby?: (detail: ReProjectRow | undefined) => ReactNode;
  onClose: () => void;
  onAddRoom?: (project: ReProjectRow, building?: string) => void;
  onOpen: (page: "facts" | "inventory" | "materials", building?: string) => void;
  onEdit: (project: ReProjectRow) => void;
  onTabChange: (value: CityProjectTab) => void;
  onBuildingChange: (value: string) => void;
  onSaleableChange: (value: boolean) => void;
  onInventory: (value: Pick<ProjectInventoryPage, "projectId" | "totalUnits" | "availableUnits">) => void;
}

export interface CityProjectDetailsHandle {
  refreshInventory: () => Promise<void> | undefined;
}

const TABS: ReadonlyArray<{ value: CityProjectTab; label: string }> = [
  { value: "facts", label: "项目资料" },
  { value: "floorplans", label: "户型图" },
  { value: "inventory", label: "查看房源" },
  { value: "model", label: "3D 沙盘" },
  { value: "nearby", label: "周边配套" }
];

const OVERVIEW_KEYS = new Set(["decoration", "expectedDelivery", "rightNature", "propertyFee"]);

export const CityProjectDetails = forwardRef<CityProjectDetailsHandle, CityProjectDetailsProps>(
  function CityProjectDetails(props, ref) {
    const {
      project,
      canEdit,
      tab,
      building,
      saleable,
      className,
      renderNearby,
      onClose,
      onAddRoom,
      onOpen,
      onEdit,
      onTabChange,
      onBuildingChange,
      onSaleableChange,
      onInventory
    } = props;

    const [detail, setDetail] = useState<ReProjectRow | undefined>(undefined);
    const [loading, setLoading] = useState(false);
    const [issue, setIssue] = useState("");
    const [inventoryOpened, setInventoryOpened] = useState(tab === "inventory");
    const [allBuildings, setAllBuildings] = useState(false);

    const bodyRef = useRef<HTMLDivElement>(null);
    const inventoryPanelRef = useRef<CityProjectInventoryHandle>(null);
    const generationRef = useRef(0);

    useImperativeHandle(
      ref,
      () => ({ refreshInventory: () => inventoryPanelRef.current?.refresh() }),
      []
    );

    const load = useCallback(async () => {
      const request = ++generationRef.current;
      const id = project.projectId;
      setDetail(undefined);
      setIssue("");
      setLoading(true);
      try {
        const res = await getReProject(id);
        if (request === generationRef.current && res.id === id) setDetail(res);
      } catch (error) {
        if (request === generationRef.current) {
          setIssue(error instanceof Error ? error.message : "项目资料暂时无法读取");
        }
      } finally {
        if (request === generationRef.current) setLoading(false);
      }
    }, [project.projectId]);

    useEffect(() => {
      void load();
    }, [load]);

    useEffect(() => {
      if (tab === "inventory") setInventoryOpened(true);
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }, [tab]);

    const facts = useMemo(() => detail?.dossier?.facts || {}, [detail]);
    const buildings = useMemo(() => detail?.dossier?.buildings || [], [detail]);
    const contacts = useMemo(
      () =>
        (detail?.contacts || []).filter((p) => p.name || p.contactName || p.phone || p.role || p.roleName),
      [detail]
    );

    const summary = useMemo(
      () =>
        (
          [
            ["合作方式", projectSaleModeLabel(project.saleMode)],
            ["报备人", detail?.filingContactName],
            ["报备人联系方式", detail?.filingContactPhone ? maskPhone(detail.filingContactPhone) : undefined],
            ["备案名称", detail?.registeredName],
            ["开发企业", detail?.developerName],
            ["物业公司", detail?.propertyCompany],
            ["销售代理", detail?.agencyName],
            ["交付装修", facts.decoration],
            ["预计交付", facts.expectedDelivery],
            ["产权性质", facts.rightNature],
            [
              "住宅物业费",
              facts.propertyFee == null || facts.propertyFee === "" ? "" : `${facts.propertyFee} 元/㎡·月`
            ],
            ["项目编号", project.projectCode]
          ] as Array<[string, unknown]>
        ).filter(([, value]) => Boolean(value)),
      [project, detail, facts]
    );

    const ownFact = useCallback(
      (key: string): unknown => {
        if (!facts || !Object.prototype.hasOwnProperty.call(facts, key)) return undefined;
        const v = facts[key];
        return typeof v === "function" ? undefined : v;
      },
      [facts]
    );

    const groups = useMemo(
      () =>
        projectFieldGroups
          .map((group) => ({
            title: group.label,
            rows: group.fields
              .filter(
                (field) =>
                  !OVERVIEW_KEYS.has(field.key) && ownFact(field.key) != null && String(ownFact(field.key)).trim()
              )
              .map((field) => ({
                label: field.label,
                value: [ownFact(field.key), field.unit].filter(Boolean).join(" ")
              }))
          }))
          .filter((group) => group.rows.length > 0),
      [ownFact]
    );

    const reception = useMemo(
      () =>
        (
          [
            ["售楼处", detail?.salesOfficeAddress],
            ["接待时间", detail?.businessHours]
          ] as Array<[string, string | undefined]>
        ).filter(([, value]) => Boolean(value)),
      [detail]
    );

    const price = useMemo(() => {
      const { minTotalPrice: low, maxTotalPrice: high } = project;
      if (low == null || high == null) return undefined;
      const unit = low >= 10000 ? 10000 : 1;
      const show = (v: number) =>
        (v / unit).toLocaleString("zh-CN", { maximumFractionDigits: unit === 10000 ? 6 : 2 });
      const exact =
        low === high
          ? formatExactMoney(low, false)
          : `${formatExactMoney(low, false)} – ${formatExactMoney(high, false)}`;
      return {
        value: low === high ? show(low) : `${show(low)}–${show(high)}`,
        unit: unit === 10000 ? "万元" : "元",
        exact
      };
    }, [project]);

    const showBuilding = (code: string, saleableOnly = false) => {
      onBuildingChange(code);
      onSaleableChange(saleableOnly);
      onTabChange("inventory");
      requestAnimationFrame(() => bodyRef.current?.focus({ preventScroll: true }));
    };

    const openDetails = () => {
      const page: "facts" | "inventory" | "materials" =
        tab === "model" ? "materials" : tab === "nearby" ? "facts" : tab === "floorplans" ? "inventory" : tab;
      onOpen(page, page === "inventory" ? building : undefined);
    };

    const handleFloorPlanViewUnits = (_roomStructure: string, buildingCode?: string) => {
      onBuildingChange(buildingCode || "");
      onSaleableChange(true);
      onTabChange("inventory");
    };

    const saleLabel = projectSaleStatusLabel(project.saleStatus);
    const hasPoint = projectHasMapPoint(project);

    return (
      <aside className={`re-project-peek${className ? ` ${className}` : ""}`} aria-label="所选楼盘">
        <header className="peek-heading">
          <div className="peek-place">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>{[project.city, project.district].filter(Boolean).join(" / ")}</span>
          </div>
          <button
            className="peek-close"
            type="button"
            aria-label="关闭楼盘卡片"
            title="关闭楼盘卡片"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
          <div className="peek-title">
            <h2 tabIndex={-1}>{project.projectName}</h2>
            {saleLabel && (
              <span className="sale-state" data-status={project.saleStatus}>
                {saleLabel}
              </span>
            )}
          </div>
          {(project.address || !hasPoint) && (
            <p className="peek-address">
              {[project.address, !hasPoint ? "尚未标注地图位置" : ""].filter(Boolean).join(" · ")}
            </p>
          )}
        </header>

        <nav className="peek-tabs" aria-label="楼盘资料与房源">
          {TABS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={tab === item.value}
              onClick={() => onTabChange(item.value)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div ref={bodyRef} tabIndex={-1} className="peek-body">
          {tab === "facts" && (
            <>
              <section className="peek-numbers" aria-label="当前销售信息">
                <div>
                  <span>可售房源</span>
                  {project.totalUnitCount && project.availableUnitCount != null ? (
                    <strong>
                      {project.availableUnitCount}
                      <small>个</small>
                    </strong>
                  ) : (
                    <b>{project.totalUnitCount === 0 ? "尚未录入" : "待核实"}</b>
                  )}
                </div>
                <div>
                  <span>可售总价</span>
                  {price ? (
                    <strong title={price.exact}>
                      {price.value}
                      <small>{price.unit}</small>
                    </strong>
                  ) : project.availableUnitCount > 0 ? (
                    <button
                      type="button"
                      className="peek-link font-semibold"
                      style={{ padding: 0 }}
                      onClick={() => onTabChange("inventory")}
                    >
                      按房号查价 <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <b>暂无报价</b>
                  )}
                </div>
              </section>

              {detail && (
                <>
                  {summary.length > 0 && (
                    <section className="dossier-section">
                      <h3>楼盘概况</h3>
                      <dl>
                        {summary.map(([label, val]) => (
                          <div key={label} className="contents">
                            <dt>{label}</dt>
                            <dd>{String(val)}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  )}

                  {(reception.length > 0 || contacts.length > 0) && (
                    <section className="dossier-section">
                      <h3>案场接待</h3>
                      {reception.length > 0 && (
                        <dl>
                          {reception.map(([label, val]) => (
                            <div key={label} className="contents">
                              <dt>{label}</dt>
                              <dd>{val}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      {contacts.map((person, index) => (
                        <div key={index} className="peek-contact">
                          <span>
                            {[person.name || person.contactName, person.role || person.roleName]
                              .filter(Boolean)
                              .join(" · ") || "联系电话"}
                          </span>
                          <span>{person.phone}</span>
                        </div>
                      ))}
                    </section>
                  )}

                  {groups.length > 0 && (
                    <div className="dossier-section">
                      {groups.map((group) => (
                        <details key={group.title} className="fact-group">
                          <summary>
                            <span>{group.title}</span>
                            <ChevronDown className="h-4 w-4 text-fg-muted transition-transform" />
                          </summary>
                          <dl>
                            {group.rows.map((row) => (
                              <div key={row.label} className="contents">
                                <dt>{row.label}</dt>
                                <dd>{row.value}</dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      ))}
                    </div>
                  )}

                  {buildings.length > 0 && (
                    <section className="dossier-section">
                      <h3>
                        楼栋资料 <small>{buildings.length} 栋</small>
                      </h3>
                      {(allBuildings ? buildings : buildings.slice(0, 4)).map((b, i) => (
                        <button
                          key={i}
                          type="button"
                          className="peek-building"
                          aria-label={`查看${b.code}的房源`}
                          onClick={() => showBuilding(b.code)}
                        >
                          <span>
                            <b>{b.code}</b>
                            <small>
                              {[
                                b.phase,
                                b.floors != null ? `地上 ${b.floors} 层` : "",
                                b.elevators != null ? `${b.elevators} 梯` : "",
                                b.homesPerFloor != null ? `每层 ${b.homesPerFloor} 户` : ""
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                          </span>
                          <ChevronRight className="h-4 w-4 text-fg-muted" />
                        </button>
                      ))}
                      {buildings.length > 4 && (
                        <button
                          type="button"
                          className="peek-link"
                          onClick={() => setAllBuildings((v) => !v)}
                        >
                          {allBuildings ? "收起楼栋" : `展开全部 ${buildings.length} 栋`}
                        </button>
                      )}
                    </section>
                  )}

                  {canEdit && !hasPoint && (
                    <button type="button" className="peek-link" onClick={() => onEdit(detail)}>
                      补录地图位置
                    </button>
                  )}
                </>
              )}
            </>
          )}

          {tab === "floorplans" && (
            <ReProjectFloorPlans
              projectId={project.projectId}
              projectName={project.projectName}
              canEdit={canEdit}
              compact
              onViewUnits={handleFloorPlanViewUnits}
            />
          )}

          {tab === "inventory" && canEdit && detail && (
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                className="peek-link"
                onClick={() => onAddRoom?.(detail, building || undefined)}
              >
                录入房号
              </button>
            </div>
          )}

          {tab === "nearby" && renderNearby?.(detail)}

          {inventoryOpened && (
            <div style={{ display: tab === "inventory" ? undefined : "none" }}>
              <CityProjectInventory
                ref={inventoryPanelRef}
                projectId={project.projectId}
                active={tab === "inventory"}
                initialBuilding={building}
                initialSaleable={saleable}
                onBuildingChange={onBuildingChange}
                onSaleableChange={onSaleableChange}
                onInventory={onInventory}
              />
            </div>
          )}

          {tab === "model" && detail && (
            <>
              <ReAmap3DSandtable
                key={`drawer-amap3d-${project.projectId}`}
                projectId={project.projectId}
                projectName={project.projectName}
                centerGcj02={
                  project.gcj02Lng != null && project.gcj02Lat != null
                    ? [Number(project.gcj02Lng), Number(project.gcj02Lat)]
                    : normalizeToGcj02(detail.longitude, detail.latitude, detail.coordSystem)
                }
                sandtable={detail.sandtable}
                buildings={buildings}
                canSyncPoi={canEdit}
                compact
                onBuilding={(code) => showBuilding(code, true)}
              />
              <RePublishedBuildingModels bindings={detail.modelBindings} summaryOnly />
            </>
          )}

          {tab !== "inventory" && tab !== "floorplans" && loading && (
            <div className="sb-delayed-loading py-3 text-xs text-fg-muted" role="status">
              正在读取楼盘资料…
            </div>
          )}

          {tab !== "inventory" && tab !== "floorplans" && issue && (
            <div className="py-3 text-xs text-danger" role="alert">
              {issue}{" "}
              <button type="button" className="peek-link" onClick={() => void load()}>
                重新读取
              </button>
            </div>
          )}
        </div>

        <footer className="peek-foot">
          <button className="peek-detail action-primary" type="button" onClick={openDetails}>
            <span>进入详情</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </footer>
      </aside>
    );
  }
);

export default CityProjectDetails;
