import { useEffect, useState } from "react";
import { BusFront, Building2, ChartNoAxesCombined, GitCompare, MapPinned, ScanLine, Users, X } from "lucide-react";
import type { ReProjectRow, ReUnitRow } from "../../api/real-estate";
import { tourReport } from "../../api/real-estate-tour";
import {
  concerns,
  verifiedGates,
  xy,
  type TourProfile,
  type TourReport,
  type TourTotal
} from "../../../../../shared/real-estate/tour";
import type { SolarSeason } from "../../../../../shared/real-estate/amap-3d-sandtable";
import { TourArea, Commute, type AreaProps } from "./TourArea";
import { TourRegister } from "./TourRegister";
import { TourCompare, TourRooms, TourSales } from "./TourSales";
import "./tour-workspace.css";

const tools = {
  area: ["区域分析", MapPinned],
  commute: ["通勤测算", BusFront],
  rooms: ["楼栋选房", Building2],
  sales: ["客户讲盘", Users],
  compare: ["楼盘对比", GitCompare],
  edit: ["沙盘校准", ScanLine],
  report: ["讲盘分析", ChartNoAxesCombined]
} as const;
export type Tool = keyof typeof tools;
export interface TourAccess {
  project: ReProjectRow;
  units: ReUnitRow[];
  opportunityId?: number;
  canEdit: boolean;
  canManage: boolean;
  canMatch: boolean;
  canRecord: boolean;
  canTrade: boolean;
  canVisit: boolean;
  inspect: (u: ReUnitRow) => void;
  visit?: (id: number, code: string, label?: string) => void;
  quote?: (id: number, pid: number, uid: number) => void;
  goMatch?: (id: number) => void;
}
export function TourTools({
  access,
  active,
  change
}: {
  access: TourAccess;
  active: Tool | null;
  change: (tool: Tool | null) => void;
}) {
  return (
    <div className="re-tour-tools" aria-label="讲盘工具">
      {(Object.keys(tools) as Tool[]).map((k) => {
        if ((k === "edit" && !access.canEdit) || (k === "report" && !access.canManage)) return null;
        const [label, Icon] = tools[k];
        return (
          <button type="button" key={k} aria-pressed={active === k} onClick={() => change(k === active ? null : k)}>
            <Icon size={14} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
export interface WorkspaceProps extends AreaProps {
  tool: Tool;
  change: (tool: Tool | null) => void;
  access: TourAccess;
  building?: string;
  highlight: (code: string) => void;
  hour: number;
  season: SolarSeason;
  save: (value: TourProfile) => void;
  recommend: (codes: string[]) => void;
}
export function TourWorkspace(props: WorkspaceProps) {
  const { tool, change, profile, access, control } = props;
  const [destinations, setDestinations] = useState(["", ""]);
  const [gate, setGate] = useState(-1);
  const [rivals, setRivals] = useState<number[]>([]);
  const [presentingId, setPresentingId] = useState<number>();
  const [recorded, setRecorded] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [opportunity, setOpportunity] = useState(access.opportunityId);
  const [concern, setConcern] = useState<keyof typeof concerns>("BUDGET");
  const gates = verifiedGates(profile);
  const origin = gates[gate] ? xy(gates[gate].point) : props.center;
  const shared = {
    ...props,
    presentingId,
    setPresentingId,
    recorded,
    setRecorded,
    picked,
    setPicked,
    opportunity,
    setOpportunity,
    concern,
    setConcern,
    rivals,
    setRivals
  };
  return (
    <aside className="re-tour" aria-label={tools[tool][0]}>
      <header>
        {tools[tool][0]}
        <button type="button" aria-label="关闭讲盘工具" onClick={() => change(null)}>
          <X size={16} />
        </button>
      </header>
      <div className="body" key={tool}>
        {tool === "area" && <TourArea {...props} />}
        {tool === "commute" && (
          <>
            <label>
              通勤起点
              <select value={gate} onChange={(e) => setGate(+e.target.value)}>
                <option value="-1">项目中心（参考）</option>
                {gates.map((g, i) => (
                  <option key={i} value={i}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <Commute
              key={origin.join(",")}
              city={props.city}
              control={control}
              origin={origin}
              destinations={destinations}
              setDestinations={setDestinations}
            />
          </>
        )}
        {tool === "edit" && access.canEdit && <TourRegister {...props} />}
        {tool === "rooms" && <TourRooms {...shared} />}
        {tool === "sales" && <TourSales {...shared} />}
        {tool === "compare" && (
          <TourCompare {...shared} destinations={destinations} setDestinations={setDestinations} />
        )}
        {tool === "report" && access.canManage && (
          <TourStats id={access.project.id} profile={profile} count={props.points.length} />
        )}
      </div>
    </aside>
  );
}
const reportGroups = {
  advisors: "顾问",
  buildings: "楼栋",
  rooms: "房源",
  concerns: "关注点",
  competitors: "对比楼盘",
  rejections: "排除原因"
} as const;
function TourStats({ id, profile, count }: { id: number; profile: TourProfile; count: number }) {
  const [report, setReport] = useState<TourReport>();
  const [issue, setIssue] = useState(false);
  const [reload, setReload] = useState(0);
  const [dimension, setDimension] = useState<keyof typeof reportGroups>("advisors");
  useEffect(() => {
    let active = true;
    setIssue(false);
    void tourReport(id)
      .then((r) => {
        if (active) setReport(r);
      })
      .catch(() => {
        if (active) setIssue(true);
      });
    return () => {
      active = false;
    };
  }, [id, reload]);
  const total = report?.total;
  const names: Record<string, string> = {
    ...concerns,
    PRICE_HIGH: "超预算",
    LOCATION_COMMUTE: "通勤不便",
    ADVERSE_CONCERN: "周边不利因素",
    DELIVERY_TIME: "交付不符",
    LAYOUT: "户型"
  };
  const display = (row: TourTotal) => names[row.label] || row.label;
  return (
    <>
      <div className="row between">
        <strong>近 30 天 · 本项目</strong>
        <button type="button" className="link" onClick={() => setReload((r) => r + 1)}>
          重新读取
        </button>
      </div>
      {issue ? (
        <div role="alert">无法读取统计，请检查团队权限或稍后重试。</div>
      ) : total && report ? (
        <>
          <div className="triple">
            {[
              ["讲盘次数", total.presentations],
              ["客户组数", total.customers],
              ["后续预约", total.booked],
              ["已到访", total.visited],
              ["再次到访", total.revisited],
              ["已签约", total.signed]
            ].map(([k, v]) => (
              <div className="note" key={k}>
                {k}
                <b className="number">{v}</b>
              </div>
            ))}
          </div>
          <div className="row">
            {(Object.keys(reportGroups) as (keyof typeof reportGroups)[]).map((k) => (
              <button
                key={k}
                type="button"
                className="pill"
                aria-pressed={k === dimension}
                onClick={() => setDimension(k)}
              >
                {reportGroups[k]}
              </button>
            ))}
          </div>
          {report[dimension].length ? (
            <div className="matrix">
              <table>
                <thead>
                  <tr>
                    {[reportGroups[dimension], "讲盘", "客户", "预约率", "复看率", "签约", "排除"].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report[dimension].map((r) => (
                    <tr key={r.label}>
                      <td>{display(r)}</td>
                      <td>{r.presentations}</td>
                      <td>{r.customers}</td>
                      <td>{Math.round((r.booked / r.customers) * 100)}%</td>
                      <td>{Math.round((r.revisited / r.customers) * 100)}%</td>
                      <td>{r.signed}</td>
                      <td>{r.rejected}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="note">
              当前范围暂无{reportGroups[dimension]}记录。顾问可在「客户讲盘」完成一次讲解后登记。
            </p>
          )}
          <p className="muted">
            按权限内已登记讲盘统计，客户以商机去重。预约和复看按讲盘后的本盘预约与两次到访计算，签约和排除按所选房号统计。对比仅说明被提及，不代表流失。
            {report.limited ? "仅取最近 5000 条。" : ""}
          </p>
        </>
      ) : (
        <p>读取统计中…</p>
      )}
      <div className="note">
        项目资料 · {profile.towers.length} 栋已标定 ·{" "}
        {Math.max(0, count - profile.reviews.length - profile.places.length)} 个点位未补充核验
        <br />
        最近维护 {profile.updated?.replace("T", " ") || "暂无记录"}
      </div>
    </>
  );
}
