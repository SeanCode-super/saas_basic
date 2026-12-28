import { useEffect, useState } from "react";
import { Button } from "@saas-basics/ui";
import { toast } from "sonner";
import { saveTour } from "../../api/real-estate-tour";
import { extractErrorMessage } from "./_projectsHelpers";
import {
  placeKinds,
  states,
  xy,
  type Point,
  type Place,
  type Tower,
  type TourProfile,
  type Review
} from "../../../../../shared/real-estate/tour";
import type { WorkspaceProps } from "./TourWorkspace";

const fields = { width: "面宽 m", depth: "进深 m", angle: "逆时针 °", floors: "地上层数", storey: "层高 m" } as const;
const defaultPlace = (): Place => ({
  name: "",
  kind: "GATE",
  state: "CHECK",
  point: { lng: 0, lat: 0 },
  source: "",
  checked: "",
  photo: ""
});
export function TourRegister({ profile, save, control, access, points, selected, building }: WorkspaceProps) {
  const id = access.project.id;
  const buildings = access.project.dossier?.buildings || [];
  const [draft, setDraft] = useState(profile);
  const [tab, setTab] = useState<"地块" | "楼栋" | "新增配套" | "核验点位">("地块");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [issue, setIssue] = useState("");
  const makeTower = (code: string): Tower => {
    const b = buildings.find((b) => b.code === code);
    return (
      draft.towers.find((t) => t.code === code) ?? {
        code,
        center: { lng: 0, lat: 0 },
        width: 0,
        depth: 0,
        angle: 0,
        floors: b?.floors || 0,
        storey: b?.floorHeight || 0
      }
    );
  };
  const [tower, setTower] = useState(() => makeTower(building || buildings[0]?.code || ""));
  const [place, setPlace] = useState(defaultPlace);
  const reviewFor = (poiId: number): Review =>
    draft.reviews.find((r) => r.poiId === poiId) ?? { poiId, state: "CHECK", checked: "", source: "", photo: "" };
  const [review, setReview] = useState(() =>
    reviewFor(selected && selected > 0 ? selected : points.find((p) => p.id > 0)?.id || 0)
  );
  const point = tab === "楼栋" ? tower.center : place.point;
  function choose(p: Point) {
    if (tab === "地块") setDraft((old) => ({ ...old, outline: [...old.outline, p] }));
    else {
      if (tab === "楼栋") setTower((old) => ({ ...old, center: p }));
      else setPlace((old) => ({ ...old, point: p }));
      setPicking(false);
    }
  }
  useEffect(() => {
    if (!control || !picking) return;
    control.pickPoint(([lng, lat]) => choose({ lng: +lng.toFixed(7), lat: +lat.toFixed(7) }));
    return () => control.pickPoint();
  }, [picking, control, tab]);
  useEffect(() => {
    const coords = tab === "地块" ? draft.outline : tab !== "核验点位" && point.lng ? [point] : [];
    control?.showTour(
      coords.map((p, i) => ({
        point: xy(p),
        label: tab === "地块" ? "边界 " + (i + 1) : tab === "楼栋" ? tower.code : "选定位置"
      })),
      undefined,
      false
    );
    return () => control?.showTour([]);
  }, [control, tab, draft, point, tower.code]);
  async function persist(value: TourProfile) {
    if (busy) return;
    setIssue("");
    setBusy(true);
    setPicking(false);
    try {
      const clean = { ...value, reviews: value.reviews.filter((r) => points.some((p) => p.id === r.poiId)) };
      const next = await saveTour(id, clean);
      save(next);
      setDraft(next);
      setPlace(defaultPlace());
      toast.success("项目讲盘资料已保存");
    } catch (e) {
      setIssue(extractErrorMessage(e, "保存失败，请核对标点和数据"));
    } finally {
      setBusy(false);
    }
  }
  function commit() {
    if (tab === "楼栋") {
      if (!tower.code || !point.lng || !point.lat || !tower.width || !tower.depth || !tower.storey || !tower.floors)
        return setIssue("请填写尺寸、楼层并点选楼栋中心");
      return void persist({ ...draft, towers: [...draft.towers.filter((t) => t.code !== tower.code), tower] });
    }
    if (tab === "新增配套") {
      if (!point.lng || !point.lat || !place.name.trim()) return setIssue("请填写名称并在地图标点");
      return void persist({ ...draft, places: [...draft.places, place] });
    }
    if (tab === "核验点位") {
      if (!review.poiId || !review.checked || !review.source.trim())
        return setIssue("请选择点位，填写核验依据和日期");
      return void persist({ ...draft, reviews: [...draft.reviews.filter((r) => r.poiId !== review.poiId), review] });
    }
    void persist(draft);
  }
  const item = tab === "核验点位" ? review : place;
  function patch(fields: Partial<Omit<Review, "poiId">>) {
    if (tab === "核验点位") setReview({ ...review, ...fields });
    else setPlace({ ...place, ...fields });
  }
  return (
    <>
      <div className="row">
        {(["地块", "楼栋", "新增配套", "核验点位"] as const).map((k) => (
          <button
            key={k}
            type="button"
            className="pill"
            aria-pressed={k === tab}
            disabled={busy}
            onClick={() => {
              setPicking(false);
              setIssue("");
              setDraft(profile);
              setTab(k);
            }}
          >
            {k}
          </button>
        ))}
      </div>
      <p className="muted">GCJ-02 坐标 · 按总平图或实测资料录入。切换前请保存，原始图片和房源不会被改写。</p>
      {(tab === "楼栋" || tab === "地块") && (
        <label>
          校准依据
          <input
            maxLength={160}
            placeholder="如总平图编号、日期"
            value={draft.source}
            onChange={(e) => setDraft({ ...draft, source: e.target.value })}
          />
        </label>
      )}
      {tab === "地块" && (
        <>
          <p>沿地块边界依次点选，不必重复起点。当前 {draft.outline.length} 个顶点。</p>
          <div className="row">
            <button
              className="link"
              type="button"
              onClick={() => setDraft({ ...draft, outline: draft.outline.slice(0, -1) })}
            >
              撤销上一点
            </button>
            <button className="link" type="button" onClick={() => setDraft({ ...draft, outline: [] })}>
              重新绘制
            </button>
          </div>
        </>
      )}
      {tab === "楼栋" && (
        <>
          <select aria-label="校准楼栋" value={tower.code} onChange={(e) => setTower(makeTower(e.target.value))}>
            {!buildings.length && <option>请先登记楼栋</option>}
            {buildings.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code} {draft.towers.some((t) => t.code === b.code) ? "已校准" : "待校准"}
              </option>
            ))}
          </select>
          <div className="triple">
            {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
              <label key={k}>
                {fields[k]}
                <input
                  type="number"
                  step="any"
                  value={tower[k] || (k === "angle" ? 0 : "")}
                  onChange={(e) => setTower({ ...tower, [k]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <small>面宽方向以正东为 0°，逆时针为正值。地图点选建筑中心。</small>
        </>
      )}
      {tab === "新增配套" && (
        <>
          <select
            aria-label="新增配套类别"
            value={place.kind}
            onChange={(e) => setPlace({ ...place, kind: e.target.value as Place["kind"] })}
          >
            {Object.entries(placeKinds).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
          <input
            placeholder="地点或规划名称"
            value={place.name}
            maxLength={60}
            onChange={(e) => setPlace({ ...place, name: e.target.value })}
          />
        </>
      )}
      {tab === "核验点位" && (
        <select
          aria-label="选择核验点位"
          value={review.poiId}
          onChange={(e) => setReview(reviewFor(+e.target.value))}
        >
          {points
            .filter((p) => p.id > 0)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.poiName}
              </option>
            ))}
        </select>
      )}
      {(tab === "核验点位" || tab === "新增配套") && (
        <>
          <div className="pair">
            <select
              aria-label="配套状态"
              value={item.state}
              onChange={(e) => patch({ state: e.target.value as Review["state"] })}
            >
              {Object.entries(states).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="核验日期"
              value={item.checked}
              onChange={(e) => patch({ checked: e.target.value })}
            />
          </div>
          <input
            value={item.source}
            maxLength={160}
            placeholder="核验依据 / 公告来源 / 现场说明"
            onChange={(e) => patch({ source: e.target.value })}
          />
          <input
            value={item.photo || ""}
            maxLength={500}
            placeholder="现场照片 HTTPS 地址（选填）"
            onChange={(e) => patch({ photo: e.target.value })}
          />
        </>
      )}
      {tab !== "核验点位" && (
        <div className="row">
          <Button size="sm" variant="outline" disabled={!control} onClick={() => setPicking(!picking)}>
            {picking ? "结束点选" : "在地图上标点"}
          </Button>
          {picking ? (
            <span className="accent">请点击左侧底图</span>
          ) : tab !== "地块" && point.lng !== 0 ? (
            <span>
              {point.lng}, {point.lat}
            </span>
          ) : null}
        </div>
      )}
      {issue && (
        <div role="alert" className="note warn">
          {issue}
        </div>
      )}
      <Button size="sm" variant="primary" loading={busy} onClick={commit}>
        保存{tab === "核验点位" ? "核验记录" : tab}
      </Button>
      {!!draft.places.length &&
        tab === "新增配套" &&
        draft.places.map((p, i) => (
          <div key={i} className="row between item">
            <span>
              {p.name} · {states[p.state]}
            </span>
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => {
                if (window.confirm("从项目中移除 " + p.name + "？"))
                  void persist({ ...draft, places: draft.places.filter((_, j) => j !== i) });
              }}
            >
              移除
            </button>
          </div>
        ))}
    </>
  );
}
