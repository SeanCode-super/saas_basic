import { useEffect, useRef, useState } from "react";
import { Button } from "@saas-basics/ui";
import { createSandtableViewer } from "../../../../../shared/real-estate/sandtable-viewer";
import {
  displacement,
  labelDistance,
  poiLabels,
  states,
  xy,
  type GuestScene
} from "../../../../../shared/real-estate/tour";
import type { RePublicShareGuestView } from "../../api/real-estate";

function GuestBuildings({ scene }: { scene: GuestScene }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<ReturnType<typeof createSandtableViewer> | undefined>(undefined);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!canvas.current) return;
    try {
      viewer.current = createSandtableViewer(canvas.current, (n) => setSelected(n.key));
    } catch {
      setError(true);
    }
    return () => {
      viewer.current?.destroy();
      viewer.current = undefined;
    };
  }, [scene]);
  useEffect(() => {
    viewer.current?.update({ assetId: 0, width: scene.width, height: scene.height, nodes: scene.nodes }, selected);
  }, [scene, selected]);
  if (error) return <p>当前设备无法显示三维模型，可继续查看房源和配套。</p>;
  const node = scene.nodes.find((n) => n.key === selected);
  return (
    <>
      <div className="relative mb-2 overflow-hidden rounded-lg">
        <canvas
          ref={canvas}
          aria-label="项目楼栋示意，拖动旋转，点选楼栋"
          style={{ display: "block", width: "100%", height: 260, touchAction: "none" }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {["复位", "俯视", "左转", "右转", "放大", "缩小"].map((m) => (
          <Button key={m} size="sm" variant="outline" onClick={() => viewer.current?.camera(m)}>
            {m}
          </Button>
        ))}
        <span>
          {node ? node.buildingCode + (node.floors ? " · " + node.floors + " 层" : "") : "点楼栋查看层数"} ·
          位置仅作示意
        </span>
      </div>
    </>
  );
}

export default function GuestTour({
  scenes,
  units,
  onRevisit,
  revisit
}: {
  scenes: GuestScene[];
  units: RePublicShareGuestView["units"];
  onRevisit?: () => void;
  revisit: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [kind, setKind] = useState("");
  const [selected, setSelected] = useState(0);
  const scene = scenes[index] ?? scenes[0];
  const list = scene.places.filter((p) => !kind || p.kind === kind);
  const place = list[selected] ?? list[0];
  const [east, north] = place ? displacement(xy(scene.center), xy(place.point)) : [0, 0];
  const direction = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"][
    Math.round((Math.atan2(east, north) * 4) / Math.PI + 8) % 8
  ];
  return (
    <section className="mb-4 rounded-lg border border-slate-200 p-3 text-xs text-slate-700">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">家庭看房</h2>
        {scenes.map((s, i) => (
          <Button
            key={i}
            size="sm"
            variant={s === scene ? "primary" : "outline"}
            onClick={() => {
              setIndex(i);
              setKind("");
              setSelected(0);
            }}
          >
            {s.projectName}
          </Button>
        ))}
      </div>
      <p className="mb-2">
        本次所选 ·{" "}
        {units
          .filter((u) => scene.unitIds.includes(u.unitId))
          .map((u) => u.unitLabel)
          .join("、")}
      </p>
      {scene.nodes.length > 0 ? <GuestBuildings key={index} scene={scene} /> : <p>暂无已核验的楼栋模型。</p>}
      {place && (
        <>
          <div className="my-2 flex flex-wrap gap-1">
            {["", ...new Set(scene.places.map((p) => p.kind))].map((k) => (
              <Button
                key={k}
                size="sm"
                variant={kind === k ? "primary" : "outline"}
                onClick={() => {
                  setKind(k);
                  setSelected(0);
                }}
              >
                {k ? poiLabels[k] || "其他" : "全部配套"}
              </Button>
            ))}
          </div>
          <select
            aria-label="查看配套"
            className="w-full rounded border bg-white p-2"
            value={list.indexOf(place)}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {list.map((p, i) => (
              <option key={i} value={i}>
                {p.name} · {labelDistance(p.distance)}
              </option>
            ))}
          </select>
          <p className="my-2">
            {place.kind === "ADVERSE" ? "不利因素 · " : ""}项目中心{place.distance > 0 ? direction + "侧" : ""} · 直线{" "}
            {labelDistance(place.distance)} · 使用状态{states[place.state] || "待核实"}
          </p>
          <p>步行路线、开放时间及入学条件请另行核实。</p>
        </>
      )}
      {!!onRevisit && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={onRevisit}>
            {revisit ? "已勾选复看意向" : "想再去现场看看"}
          </Button>
          <span>请在下方确认并提交反馈后告知顾问。</span>
        </div>
      )}
    </section>
  );
}
